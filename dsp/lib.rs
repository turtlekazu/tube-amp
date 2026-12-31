//! Real-time solver for a single-ended tube amplifier (stereo, shared power supply).
//! The linear part of the nodal (MNA) system is reduced ahead of time; only the four tube ports are solved per sample, with Newton's method.
#![allow(static_mut_refs)]
use std::f64::consts::PI;

const NP: usize = 4; // driver (grid, plate) + power tube (grid, plate)
const NS: usize = 14; // maximum number of states (C, L)
const NU: usize = 2; // inputs: supply voltage, signal
const NY: usize = 2; // outputs: speaker terminal voltage, supply current
const TRACE: usize = 512;
const TAPS: usize = 32;

/// Koren triode model. Pentodes use coefficients fitted to their triode-connected behaviour.
#[derive(Clone, Copy)]
struct Tube { mu: f64, ex: f64, kg: f64, kp: f64, kvb: f64 }
/// Recommended operating conditions (used by the matched circuit): B+, cathode resistor, primary impedance, Cgp
#[derive(Clone, Copy)]
struct Rec { b: f64, rk: f64, zp: f64, cgp: f64 }

const DRIVERS: [(Tube, f64, f64, f64); 3] = [
    // coefficients, plate resistor, cathode resistor, supply decoupling resistor
    (Tube { mu: 100.0, ex: 1.4, kg: 1060.0, kp: 600.0, kvb: 300.0 }, 100e3, 1500.0, 10e3), // ECC83
    (Tube { mu: 17.875, ex: 1.3, kg: 1821.386, kp: 111.556, kvb: 300.0 }, 33e3, 1000.0, 3300.0), // ECC82
    (Tube { mu: 49.5, ex: 1.3, kg: 129.162, kp: 96.029, kvb: 300.0 }, 33e3, 500.0, 3300.0), // 6DJ8
];
const POWERS: [(Tube, Rec); 5] = [
    (Tube { mu: 3.95, ex: 1.4, kg: 1550.0, kp: 65.0, kvb: 300.0 }, Rec { b: 432.0, rk: 1200.0, zp: 3500.0, cgp: 15e-12 }), // 300B
    (Tube { mu: 5.153, ex: 1.596, kg: 6590.848, kp: 97.601, kvb: 100.0 }, Rec { b: 516.0, rk: 1000.0, zp: 3000.0, cgp: 12e-12 }), // 252A
    (Tube { mu: 4.221, ex: 1.4, kg: 1463.179, kp: 43.022, kvb: 300.0 }, Rec { b: 301.0, rk: 750.0, zp: 2500.0, cgp: 16.5e-12 }), // 2A3
    (Tube { mu: 11.46, ex: 1.4, kg: 442.304, kp: 63.579, kvb: 300.0 }, Rec { b: 382.0, rk: 370.0, zp: 3000.0, cgp: 11e-12 }), // EL34 (T)
    (Tube { mu: 8.205, ex: 1.4, kg: 670.475, kp: 48.21, kvb: 300.0 }, Rec { b: 402.0, rk: 560.0, zp: 3500.0, cgp: 8e-12 }), // KT88 (T)
];
/// Rectifier perveance K: I = K V^1.5
const RECTS: [f64; 3] = [
    0.225 / 70.09, // GZ34  17V @225mA
    0.250 / 548.4, // 274B  estimate: 67V @250mA of the similar 5R4
    0.225 / 291.86, // 5U4G 44V @225mA
];
/// Mechanical resonances of the electrodes: (frequency [Hz], decay time constant [s], displacement for a full tap).
/// Displacement is relative to the grid-cathode spacing (cathode-plate in rectifiers).
/// The 300B frequencies sit in the published ranges (filament 150-200 Hz, grid 500-700 Hz). The rest, and every decay and size, are estimates.
type Modes = [(f64, f64, f64); 3];
const DRV_MODES: [Modes; 3] = [
    [(780.0, 0.16, 0.099), (2350.0, 0.10, 0.054), (4100.0, 0.06, 0.025)], // ECC83
    [(610.0, 0.14, 0.099), (1870.0, 0.09, 0.054), (3500.0, 0.06, 0.025)], // ECC82
    [(1450.0, 0.09, 0.072), (3200.0, 0.06, 0.04), (5400.0, 0.04, 0.018)], // 6DJ8 (stiff frame grid)
];
const POW_MODES: [Modes; 5] = [
    [(172.0, 0.55, 0.32), (610.0, 0.30, 0.26), (1480.0, 0.12, 0.036)], // 300B
    [(154.0, 0.65, 0.234), (540.0, 0.34, 0.126), (1310.0, 0.13, 0.036)], // 252A
    [(205.0, 0.45, 0.234), (690.0, 0.25, 0.126), (1620.0, 0.10, 0.036)], // 2A3
    [(430.0, 0.09, 0.18), (1240.0, 0.06, 0.09), (2600.0, 0.04, 0.027)], // EL34
    [(350.0, 0.10, 0.18), (1050.0, 0.07, 0.09), (2200.0, 0.04, 0.027)], // KT88
];
const RECT_MODES: [Modes; 3] = [
    [(520.0, 0.08, 0.144), (1400.0, 0.05, 0.072), (2700.0, 0.03, 0.018)], // GZ34
    [(180.0, 0.45, 0.234), (560.0, 0.20, 0.09), (1500.0, 0.10, 0.018)], // 274B
    [(195.0, 0.40, 0.234), (600.0, 0.18, 0.09), (1550.0, 0.10, 0.018)], // 5U4G
];
/// Share of a tap that reaches the other tubes through the chassis
const CHASSIS: f64 = 0.06;

