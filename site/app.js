import { DRIVERS, POWERS, RECTS, HEAT, plateMa } from './tubes.js';
import { createScene } from './scene.js';
import { MAKE } from './demo.js';
import { TRACKS } from './tracks.js';

const $ = (s) => document.querySelector(s), SETS = { drv: DRIVERS, pow: POWERS, rect: RECTS }, NAMES = { drv: 'Driver tube', pow: 'Power tube', rect: 'Rectifier' };
const S = { drv: 0, pow: 0, rect: 1, load: 0, auto: true, watts: 3, volume: 0.75, bypass: false, power: false, rate: 0, view: 'wave' };
try { const o = JSON.parse(localStorage.getItem('tubeamp') || '{}'); for (const k in S) if (typeof o[k] === typeof S[k]) S[k] = o[k]; S.bypass = S.power = false; for (const k in SETS) if (!SETS[k][S[k]]) S[k] = 0; } catch { /* nothing saved */ }
const say = (t) => { $('#msg').textContent = t; clearTimeout(say.t); if (t) say.t = setTimeout(() => say(''), 7000); };

// ---- 3D ----
let scene = null;
try {
  scene = createScene($('#gl'), { click: () => power(!S.power), tap: (s, side, k) => { tap(s, side, k); if (s !== 'chassis' && s !== slot) openPicker(s); }, // a tap also shows that tube's list; tapping the same kind again only taps
    knob: (n, x) => set(n === 'watts' ? { watts: fromW(x) } : { volume: x }) });
} catch (e) { console.error(e); say('The 3D view could not start. Sound and controls still work.'); }

