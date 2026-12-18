export const CALL_PHASES = [
  'unknown',
  'idle',
  'dialing',
  'alerting',
  'active',
  'holding',
  'incoming',
  'waiting',
  'disconnecting',
  'disconnected',
];

export const callAnswered = call => call?.precise === true && call.foreground === 'active';
export const callPresent = call => call?.state !== 'idle' && call?.state !== 'unknown';

export function validateCall(call) {
  const allowed = [
    'state',
    'number',
    'at',
    'subscriptionId',
    'phase',
    'precise',
    'foreground',
    'background',
    'ringing',
    'disconnectCause',
    'preciseDisconnectCause',
    'imsDisconnectCause',
  ];
  if (
    !call ||
    typeof call !== 'object' ||
    Object.keys(call).some(k => !allowed.includes(k)) ||
    !['idle', 'ringing', 'offhook'].includes(call.state) ||
    typeof call.number !== 'string' ||
    call.number.length > 128 ||
    !Number.isSafeInteger(call.at)
  ) {
    throw new Error('无效通话信令');
  }
  for (const key of ['phase', 'foreground', 'background', 'ringing']) {
    if (call[key] !== undefined && !CALL_PHASES.includes(call[key])) {
      throw new Error('无效精确通话状态');
    }
  }
  if (call.precise !== undefined && typeof call.precise !== 'boolean') {
    throw new Error('无效精确信令能力');
  }
  for (const key of ['disconnectCause', 'preciseDisconnectCause']) {
    if (call[key] != null && (!Number.isInteger(call[key]) || call[key] < 0 || call[key] > 2147483647)) {
      throw new Error('无效挂断原因');
    }
  }
  if (call.imsDisconnectCause != null) {
    const value = call.imsDisconnectCause;
    if (
      typeof value !== 'object' ||
      Object.keys(value).some(k => !['code', 'extraCode', 'message'].includes(k)) ||
      !Number.isInteger(value.code) ||
      !Number.isInteger(value.extraCode) ||
      (value.message != null && (typeof value.message !== 'string' || value.message.length > 4096))
    ) {
      throw new Error('无效 IMS 挂断原因');
    }
  }
  if (call.subscriptionId != null && (!Number.isInteger(call.subscriptionId) || call.subscriptionId < 1 || call.subscriptionId > 2147483647)) {
    throw new Error('无效通话订阅 ID');
  }
  return {
    subscriptionId: null,
    phase: 'unknown',
    precise: false,
    foreground: 'unknown',
    background: 'unknown',
    ringing: 'unknown',
    disconnectCause: null,
    preciseDisconnectCause: null,
    ...call,
  };
}

/** Six-second onset buffer. Read at up to 1.10x to catch up without skipping speech. */
export class PcmPlayout {
  values = [];
  offset = 0;

  get bufferedMs() {
    return (this.values.length - this.offset) / 16;
  }

  clear() {
    this.values = [];
    this.offset = 0;
  }

  push(pcm) {
    const incoming = pcm.length / 2;
    const maxSamples = 96000;
    const overflow = this.values.length - this.offset + incoming - maxSamples;
    if (overflow > 0) {
      // Sliding 6-second window: drop oldest pre-ready frames instead of aborting call setup.
      this.offset += overflow;
      if (this.offset >= 16000) {
        this.values = this.values.slice(this.offset);
        this.offset = 0;
      }
    }
    for (let i = 0; i < pcm.length; i += 2) {
      this.values.push(pcm.readInt16LE(i));
    }
  }

  read() {
    const available = this.values.length - this.offset;
    if (available < 160) return new Int16Array(160);
    const count = available > 1600 ? 176 : 160;
    const output = new Int16Array(160);
    for (let i = 0; i < 160; i++) {
      const position = (i * count) / 160;
      const index = Math.floor(position);
      const fraction = position - index;
      output[i] = Math.round(
        this.values[this.offset + index] * (1 - fraction) +
          this.values[this.offset + Math.min(index + 1, count - 1)] * fraction
      );
    }
    this.offset += count;
    if (this.offset >= 16000) {
      this.values = this.values.slice(this.offset);
      this.offset = 0;
    }
    return output;
  }
}