/// Heater time constants [s]: (warming, cooling). Shortened about five to ten times from real tubes, keeping the order:
/// directly heated filaments are quick, indirectly heated cathodes slow. **Must match HEAT in site/tubes.js**
const DIRECT: (f64, f64) = (0.35, 3.0);
const INDIRECT: (f64, f64) = (1.2, 4.5);
/// Usable emission, 0..1, for a relative heater temperature: rises steeply (Richardson), then the space charge takes over
fn emission(h: f64) -> f64 { let f = |h: f64| { let x = 3.0 * (9.0 * (1.0 - 1.0 / h)).exp(); x / (1.0 + x.powi(4)).sqrt().sqrt() }; (f(h.max(0.05)) / f(1.0)).clamp(1e-5, 1.0) }

/// Electrodes of one tube as three damped resonators
#[derive(Clone, Copy)]
struct Body { z: [[f64; 2]; 3], rot: [[f64; 2]; 3], a: [f64; 3], on: bool }
impl Body {
    const fn new() -> Body { Body { z: [[0.0; 2]; 3], rot: [[0.0; 2]; 3], a: [0.0; 3], on: false } }
    fn tune(&mut self, m: &Modes, fs: f64) { *self = Body::new(); for i in 0..3 { let (f, tau, a) = m[i]; let r = (-1.0 / (tau * fs)).exp(); let w = 2.0 * PI * f / fs; self.rot[i] = [r * w.cos(), r * w.sin()]; self.a[i] = a; } }
    /// A tap changes velocity, so displacement starts from where it was
    fn tap(&mut self, x: f64) { for i in 0..3 { self.z[i][0] += self.a[i] * x; } self.on = true; }
    #[inline] fn step(&mut self) -> f64 { let mut x = 0.0; let mut e = 0.0;
        for i in 0..3 { let [c, s] = self.rot[i]; let [a, b] = self.z[i]; self.z[i] = [a * c - b * s, a * s + b * c]; x += self.z[i][1]; e += a.abs() + b.abs(); }
        if e < 1e-7 { self.z = [[0.0; 2]; 3]; self.on = false; }
        0.45 * (x / 0.45).tanh() }
}

/// Peak secondary voltage of the fixed amplifier used by drop-in mode (designed for ECC83 + 300B + 274B)
const FIXED_VSEC: f64 = 586.0;

#[inline] fn softplus(x: f64) -> (f64, f64) {
    if x > 35.0 { (x, 1.0) } else if x < -35.0 { let e = x.exp(); (e, e) } else { let e = x.exp(); ((1.0 + e).ln(), e / (1.0 + e)) }
}
impl Tube {
    /// Coefficients with the grid moved by x towards the cathode: perveance goes with 1/d^2, and the gain factor rises as the grid leaves the plate
    #[inline] fn bent(&self, x: f64) -> Tube { Tube { mu: self.mu * (1.0 + 0.3 * x), kg: self.kg * (1.0 - x) * (1.0 - x), ..*self } }
    /// A cathode that is not hot yet passes less current
    #[inline] fn cool(&self, em: f64) -> Tube { Tube { kg: self.kg / em, ..*self } }
    /// (Ig, dIg/dVg, Ip, dIp/dVg, dIp/dVp)
    #[inline] fn eval(&self, vg: f64, vp: f64) -> (f64, f64, f64, f64, f64) {
        let (s, ds) = softplus((vg - 0.2) * 12.5);
        let h = s * 0.08; let r = h.sqrt();
        let ig = 6e-4 * h * r + 1e-10 * vg; let dig = 9e-4 * r * ds + 1e-10;
        let sq = (vp * vp + 1.0).sqrt(); let e = 0.5 * (vp + sq); let de = e / sq; // smooth around 0 V
        let q = (self.kvb + e * e).sqrt();
        let (l, f) = softplus(self.kp * (1.0 / self.mu + vg / q));
        let e1 = e / self.kp * l;
        let p = if e1 > 1e-12 { ((self.ex - 1.0) * e1.ln()).exp() } else { 0.0 };
        let k = 2.0 / self.kg; let d = k * self.ex * p;
        let gp = d * (l / self.kp - e * f * vg * e / (q * q * q)) * de;
        (ig, dig, k * p * e1 + 1e-9 * vp, d * e * f / q, gp + 1e-9)
    }
}

#[derive(Clone, Copy, PartialEq)] enum Kind { C, L }
struct Net { n: usize, r: Vec<(usize, usize, f64)>, s: Vec<(Kind, usize, usize, f64)>, v: Vec<usize>, x: (usize, usize, usize, f64), ports: [(usize, usize); NP], out: usize }

#[derive(Clone, Copy, PartialEq)]
struct Config { drv: usize, pow: usize, rect: usize, load: usize, auto_: bool }

