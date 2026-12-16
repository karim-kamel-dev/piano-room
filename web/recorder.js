// Captures the finished mix (post-limiter) as it plays, so a saved WAV is exactly what the
// player heard. Chunks are handed to the page as they fill, which keeps the worklet's memory flat.
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.left = null;
    this.right = null;
    this.i = 0;
    this.size = 4096;
    this.port.onmessage = e => {
      if (e.data === 'start') {
        this.on = true;
        this.i = 0;
      } else if (e.data === 'stop') {
        this.on = false;
        this.flush();
        this.port.postMessage('stopped');
      }
    };
  }
  flush() {
    if (!this.i || !this.left) return;
    const l = this.left.slice(0, this.i);
    const r = this.right.slice(0, this.i);
    this.port.postMessage({ l, r }, [l.buffer, r.buffer]);
    this.left = null;
    this.right = null;
    this.i = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (this.on && input && input.length) {
      const l = input[0];
      const r = input[1] || input[0];
      if (!this.left) {
        this.left = new Float32Array(this.size);
        this.right = new Float32Array(this.size);
      }
      for (let k = 0; k < l.length; k++) {
        this.left[this.i] = l[k];
        this.right[this.i] = r[k];
        if (++this.i === this.size) this.flush(), (this.left = new Float32Array(this.size)), (this.right = new Float32Array(this.size));
      }
    }
    return true;
  }
}
registerProcessor('piano-recorder', Recorder);
