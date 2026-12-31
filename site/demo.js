// Generates the demo tunes and test signals; returns WAV blobs
export const MAKE = { trio, rhythm, sine, imd, pink };

/** Short trio (plucked-string physical model + brushes) */
function trio(fs = 44100) {
  const beat = 60 / 84, bars = 8, N = Math.ceil(fs * (bars * 4 * beat + 3)), L = new Float32Array(N), R = new Float32Array(N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const pluck = (t, m, dur, amp, pan, bright, decay) => {
    const f = hz(m), P = fs / f - 0.5, D = Math.floor(P), fr = P - D, buf = new Float32Array(D + 2), i0 = Math.round(t * fs), n = Math.min(N - i0, Math.round(dur * fs));
    let lp = 0; for (let i = 0; i < buf.length; i++) { lp += bright * (rnd() - lp); buf[i] = lp; }
    let mean = 0; for (const v of buf) mean += v / buf.length; for (let i = 0; i < buf.length; i++) buf[i] -= mean;
    const g = 0.001 ** (1 / (f * decay)); let p = 0, y1 = 0; const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4), M = buf.length;
    for (let i = 0; i < n; i++) {
      const a = buf[p], b = buf[(p + 1) % M], v = a * (1 - fr) + b * fr, y = g * (0.5 * v + 0.5 * y1); y1 = v; buf[p] = y; p = (p + 1) % M;
      const e = Math.min(1, i / 40, (n - i) / (0.06 * fs)) * amp * v; L[i0 + i] += e * gl; R[i0 + i] += e * gr;
    }
  };
  const brush = (t, amp, len, hp, pan) => { let q = 0; const i0 = Math.round(t * fs), n = Math.round(len * fs); for (let i = 0; i < n && i0 + i < N; i++) { const w = rnd(); q += hp * (w - q); const x = i / n, e = amp * Math.min(1, x * 12) * (1 - x) ** 2 * (w - q); L[i0 + i] += e * (1 - pan); R[i0 + i] += e * (1 + pan); } };
  const chords = [[50, [60, 65, 69, 76]], [55, [59, 65, 69, 76]], [48, [59, 64, 67, 74]], [45, [58, 64, 67, 73]], [50, [60, 65, 69, 77]], [55, [59, 65, 68, 76]], [48, [59, 64, 67, 71]], [48, [57, 62, 64, 67]]];
  const tune = [[.5, 74, .5], [1, 77, .5], [1.5, 76, 1.5], [3.5, 72, .5], [4, 71, 1], [5.5, 74, .5], [6, 79, 1.5], [8.5, 76, .5], [9, 74, .5], [9.5, 79, 2], [12.5, 73, .5], [13, 76, .5], [13.5, 82, 1], [15, 79, .5], [16.5, 77, 1], [18, 84, 1], [19.5, 81, .5], [20, 80, 1], [21.5, 77, .5], [22, 74, .5], [22.5, 71, 1], [24.5, 67, .5], [25, 71, .5], [25.5, 74, 1.5], [27.5, 76, .5], [28, 72, 3.5]];
  chords.forEach(([root, notes], b) => {
    const t = b * 4 * beat, w = [root - 12, root - 5, root, root - 3];
    w.forEach((m, k) => pluck(t + k * beat, m, beat * 1.05, 0.95, -0.08, 0.16, 2.6));
    for (const [off, a] of [[0, .2], [1.66, .15], [3, .17]]) notes.forEach((m, k) => pluck(t + off * beat + k * 0.016, m, beat * 1.7, a, 0.4, 0.38, 2.2));
    for (let k = 0; k < 4; k++) { brush(t + k * beat, k % 2 ? 0.075 : 0.035, 0.24, 0.25, -0.35); brush(t + (k + .66) * beat, 0.02, 0.12, 0.5, -0.35); }
  });
  tune.forEach(([b, m, d]) => pluck(b * beat, m, d * beat + 0.3, 0.42, -0.25, 0.62, 3.2));
  return wav(L, R, fs);
}