/// Schematic of one channel
fn netlist(c: Config) -> Net {
    let (d, p) = if c.auto_ { (DRIVERS[c.drv], POWERS[c.pow].1) } else {
        (DRIVERS[0], POWERS[0].1) };
    let cgp = POWERS[c.pow].1.cgp;
    let mut n = 0; let mut nd = || { n += 1; n };
    let (b, inp, b2, g1, p1, k1, g2, pl, k, h, q, se, o) = (nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd(), nd());
    let mut r = vec![(b, b2, d.3), (inp, g1, 1e3), (g1, 0, 470e3), (b2, p1, d.1), (k1, 0, d.2), (g2, 0, 220e3), (k, 0, p.rk), (b, q, 100.0), (se, o, 0.3)];
    use Kind::*;
    let mut s = vec![(C, b2, 0, 47e-6), (C, k1, 0, 100e-6), (C, p1, g1, 1.7e-12), (C, p1, g2, 0.22e-6), (C, k, 0, 100e-6), (C, pl, g2, cgp),
        (L, pl, h, 10e-3), (L, se, 0, 20.0 * 8.0 / p.zp)]; // leakage inductance, 20 H magnetising inductance (referred to the secondary)
    if c.load == 0 { // dynamic speaker: Re, Le, mechanical resonance (56 Hz)
        let (e, m) = (nd(), nd());
        r.push((o, e, 6.0)); s.push((L, e, m, 0.5e-3)); r.push((m, 0, 40.0)); s.push((C, m, 0, 400e-6)); s.push((L, m, 0, 20e-3));
    } else { r.push((o, 0, 8.0)); }
    Net { n, r, s, v: vec![b, inp], x: (h, q, se, (p.zp / 8.0).sqrt()), ports: [(g1, k1), (p1, k1), (g2, k), (pl, k)], out: o }
}

fn invert(mut a: Vec<f64>, n: usize) -> Vec<f64> {
    let mut b = vec![0.0; n * n]; for i in 0..n { b[i * n + i] = 1.0; }
    for k in 0..n {
        let mut p = k; for i in k..n { if a[i * n + k].abs() > a[p * n + k].abs() { p = i; } }
        if p != k { for j in 0..n { a.swap(k * n + j, p * n + j); b.swap(k * n + j, p * n + j); } }
        let d = 1.0 / a[k * n + k]; for j in 0..n { a[k * n + j] *= d; b[k * n + j] *= d; }
        for i in 0..n { if i != k { let f = a[i * n + k]; if f != 0.0 { for j in 0..n { a[i * n + j] -= f * a[k * n + j]; b[i * n + j] -= f * b[k * n + j]; } } } }
    }
    b
}

/// Reduced linear circuit
#[derive(Clone)]
struct Lin { ns: usize, g: [f64; NS], cap: [bool; NS],
    a: [[f64; NS]; NS], bu: [[f64; NU]; NS], bi: [[f64; NP]; NS],
    p: [[f64; NS]; NP], pu: [[f64; NU]; NP], k: [[f64; NP]; NP],
    y: [[f64; NS]; NY], yu: [[f64; NU]; NY], yi: [[f64; NP]; NY] }
impl Lin {
    /// be=true: backward Euler (settling at start-up); false: trapezoidal rule (audio)
    fn new(net: &Net, fs: f64, be: bool) -> Lin {
        let (n, nv, ns) = (net.n, net.v.len(), net.s.len()); let m = n + nv + 1;
        let mut g = vec![0.0; m * m]; let w = if be { 1.0 } else { 2.0 };
        fn st(g: &mut [f64], m: usize, a: usize, b: usize, y: f64) {
            if a > 0 { g[(a - 1) * m + a - 1] += y; } if b > 0 { g[(b - 1) * m + b - 1] += y; }
            if a > 0 && b > 0 { g[(a - 1) * m + b - 1] -= y; g[(b - 1) * m + a - 1] -= y; } }
        for &(a, b, r) in &net.r { st(&mut g, m, a, b, 1.0 / r); }
        let mut z = Lin { ns, g: [0.0; NS], cap: [false; NS], a: [[0.0; NS]; NS], bu: [[0.0; NU]; NS], bi: [[0.0; NP]; NS], p: [[0.0; NS]; NP], pu: [[0.0; NU]; NP], k: [[0.0; NP]; NP], y: [[0.0; NS]; NY], yu: [[0.0; NU]; NY], yi: [[0.0; NP]; NY] };
        for (i, &(t, a, b, v)) in net.s.iter().enumerate() {
            z.cap[i] = t == Kind::C; z.g[i] = if z.cap[i] { w * fs * v } else { 1.0 / (w * fs * v) }; st(&mut g, m, a, b, z.g[i]); }
        for i in 0..n { g[i * m + i] += 1e-12; }
        for (k, &a) in net.v.iter().enumerate() { g[(n + k) * m + a - 1] = 1.0; g[(a - 1) * m + n + k] = 1.0; }
        let (h, q, se, tr) = net.x; let r = n + nv; // ideal transformer
        for (a, c) in [(h, 1.0), (q, -1.0), (se, -tr)] { g[r * m + a - 1] += c; g[(a - 1) * m + r] += c; }
        let s = invert(g, m);
        let at = |row: &dyn Fn(usize) -> f64, a: usize, b: usize| (if a > 0 { row(a - 1) } else { 0.0 }) - (if b > 0 { row(b - 1) } else { 0.0 });
        // reduction: rows are port voltages, columns are current injections
        let vv = |a: usize, b: usize, c: usize, d: usize| at(&|i| at(&|j| s[i * m + j], c, d), a, b);
        let vu = |a: usize, b: usize, k: usize| at(&|i| s[i * m + n + k], a, b);
        for i in 0..ns { let (_, a, b, _) = net.s[i]; let e = if z.cap[i] { 1.0 } else { -1.0 }; let f = e * w * z.g[i];
            for j in 0..ns { let (_, c, d, _) = net.s[j]; z.a[i][j] = f * vv(a, b, c, d); }
            for u in 0..NU { z.bu[i][u] = f * vu(a, b, u); }
            for j in 0..NP { let (c, d) = net.ports[j]; z.bi[i][j] = -f * vv(a, b, c, d); }
            if z.cap[i] { if !be { z.a[i][i] -= 1.0; } } else { z.a[i][i] += 1.0; } }
        for i in 0..NP { let (a, b) = net.ports[i];
            for j in 0..ns { let (_, c, d, _) = net.s[j]; z.p[i][j] = vv(a, b, c, d); }
            for u in 0..NU { z.pu[i][u] = vu(a, b, u); }
            for j in 0..NP { let (c, d) = net.ports[j]; z.k[i][j] = -vv(a, b, c, d); } }
        for (i, row) in [net.out - 1, n].into_iter().enumerate() { let sg = if i == 1 { -1.0 } else { 1.0 };
            for j in 0..ns { let (_, c, d, _) = net.s[j]; z.y[i][j] = sg * at(&|q| s[row * m + q], c, d); }
            for u in 0..NU { z.yu[i][u] = sg * s[row * m + n + u]; }
            for j in 0..NP { let (c, d) = net.ports[j]; z.yi[i][j] = -sg * at(&|q| s[row * m + q], c, d); } }
        z
    }
}

