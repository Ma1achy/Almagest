//! Climate and weather maps by simulation: the hydrostatic primitive equations with water on a longitude-latitude
//! C grid, sigma levels, three-stage Runge-Kutta, polar Fourier filter. Heating is a relaxation (Held & Suarez 1994
//! form) toward a temperature that follows from the record; rain comes from convection (simplified Betts-Miller, after
//! Frierson 2007) and from saturation. EXACT: none. APPROXIMATE: coarse grid, no radiation code, no ocean flow.
use crate::math::*;
pub const L: usize = 9;

#[derive(Clone)]
pub struct Rec {
    pub name: String,
    pub radius: f32,
    pub omega: f32,
    pub g: f32,
    pub p0: f32,
    pub rgas: f32,
    pub cp: f32,

    pub t_eq: f32,
    pub t_pole: f32,
    pub t_strat: f32,
    pub dtheta: f32,
    pub ka: f32,
    pub ks: f32,
    pub ice: bool,
    pub lat: f32,
    pub rv: f32,
    pub wet: f32,
    pub declination: f32,
    pub locked: f32,
    pub kf: f32,
}
impl Rec {
    pub fn qsat(&self, t: f32, p: f32) -> f32 {
        let e = crate::state::vapour::water_pa(t as f64, self.ice) as f32;
        let eps = self.rgas / self.rv;
        (eps * e / (p - (1.0 - eps) * e).max(0.3 * p)).min(0.5)
    }
}
pub fn earth() -> Rec {
    Rec {
        name: "earth".into(),
        radius: 6.371e6,
        omega: 7.292e-5,
        g: 9.81,
        p0: 1.0e5,
        rgas: 287.0,
        cp: 1004.6,
        t_eq: 301.5,
        t_pole: 246.0,
        t_strat: 200.0,
        dtheta: 10.0,
        ka: 1.0 / 40.0 / 86400.0,
        ks: 1.0 / 4.0 / 86400.0,
        ice: false,
        lat: crate::state::WATER.l,
        rv: crate::state::WATER.rv,
        wet: 1.0,
        declination: 0.12,
        locked: 0.0,
        kf: 1.0 / 86400.0,
    }
}

// source: planet-atmospheres/worlds.py, textbook estimates
pub fn record(name: &str) -> Rec {
    let e = earth();
    match name {
        "mars" => Rec {
            name: name.into(),
            radius: 3.3895e6,
            omega: 7.088e-5,
            g: 3.71,
            p0: 610.0,
            rgas: 189.0,
            cp: 770.0,
            t_eq: 232.0,
            t_pole: 150.0,
            t_strat: 140.0,
            dtheta: 12.0,
            ka: 1.0 / 3.0 / 86400.0,
            ks: 1.0 / 86400.0,
            ice: true,
            lat: 2.83e6,
            wet: 0.5,
            declination: 0.2,
            ..e
        },
        "hot" => Rec {
            name: name.into(),
            radius: 7.9e7,
            omega: 2.08e-5,
            g: 21.4,
            p0: 1.0e5,
            rgas: 3700.0,
            cp: 13000.0,
            t_eq: 1950.0,
            t_pole: 950.0,
            t_strat: 600.0,
            dtheta: 10.0,
            ka: 8.0e-6,
            ks: 8.0e-6,
            wet: 0.0,
            locked: 1.0,
            declination: 0.0,
            kf: 2.0e-6,
            ..e
        },
        _ => e,
    }
}
pub struct Snap {
    pub u: Vec<f32>,
    pub v: Vec<f32>,
    pub w: Vec<f32>,
    pub t: Vec<f32>,
    pub q: Vec<f32>,
    pub s: Vec<f32>,
}
pub struct Gcm {
    pub r: Rec,
    pub nx: usize,
    pub ny: usize,
    pub sh: Vec<f32>,
    pub sf: Vec<f32>,
    ds: Vec<f32>,
    cosc: Vec<f32>,
    cosv: Vec<f32>,
    fv: Vec<f32>,
    pub u: Vec<f32>,
    pub v: Vec<f32>,
    pub t: Vec<f32>,
    pub q: Vec<f32>,
    pub ps: Vec<f32>,
    pub phis: Vec<f32>,
    pub sea: Vec<f32>,
    pub dts: Vec<f32>,
    pub soil: Vec<f32>,

