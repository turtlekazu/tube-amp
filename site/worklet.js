// Audio thread: runs the WASM solver block by block and sends measurements to the page
class Amp extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const { module, minFs, state, cold } = o.processorOptions;
    this.x = new WebAssembly.Instance(module, {}).exports;
    this.x.init(sampleRate, minFs);
    this.busy = 0; this.frames = 0; this.n = 0; this.load = 0;
    this.port.onmessage = (e) => e.data.tap ? this.x.tap(...e.data.tap) : this.set(e.data);
    if (cold) this.x.set_power(0);
    this.set(state);
  }
  set(s) {
    const x = this.x;
    x.set_config(s.drv, s.pow, s.rect, s.load, s.auto ? 1 : 0);
    x.set_params(s.watts, s.volume, s.bypass ? 1 : 0);
    x.set_power(s.power ? 1 : 0);
  }
  process(inputs, outputs) {
    const x = this.x, out = outputs[0], n = out[0].length, t0 = Date.now(), m = x.memory;
    for (let c = 0; c < 2; c++) {
      const d = new Float32Array(m.buffer, x.in_ptr(c), n), s = inputs[0][c] || inputs[0][0];
      if (s) d.set(s); else d.fill(0);
    }
    x.process(n);
    for (let c = 0; c < out.length; c++) out[c].set(new Float32Array(m.buffer, x.out_ptr(c), n));
    this.busy += Date.now() - t0; this.frames += n; this.n += n;
    if (this.frames > sampleRate) { this.load = this.busy / 1000 / (this.frames / sampleRate); this.busy = this.frames = 0; }
    if (this.n >= sampleRate / 30) {
      this.n = 0;
      this.port.postMessage({ tel: new Float32Array(m.buffer, x.telemetry(), 30).slice(), trace: new Float32Array(m.buffer, x.trace_ptr(), 1536).slice(), scope: new Float32Array(m.buffer, x.scope_ptr(), 3072).slice(), load: this.load });
    }
    return true;
  }
}
registerProcessor('tube-amp', Amp);