/// Solve v = p + K i(v) with Newton's method. Returns true on convergence.
#[inline] fn solve(l: &Lin, t: &[Tube; 2], p: &[f64; NP], v: &mut [f64; NP], cur: &mut [f64; NP], n: &mut u32, max: u32) -> bool {
    for _ in 0..max {
        let a = t[0].eval(v[0], v[1]); let b = t[1].eval(v[2], v[3]);
        *cur = [a.0, a.2, b.0, b.2]; *n += 1;
        let mut r = [0.0; NP]; let mut m = [[0.0; NP]; NP];
        for i in 0..NP { let k = &l.k[i];
            r[i] = p[i] - v[i] + k[0] * cur[0] + k[1] * cur[1] + k[2] * cur[2] + k[3] * cur[3];
            m[i] = [-(k[0] * a.1 + k[1] * a.3), -(k[1] * a.4), -(k[2] * b.1 + k[3] * b.3), -(k[3] * b.4)]; m[i][i] += 1.0; }
        for c in 0..NP { // elimination with partial pivoting
            let mut q = c; for i in c + 1..NP { if m[i][c].abs() > m[q][c].abs() { q = i; } }
            if q != c { m.swap(q, c); r.swap(q, c); }
            let d = 1.0 / m[c][c];
            for i in c + 1..NP { let f = m[i][c] * d; for j in c + 1..NP { m[i][j] -= f * m[c][j]; } r[i] -= f * r[c]; } }
        for i in (0..NP).rev() { let mut z = r[i]; for j in i + 1..NP { z -= m[i][j] * r[j]; } r[i] = z / m[i][i]; }
        let mut e = 0.0f64;
        for i in 0..NP {
            if i & 1 == 0 { // grid: limit the step only when entering the region where grid current starts
                e = e.max(r[i].abs()); let nv = v[i] + r[i]; let top = v[i].max(0.0) + 0.6; v[i] = if nv > top { top } else { nv };
            } else { e = e.max(r[i].abs() * 0.01); v[i] += r[i].clamp(-400.0, 400.0); }
        }
        if e < 1e-6 { // carry the last update into the currents to first order
            cur[0] += a.1 * r[0]; cur[1] += a.3 * r[0] + a.4 * r[1]; cur[2] += b.1 * r[2]; cur[3] += b.3 * r[2] + b.4 * r[3]; return true; }
    }
    false
}

#[derive(Clone, Copy)]
struct Chan { s: [f64; NS], v: [f64; NP], i: [f64; NP], v_out: f64, i_b: f64 }
impl Chan {
    const fn new() -> Chan { Chan { s: [0.0; NS], v: [0.0; NP], i: [0.0; NP], v_out: 0.0, i_b: 0.0 } }
    /// Advance one sample. Returns the iteration count (1000 or more means failure).
    #[inline] fn step(&mut self, l: &Lin, t: &[Tube; 2], u: [f64; NU]) -> u32 {
        let ns = l.ns; let mut p = [0.0; NP];
        for i in 0..NP { let mut a = l.pu[i][0] * u[0] + l.pu[i][1] * u[1]; for j in 0..ns { a += l.p[i][j] * self.s[j]; } p[i] = a; }
        let v0 = self.v; let mut v = v0; let mut cur = self.i; let mut n = 0;
        if !solve(l, t, &p, &mut v, &mut cur, &mut n, 10) {
            // No convergence: walk from p0, which the previous solution satisfies exactly, towards p in small steps
            let i0 = { let a = t[0].eval(v0[0], v0[1]); let b = t[1].eval(v0[2], v0[3]); [a.0, a.2, b.0, b.2] };
            let mut p0 = [0.0; NP]; for i in 0..NP { p0[i] = v0[i]; for j in 0..NP { p0[i] -= l.k[i][j] * i0[j]; } }
            v = v0; cur = i0; let (mut x, mut h) = (0.0f64, 0.25f64); let mut tries = 0;
            while x < 1.0 && tries < 40 { tries += 1; let y = (x + h).min(1.0); let mut q = [0.0; NP]; for i in 0..NP { q[i] = p0[i] + y * (p[i] - p0[i]); }
                let (mut w, mut c) = (v, cur);
                if solve(l, t, &q, &mut w, &mut c, &mut n, 10) { v = w; cur = c; x = y; h *= 2.0; } else { h *= 0.25; } }
            if x < 1.0 { n = 1000; }
        }
        self.v = v; self.i = cur;
        let mut y = [0.0; NY];
        for i in 0..NY { let mut a = l.yu[i][0] * u[0] + l.yu[i][1] * u[1]; for j in 0..ns { a += l.y[i][j] * self.s[j]; } for j in 0..NP { a += l.yi[i][j] * cur[j]; } y[i] = a; }
        let mut x = [0.0; NS];
        for i in 0..ns { let mut a = l.bu[i][0] * u[0] + l.bu[i][1] * u[1]; for j in 0..ns { a += l.a[i][j] * self.s[j]; } for j in 0..NP { a += l.bi[i][j] * cur[j]; } x[i] = a; }
        self.s = x; self.v_out = y[0]; self.i_b = y[1]; n
    }
}