/** Eight bars of drums, bass and organ */
function rhythm(fs = 44100) {
  const beat = 60 / 104, N = Math.round(fs * beat * 32), L = new Float32Array(N), R = new Float32Array(N), TAU = 2 * Math.PI;
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741824 - 1;
  const add = (b, len, pan, f) => { const o = Math.round(b * beat * fs), n = Math.round(len * fs); for (let i = 0; i < n; i++) { const v = f(i / fs, i) * Math.min(1, (n - i) / 300), k = (o + i) % N; L[k] += v * (1 - pan); R[k] += v * (1 + pan); } };
  const kick = (b, a = 1) => add(b, 0.38, 0, (t) => a * 0.95 * Math.sin(TAU * (48 * t + 5.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 9));
  const snare = (b, a = 1) => { let q = 0; add(b, 0.22, 0.08, (t) => { const w = rnd(); q += 0.35 * (w - q); return a * (0.4 * (w - q) * Math.exp(-t * 20) + 0.3 * Math.sin(TAU * 188 * t) * Math.exp(-t * 28)); }); };
  const hat = (b, a, d) => { let q = 0; add(b, d * 5, -0.3, (t) => { const w = rnd(); q += 0.75 * (w - q); return a * (w - q) * Math.exp(-t / d); }); };
  const bass = (b, m, len) => { const f = 440 * 2 ** ((m - 69) / 12); add(b, len * beat, 0, (t) => 0.42 * Math.min(1, t * 200) * Math.exp(-t * 2.4) * (Math.sin(TAU * f * t) + 0.45 * Math.sin(2 * TAU * f * t + 0.4) + 0.18 * Math.sin(3 * TAU * f * t))); };
  const organ = (b, ms, len, a) => ms.forEach((m) => { const f = 440 * 2 ** ((m - 69) / 12); add(b, len * beat, 0.3, (t) => a * Math.min(1, t * 120) * (Math.sin(TAU * f * t) + 0.6 * Math.sin(2 * TAU * f * t) + 0.35 * Math.sin(3 * TAU * f * t)) * Math.exp(-t * 1.5)); });
  const roots = [40, 40, 45, 45, 43, 43, 47, 47], chord = [[59, 62, 67, 71], [59, 62, 67, 71], [57, 60, 64, 67], [57, 60, 64, 67], [59, 62, 66, 71], [59, 62, 66, 71], [57, 63, 66, 69], [57, 63, 66, 69]];
  for (let m = 0; m < 8; m++) {
    const b = m * 4, r = roots[m]; for (const k of [0, 1.5, 2.5]) kick(b + k, k ? 0.8 : 1); snare(b + 1); snare(b + 3); if (m % 4 === 3) { snare(b + 3.5, 0.6); snare(b + 3.75, 0.7); }
    for (let k = 0; k < 8; k++) hat(b + k / 2, k % 2 ? 0.13 : 0.2, k === 7 ? 0.07 : 0.022);
    [[0, r, .9], [1, r + 12, .4], [1.5, r, .8], [2.5, r + 7, .45], [3, r + 10, .45], [3.5, r + 12, .45]].forEach((x) => bass(b + x[0], x[1], x[2])); organ(b + 0.5, chord[m], 0.35, 0.07); organ(b + 2, chord[m], 1.2, 0.06);
  }
  return wav(L, R, fs);
}
const signal = (f, level) => (fs = 48000) => { const N = fs * 10, L = new Float32Array(N); for (let i = 0; i < N; i++) L[i] = f(i / fs); return wav(L, L, fs, level); };
function sine() { return signal((t) => Math.sin(2 * Math.PI * 1000 * t), 0.5)(); }
function imd() { return signal((t) => 0.8 * Math.sin(2 * Math.PI * 60 * t) + 0.2 * Math.sin(2 * Math.PI * 7000 * t), 0.7)(); }
function pink() { let s = 5; const b = [0, 0, 0]; return signal(() => { const w = (s = (s * 16807) % 2147483647) / 1073741824 - 1; b[0] = 0.99765 * b[0] + w * 0.099046; b[1] = 0.963 * b[1] + w * 0.2965164; b[2] = 0.57 * b[2] + w * 1.0526913; return b[0] + b[1] + b[2] + w * 0.1848; }, 0.6)(); }

function wav(L, R, fs, level = 0.885) {
  const N = L.length; let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const v = new DataView(new ArrayBuffer(44 + N * 4)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + N * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, fs, true); v.setUint32(28, fs * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, N * 4, true);
  for (let i = 0; i < N; i++) { v.setInt16(44 + i * 4, L[i] / pk * 32767 * level, true); v.setInt16(46 + i * 4, R[i] / pk * 32767 * level, true); }
  return new Blob([v], { type: 'audio/wav' });
}