    pub cond: Vec<f32>,
    pub crain: Vec<f32>,
    pub lrain: Vec<f32>,
    wdot: Vec<f32>,
    filt: Vec<Vec<f32>>,
    pub dt: f32,
    pub time: f64,
    pub mean: Vec<f64>,
    pub nmean: f64,
    nstep: usize,
    tacc: f32,
    pub ctop: Vec<f32>,
}
fn lndx(r: &Rec) -> f32 {
    r.rgas / r.cp
}
impl Gcm {
    pub fn new(r: Rec, nx: usize, height: &[f32], hw: usize, wet: &[f32], seed: u32) -> Gcm {
        let ny = nx / 2;
        let pi = std::f64::consts::PI;
        let n2 = nx * ny;
        let dphi = pi / ny as f64;
        let sh: Vec<f32> = [0.0, 0.10, 0.20, 0.32, 0.45, 0.58, 0.71, 0.83, 0.93, 1.0].to_vec();
        let ds: Vec<f32> = (0..L).map(|k| sh[k + 1] - sh[k]).collect();
        let sf: Vec<f32> = (0..L).map(|k| 0.5 * (sh[k] + sh[k + 1])).collect();
        let cosc: Vec<f32> = (0..ny).map(|j| cos(-pi / 2.0 + (j as f64 + 0.5) * dphi) as f32).collect();
        let cosv: Vec<f32> = (0..ny)
            .map(|j| if j == ny - 1 { 0.0 } else { cos(-pi / 2.0 + (j as f64 + 1.0) * dphi) as f32 })
            .collect();
        let fv: Vec<f32> = (0..ny)
            .map(|j| (2.0 * r.omega as f64 * sin(-pi / 2.0 + (j as f64 + 1.0) * dphi)) as f32)
            .collect();
        // source: Arakawa-Lamb polar filter
        let cc = cos(50.0 / 180.0 * pi) as f32;
        let filt = (0..ny)
            .map(|j| {
                if cosc[j] >= cc {
                    vec![]
                } else {
                    (0..nx)
                        .map(|d| {
                            let mut s = 1.0f64;
                            for m in 1..=nx / 2 {
                                let w = ((cosc[j] / cc) as f64 / sin(pi * m as f64 / nx as f64)).min(1.0);
                                s += w
                                    * cos(2.0 * pi * ((m * d) % nx) as f64 / nx as f64)
                                    * if m == nx / 2 { 1.0 } else { 2.0 };
                            }
                            (s / nx as f64) as f32
                        })
                        .collect()
                }
            })
            .collect();
        let b = hw / nx;
        let mut phis = vec![0f32; n2];
        let mut sea = vec![0f32; n2];
        let mut soil = vec![0f32; n2];
        for j in 0..ny {
            for i in 0..nx {
                let (mut h, mut s, mut w) = (0.0, 0.0, 0.0);
                for y in 0..b {
                    for x in 0..b {
                        let q = (hw / 2 - 1 - (j * b + y)) * hw + i * b + x;
                        let z = height[q];
                        h += z.max(0.0);
                        s += if z < 0.0 { 1.0 } else { 0.0 };
                        w += wet[q];
                    }
                }
                let k = (b * b) as f32;
                phis[j * nx + i] = h / k * r.g;
                sea[j * nx + i] = s / k;
                soil[j * nx + i] = (w / k / 1.2).clamp(0.05, 1.0);
            }
        }
        for _ in 0..2 {
            let p = phis.clone();
            for j in 0..ny {
                let (a, c) = (j.saturating_sub(1), (j + 1).min(ny - 1));
                for i in 0..nx {
                    let (e, w) = ((i + 1) % nx, (i + nx - 1) % nx);
                    phis[j * nx + i] = 0.5 * p[j * nx + i]
                        + 0.125 * (p[j * nx + e] + p[j * nx + w] + p[a * nx + i] + p[c * nx + i]);
                }
            }
        }
        let mut dts = vec![0f32; n2];
        let dl = 360.0 / nx as f32;
        for j in 0..ny {
            let lat = -90.0 + (j as f32 + 0.5) * dl;
            let al = lat.abs();
            let band = smooth(5.0, 16.0, al) * (1.0 - smooth(30.0, 42.0, al));
            for i in 0..nx {
                if sea[j * nx + i] < 0.5 {
                    continue;
                }
                let mut d = 99.0f32;
                for s in 1..(40.0 / dl) as usize {
                    if sea[j * nx + (i + s) % nx] < 0.5 {
                        d = s as f32 * dl;
                        break;
                    }
                }
                dts[j * nx + i] = -6.0 * band * exp(-d / 13.0);
            }
        }
        let n = n2 * L;
        let mut g = Gcm {
            nx,
            ny,
            sh,
            sf,
            ds,
            cosc,
            cosv,
            fv,
            u: vec![0.0; n],
            v: vec![0.0; n],
            t: vec![0.0; n],
            q: vec![0.0; n],
            ps: vec![0.0; n2],
            phis,
            sea,
            dts,
            soil,
            cond: vec![0.0; n],
            crain: vec![0.0; n2],
            lrain: vec![0.0; n2],
            wdot: vec![0.0; n + n2],
            filt,
            dt: 0.0,
            time: 0.0,
            mean: vec![0.0; ny * 8 * L],
            nmean: 0.0,
            nstep: 0,
            tacc: 0.0,
            ctop: vec![0.0; n2],
            r,
        };
        let cs = (g.r.rgas * g.r.t_eq * 1.4).sqrt();
        g.dt = if g.r.locked > 0.0 { 0.28 } else { 0.55 } * g.r.radius * dphi as f32 * cc / cs;
        let mut s = seed as u64 * 7919 + 17;
        for j in 0..ny {
            for i in 0..nx {
                let c = j * nx + i;
                let tl = g.tsurf(i, j);
                g.ps[c] = g.r.p0 * exp(-g.phis[c] / (g.r.rgas * tl.max(100.0)));
                for k in 0..L {
                    s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                    let e = ((s >> 40) as f32 / 16777216.0 - 0.5) * 1.5;
                    let p = g.ps[c] * g.sf[k];
                    let t = g.teq(i, j, p) + e;
                    g.t[k * n2 + c] = t;
                    g.q[k * n2 + c] = 0.5 * g.qsat(t, p) * g.r.wet;
                }
            }
        }
        g
    }
    #[inline(always)]
    pub fn qsat(&self, t: f32, p: f32) -> f32 {
        self.r.qsat(t, p)
    }
    fn sinlat(&self, j: usize) -> f32 {
        0.5 * (self.fv[j] + if j == 0 { -2.0 * self.r.omega } else { self.fv[j - 1] }) / (2.0 * self.r.omega)
    }
    pub fn tsurf(&self, i: usize, j: usize) -> f32 {
        let r = &self.r;
        let s = self.sinlat(j);
        let c = self.cosc[j];
        if r.locked > 0.0 {
            let lo = (i as f64 + 0.5) / self.nx as f64 * 2.0 * std::f64::consts::PI;
            let mu = (-cos(lo) as f32 * c).max(0.0);
            return r.t_pole + (r.t_eq - r.t_pole) * mu.sqrt().sqrt();
        }
        let x = s - r.declination;
        r.t_eq - (r.t_eq - r.t_pole) * x * x * (0.6 + 0.4 * x * x) + self.dts[j * self.nx + i]
    }
    #[inline(always)]
    fn teq(&self, i: usize, j: usize, p: f32) -> f32 {
        let r = &self.r;
        let c = self.cosc[j];
        let x = p / r.p0;
        let lx = ln(x);
        (self.tsurf(i, j) - r.dtheta * lx * c * c).max(1.0) * exp(lndx(r) * lx).max(0.0) + 0.0
    }
    fn filter(&self, row: &mut [f32], f: &[f32], tw: &mut [f32]) {
        let n = self.nx;
        tw[..n].copy_from_slice(row);
        tw[n..2 * n].copy_from_slice(row);
        row.fill(0.0);
        let mut d = 0;
        while d + 4 <= n {
            let (a, b, c, e) = (f[d], f[d + 1], f[d + 2], f[d + 3]);
            let x = &tw[d..d + n + 3];
            for (i, r) in row.iter_mut().enumerate() {
                *r += a * x[i] + b * x[i + 1] + c * x[i + 2] + e * x[i + 3];
            }
            d += 4;
        }
    }
    fn tend(&mut self, y: &[f32], d: &mut [f32], tmp: &mut [f32]) {
        let (nx, ny) = (self.nx, self.ny);
        let n2 = nx * ny;
        let n = n2 * L;
        let r = self.r.clone();
        let a = r.radius;
        let pi = std::f32::consts::PI;
        let dl = 2.0 * pi / nx as f32;
        let dp = pi / ny as f32;
        let kap = lndx(&r);
        let (u, v, t, q, ps) = (&y[..n], &y[n..2 * n], &y[2 * n..3 * n], &y[3 * n..4 * n], &y[4 * n..]);
        let dd = P(d.as_mut_ptr());
        let tp = P(tmp.as_mut_ptr());
        let g = &*self;
        let o = |f: usize, k: usize, j: usize| f * n + k * n2 + j * nx;
        par(L, |k| {
            for j in 0..ny {
                let c = k * n2 + j * nx;
                let pj = &ps[j * nx..(j + 1) * nx];
                let fu = tp.slice(o(0, k, j), nx);
                for i in 0..nx {
                    let e = if i + 1 == nx { 0 } else { i + 1 };
                    fu[i] = u[c + i] * 0.5 * (pj[i] + pj[e]);
                }
                let fv = tp.slice(o(1, k, j), nx);
                if j + 1 < ny {
                    let pn = &ps[(j + 1) * nx..(j + 2) * nx];
                    for i in 0..nx {
                        fv[i] = v[c + i] * 0.5 * (pj[i] + pn[i]) * g.cosv[j];
                    }
                } else {
                    fv.fill(0.0)
                }
                let dv = tp.slice(o(2, k, j), nx);
                let ax = 1.0 / (a * g.cosc[j] * dl);
                let ay = 1.0 / (a * g.cosc[j] * dp);
                for i in 0..nx {
                    let w = if i == 0 { nx - 1 } else { i - 1 };
                    dv[i] = (fu[i] - fu[w]) * ax + fv[i] * ay;
                }
                if j > 0 {
                    let fs = tp.slice(o(1, k, j - 1), nx);
                    for i in 0..nx {
                        dv[i] -= fs[i] * ay;
                    }
                }
            }
        });
        let dps = dd.slice(4 * n, n2);
        par(ny, |j| {
            let dpj = P(unsafe { dps.as_ptr().add(j * nx) as *mut f32 }).slice(0, nx);
            dpj.fill(0.0);
            for k in 0..L {
                let dv = tp.slice(o(2, k, j), nx);
                for i in 0..nx {
                    dpj[i] -= dv[i] * g.ds[k];
                }
            }
            let mut sum = [0f32; 1024];
            let wt = tp.slice(o(5, 0, j), nx);
            wt.fill(0.0);
            for k in 0..L {
                let dv = tp.slice(o(2, k, j), nx);
                let wp = tp.slice(o(4, k, j), nx);
                let wh = tp.slice(o(5, k + 1, j), nx);
                let (s0, s1) = (g.sh[k], g.sh[k + 1]);
                let (lr, al) = if k == 0 {
                    (0.0, std::f32::consts::LN_2)
                } else {
                    let l = ln(s1 / s0);
                    (l, 1.0 - s0 / (s1 - s0) * l)
                };
                for i in 0..nx {
                    let pi_ = 1.0 / ps[j * nx + i];
                    wp[i] = -(lr * sum[i] + al * dv[i] * g.ds[k]) / g.ds[k] * pi_;
                    sum[i] += dv[i] * g.ds[k];
                    wh[i] = -sum[i] - s1 * dpj[i];
                }
                if k == L - 1 {
                    wh.fill(0.0)
                }
            }
            let mut ph = [0f32; 1024];
            ph[..nx].copy_from_slice(&g.phis[j * nx..(j + 1) * nx]);
            for k in (0..L).rev() {
                let f = tp.slice(o(3, k, j), nx);
                let (s0, s1) = (g.sh[k], g.sh[k + 1]);
                let (lr, al) = if k == 0 {
                    (0.0, std::f32::consts::LN_2)
                } else {
                    let l = ln(s1 / s0);
                    (l, 1.0 - s0 / (s1 - s0) * l)
                };
                let c = k * n2 + j * nx;
                for i in 0..nx {
                    f[i] = ph[i] + al * r.rgas * t[c + i];
                    ph[i] += lr * r.rgas * t[c + i];
                }
            }
        });
        let lps: Vec<f32> = ps.iter().map(|&p| ln(p)).collect();
        par(L, |k| {
            let kn = k * n2;
            let mut ze = vec![0f32; n2];
            let mut ke = vec![0f32; n2];
            for j in 0..ny {
                let c = kn + j * nx;
                for i in 0..nx {
                    let w = if i == 0 { nx - 1 } else { i - 1 };
                    let vs = if j > 0 { v[c - nx + i] } else { 0.0 };
                    ke[j * nx + i] = 0.25
                        * (u[c + i] * u[c + i] + u[c + w] * u[c + w] + v[c + i] * v[c + i] + vs * vs)
                        + tp.slice(o(3, k, 0), n2)[j * nx + i];
                }
                if j + 1 < ny {
                    let (ix, iy) = (1.0 / (a * g.cosv[j] * dl), 1.0 / (a * g.cosv[j] * dp));
                    for i in 0..nx {
                        let e = if i + 1 == nx { 0 } else { i + 1 };
                        ze[j * nx + i] = (v[c + e] - v[c + i]) * ix
                            - (u[c + nx + i] * g.cosc[j + 1] - u[c + i] * g.cosc[j]) * iy
                            + g.fv[j];
                    }
                }
            }
            for i in 0..nx {
                ze[(ny - 1) * nx + i] = ze[(ny - 2) * nx + i];
            }
            let pw = nx + 4;
            let pad = |f: &[f32]| {
                let mut p = vec![0f32; pw * ny];
                for j in 0..ny {
                    let s = &f[j * nx..(j + 1) * nx];
                    let q = &mut p[j * pw..(j + 1) * pw];
                    q[2..2 + nx].copy_from_slice(s);
                    q[0] = s[nx - 2];
                    q[1] = s[nx - 1];
                    q[nx + 2] = s[0];
                    q[nx + 3] = s[1];
                }
                p
            };
            let lv = |f: &[f32], m: usize| pad(&f[m * n2..(m + 1) * n2]);
            let (ka, kb) = (k.saturating_sub(1), (k + 1).min(L - 1));
            let (uu, vv, tt, qq, zz, kk, lp, pp) =
                (lv(u, k), lv(v, k), lv(t, k), lv(q, k), pad(&ze), pad(&ke), pad(&lps), pad(ps));
            let (wa, wb) = (pad(tp.slice(o(5, k, 0), n2)), pad(tp.slice(o(5, k + 1, 0), n2)));
            let (uup, udn) = (&u[ka * n2..], &u[kb * n2..]);
            let (vup, vdn) = (&v[ka * n2..], &v[kb * n2..]);
            let (tup, tdn) = (&t[ka * n2..], &t[kb * n2..]);
            let (qup, qdn) = (&q[ka * n2..], &q[kb * n2..]);
            let ids = 1.0 / g.ds[k];
            let mut tw = vec![0f32; 2 * nx + 4];
            let zero = vec![0f32; pw];
            for j in 0..ny {
                let c = kn + j * nx;
                let jj = j * nx;
                let du = dd.slice(c, nx);
                let dv = dd.slice(n + c, nx);
                let dt_ = dd.slice(2 * n + c, nx);
                let dq = dd.slice(3 * n + c, nx);
                let ix = 1.0 / (a * g.cosc[j] * dl);
                let iy = 1.0 / (a * dp);
                let ay = iy / g.cosc[j];
                let js = j.saturating_sub(1);
                let jn = (j + 1).min(ny - 1);
                let r_ = |f: &'_ [f32], j: usize, off: usize| -> &'static [f32] {
                    unsafe { std::slice::from_raw_parts(f.as_ptr().add(j * pw + off), nx) }
                };
                let h_ = |f: &'_ [f32]| -> &'static [f32] {
                    unsafe { std::slice::from_raw_parts(f.as_ptr().add(jj), nx) }
                };
                let mut out = [0f32; 1024];
                let mut ou = [0f32; 1024];
                let (ps0, pse, psn) = (r_(&pp, j, 2), r_(&pp, j, 3), r_(&pp, jn, 2));
                let (l0, le, lw, ln_, ls) =
                    (r_(&lp, j, 2), r_(&lp, j, 3), r_(&lp, j, 1), r_(&lp, jn, 2), r_(&lp, js, 2));
                let (u0, uw, un, unw) = (r_(&uu, j, 2), r_(&uu, j, 1), r_(&uu, jn, 2), r_(&uu, jn, 1));
                let (v0, ve) = (r_(&vv, j, 2), r_(&vv, j, 3));
                let (vs, vse): (&[f32], &[f32]) =
                    if j > 0 { (r_(&vv, js, 2), r_(&vv, js, 3)) } else { (&zero[..nx], &zero[..nx]) };
                let (z0, zw, zs) = (r_(&zz, j, 2), r_(&zz, j, 1), r_(&zz, js, 2));
                let (k0, ke_, kn_) = (r_(&kk, j, 2), r_(&kk, j, 3), r_(&kk, jn, 2));
                let (t0, te, tw_, tn, ts) =
                    (r_(&tt, j, 2), r_(&tt, j, 3), r_(&tt, j, 1), r_(&tt, jn, 2), r_(&tt, js, 2));
                let (wa0, wae, wan, wb0, wbe, wbn) = (
                    r_(&wa, j, 2),
                    r_(&wa, j, 3),
                    r_(&wa, jn, 2),
                    r_(&wb, j, 2),
                    r_(&wb, j, 3),
                    r_(&wb, jn, 2),
                );
                let (uu_, ud_, vu_, vd_, tu_, td_, qu_, qd_) =
                    (h_(uup), h_(udn), h_(vup), h_(vdn), h_(tup), h_(tdn), h_(qup), h_(qdn));
                for i in 0..nx {
                    let vad = 0.5 * (wa0[i] + wae[i]) * (u0[i] - uu_[i])
                        + 0.5 * (wb0[i] + wbe[i]) * (ud_[i] - u0[i]);
                    out[i] = 0.125 * (z0[i] + zs[i]) * (v0[i] + ve[i] + vs[i] + vse[i])
                        - (ke_[i] - k0[i]) * ix
                        - r.rgas * 0.5 * (t0[i] + te[i]) * (le[i] - l0[i]) * ix
                        - vad * ids / (ps0[i] + pse[i]);
                }
                du.copy_from_slice(&out[..nx]);
                if j + 1 < ny {
                    for i in 0..nx {
                        let vad = 0.5 * (wa0[i] + wan[i]) * (v0[i] - vu_[i])
                            + 0.5 * (wb0[i] + wbn[i]) * (vd_[i] - v0[i]);
                        out[i] = -0.125 * (z0[i] + zw[i]) * (u0[i] + uw[i] + un[i] + unw[i])
                            - (kn_[i] - k0[i]) * iy
                            - r.rgas * 0.5 * (t0[i] + tn[i]) * (ln_[i] - l0[i]) * iy
                            - vad * ids / (ps0[i] + psn[i]);
                    }
                    dv.copy_from_slice(&out[..nx]);
                } else {
                    dv.fill(0.0)
                }
                let fu = tp.slice(o(0, k, j), nx);
                let fv = tp.slice(o(1, k, j), nx);
                let fs: &[f32] = if j > 0 { tp.slice(o(1, k, j - 1), nx) } else { &zero[..nx] };
                let mut fw = [0f32; 1024];
                fw[0] = fu[nx - 1];
                fw[1..nx].copy_from_slice(&fu[..nx - 1]);
                let wp = tp.slice(o(4, k, j), nx);
                let div = tp.slice(o(2, k, j), nx);
                for i in 0..nx {
                    let ip = 1.0 / ps0[i];
                    let h = 0.5
                        * ((fu[i] * (te[i] - t0[i]) + fw[i] * (t0[i] - tw_[i])) * ix
                            + (fv[i] * (tn[i] - t0[i]) + fs[i] * (t0[i] - ts[i])) * ay
                            + (wa0[i] * (t0[i] - tu_[i]) + wb0[i] * (td_[i] - t0[i])) * ids);
                    let gx = 0.5 * (fu[i] * (le[i] - l0[i]) + fw[i] * (l0[i] - lw[i])) * ix;
                    let gy = 0.5 * (fv[i] * (ln_[i] - l0[i]) + fs[i] * (l0[i] - ls[i])) * ay;
                    ou[i] = -h * ip + kap * t0[i] * (wp[i] + (gx + gy) * ip);
                }
                dt_.copy_from_slice(&ou[..nx]);
                // source: van Leer upwind slopes
                let (jss, jnn) = (j.saturating_sub(2), (j + 2).min(ny - 1));
                let (q0, qe, qw, qee, qww, qn, qs, qnn, qss) = (
                    r_(&qq, j, 2),
                    r_(&qq, j, 3),
                    r_(&qq, j, 1),
                    r_(&qq, j, 4),
                    r_(&qq, j, 0),
                    r_(&qq, jn, 2),
                    r_(&qq, js, 2),
                    r_(&qq, jnn, 2),
                    r_(&qq, jss, 2),
                );
                #[inline(always)]
                fn sl(a: f32, b: f32, c: f32) -> f32 {
                    let (x, y) = (b - a, c - b);
                    let p = x * y;
                    if p > 0.0 {
                        p / (x + y)
                    } else {
                        0.0
                    }
                }
                for i in 0..nx {
                    let sx = sl(qw[i], q0[i], qe[i]);
                    let sy = sl(qs[i], q0[i], qn[i]);
                    let fe = if fu[i] > 0.0 { q0[i] + sx } else { qe[i] - sl(q0[i], qe[i], qee[i]) };
                    let fwe = if fw[i] > 0.0 { qw[i] + sl(qww[i], qw[i], q0[i]) } else { q0[i] - sx };
                    let fn_ = if fv[i] > 0.0 { q0[i] + sy } else { qn[i] - sl(q0[i], qn[i], qnn[i]) };
                    let fso = if fs[i] > 0.0 { qs[i] + sl(qss[i], qs[i], q0[i]) } else { q0[i] - sy };
                    let qa = if wa0[i] > 0.0 { qu_[i] } else { q0[i] };
                    let qb = if wb0[i] > 0.0 { q0[i] } else { qd_[i] };
                    out[i] = -((fu[i] * fe - fw[i] * fwe) * ix
                        + (fv[i] * fn_ - fs[i] * fso) * ay
                        + (wb0[i] * qb - wa0[i] * qa) * ids
                        - q0[i] * (div[i] + (wb0[i] - wa0[i]) * ids))
                        / ps0[i];
                }
                dq.copy_from_slice(&out[..nx]);
                if !g.filt[j].is_empty() {
                    for x in [du, dv, dt_, dq] {
                        g.filter(x, &g.filt[j], &mut tw)
                    }
                }
            }
        });
        for j in 0..ny {
            if !g.filt[j].is_empty() {
                let mut tw = vec![0f32; 2 * nx + 4];
                g.filter(P(d.as_mut_ptr()).slice(4 * n + j * nx, nx), &g.filt[j], &mut tw)
            }
        }
    }
    pub fn step(&mut self, buf: &mut Vec<Vec<f32>>) {
        let n2 = self.nx * self.ny;
        let n = n2 * L;
        let m = 4 * n + n2;
        if buf.is_empty() {
            *buf = vec![vec![0.0; m], vec![0.0; m], vec![0.0; m], vec![0.0; 6 * n + n2 * 2]];
        }
        let (mut y0, mut y, mut d, mut tmp) = (
            std::mem::take(&mut buf[0]),
            std::mem::take(&mut buf[1]),
            std::mem::take(&mut buf[2]),
            std::mem::take(&mut buf[3]),
        );
        for (i, x) in [&self.u, &self.v, &self.t, &self.q].iter().enumerate() {
            y0[i * n..(i + 1) * n].copy_from_slice(x);
        }
        y0[4 * n..].copy_from_slice(&self.ps);
        y.copy_from_slice(&y0);
        for f in [1.0 / 3.0, 0.5, 1.0] {
            self.tend(&y, &mut d, &mut tmp);
            let h = self.dt * f;
            for i in 0..m {
                y[i] = y0[i] + h * d[i];
            }
        }
        self.wdot.copy_from_slice(&tmp[5 * n..6 * n + n2]);
        for (i, x) in [&mut self.u, &mut self.v, &mut self.t, &mut self.q].into_iter().enumerate() {
            x.copy_from_slice(&y[i * n..(i + 1) * n]);
        }
        self.ps.copy_from_slice(&y[4 * n..]);
        buf[0] = y0;
        buf[1] = y;
        buf[2] = d;
        buf[3] = tmp;
        self.damp();
        self.nstep += 1;
        if self.nstep % 3 == 0 {
            self.physics(3.0 * self.dt);
        }
        self.time += self.dt as f64;
        self.tacc += self.dt;
    }
    fn damp(&mut self) {
        let (nx, ny) = (self.nx, self.ny);
        let n2 = nx * ny;
        let c = (self.dt / 14400.0 / 16.0).min(0.02);
        let ps = [P(self.u.as_mut_ptr()), P(self.v.as_mut_ptr()), P(self.t.as_mut_ptr())];
        par(L * 3, |w| {
            let x = ps[w / L].slice((w % L) * n2, n2);
            let is_v = w / L == 1;
            let y = x.to_vec();
            let last = if is_v { ny - 1 } else { ny };
            for j in 0..last {
                for i in 0..nx {
                    let g = |a: i32| y[j * nx + (i as i32 + a).rem_euclid(nx as i32) as usize];
                    let h = |a: i32| y[(j as i32 + a).clamp(0, last as i32 - 1) as usize * nx + i];
                    let b = y[j * nx + i];
                    x[j * nx + i] = b - c
                        * (g(-2) + g(2) - 4.0 * (g(-1) + g(1)) + h(-2) + h(2) - 4.0 * (h(-1) + h(1))
                            + 12.0 * b);
                }
            }
        });
    }
    fn physics(&mut self, dt: f32) {
        let (nx, ny) = (self.nx, self.ny);
        let n2 = nx * ny;
        let g = &*self;
        let r = &g.r;
        let kap = lndx(r);
        let hl = r.lat / r.cp;
        let (pu, pv, pt, pq, pc, pr, pl, pct) = (
            P(g.u.as_ptr() as *mut f32),
            P(g.v.as_ptr() as *mut f32),
            P(g.t.as_ptr() as *mut f32),
            P(g.q.as_ptr() as *mut f32),
            P(g.cond.as_ptr() as *mut f32),
            P(g.crain.as_ptr() as *mut f32),
            P(g.lrain.as_ptr() as *mut f32),
            P(g.ctop.as_ptr() as *mut f32),
        );
        par(ny, |j| {
            let c4 = g.cosc[j].powi(4);
            let row = |p: P, k: usize| p.slice(k * n2 + j * nx, nx);
            let (cr, lr, ct) = (pr.slice(j * nx, nx), pl.slice(j * nx, nx), pct.slice(j * nx, nx));
            for i in 0..nx {
                let c = j * nx + i;
                let ps = g.ps[c];
                let sea = g.sea[c];
                let mut t = [0f32; L];
                let mut q = [0f32; L];
                let mut p = [0f32; L];
                let mut qs = [0f32; L];
                let mut made = [0f32; L];
                for k in 0..L {
                    t[k] = row(pt, k)[i];
                    q[k] = row(pq, k)[i].max(0.0);
                    p[k] = ps * g.sf[k];
                    let sv = ((g.sf[k] - 0.7) / 0.3).max(0.0);
                    let kt = r.ka + (r.ks - r.ka) * sv * c4;
                    let te = g.teq(i, j, p[k]).max(r.t_strat);
                    t[k] += (te - t[k]) * (kt * dt).min(0.5);
                }
                let wi = {
                    let u = row(pu, L - 1)[i];
                    let v = row(pv, L - 1)[i];
                    (u * u + v * v).sqrt() + 2.5
                };
                let ts = g.tsurf(i, j) - g.phis[c] / r.g * 0.0065;
                let depth = r.rgas * t[L - 1] / r.g * (g.sh[L] - g.sh[L - 1]) / g.sf[L - 1];
                let ex = (1.3e-3 * wi / depth * dt).min(0.5);
                q[L - 1] += (g.qsat(ts, ps) * 0.98 - q[L - 1]).max(0.0)
                    * ex
                    * r.wet
                    * (sea + (1.0 - sea) * 0.45 * g.soil[c]);
                t[L - 1] += (ts - t[L - 1]) * ex;
                for _ in 0..2 {
                    for k in (1..L).rev() {
                        let e = pow(p[k - 1] / p[k], kap);
                        let ta = t[k] * e;
                        if ta > t[k - 1] {
                            let (a, b) = (g.ds[k], g.ds[k - 1]);
                            let th = (t[k] * a + t[k - 1] * b) / (a + b * e);
                            t[k] = th;
                            t[k - 1] = th * e;
                            let m = (q[k] * a + q[k - 1] * b) / (a + b);
                            q[k] = m;
                            q[k - 1] = m;
                        }
                    }
                }
                for k in L - 2..L {
                    let a = dt / 14400.0;
                    let (x, y) = (q[k], q[k - 1]);
                    let d = (x - y) * a * 0.5;
                    if k == L - 1 || d > 0.0 {
                        q[k] -= d / g.ds[k] * g.ds[k - 1].min(g.ds[k]);
                        q[k - 1] += d / g.ds[k - 1] * g.ds[k - 1].min(g.ds[k]);
                    }
                }
                let mut tp = t[L - 1];
                let mut qp = q[L - 1];
                let mut tpk = [0f32; L];
                tpk[L - 1] = tp;
                let mut top = L - 1;
                let mut cape = 0.0;
                let mut cond_ = false;
                for k in (0..L - 1).rev() {
                    let s = qp / g.qsat(tp, p[k + 1]).max(1e-9);
                    let mut tn = tp * pow(p[k] / p[k + 1], kap);
                    if s >= 0.999 || cond_ || qp > g.qsat(tn, p[k]) {
                        cond_ = true;
                        for _ in 0..3 {
                            let qn = g.qsat(tn, p[k]);
                            let dq = (qp - qn) / (1.0 + hl * qn * r.lat / (r.rv * tn * tn));
                            tn += hl * dq;
                            qp -= dq;
                        }
                    }
                    tp = tn;
                    tpk[k] = tn;
                    let b = tn * (1.0 + 0.61 * qp) - t[k] * (1.0 + 0.61 * q[k]);
                    if b > 0.0 {
                        cape += b * ln(p[k + 1] / p[k]);
                        top = k;
                    } else if k < L - 2 && cape > 0.0 || cape < -1.0 {
                        break;
                    } else {
                        cape += b * ln(p[k + 1] / p[k])
                    }
                }
                let mut rain = 0.0;
                ct[i] *= 1.0 - dt / 14400.0;
                if cond_ && cape > 0.0 && top + 1 < L - 1 {
                    let tau = 7200.0;
                    let (mut hq, mut ht) = (0.0, 0.0);
                    for k in top..L {
                        let qr = 0.75 * g.qsat(tpk[k], p[k]);
                        hq += (q[k] - qr) * g.ds[k];
                        ht += (tpk[k] - t[k]) / hl * g.ds[k];
                    }
                    let a = dt / tau;
                    let sm: f32 = (top..L).map(|k| g.ds[k]).sum();
                    if hq > 0.0 && ht > 0.0 {
                        let sh = (hq - ht) / sm;
                        let f = if hq < ht { hq / ht } else { 1.0 };
                        let corr = if hq < ht { (ht - hq) / sm * 0.0 } else { sh };
                        for k in top..L {
                            let qr = 0.75 * g.qsat(tpk[k], p[k]) + corr;
                            let dq = (q[k] - qr) * a * f;
                            let d = (tpk[k] - t[k]) * a * f;
                            t[k] += d;
                            q[k] = (q[k] - dq).max(0.0);
                            if d > 0.0 {
                                made[k] += d / hl;
                            }
                            rain += (d / hl) * g.ds[k];
                        }
                        ct[i] = ct[i].max((1.0 - g.sf[top]).max(0.0));
                    } else {
                        for k in (L - 4).max(top)..L {
                            let m: f32 = (L - 4..L).map(|k| q[k] * g.ds[k]).sum::<f32>()
                                / (L - 4..L).map(|k| g.ds[k]).sum::<f32>();
                            q[k] += (m - q[k]) * a * 0.3;
                        }
                    }
                }
                let mm = 86400.0 / dt * ps / r.g;
                cr[i] += (rain * mm - cr[i]) * (dt / 10800.0).min(1.0);
                let mut fall = 0.0;
                for k in 0..L {
                    qs[k] = g.qsat(t[k], p[k]);
                    let over = q[k] - qs[k];
                    if over > 0.0 {
                        let d = over / (1.0 + hl * qs[k] * r.lat / (r.rv * t[k] * t[k]));
                        q[k] -= d;
                        t[k] += hl * d;
                        made[k] += d;
                        fall += d * g.ds[k];
                    } else if fall > 0.0 {
                        let d = (fall / g.ds[k] * 0.25).min((0.9 * qs[k] - q[k]).max(0.0) * 0.3);
                        q[k] += d;
                        t[k] -= hl * d;
                        fall -= d * g.ds[k];
                    }
                }
                lr[i] += (fall * mm - lr[i]) * (dt / 10800.0).min(1.0);
                for k in 0..L {
                    row(pt, k)[i] = t[k];
                    row(pq, k)[i] = q[k];
                    row(pc, k)[i] += made[k];
                    let sv = ((g.sf[k] - 0.7) / 0.3).max(0.0);
                    let rough = 1.0 + 1.0 * (1.0 - sea);
                    let f = 1.0 / (1.0 + dt * r.kf * sv * rough);
                    let f = if k == 0 { f / (1.0 + dt / (3.0 * 86400.0)) } else { f };
                    row(pu, k)[i] *= f;
                    row(pv, k)[i] *= f;
                }
            }
        });
    }
    pub fn snap_reset(&mut self) {
        self.tacc = 0.0
    }
    pub fn snap(&mut self) -> Snap {
        let n2 = self.nx * self.ny;
        let mut w = vec![0f32; n2 * L];
        for k in 0..L {
            for c in 0..n2 {
                w[k * n2 + c] = 0.5 * (self.wdot[k * n2 + c] + self.wdot[(k + 1) * n2 + c]) / self.ps[c];
            }
        }
        let s: Vec<f32> = self.cond.iter().map(|&x| x / self.tacc.max(1.0)).collect();
        self.cond.fill(0.0);
        self.tacc = 0.0;
        Snap { u: self.u.clone(), v: self.v.clone(), w, t: self.t.clone(), q: self.q.clone(), s }
    }
    pub fn average(&mut self) {
        let (nx, ny) = (self.nx, self.ny);
        let n2 = nx * ny;
        self.nmean += 1.0;
        for j in 0..ny {
            for k in 0..L {
                let mut s = [0f64; 8];
                for i in 0..nx {
                    let c = k * n2 + j * nx + i;
                    s[0] += self.u[c] as f64;
                    s[1] += self.v[c] as f64;
                    s[2] += self.t[c] as f64;
                    s[3] += (self.q[c] / self.qsat(self.t[c], self.ps[j * nx + i] * self.sf[k])) as f64;
                    s[4] += self.crain[j * nx + i] as f64;
                    s[5] += self.lrain[j * nx + i] as f64;
                    s[6] += (self.ps[j * nx + i] * exp(self.phis[j * nx + i] / (self.r.rgas * 280.0))) as f64;
                    s[7] += (self.u[c] * self.u[c] + self.v[c] * self.v[c]) as f64;
                }
                for m in 0..8 {
                    self.mean[(j * L + k) * 8 + m] += s[m] / nx as f64;
                }
            }
        }
    }
}