/// Rectifier tube + C-L-C filter, shared by both channels
#[derive(Clone, Copy)]
struct Psu { ph: f64, c1: f64, il: f64, vb: f64, vsec: f64, k: f64, i_rect: f64, drop: f64 }
impl Psu {
    #[inline] fn step(&mut self, dt: f64, load: f64) {
        self.ph += 2.0 * PI * 50.0 * dt; if self.ph > PI { self.ph -= PI; }
        const C1: f64 = 47e-6; const C2: f64 = 100e-6; const L: f64 = 10.0; const RL: f64 = 120.0; const RS: f64 = 80.0;
        let x = self.vsec * self.ph.sin() - self.c1 + self.il * dt / C1; let mut i = 0.0; self.drop = 0.0;
        if x > 0.0 { let r = (RS + dt / C1) * self.k; let mut d = x.min((x / r).powf(2.0 / 3.0));
            for _ in 0..4 { let q = d.sqrt(); d -= (d + r * d * q - x) / (1.0 + 1.5 * r * q); if d < 0.0 { d = 0.0; } }
            i = self.k * d * d.sqrt(); self.drop = d; }
        self.i_rect = i;
        self.c1 += (i - self.il) * dt / C1;
        self.il += (self.c1 - self.vb - RL * self.il) * dt / L; if self.il < 0.0 { self.il = 0.0; }
        self.vb += (self.il - load) * dt / C2;
    }
}

#[derive(Clone, Copy, PartialEq)] enum Phase { Run, FadeOut, Settle(u32), Probe(u32), FadeIn }

struct Amp { fs: f64, os: usize, cfg: Config, next: Config, lin: Lin, lin_be: Lin, tubes: [Tube; 2], ch: [Chan; 2], psu: Psu,
    body: [Body; 5], // driver L/R, power L/R, rectifier
    power: bool, cold: bool, heat: [f64; 3], calm: f64, // mains switch, start from cold, heater temperatures (driver, power, rectifier), seconds since warm
    phase: Phase, fade: f64, gain: f64, probe: (f64, f64, f64), vsec_ref: f64,
    fir: Vec<f64>, up: [[f64; 2 * TAPS]; 2], dn: [Vec<f64>; 2], dnp: usize, upp: usize, dly: [[f32; TAPS]; 2], dp: usize,
    watts: f64, vin: f64, vin_t: f64, bypass: f64, bypass_t: f64, volume: f64, vol_t: f64,
    lw: [f64; 2], ld: [f64; 2], pw: f64, pd: f64, match_: f64, dc: [[f64; 2]; 2],
    // measurements
    sn: usize, tn: usize, tdiv: usize, iters: u64, steps: u64, itmax: u32, fails: u32, acc: [f64; 6], accn: f64, pk: f64 }

static mut AMP: Option<Amp> = None;
static mut IN: [[f32; 1024]; 2] = [[0.0; 1024]; 2];
static mut OUT: [[f32; 1024]; 2] = [[0.0; 1024]; 2];
static mut TR: [f32; TRACE * 3] = [0.0; TRACE * 3];
static mut TEL: [f32; 30] = [0.0; 30];
/// For the waveform view: left channel (input, what is heard), taken before the volume knob
const SCOPE: usize = 1536;
static mut SC: [f32; SCOPE * 2] = [0.0; SCOPE * 2];
const SETTLE_FS: f64 = 4000.0;
const SETTLE_N: u32 = 24000;

fn bessel(x: f64) -> f64 { let (mut s, mut t) = (1.0, 1.0); for k in 1..30 { t *= (x / (2 * k) as f64).powi(2); s += t; } s }

