// Browser <-> Cellular peer bridge (human voice only). PCM is never written to disk.
import wrtc from '@roamhq/wrtc';
import { PcmMeter, inboundAudioStats, validateCapture } from './diagnostics.js';
import { callAnswered, callPresent, PcmPlayout } from './call.js';
import { PcmResampler } from './resampler.js';

const { RTCPeerConnection, MediaStream } = wrtc;
const { RTCAudioSource, RTCAudioSink } = wrtc.nonstandard;

export function createMediaBridge(config, hostManager, broadcast) {
  const sessions = new Map(); // hostId -> active session
  const lastDiagnostics = new Map(); // hostId -> last diagnostics snapshot

  const stateFor = hostId => {
    const s = sessions.get(hostId);
    if (!s) return { active: false, diagnostics: lastDiagnostics.get(hostId) ?? null };
    return {
      active: true,
      ready: s.ready,
      phase: s.pc.connectionState,
      bufferedMs: s.queue.bufferedMs,
      downlinkFrames: s.downlinkFrames,
      uplinkFrames: s.uplinkFrames,
      gatedFrames: s.gatedFrames,
      firstDownlinkMs: s.firstDownlinkMs,
      diagnostics: s.diagnostics ?? null,
    };
  };

  const emit = hostId => broadcast({ t: 'media', hostId, event: 'state', media: stateFor(hostId) });

  function stop(hostId, client = null, reason = '语音连接已结束') {
    const current = sessions.get(hostId);
    if (!current || (client && current.client !== client)) return;
    lastDiagnostics.set(hostId, current.diagnostics ?? null);
    sessions.delete(hostId);
    for (const timer of ['pump', 'deadline', 'disconnect', 'maximum', 'prepareDeadline', 'diagnosticTimer']) {
      clearTimeout(current[timer]);
    }
    current.unsubscribe();
    current.connection();
    current.call();
    current.sink?.stop();
    current.track.stop();
    current.pc.onconnectionstatechange = null;
    current.pc.ontrack = null;
    current.pc.onicecandidate = null;
    current.pc.close();
    void hostManager.stopMedia(hostId);
    console.info(`[media:${hostId}] ended`, reason, {
      downlinkFrames: current.downlinkFrames,
      uplinkFrames: current.uplinkFrames,
      gatedFrames: current.gatedFrames,
      firstDownlinkMs: current.firstDownlinkMs,
    });
    try {
      if (current.client.readyState === 1) {
        current.client.send(JSON.stringify({ t: 'media', hostId, event: 'ended', message: reason }));
      }
    } catch {}
    emit(hostId);
  }

  function updateReady(hostId, current) {
    if (
      sessions.get(hostId) !== current ||
      current.ready ||
      !current.prepared ||
      !current.uplinkReady ||
      !current.rtpReady ||
      current.pc.connectionState !== 'connected'
    ) {
      return;
    }
    current.ready = true;
    clearTimeout(current.deadline);
    emit(hostId);
    console.info(`[media:${hostId}] prepared`);
  }

  return {
    stateFor,

    allStates() {
      const result = {};
      for (const host of hostManager.listHosts()) {
        result[host.id] = stateFor(host.id);
      }
      return result;
    },

    capture(hostId, client, raw) {
      const current = sessions.get(hostId);
      if (!current || current.client !== client) throw new Error('当前页面未持有该线路的语音连接');
      current.capture = { ...validateCapture(raw), at: Date.now() };
    },

    beforeCall(hostId, client) {
      const current = sessions.get(hostId);
      const hostState = hostManager.getHostState(hostId);
      if (!current || current.client !== client || !current.ready || current.pc.connectionState !== 'connected' || !hostState.connected) {
        throw new Error('请先完成语音连接准备，再拨号或接听');
      }
      current.requestedAt = Date.now();
      current.firstDownlinkMs = null;
      clearTimeout(current.prepareDeadline);
    },

    async start(hostId, client, sdp) {
      if (typeof sdp !== 'string' || sdp.length > 65536 || !sdp.startsWith('v=0')) throw new Error('无效 SDP');
      if (sessions.has(hostId)) throw new Error('已有另一个终端正在使用该线路语音');
      const hostState = hostManager.getHostState(hostId);
      if (!hostState.connected || !hostState.call.precise) throw new Error('精确通话信令尚未就绪');

      const pc = new RTCPeerConnection({ iceServers: config.telephony.iceServers });
      const source = new RTCAudioSource();
      const track = source.createTrack();
      const current = {
        client,
        pc,
        track,
        source,
        queue: new PcmPlayout(),
        ready: false,
        prepared: false,
        hadCall: callPresent(hostState.call),
        downlinkFrames: 0,
        uplinkFrames: 0,
        gatedFrames: 0,
        firstDownlinkMs: null,
        requestedAt: null,
        sendDrops: 0,
        unsubscribe: () => {},
        connection: () => {},
        call: () => {},
      };
      sessions.set(hostId, current);
      const decoded = new PcmMeter();
      const forwarded = new PcmMeter();

      try {
        pc.addTrack(track, new MediaStream([track]));
        pc.onicecandidate = e => {
          if (e.candidate && client.readyState === 1) {
            client.send(JSON.stringify({ t: 'media', hostId, event: 'candidate', candidate: e.candidate.toJSON() }));
          }
        };
        pc.onconnectionstatechange = () => {
          if (sessions.get(hostId) !== current) return;
          console.info(`[media:${hostId}] connection ${pc.connectionState} ICE ${pc.iceConnectionState}`);
          clearTimeout(current.disconnect);
          if (pc.connectionState === 'connected') updateReady(hostId, current);
          if (['failed', 'closed'].includes(pc.connectionState)) {
            stop(hostId, client, 'WebRTC 连接失败，请检查网络或 TURN 配置');
          }
          if (pc.connectionState === 'disconnected') {
            current.ready = false;
            emit(hostId);
            current.disconnect = setTimeout(() => stop(hostId, client, '语音网络中断'), 5000);
          }
        };

        const resampler = new PcmResampler();
        pc.ontrack = e => {
          if (e.track.kind !== 'audio' || current.sink) return;
          current.sink = new RTCAudioSink(e.track);
          current.sink.ondata = data => {
            if (sessions.get(hostId) !== current) return;
            decoded.push(data.samples);
            current.inputFormat = {
              sampleRate: data.sampleRate,
              channels: data.channelCount,
              bits: data.bitsPerSample,
            };
            if (!current.uplinkReady) {
              current.uplinkReady = true;
              updateReady(hostId, current);
            }
            if (!callAnswered(hostManager.getHostState(hostId).call)) {
              current.gatedFrames++;
              return;
            }
            try {
              resampler.push(data, pcm => {
                current.uplinkFrames++;
                forwarded.push(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2));
                if (hostManager.sendPcm(hostId, pcm) === false) current.sendDrops++;
              });
            } catch (error) {
              stop(hostId, client, error.message);
            }
          };
          updateReady(hostId, current);
        };

        const diagnose = async () => {
          try {
            const rtp = inboundAudioStats(await pc.getStats());
            if (sessions.get(hostId) !== current) return;
            current.rtpReady = rtp.packets > 0;
            rtp.newPackets = Math.max(0, rtp.packets - (current.lastRtp?.packets ?? 0));
            rtp.newBytes = Math.max(0, rtp.bytes - (current.lastRtp?.bytes ?? 0));
            current.lastRtp = rtp;
            const latestCall = hostManager.getHostState(hostId).call;
            current.diagnostics = {
              at: Date.now(),
              rtp,
              decoded: decoded.read(),
              forwarded: forwarded.read(),
              input: current.inputFormat ?? null,
              sendDrops: current.sendDrops,
              gateOpen: callAnswered(latestCall),
              foreground: latestCall.foreground ?? 'unknown',
              capture: current.capture ?? null,
              device: hostManager.mediaDiagnostics(hostId) ?? null,
            };
            updateReady(hostId, current);
            emit(hostId);
          } catch (error) {
            if (sessions.get(hostId) === current) console.warn(`[media:${hostId}] stats`, error.message);
          }
          if (sessions.get(hostId) === current) {
            current.diagnosticTimer = setTimeout(diagnose, 1000);
          }
        };
        current.diagnosticTimer = setTimeout(diagnose, 1000);

        current.unsubscribe = hostManager.onPcm(
          hostId,
          pcm => {
            if (sessions.get(hostId) !== current) return;
            if (current.requestedAt !== null && current.firstDownlinkMs === null) {
              current.firstDownlinkMs = Date.now() - current.requestedAt;
              emit(hostId);
            }
            current.downlinkFrames++;
            current.queue.push(pcm);
          },
          { replay: hostState.call.state !== 'ringing' }
        );

        current.connection = hostManager.onConnection(hostId, connected => {
          if (!connected) stop(hostId, client, '手机音频或托管连接已断开');
        });
        current.call = hostManager.onCall(hostId, call => {
          if (sessions.get(hostId) !== current) return;
          if (callPresent(call)) current.hadCall = true;
          if (current.hadCall && (call.state === 'idle' || ['disconnected', 'disconnecting'].includes(call.phase))) {
            stop(hostId, client, '蜂窝通话已结束');
          }
        });

        await pc.setRemoteDescription({ type: 'offer', sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        await hostManager.prepareMedia(hostId);
        if (sessions.get(hostId) !== current) throw new Error('语音连接已取消');
        current.prepared = true;
        updateReady(hostId, current);

        let next = performance.now() + 10;
        const pump = () => {
          if (sessions.get(hostId) !== current) return;
          try {
            source.onData({
              samples: current.ready ? current.queue.read() : new Int16Array(160),
              sampleRate: 16000,
              bitsPerSample: 16,
              channelCount: 1,
              numberOfFrames: 160,
            });
          } catch (error) {
            stop(hostId, client, error.message);
            return;
          }
          next += 10;
          if (performance.now() - next > 50) next = performance.now() + 10;
          current.pump = setTimeout(pump, Math.max(1, next - performance.now()));
        };
        current.pump = setTimeout(pump, 10);

        current.deadline = setTimeout(
          () => stop(hostId, client, 'WebRTC 连接超时，请检查 TURN 与麦克风权限；没有拨号或接听'),
          25000
        );
        current.prepareDeadline = setTimeout(() => {
          if (!current.hadCall) stop(hostId, client, '语音就绪后未发起电话，已释放麦克风');
        }, 60000);
        current.maximum = setTimeout(() => stop(hostId, client, '达到语音连接时长上限'), config.telephony.maxAudioSeconds * 1000);
        current.maximum.unref();

        emit(hostId);
        return pc.localDescription.sdp;
      } catch (error) {
        stop(hostId, client, error.message);
        throw error;
      }
    },

    async candidate(hostId, client, candidate) {
      const current = sessions.get(hostId);
      if (!current || current.client !== client) throw new Error('当前页面未持有该线路的语音连接');
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        Object.keys(candidate).some(k => !['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'].includes(k)) ||
        typeof candidate.candidate !== 'string' ||
        candidate.candidate.length > 4096 ||
        (candidate.sdpMid != null && (typeof candidate.sdpMid !== 'string' || candidate.sdpMid.length > 64)) ||
        (candidate.sdpMLineIndex != null && (!Number.isInteger(candidate.sdpMLineIndex) || candidate.sdpMLineIndex < 0 || candidate.sdpMLineIndex > 10))
      ) {
        throw new Error('无效 ICE candidate');
      }
      await current.pc.addIceCandidate(candidate);
    },

    stop,

    stopForClient(client) {
      for (const [hostId, session] of [...sessions.entries()]) {
        if (session.client === client) stop(hostId, client, '页面连接已断开');
      }
    },

    close() {
      for (const hostId of [...sessions.keys()]) stop(hostId, null, '服务停止');
    },
  };
}