// ---- audio ----
const audio = new Audio(); audio.loop = true; audio.preload = 'auto';
let ctx, node, src, trim, trimDb = 0, last = null, trace = null, scope = null, starting = null;
const wasm = fetch('amp.wasm').then((r) => { if (!r.ok) throw Error('amp.wasm'); return r.arrayBuffer(); }).then((b) => WebAssembly.compile(b)); wasm.catch(() => {});
const state = () => ({ drv: S.drv, pow: S.pow, rect: S.rect, load: S.load, auto: S.auto, watts: S.watts, volume: S.volume ** 2, bypass: S.bypass, power: S.power });
let warm = false; // the first engine starts from cold
async function makeNode() {
  const n = new AudioWorkletNode(ctx, 'tube-amp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { module: await wasm, minFs: S.rate ? 176000 : 88000, state: state(), cold: !warm || !S.power } }); warm = true;
  n.onprocessorerror = () => say('The audio engine stopped. Please reload the page.');
  n.port.onmessage = (e) => { if (n === node) { last = e.data; trace = e.data.trace; scope = e.data.scope; } };
  if (node) { trim.disconnect(); node.disconnect(); } node = n; trim.connect(n).connect(ctx.destination);
}
const start = () => starting ||= (async () => {
  ctx = new AudioContext({ latencyHint: 'playback' }); await ctx.audioWorklet.addModule('worklet.js');
  src = ctx.createMediaElementSource(audio); trim = ctx.createGain(); trim.gain.value = 10 ** (trimDb / 20); src.connect(trim); await makeNode();
})().catch((e) => { starting = null; throw e; });
/** Mains switch. The amplifier opens cold; play, or the first tap, switches it on */
let woken = false, offAt = 0;
async function power(on) {
  clearTimeout(offAt); if (on) woken = true; $('#wake').hidden = woken; set({ power: on, bypass: false });
  if (!on) { offAt = setTimeout(() => audio.pause(), 2500); return; } // the sound has died away by then
  try { const p = start(); ctx?.resume(); await p; await ctx.resume(); } catch (e) { console.error(e); say('Sound could not start. Try another browser.'); }
}
/** Bypass switches the amp off and passes the source straight through; Tubes switches it back on */
function bypass(on) { if (on === S.bypass && (on || S.power)) return; if (!on) return power(true); clearTimeout(offAt); woken = $('#wake').hidden = true; set({ bypass: true, power: false }); }
/** Tap a tube or the chassis: the solver shakes the electrodes, and the sound is whatever the circuit makes of it */
const TAP = { drv: 0, pow: 1, rect: 2, chassis: 3 };
async function tap(s, side, strength) {
  if (S.bypass) return say('Bypass switches the amp off. Press Tubes to hear the tap.');
  if (!S.power) { if (woken) return say('The amp is off. Switch it on to hear the tap.'); say('Warming up. Tap again in a moment.'); return power(true); }
  try { const p = start(); ctx?.resume(); await p; await ctx.resume(); node.port.postMessage({ tap: [TAP[s], side, strength] }); }
  catch (e) { console.error(e); say('Sound could not start. Try another browser.'); }
}
const tapFrom = (s) => { const side = tapFrom.n = 1 - (tapFrom.n || 0), k = s === 'rect' ? 0 : side; scene?.tapped(s, k, 1); tap(s, k, 1); };
// Loading: recordings are fetched whole, test sounds are generated on the spot
const urls = new Map(); const DEFAULT = 'chopin'; let cur = DEFAULT, job = 0;
const setTrim = (db) => { trimDb = db; if (trim) trim.gain.value = 10 ** (db / 20); };
async function loadTrack(t) {
  if (!urls.has(t.id)) {
    let b; if (t.make) { await new Promise((r) => setTimeout(r, 30)); b = MAKE[t.make](); }
    else { const r = await fetch(`music/${t.file}`); if (!r.ok) throw Error(t.file); b = new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }); }
    urls.set(t.id, URL.createObjectURL(b));
  }
  return urls.get(t.id);
}
let ownUrl = null; const dropOwn = () => { if (ownUrl) URL.revokeObjectURL(ownUrl); ownUrl = null; };
async function choose(id) {
  const t = TRACKS.find((x) => x.id === id), me = ++job; start().catch(() => {}); ctx?.resume();
  if (!S.power && !S.bypass) power(true); cur = id; $('#track').textContent = `${t.title} (loading)`; drawTracks(); audio.pause();
  try {
    const u = await loadTrack(t); if (me !== job) return; dropOwn(); audio.src = u; setTrim(t.gain); $('#track').textContent = t.title; ready = Promise.resolve();
    await start(); await ctx.resume(); await audio.play();
  } catch (e) { if (me !== job) return; console.error(e); $('#track').textContent = t.title; say(e.name === 'NotAllowedError' ? 'Ready. Press play.' : 'This track could not be loaded. Check your connection and pick it again.'); }
}
/** Load the opening track; fall back to the generated trio if the recording cannot be fetched */
async function preload(id) {
  const t = TRACKS.find((x) => x.id === id), me = job;
  try { const u = await loadTrack(t); if (me !== job) return; audio.src = u; setTrim(t.gain); cur = id; $('#track').textContent = t.title; }
  catch (e) { if (id === 'trio') throw e; console.error(e); if (me === job) await preload('trio'); }
}
let ready = preload(DEFAULT);
async function toggle() {
  if (!S.power && !S.bypass) power(true).catch(() => {});
  try { await ready; const p = audio.paused; if (p) { const s = start(); ctx?.resume(); await s; await ctx.resume(); await audio.play(); } else audio.pause(); }
  catch (e) { console.error(e); say(e.name === 'NotAllowedError' ? 'Ready. Press play.' : 'Playback could not start. Try another browser or another file format.'); }
}
function openFile(f) {
  if (!f) return; if (f.type && !f.type.startsWith('audio/') && !f.type.startsWith('video/')) return say('Please choose an audio file.');
  job++; cur = null; drawTracks(); dropOwn(); setTrim(0); ready = Promise.resolve();
  audio.src = ownUrl = URL.createObjectURL(f); $('#track').textContent = f.name.replace(/\.[^.]+$/, ''); if (!audio.paused) audio.pause(); toggle();
}
const ICON = { play: 'M7 4.5v15l13-7.5z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z' };
for (const ev of ['play', 'pause']) audio.addEventListener(ev, () => { $('#play path').setAttribute('d', audio.paused ? ICON.play : ICON.pause); $('#play').setAttribute('aria-label', audio.paused ? 'Play' : 'Pause'); });
audio.addEventListener('error', () => { if (audio.src) say('This file could not be played. It may be an unsupported format or copy-protected.'); });
const mmss = (t) => isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';
let seeking = false; const seek = $('#seek');
audio.addEventListener('timeupdate', () => { $('#time').textContent = `${mmss(audio.currentTime)} / ${mmss(audio.duration)}`; if (!seeking && audio.duration) { seek.value = audio.currentTime / audio.duration * 1000; fillBar(seek); } });
seek.oninput = () => { seeking = true; fillBar(seek); }; seek.onchange = () => { seeking = false; if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; };