impl Amp {
    fn new(fs: f64, min_fs: f64) -> Amp {
        let mut os = 1; while fs * (os as f64) < min_fs { os *= 2; }
        let c = Config { drv: 0, pow: 0, rect: 1, load: 0, auto_: true }; let net = netlist(c);
        let n = TAPS * os + 1; let mid = (n - 1) as f64 / 2.0; let fc = 0.91 / os as f64; // cutoff
        let mut fir: Vec<f64> = (0..n).map(|i| { let t = i as f64 - mid; let x = PI * fc * t; let s = if t == 0.0 { 1.0 } else { x.sin() / x };
            s * bessel(8.0 * (1.0 - (t / (mid + 1.0)).powi(2)).sqrt()) }).collect();
        let sum: f64 = fir.iter().sum(); for x in fir.iter_mut() { *x /= sum; }
        Amp { fs, os, cfg: c, next: c, lin: Lin::new(&net, fs * os as f64, false), lin_be: Lin::new(&net, SETTLE_FS, true), tubes: [DRIVERS[0].0, POWERS[0].0], ch: [Chan::new(); 2],
            psu: Psu { ph: 0.0, c1: 0.0, il: 0.0, vb: 0.0, vsec: FIXED_VSEC, k: RECTS[1], i_rect: 0.0, drop: 0.0 },
            body: [Body::new(); 5], power: true, cold: false, heat: [1.0; 3], calm: 9.0, phase: Phase::Settle(0), fade: 0.0, gain: 8.0, probe: (0.0, 0.0, 0.0), vsec_ref: FIXED_VSEC, fir, up: [[0.0; 2 * TAPS]; 2], dn: [vec![0.0; 2 * n], vec![0.0; 2 * n]], dnp: 0, upp: 0, dly: [[0.0; TAPS]; 2], dp: 0,
            watts: 3.0, vin: 0.0, vin_t: 0.0, bypass: 0.0, bypass_t: 0.0, volume: 0.0, vol_t: 0.8, lw: [0.0; 2], ld: [0.0; 2], pw: 1e-9, pd: 1e-9, match_: 1.0, dc: [[0.0; 2]; 2],
            sn: 0, tn: 0, tdiv: 0, iters: 0, steps: 0, itmax: 0, fails: 0, acc: [0.0; 6], accn: 0.0, pk: 0.0 }
    }
    /// Fit still electrodes for the chosen tubes
    fn tune(&mut self) { let c = self.next; let fs = self.fs * self.os as f64;
        for i in 0..5 { self.body[i].tune(match i { 0 | 1 => &DRV_MODES[c.drv], 2 | 3 => &POW_MODES[c.pow], _ => &RECT_MODES[c.rect] }, fs); } }
    fn begin_settle(&mut self) {
        self.cfg = self.next; let c = self.cfg; let net = netlist(c);
        self.lin = Lin::new(&net, self.fs * self.os as f64, false); self.lin_be = Lin::new(&net, SETTLE_FS, true);
        self.tubes = [DRIVERS[c.drv].0, POWERS[c.pow].0]; self.ch = [Chan::new(); 2];
        let b = if c.auto_ { POWERS[c.pow].1.b } else { POWERS[0].1.b };
        self.psu = Psu { ph: 0.0, c1: b, il: 0.1, vb: b, vsec: if c.auto_ { b * 1.25 } else { self.vsec_ref }, k: RECTS[c.rect], i_rect: 0.0, drop: 0.0 };
        if self.power && !self.cold { self.heat = [1.0; 3]; } else { self.cold = true; }
        self.phase = Phase::Settle(0);
    }
    /// The settled, hot amplifier only serves to set the supply and measure the gain; now empty every capacitor
    fn chill(&mut self) { self.cold = false; self.heat = [0.0; 3]; self.calm = 0.0; self.ch = [Chan::new(); 2]; self.psu.c1 = 0.0; self.psu.vb = 0.0; self.psu.il = 0.0; self.dc = [[0.0; 2]; 2]; }
    fn settle(&mut self, mut n: u32, steps: u32) {
        let dt = 1.0 / SETTLE_FS; let target = POWERS[self.cfg.pow].1.b;
        for _ in 0..steps {
            self.ch[0].step(&self.lin_be, &self.tubes, [self.psu.vb, 0.0]);
            self.psu.step(dt, 2.0 * self.ch[0].i_b);
            if self.cfg.auto_ && n < SETTLE_N * 3 / 4 { self.psu.vsec += (target - self.psu.vb) * dt * 2.5; }
            n += 1;
        }
        if n < SETTLE_N { self.phase = Phase::Settle(n); return; }
        // convert backward Euler states (voltages, currents) to trapezoidal history terms
        for i in 0..self.lin.ns { if self.lin.cap[i] { self.ch[0].s[i] *= self.lin.g[i] / self.lin_be.g[i]; } }
        self.ch[1] = self.ch[0]; self.probe = (0.0, 0.0, 0.0); self.phase = Phase::Probe(0);
    }
    /// Measure the actual gain with a small 1 kHz signal (reference for loudness matching and input level)
    fn probe_gain(&mut self, mut n: u32, steps: u32) {
        let fs = self.fs * self.os as f64; let per = (fs / 1000.0).round() as u32; let total = per * 8;
        for _ in 0..steps { let w = 2.0 * PI * n as f64 / per as f64; let a = 0.05;
            self.ch[0].step(&self.lin, &self.tubes, [self.psu.vb, a * w.sin()]); self.psu.step(1.0 / fs, 2.0 * self.ch[0].i_b);
            if n >= total - per { self.probe.0 += self.ch[0].v_out * w.sin(); self.probe.1 += self.ch[0].v_out * w.cos(); }
            n += 1; if n >= total { break; } }
        if n < total { self.phase = Phase::Probe(n); return; }
        self.gain = (2.0 / per as f64 * self.probe.0.hypot(self.probe.1) / 0.05).max(0.02);
        self.ch[1] = self.ch[0]; self.set_vin(); self.vin = self.vin_t; self.pw = 1e-9; self.pd = 1e-9; self.match_ = 1.0;
        for b in self.dn.iter_mut() { b.fill(0.0); } self.dc = [[self.ch[0].v_out; 2]; 2]; if self.cold { self.chill(); } self.phase = Phase::FadeIn;
    }
    /// Input level: the watts a 0 dBFS sine delivers into 8 ohms. Drop-in mode keeps the voltage of the reference amplifier (gain 7.93).
    fn set_vin(&mut self) { let g = if self.cfg.auto_ { self.gain } else { 7.93 }; self.vin_t = (2.0 * 8.0 * self.watts).sqrt() / g; }

