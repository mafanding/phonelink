/** Streaming low-pass decimation to 16 kHz mono; keeps filter/phase across sink callbacks. */
export class PcmResampler {
  constructor() {
    this.rate = 0;
    this.phase = 0;
    this.index = 0;
    this.history = new Float64Array(31);
    this.coefficients = [];
    this.pending = [];
  }

  push({ samples, sampleRate, channelCount, bitsPerSample = 16 }, consume) {
    if (
      bitsPerSample !== 16 ||
      ![8000, 16000, 24000, 32000, 44100, 48000].includes(sampleRate) ||
      ![1, 2].includes(channelCount)
    ) {
      throw new Error('不支持的 WebRTC PCM 格式');
    }
    if (this.rate !== sampleRate) {
      this.rate = sampleRate;
      this.phase = 0;
      this.history.fill(0);
      this.pending = [];
      const cutoff = Math.min(7000, sampleRate * 0.45) / sampleRate;
      this.coefficients = Array.from({ length: 31 }, (_, i) => {
        const x = i - 15;
        return (
          (x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x)) *
          (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / 30))
        );
      });
      const sum = this.coefficients.reduce((a, b) => a + b, 0);
      this.coefficients = this.coefficients.map(x => x / sum);
    }
    for (let i = 0; i < samples.length; i += channelCount) {
      const sample = channelCount === 1 ? samples[i] : (samples[i] + samples[i + 1]) / 2;
      this.history[this.index] = sample;
      this.index = (this.index + 1) % 31;
      this.phase += 16000;
      while (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        let value = 0;
        for (let j = 0; j < 31; j++) {
          value += this.history[(this.index + 30 - j) % 31] * this.coefficients[j];
        }
        this.pending.push(Math.max(-32768, Math.min(32767, Math.round(value))));
        if (this.pending.length === 320) {
          const pcm = Buffer.alloc(640);
          this.pending.forEach((v, n) => pcm.writeInt16LE(v, n * 2));
          this.pending = [];
          consume(pcm);
        }
      }
    }
  }
}
