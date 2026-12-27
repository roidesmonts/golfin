class Impact extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ring = new Float32Array(sampleRate)
    this.pre = Math.round(.3*sampleRate)
    this.pos = 0
    this.end = Infinity
    this.level = 0
  }
  process(inputs) {
    const input = inputs[0][0]
    if (!input) return true
    for (const x of input) {
      this.ring[this.pos % sampleRate] = x
      this.level = Math.max(this.level, Math.abs(x))
      if (this.pos >= sampleRate && this.end === Infinity && Math.abs(x) >= .10) {
        this.end = this.pos + sampleRate - this.pre
        this.port.postMessage('hit')
      }
      this.pos++
      if (this.pos === this.end) {
        const start = this.pos % sampleRate
        const data = new Float32Array(sampleRate)
        data.set(this.ring.subarray(start))
        data.set(this.ring.subarray(0,start), sampleRate-start)
        this.port.postMessage(data,[data.buffer])
        return false
      }
    }
    if (this.pos % 2048 < input.length) {
      this.port.postMessage({peak:this.level, ready:this.pos>=sampleRate})
      this.level = 0
    }
    return true
  }
}
registerProcessor('impact', Impact)