    fn process(&mut self, n: usize) {
        let os = self.os; let fs2 = self.fs * os as f64; let dt = 1.0 / fs2; let nt = self.fir.len();
        match self.phase { Phase::Settle(k) => self.settle(k, 512), Phase::Probe(k) => self.probe_gain(k, 384), _ => {} }
        let run = !matches!(self.phase, Phase::Settle(_) | Phase::Probe(_));
        // taps wait until the circuit is up; loudness matching pauses while electrodes ring, so a tap does not turn the music down
        let ringing = matches!(self.phase, Phase::Run | Phase::FadeOut) && self.body.iter().any(|b| b.on);
        let steady = self.power && self.heat == [1.0; 3]; if steady { self.calm += n as f64 / self.fs; } else { self.calm = 0.0; }
        let tau = [INDIRECT, if self.cfg.pow < 3 { DIRECT } else { INDIRECT }, if self.cfg.rect > 0 { DIRECT } else { INDIRECT }].map(|t| 1.0 - (-1.0 / (if self.power { t.0 } else { t.1 } * self.fs)).exp());
        let vsec = self.psu.vsec; let mut em = [1.0; 3];
        let sm = 1.0 - (-1.0 / (0.02 * self.fs)).exp(); let kl = 1.0 - (-2.0 * PI * 120.0 / self.fs).exp(); let ke = 1.0 - (-1.0 / (2.5 * self.fs)).exp(); let km = 1.0 - (-1.0 / (0.4 * self.fs)).exp();
        for s in 0..n {
            self.vin += sm * (self.vin_t - self.vin); self.bypass += sm * (self.bypass_t - self.bypass); self.volume += sm * (self.vol_t - self.volume);
            let mut wet = [0.0f64; 2]; let x = unsafe { [IN[0][s], IN[1][s]] };
            self.upp = if self.upp == 0 { TAPS - 1 } else { self.upp - 1 };
            for c in 0..2 { let v = x[c] as f64 + 1e-18; self.up[c][self.upp] = v; self.up[c][self.upp + TAPS] = v; }
            if run {
                if !steady { let on = if self.power { 1.0 } else { 0.0 }; for i in 0..3 { let h = &mut self.heat[i]; *h += tau[i] * (on - *h); if self.power && *h > 0.9995 { *h = 1.0; } em[i] = emission(*h); }
                    self.psu.vsec = vsec * on; self.psu.k = RECTS[self.cfg.rect] * em[2]; }
                for p in 0..os {
                    let mut u = [0.0; 2];
                    for c in 0..2 { let h = &self.up[c][self.upp..self.upp + TAPS]; let mut a = 0.0; for t in 0..TAPS { a += self.fir[t * os + p] * h[t]; } u[c] = a * os as f64 * self.vin; }
                    let vb = self.psu.vb; let mut load = 0.0;
                    let mut x = [0.0; 5]; if ringing { for i in 0..5 { if self.body[i].on { x[i] = self.body[i].step(); } } }
                    self.dnp = if self.dnp == 0 { nt - 1 } else { self.dnp - 1 };
                    for c in 0..2 { let k = if ringing || !steady { let t = [self.tubes[0].bent(x[c]).cool(em[0]), self.tubes[1].bent(x[2 + c]).cool(em[1])]; self.ch[c].step(&self.lin, &t, [vb, u[c]]) } else { self.ch[c].step(&self.lin, &self.tubes, [vb, u[c]]) }; load += self.ch[c].i_b; let y = self.ch[c].v_out;
                        self.iters += k as u64; self.steps += 1; if k > self.itmax { self.itmax = k; } if k >= 1000 { self.fails += 1; }
                        self.dn[c][self.dnp] = y; self.dn[c][self.dnp + nt] = y; }
                    if ringing { self.psu.k = RECTS[self.cfg.rect] * em[2] / ((1.0 - x[4]) * (1.0 - x[4])); }
                    self.psu.step(dt, load);
                    let q = &self.ch[0]; self.acc[0] += q.v[3]; self.acc[1] += q.i[3]; self.acc[2] += q.v[3] * q.i[3]; self.acc[3] += q.v_out * q.v_out; self.acc[4] += vb; self.acc[5] += self.psu.i_rect; self.accn += 1.0;
                    if q.v_out.abs() > self.pk { self.pk = q.v_out.abs(); }
                    self.tdiv += 1; if self.tdiv >= 2 * os { self.tdiv = 0; let t = self.tn * 3; unsafe { TR[t] = q.v[2] as f32; TR[t + 1] = q.v[3] as f32; TR[t + 2] = (q.i[3] * 1e3) as f32; } self.tn = (self.tn + 1) % TRACE; }
                }
                for c in 0..2 { let h = &self.dn[c][self.dnp..self.dnp + nt]; let mut a = 0.0; for t in 0..nt { a += self.fir[t] * h[t]; } wet[c] = a; }
                if !(wet[0].abs() < 1e4 && wet[1].abs() < 1e4) { self.fails += 1; wet = [0.0; 2]; self.fade = 0.0; self.begin_settle(); }
            }
            let norm = 1.0 / (self.gain * self.vin.max(1e-6)); let step = 1.0 / (0.03 * self.fs);
            match self.phase { Phase::FadeOut => { self.fade -= step; if self.fade <= 0.0 { self.fade = 0.0; self.begin_settle(); } } Phase::FadeIn => { self.fade += step; if self.fade >= 1.0 { self.fade = 1.0; self.phase = Phase::Run; } } _ => {} }
            let mut pw = 0.0; let mut pd = 0.0;
            for c in 0..2 {
                let dry = self.dly[c][self.dp] as f64; self.dly[c][self.dp] = x[c];
                let w = wet[c] * norm; self.lw[c] += kl * (w - self.lw[c]); self.ld[c] += kl * (dry - self.ld[c]);
                pw += (w - self.lw[c]).powi(2); pd += (dry - self.ld[c]).powi(2);
                let o = w * self.match_ * self.fade * (1.0 - self.bypass) + dry * self.bypass;
                if c == 0 { unsafe { SC[self.sn * 2] = dry as f32; SC[self.sn * 2 + 1] = o as f32; } }
                let o = o * self.volume;
                let a = o.abs(); let o = if a > 0.9 { o.signum() * (0.9 + 0.1 * ((a - 0.9) * 10.0).tanh()) } else { o };
                unsafe { OUT[c][s] = o as f32; }
            }
            self.psu.vsec = vsec;
            self.dp = (self.dp + 1) % TAPS; self.sn = (self.sn + 1) % SCOPE;
            if self.phase == Phase::Run && !ringing && self.calm > 1.0 { self.pw += ke * (pw - self.pw); self.pd += ke * (pd - self.pd); if self.pd > 1e-6 && self.pw > 1e-9 { let t = (self.pd / self.pw).sqrt().clamp(0.2, 8.0); self.match_ += km * (t - self.match_); } }
        }
    }
}