// ---- state and controls ----
const fillBar = (e) => e.style.setProperty('--p', `${(e.value - e.min) / (e.max - e.min) * 100}%`);
const LO = 0.25, HI = 15, toW = (w) => Math.log(w / LO) / Math.log(HI / LO), fromW = (x) => LO * (HI / LO) ** x;
function set(o) {
  const rate = S.rate; Object.assign(S, o); try { localStorage.setItem('tubeamp', JSON.stringify(S)); } catch { /* storage unavailable */ }
  if (node) { if (rate !== S.rate) makeNode().catch(console.error); else node.port.postMessage(state()); } sync();
}
function side() { const open = !$('#picker').hidden || !$('#controls').hidden || !$('#tracks').hidden; const w = innerWidth; scene?.setSide(w < 760 ? 0 : (w < 1180 ? -Math.min(120, w * .1) : 0) + (open && w > 1000 ? 90 : 0)); }
addEventListener('resize', side);
function sync() {
  for (const k in SETS) { const t = SETS[k][S[k]]; $(`#chain [data-slot=${k}] b`).textContent = t.name; scene?.setTube(k, t.shape, t.id, HEAT(t)); }
  $('#watts').value = toW(S.watts) * 100; $('#wOut').textContent = `${S.watts.toFixed(S.watts < 10 ? 1 : 0)} W`; $('#volume').value = S.volume * 100; $('#vOut').textContent = Math.round(S.volume * 100); fillBar($('#watts')); fillBar($('#volume'));
  scene?.setKnob('watts', toW(S.watts)); scene?.setKnob('volume', S.volume); scene?.setPower(S.power);
  const press = (id, v) => document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === v)); press('auto', +S.auto); press('power', +S.power); press('load', S.load); press('rate', S.rate);
  document.querySelectorAll('#ab button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.b === +S.bypass));
  document.querySelectorAll('#view button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.view)); $('#stats').classList.toggle('idle', S.bypass); drawKey();
  $('#autoNote').textContent = S.auto ? 'Voltage, resistors, transformer and input are set to suit each tube. Best for comparing tubes.' : 'Only the tubes change, in a circuit built for ECC83, 300B and 274B. Heater voltage differences are ignored.';
  if (!$('#picker').hidden) drawPicker(); base = null;
}
function showTracks(on) { $('#tracks').hidden = !on; $('#open').setAttribute('aria-expanded', on); if (on) { closePicker(); $('#controls').hidden = true; $('#ctlBtn').setAttribute('aria-expanded', false); drawTracks(); } side(); }
function drawTracks() {
  if ($('#tracks').hidden) return; const box = $('#tlist'), focus = box.contains(document.activeElement), out = [];
  for (const t of TRACKS) {
    if (t.group) { out.push(el('h3', '', t.group)); continue; } const b = el('button'), on = t.id === cur; b.setAttribute('aria-pressed', on); b.append(document.createTextNode(t.title), el('span', '', t.by)); b.onclick = () => choose(t.id); out.push(b);
    if (on) { const d = el('div', 'info'); d.append(el('p', '', t.tip)); if (t.credit) { const p = el('p', 'cr', `${t.credit}. `), link = (text, url) => { const l = el('a', '', text); l.href = url; l.target = '_blank'; l.rel = 'noopener'; return l; }; p.append(link('Source', t.source), ' · ', link(t.licence, t.url)); d.append(p); } out.push(d); }
  }
  box.replaceChildren(...out); if (focus) box.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
}
let slot = null; const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
function openPicker(s) { if (slot === s && !$('#picker').hidden) return closePicker(); slot = s; showTracks(false); slot = s; $('#picker').hidden = false; $('#controls').hidden = true; $('#ctlBtn').setAttribute('aria-expanded', false); $('#picker').scrollTop = 0; drawPicker(); side(); }
function closePicker() { $('#picker').hidden = true; slot = null; mark(); side(); }
const mark = () => document.querySelectorAll('#chain button').forEach((b) => b.classList.toggle('on', b.dataset.slot === slot));
function drawPicker() {
  mark(); $('#picker h2').textContent = NAMES[slot]; const L = $('#list'), focus = L.contains(document.activeElement); L.replaceChildren(...SETS[slot].map((t, i) => { const b = el('button'); b.setAttribute('aria-pressed', i === S[slot]); b.append(el('b', '', t.name), el('span', '', t.sub)); if (t.rare) b.append(el('em', '', 'Rare')); b.onclick = () => set({ [slot]: i }); return b; })); if (focus) L.children[S[slot]].focus();
  const t = SETS[slot][S[slot]], dl = (r) => { const d = el('dl'); r.forEach(([a, b]) => d.append(el('dt', '', a), el('dd', 'mono', b))); return d; };
  $('#card').replaceChildren(el('p', '', `${t.kind}. ${t.note}`), dl(t.facts), el('p', `tag ${t.basis}`, t.basis === 'ok' ? 'Based on official data' : 'Includes estimates'), ...(t.check ? [el('h3', '', t.check[0]), dl(t.check[1])] : []), el('p', 'src', t.src));
}
$('#play').onclick = toggle; $('#open').onclick = $('#track').onclick = () => showTracks($('#tracks').hidden); $('#own').onclick = () => $('#file').click(); $('#tracks .x').onclick = () => showTracks(false); $('#file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = ''; };
$('#watts').oninput = (e) => set({ watts: fromW(e.target.value / 100) }); $('#volume').oninput = (e) => set({ volume: e.target.value / 100 });
$('#power').onclick = (e) => { if (e.target.dataset.v && !!+e.target.dataset.v !== S.power) power(!S.power); }; $('#wake').onclick = () => power(true);
for (const [id, f] of [['auto', (v) => ({ auto: !!v })], ['load', (v) => ({ load: v })], ['rate', (v) => ({ rate: v })]]) $('#' + id).onclick = (e) => { if (e.target.dataset.v) set(f(+e.target.dataset.v)); };
$('#view').onclick = (e) => { if (e.target.dataset.v) set({ view: e.target.dataset.v }); };
$('#ab').onclick = (e) => { if (e.target.dataset.b) bypass(e.target.dataset.b === '1'); };
document.querySelectorAll('#chain button').forEach((b) => b.onclick = () => openPicker(b.dataset.slot)); $('#picker .x').onclick = closePicker; $('#tapBtn').onclick = () => tapFrom(slot);
$('#ctlBtn').onclick = () => { const c = $('#controls'); c.hidden = !c.hidden; $('#ctlBtn').setAttribute('aria-expanded', !c.hidden); if (!c.hidden) { showTracks(false); closePicker(); } side(); };
$('#reset').onclick = () => scene?.reset(); $('#more').onclick = () => $('#about').showModal(); $('#about .x').onclick = () => $('#about').close(); $('#about').onclick = (e) => { if (e.target === $('#about')) $('#about').close(); };
addEventListener('keydown', (e) => { if (e.target.closest?.('button,input,dialog') && e.code === 'Space') return; if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.key === 't' && !e.metaKey && !e.ctrlKey) tapFrom(slot || 'drv'); else if (e.key === 'p' && !e.metaKey && !e.ctrlKey) power(!S.power); else if (e.key === 'b' && !e.metaKey && !e.ctrlKey) bypass(!S.bypass); else if (e.key === 'Escape') { closePicker(); showTracks(false); $('#controls').hidden = true; side(); } });
let dn = 0; addEventListener('dragenter', (e) => { e.preventDefault(); dn++; document.body.classList.add('dragging'); }); addEventListener('dragover', (e) => e.preventDefault()); addEventListener('dragleave', () => { if (--dn <= 0) { dn = 0; document.body.classList.remove('dragging'); } }); addEventListener('drop', (e) => { e.preventDefault(); dn = 0; document.body.classList.remove('dragging'); openFile(e.dataTransfer.files[0]); });

// ---- measurement panel: waveforms, plate curves, operating point ----
const cv = $('#curve'), g = cv.getContext('2d'); let base = null;
const ROWS = ['B+', 'Plate', 'Current', 'Dissipation', 'Avg output', 'Peak output', 'Grid', 'Gain', 'Max input', 'DSP load'], dd = ROWS.map((n) => { const d = el('div'), v = el('dd', '', '–'); d.append(el('dt', '', n), v); $('#rows').append(d); return v; });
function drawKey() {
  const k = $('#key'); if (S.view !== 'wave') { k.textContent = S.bypass ? 'Bypassed. The amplifier is off.' : ''; return; }
  k.replaceChildren(...[['#b9b5ae', 'Source'], ['#ffb05a', S.bypass ? 'Bypass' : 'Tubes'], ['#e07b6a', 'Difference ×3']].map(([c, t]) => { const s = el('span'), i = el('i'); i.style.setProperty('--c', c); s.append(i, t); return s; }));
}
let amp0 = 0.05;
/** Overlay the source and what is heard, aligned in time */
function drawWave() {
  const w = cv.clientWidth, h = cv.clientHeight, q = Math.min(devicePixelRatio, 2); if (!w) return;
  if (cv.width !== Math.round(w * q) || cv.height !== Math.round(h * q)) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); base = null; }
  g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, h); const m = h * .36, d = h * .84;
  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1; g.beginPath(); for (const y of [m, d]) { g.moveTo(0, y); g.lineTo(w, y); } g.stroke(); if (!scope || !last.tel[14]) return;
  const N = scope.length / 2, n0 = last.tel[24], at = (i, c) => scope[(n0 + i) % N * 2 + c], span = Math.round(.01 * (ctx?.sampleRate || 48000)); let t = 0;
  for (let i = 1; i < N - span; i++) if (at(i - 1, 0) <= 0 && at(i, 0) > 0) { t = i; break; }
  let pk = .004; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(at(i, 0)), Math.abs(at(i, 1))); amp0 = pk > amp0 ? pk : amp0 + (pk - amp0) * .12;
  const line = (f, y, s, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let i = 0; i <= span; i++) g.lineTo(i / span * w, y - Math.max(-1, Math.min(1, f(t + i) / amp0)) * s); g.stroke(); };
  line((i) => at(i, 0), m, h * .33, 'rgba(200,196,188,.75)', 2.6); line((i) => at(i, 1), m, h * .33, '#ffb05a', 1.2); line((i) => 3 * (at(i, 1) - at(i, 0)), d, h * .14, '#e07b6a', 1.2);
}
function drawCurve() {
  const w = cv.clientWidth, h = cv.clientHeight, q = Math.min(devicePixelRatio, 2), t = POWERS[S.pow]; if (!w) return;
  const x0 = 28, y0 = h - 18, X = (v) => x0 + v / t.vmax * (w - x0 - 4), Y = (i) => y0 - i / t.imax * (y0 - 6);
  if (!base || base.width !== Math.round(w * q) || cv.width !== base.width || cv.height !== base.height) {
    base = document.createElement('canvas'); base.width = cv.width = Math.round(w * q); base.height = cv.height = Math.round(h * q); const c = base.getContext('2d'); c.scale(q, q);
    c.strokeStyle = 'rgba(255,255,255,.09)'; c.lineWidth = 1; c.fillStyle = '#a19c95'; c.font = '11px ui-monospace,Menlo,monospace'; c.beginPath();
    for (let v = 0; v < t.vmax; v += 200) { c.moveTo(X(v), 6); c.lineTo(X(v), y0); c.textAlign = v ? 'center' : 'left'; c.fillText(v + 200 >= t.vmax ? `${v} V` : v, X(v), h - 4); } c.textAlign = 'right';
    for (let i = 50; i <= t.imax; i += 50) { c.moveTo(x0, Y(i)); c.lineTo(w - 4, Y(i)); c.fillText(i, x0 - 5, Y(i) + 4); } c.stroke(); c.textAlign = 'left'; c.fillText('mA', x0 + 5, 14);
    c.save(); c.beginPath(); c.rect(x0, 4, w - x0 - 4, y0 - 4); c.clip(); c.strokeStyle = 'rgba(233,230,224,.4)';
    for (let k = 0; k < 14; k++) { c.beginPath(); for (let v = 0; v <= t.vmax; v += 6) c.lineTo(X(v), Y(plateMa(t.k, -k * t.vg, v))); c.stroke(); }
    c.setLineDash([3, 4]); c.strokeStyle = 'rgba(255,176,90,.45)'; c.beginPath(); for (let v = 40; v <= t.vmax; v += 6) c.lineTo(X(v), Y(t.pmax / v * 1000)); c.stroke(); c.restore();
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(base, 0, 0); g.scale(q, q); g.globalAlpha = 1;
  if (S.bypass) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.globalAlpha = .35; }
  if (trace && last.tel[14]) { g.save(); g.beginPath(); g.rect(x0, 4, w - x0 - 4, y0 - 2); g.clip(); g.fillStyle = 'rgba(255,176,90,.34)'; for (let i = 0; i < 1536; i += 3) g.fillRect(X(trace[i + 1]) - .7, Y(trace[i + 2]) - .7, 1.4, 1.4); const T = last.tel; g.fillStyle = '#ffc887'; g.beginPath(); g.arc(X(T[0]), Y(T[1]), 3.4, 0, 7); g.fill(); g.restore(); }
}
let sm = null, slow = 0, tick = 0, peak = 0;
function ui() {
  requestAnimationFrame(ui); if (++tick % 2) return; if (S.view === 'wave') drawWave(); else drawCurve(); if (!last) return; const t = last.tel; if (!t[14]) return;
  peak = Math.max(t[6], peak * .985); sm = sm && sm.length ? sm.map((v, i) => v + .15 * (t[i] - v)) : Array.from(t); if (tick % 12) return;
  let vg = 0; for (let i = 0; i < 1536; i += 3) vg += trace[i] / 512; const P = POWERS[S.pow], f = [`${sm[4].toFixed(0)} V`, `${sm[0].toFixed(0)} V`, `${sm[1].toFixed(0)} mA`, `${sm[2].toFixed(1)} W`, `${sm[3].toFixed(2)} W`, `${(peak * peak / 8).toFixed(1)} W`, `${vg.toFixed(0)} V`, `× ${sm[7].toFixed(1)}`, `${sm[8].toFixed(2)} V`, `${(last.load * 100).toFixed(0)} %`]; f.forEach((v, i) => { dd[i].textContent = v.replace(/^-(0(\.0+)? )/, '$1'); });
  const over = sm[2] / P.pmax; scene?.setHeat(Math.max(0, Math.min(1, (over - 1.06) * 3))); slow = last.load > .85 ? slow + 1 : 0;
  $('#warn').textContent = over > 1.06 ? `Plate dissipation exceeds the ${P.pmax} W rating` : slow > 10 ? 'The engine cannot keep up. Switch back to Standard 96 kHz.' : '';
}
sync(); side(); ui();
