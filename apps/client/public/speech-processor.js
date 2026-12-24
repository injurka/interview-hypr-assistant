// Mono, 16 kHz. Keep 300 ms before speech and cap each request at 30 s.
class SpeechProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Int16Array(30 * sampleRate)
    this.reset()
    this.port.onmessage = ({ data }) => {
      if (data === 'commit') this.flush()
      else this.reset()
    }
  }

  reset() {
    this.length = this.voiced = this.quiet = 0
  }

  flush() {
    if (this.voiced >= sampleRate * 0.2) {
      const phrase = this.samples.slice(0, this.length)
      this.port.postMessage(phrase.buffer, [phrase.buffer])
    }
    this.reset()
  }

  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true
    if (this.length + input.length > this.samples.length) this.flush()
    let power = 0
    for (const value of input) {
      power += value * value
      this.samples[this.length++] = Math.max(-32768, Math.min(32767, value * 32768))
    }
    if (power / input.length > 0.008 ** 2) {
      this.voiced += input.length
      this.quiet = 0
    }
    else if (this.voiced) {
      this.quiet += input.length
      if (this.quiet >= sampleRate * 1.5) this.flush()
    }
    else if (this.length > sampleRate * 0.6) {
      this.samples.copyWithin(0, this.length - 4800, this.length)
      this.length = 4800
    }
    return true
  }
}
registerProcessor('speech', SpeechProcessor)