fn amp() -> &'static mut Amp { unsafe { AMP.as_mut().unwrap() } }
#[no_mangle] pub extern "C" fn init(fs: f64, min_fs: f64) { unsafe { AMP = Some(Amp::new(fs, min_fs)); } amp().tune(); amp().begin_settle(); }
#[no_mangle] pub extern "C" fn in_ptr(c: usize) -> *mut f32 { unsafe { IN[c].as_mut_ptr() } }
#[no_mangle] pub extern "C" fn out_ptr(c: usize) -> *mut f32 { unsafe { OUT[c].as_mut_ptr() } }
#[no_mangle] pub extern "C" fn trace_ptr() -> *const f32 { unsafe { TR.as_ptr() } }
#[no_mangle] pub extern "C" fn scope_ptr() -> *const f32 { unsafe { SC.as_ptr() } }
#[no_mangle] pub extern "C" fn process(n: usize) { amp().process(n.min(1024)); }
#[no_mangle] pub extern "C" fn set_config(drv: usize, pow: usize, rect: usize, load: usize, auto_: u32) {
    let a = amp(); let c = Config { drv: drv.min(2), pow: pow.min(4), rect: rect.min(2), load: load.min(1), auto_: auto_ != 0 };
    if c == a.next { return; } a.next = c; a.tune();
    match a.phase { Phase::Run | Phase::FadeIn => a.phase = Phase::FadeOut, Phase::FadeOut => {} _ => a.begin_settle() }
}
#[no_mangle] pub extern "C" fn set_params(watts: f64, volume: f64, bypass: f64) { let a = amp(); a.watts = watts.clamp(0.01, 200.0); a.vol_t = volume.clamp(0.0, 1.0); a.bypass_t = bypass.clamp(0.0, 1.0); a.set_vin(); }
/// Tap a tube (slot 0 driver, 1 power, 2 rectifier; side 0 left, 1 right) or the chassis (slot 3). Strength 1 is a firm tap.
#[no_mangle] pub extern "C" fn tap(slot: usize, side: usize, strength: f64) {
    let a = amp(); let s = strength.clamp(0.0, 1.5); let hit = match slot { 0 => side.min(1), 1 => 2 + side.min(1), 2 => 4, _ => 9 };
    for i in 0..5 { a.body[i].tap(if i == hit { s } else if hit == 9 { s * 0.4 } else { s * CHASSIS }); }
}
/// Mains switch. Switching off before the first block makes the amplifier start from cold
#[no_mangle] pub extern "C" fn set_power(on: u32) { let a = amp(); a.power = on != 0; if !a.power && matches!(a.phase, Phase::Settle(_) | Phase::Probe(_)) { a.cold = true; } }
#[no_mangle] pub extern "C" fn set_vsec(v: f64) { amp().vsec_ref = v; }
/// Write out the measurements and reset the accumulators
#[no_mangle] pub extern "C" fn telemetry() -> *const f32 {
    let a = amp(); let n = a.accn.max(1.0);
    let q = &a.ch[0];
    let t = [a.acc[0] / n, a.acc[1] / n * 1e3, a.acc[2] / n, a.acc[3] / n / 8.0, a.acc[4] / n, a.acc[5] / n * 1e3, a.pk, a.gain, a.vin, a.match_, a.itmax as f64, a.fails as f64,
        a.iters as f64 / a.steps.max(1) as f64, a.tn as f64, if a.phase == Phase::Run { 1.0 } else { 0.0 }, a.psu.vsec, a.os as f64, q.v[2], q.v[1], q.i[1] * 1e3, a.volume, a.vin_t, a.fade, a.psu.drop, a.sn as f64, a.probe.0, a.heat[0], a.heat[1], a.heat[2], if a.power { 1.0 } else { 0.0 }];
    unsafe { for i in 0..30 { TEL[i] = t[i] as f32; } }
    a.acc = [0.0; 6]; a.accn = 0.0; a.pk = 0.0; a.itmax = 0; a.iters = 0; a.steps = 0;
    unsafe { TEL.as_ptr() }
}
