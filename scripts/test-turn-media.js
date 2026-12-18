#!/usr/bin/env node
/**
 * Non-SIM TURN + WebRTC duplex Opus verification against configured iceServers.
 * Forces relay-only candidates on both peers to prove public TURN carries real bidirectional audio.
 */
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import wrtc from '@roamhq/wrtc';
import { loadConfig } from '../server/config.js';
import { preferOpusDtx } from '../server/opus.js';

const { RTCPeerConnection, MediaStream } = wrtc;
const { RTCAudioSource, RTCAudioSink } = wrtc.nonstandard;
const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');

const configPath = process.argv[2] || 'config.yaml';
const config = loadConfig(configPath, PROJECT_ROOT);
const turnServers = config.telephony.iceServers.filter(s => s.urls.some(u => /^turns?:/.test(u)));
if (turnServers.length === 0) {
  console.error('No TURN server configured in iceServers');
  process.exit(1);
}

console.log('Testing forced TURN relay with:', turnServers.map(s => s.urls).flat());

const a = new RTCPeerConnection({ iceServers: turnServers, iceTransportPolicy: 'relay' });
const b = new RTCPeerConnection({ iceServers: turnServers, iceTransportPolicy: 'relay' });

const srcA = new RTCAudioSource();
const srcB = new RTCAudioSource();
const trackA = srcA.createTrack();
const trackB = srcB.createTrack();
a.addTrack(trackA, new MediaStream([trackA]));
b.addTrack(trackB, new MediaStream([trackB]));

a.onicecandidate = e => { if (e.candidate) void b.addIceCandidate(e.candidate).catch(() => {}); };
b.onicecandidate = e => { if (e.candidate) void a.addIceCandidate(e.candidate).catch(() => {}); };

let sinkA, sinkB;
let energyA = 0, framesA = 0;
let energyB = 0, framesB = 0;

function rmsEnergy(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, samples.length));
}

a.ontrack = e => {
  sinkA = new RTCAudioSink(e.track);
  sinkA.ondata = data => { framesA++; energyA = Math.max(energyA, rmsEnergy(data.samples)); };
};
b.ontrack = e => {
  sinkB = new RTCAudioSink(e.track);
  sinkB.ondata = data => { framesB++; energyB = Math.max(energyB, rmsEnergy(data.samples)); };
};

let phaseA = 0, phaseB = 0;
const pump = setInterval(() => {
  const bufA = new Int16Array(160);
  const bufB = new Int16Array(160);
  for (let i = 0; i < 160; i++) {
    bufA[i] = Math.round(6000 * Math.sin(2 * Math.PI * 520 * (phaseA++ / 16000)));
    bufB[i] = Math.round(6000 * Math.sin(2 * Math.PI * 780 * (phaseB++ / 16000)));
  }
  try {
    srcA.onData({ samples: bufA, sampleRate: 16000, bitsPerSample: 16, channelCount: 1, numberOfFrames: 160 });
    srcB.onData({ samples: bufB, sampleRate: 16000, bitsPerSample: 16, channelCount: 1, numberOfFrames: 160 });
  } catch {}
}, 10);

try {
  const offer = await a.createOffer();
  await a.setLocalDescription({ type: offer.type, sdp: preferOpusDtx(offer.sdp) });
  await b.setRemoteDescription(a.localDescription);
  const answer = await b.createAnswer();
  await b.setLocalDescription({ type: answer.type, sdp: preferOpusDtx(answer.sdp) });
  await a.setRemoteDescription(b.localDescription);

  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (a.connectionState === 'connected' && b.connectionState === 'connected' && framesA > 20 && framesB > 20 && energyA > 300 && energyB > 300) {
      break;
    }
    await new Promise(r => setTimeout(r, 100));
  }

  if (a.connectionState !== 'connected' || b.connectionState !== 'connected') {
    throw new Error(`ICE/DTLS failed: A=${a.connectionState}/${a.iceConnectionState}, B=${b.connectionState}/${b.iceConnectionState}`);
  }
  if (energyA <= 300 || energyB <= 300) {
    throw new Error(`Audio energy too low: A=${energyA.toFixed(1)} (${framesA} frames), B=${energyB.toFixed(1)} (${framesB} frames)`);
  }

  const stats = await a.getStats();
  const pair = [...stats.values()].find(s => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
  const localType = pair ? stats.get(pair.localCandidateId)?.candidateType : 'unknown';
  const remoteType = pair ? stats.get(pair.remoteCandidateId)?.candidateType : 'unknown';
  console.log(`PASS: TURN relay duplex Opus verified (${localType} <-> ${remoteType}), frames A=${framesA} (rms=${energyA.toFixed(0)}), B=${framesB} (rms=${energyB.toFixed(0)})`);
} finally {
  clearInterval(pump);
  sinkA?.stop();
  sinkB?.stop();
  trackA.stop();
  trackB.stop();
  a.close();
  b.close();
  await new Promise(r => setTimeout(r, 50));
  process.exit(process.exitCode ?? 0);
}
