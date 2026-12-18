import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneCall, PhoneOff, RefreshCw } from 'lucide-react';
import { useClient } from '../lib/client';
import { useCellularAudio } from '../lib/audio';
import { callLabel, type HostCommand, type SwitchProfileResult } from '../lib/types';
import { ProfilePicker } from '../components/ProfilePicker';

export function Dialer() {
  const { wsStatus, activeHost, activeHostId, activeMedia, apiFetch, requestHost } = useClient();
  const audio = useCellularAudio();
  const [number, setNumber] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [confirmOp, setConfirmOp] = useState<string | null>(null);
  const confirmTimer = useRef<number | null>(null);

  const online = wsStatus === 'online' && Boolean(activeHost?.connected);
  const call = activeHost?.call ?? { state: 'unknown', number: '', at: null };
  const profiles = useMemo(() => activeHost?.profiles ?? [], [activeHost?.profiles]);
  const selectedProfile = useMemo(
    () => profiles.find(p => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId]
  );

  // Default to first active profile for current host
  useEffect(() => {
    if (!profiles.length) {
      setSelectedProfileId('');
      return;
    }
    if (!selectedProfileId || !profiles.some(p => p.id === selectedProfileId)) {
      const firstActive = profiles.find(p => p.active) ?? profiles[0];
      setSelectedProfileId(firstActive.id);
    }
  }, [profiles, selectedProfileId, activeHostId]);

  const numberValid = /^\+?[0-9]{3,20}$/.test(number.trim());
  const canDialProfile = profiles.length === 0 || (Boolean(selectedProfile?.active) && Boolean(selectedProfile?.phoneAccountReady));
  const capture = audio.capture ?? activeMedia.diagnostics?.capture ?? null;

  const activeCallProfile = useMemo(() => {
    if (!call.subscriptionId) return null;
    return profiles.find(p => p.subscriptionId === call.subscriptionId) ?? null;
  }, [call.subscriptionId, profiles]);

  useEffect(() => {
    setConfirmOp(null);
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, [number, selectedProfileId, online]);

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, []);

  const handleSwitchProfile = async (profileId: string): Promise<SwitchProfileResult> => {
    if (!activeHostId) throw new Error('未选择设备线路');
    return apiFetch<SwitchProfileResult>(
      `/api/hosts/${encodeURIComponent(activeHostId)}/profiles/${encodeURIComponent(profileId)}/switch`,
      {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
        timeoutMs: 90000,
      }
    );
  };

  const execute = async (command: HostCommand, requireConfirm = false) => {
    if (!activeHostId || !online || (busy && command.op !== 'hangup')) return;
    if (requireConfirm && confirmOp !== command.op) {
      setConfirmOp(command.op);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => setConfirmOp(null), 4000);
      return;
    }
    setConfirmOp(null);
    setBusy(true);
    setFeedback('');
    try {
      if (command.op === 'hangup') audio.stop();
      if (command.op === 'dial' || command.op === 'answer') {
        setFeedback('正在建立麦克风与通话语音链路，就绪后才发起呼叫…');
        await audio.start(activeHostId);
      }
      const res = await requestHost(activeHostId, command);
      if (!res.ok) {
        if (command.op === 'dial' || command.op === 'answer') audio.stop();
        setFeedback(res.error || '操作失败');
        return;
      }
      setFeedback(res.data?.accepted === false ? '设备未执行，请查看当前通话状态' : '指令已提交，请以通话状态为准');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <h2 className="card__title">{callLabel(call)}</h2>
            <p className="muted">
              {activeHost ? `${activeHost.name} (${activeHost.id})` : '未配置线路'} ·{' '}
              {call.precise ? '精确信令就绪' : '等待精确信令'}
              {activeCallProfile ? ` · 本机 ${activeCallProfile.label} ${activeCallProfile.phoneNumber || ''}` : ''}
            </p>
          </div>
          {call.number && <span className="pill mono">{call.number}</span>}
        </div>

        {activeHost?.error && <p className="muted" role="alert">{activeHost.error}</p>}

        <div className="row">
          {call.state === 'ringing' && (
            <button className="btn btn--ok" disabled={!online || busy} onClick={() => void execute({ op: 'answer', args: {} })}>
              <PhoneCall size={16} /> 接听来电
            </button>
          )}
          {['ringing', 'offhook'].includes(call.state) && (
            <button className="btn btn--danger" disabled={!online} onClick={() => void execute({ op: 'hangup', args: {} })}>
              <PhoneOff size={16} /> 挂断
            </button>
          )}
          {audio.phase !== 'idle' && (
            <>
              {audio.phase === 'connecting' && (
                <button className="btn btn--ghost" onClick={audio.stop}>
                  取消语音准备
                </button>
              )}
              <button
                className="btn btn--ghost"
                disabled={audio.phase !== 'active'}
                aria-pressed={audio.muted}
                onClick={audio.toggleMute}
              >
                {audio.muted ? <MicOff size={16} /> : <Mic size={16} />}
                {audio.muted ? '取消静音' : '麦克风静音'}
              </button>
            </>
          )}
        </div>

        <p className="muted">
          {audio.phase === 'connecting'
            ? '正在准备双向语音通道，尚未拨号或接听…'
            : audio.phase === 'active'
              ? call.foreground === 'active'
                ? '双向语音已接通，说话时下方电平应跳动。'
                : '语音通道已就绪；响铃期可听回铃音，对方接听后自动开启上行麦克风。'
              : '拨号与接听前会先完成麦克风与 TURN 建链，失败时不会发起真实呼叫。'}
        </p>

        {call.phase === 'alerting' && <p className="muted">对方正在响铃，当前听到的可能是回铃音或彩铃。</p>}
        {call.disconnectCause != null && (
          <p className="muted">
            上次挂断原因：{call.disconnectCause}
            {call.preciseDisconnectCause != null ? ` · 网络原因 ${call.preciseDisconnectCause}` : ''}
            {call.imsDisconnectCause ? ` · IMS ${call.imsDisconnectCause.code}` : ''}
          </p>
        )}
        {audio.notice && <p className="muted" role="alert">{audio.notice}</p>}
      </section>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">拨打电话</h2>
          <span className="muted">二次点击防误拨</span>
        </div>

        <ProfilePicker
          id="dial-profile"
          label="使用本机号码"
          profiles={profiles}
          selectedId={selectedProfileId}
          onChange={setSelectedProfileId}
          online={online}
          switchCapability={activeHost?.switchCapability}
          onSwitchConfirm={handleSwitchProfile}
          onSwitchingChange={setSwitchingProfile}
          actionLabel="拨号"
        />

        <div className="field">
          <label htmlFor="dial-number">对方号码</label>
          <input
            id="dial-number"
            className="input mono"
            type="tel"
            autoComplete="off"
            maxLength={21}
            placeholder="输入 3–20 位号码，可带 +"
            value={number}
            onChange={e => setNumber(e.target.value)}
          />
        </div>
        <div className="row">
          <button
            className={`btn ${confirmOp === 'dial' ? 'btn--pending' : ''}`}
            disabled={!online || busy || switchingProfile || !numberValid || !canDialProfile || call.state !== 'idle'}
            onClick={() =>
              void execute(
                {
                  op: 'dial',
                  args: {
                    number: number.trim(),
                    ...(selectedProfileId ? { profileId: selectedProfileId } : {}),
                  },
                },
                true
              )
            }
          >
            <Phone size={16} />
            {confirmOp === 'dial'
              ? `再次点击确认使用 ${selectedProfile?.label || '当前号码'} 拨打 ${number.trim()}`
              : '拨打电话'}
          </button>
        </div>
        {feedback && <p className="muted" role="status">{feedback}</p>}
      </section>

      {(activeMedia.active || activeMedia.diagnostics) && (
        <section className="card">
          <div className="card__head">
            <h2 className="card__title">{activeMedia.active ? '实时音频诊断' : '上次通话音频诊断'}</h2>
            {audio.phase === 'active' && (
              <button className="btn btn--ghost" onClick={() => void audio.recapture()}>
                <RefreshCw size={14} /> 重采麦克风
              </button>
            )}
          </div>
          <div className="diagnostics-box">
            {activeMedia.diagnostics ? (
              <>
                <div>
                  服务端收包：{activeMedia.diagnostics.rtp.packets} 包 / {activeMedia.diagnostics.rtp.bytes} B · 解码{' '}
                  {activeMedia.diagnostics.decoded.dbfs.toFixed(0)} dBFS
                  <meter min={-120} max={0} value={activeMedia.diagnostics.decoded.dbfs} />
                </div>
                <div>
                  上行门控：{activeMedia.diagnostics.gateOpen ? '已放行' : `等待 ${activeMedia.diagnostics.foreground}`} · 已转发{' '}
                  {activeMedia.diagnostics.forwarded.frames} 帧（有声 {activeMedia.diagnostics.forwarded.nonSilentFrames}）
                </div>
                <div>
                  {activeMedia.diagnostics.device
                    ? `手机注入：收到 ${activeMedia.diagnostics.device.receivedFrames} 帧 · TX 写入 ${activeMedia.diagnostics.device.writtenFrames} 帧（有声 ${activeMedia.diagnostics.device.writtenNonSilent}） · 状态 ${activeMedia.diagnostics.device.gate}`
                    : '等待手机端注入诊断回报'}
                </div>
                <details>
                  <summary>详细链路参数</summary>
                  {capture && (
                    <p className="muted mono">
                      Mic: {capture.trackState} enabled={String(capture.trackEnabled)} muted={String(capture.trackMuted)} dir={capture.direction} sent={capture.packets}pkts
                    </p>
                  )}
                  {activeMedia.diagnostics.device && (
                    <p className="muted mono">
                      Device: MODE={activeMedia.diagnostics.device.mode} route={activeMedia.diagnostics.device.route} out={activeMedia.diagnostics.device.output ?? '-'} flags=0x{(activeMedia.diagnostics.device.outputFlags ?? 0).toString(16)} verified={String(activeMedia.diagnostics.device.profileVerified ?? false)}
                    </p>
                  )}
                </details>
              </>
            ) : (
              <p className="muted">等待首个诊断采样…</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
