use super::patterns::{cells, hourly};
use super::*;

// source: OURS, a column holds one sheet of ice: where the anvil of a low storm lies far under the veil, each thins out before the other begins, and no sheet hangs between them
fn one_sheet(veil: f32, lid: f32, over: f32) -> (f32, f32) {
    let apart = smooth(0.6, 2.0, (veil - lid).abs());
    let keep = mix(1.0, smooth(0.2, 0.7, 2.0 * (over - 0.5).abs()), apart);
    (mix(veil, lid, mix(over, smooth(0.4, 0.6, over), apart)), keep)
}

// source: ESTIMATE, the most of its vapour that a column holds as cloud. In crystals of 40 um it gives Mars a depth of .1; its ice belt has .28 (Khayat and others 2023), in finer ones
const MOST_CONDENSED: f32 = 0.2;
const DROP_M: f32 = 8e-6;
const ICE_M: f32 = 40e-6;
// source: geometric optics, an extinction of two cross-sections: depth = 3 W / (2 rho r), W in kg/m2
fn depth_of(water_kg_m2: f32, radius_m: f32) -> f32 {
    1.5 * water_kg_m2 / (1000.0 * radius_m)
}

// source: OURS, a column holds no more cloud than its air has water for; its sheets give way all alike
fn hold_water(c: &mut Col, vapour_kg_m2: f32, surface_k: f32) {
    let low_m = mix(ICE_M, DROP_M, smooth(240.0, 254.0, surface_k));
    let sheets = [(0, 1, 2, low_m), (3, 4, 5, low_m), (12, 13, 14, low_m), (6, 7, 8, ICE_M)];
    let held: f32 = sheets.iter().map(|&(b, t, k, r)| c[k].max(0.0) * (c[t] - c[b]).max(0.0) / depth_of(1.0, r)).sum();
    let share = MOST_CONDENSED * vapour_kg_m2.max(0.0) / held.max(1e-20);
    if share < 1.0 {
        for (_, _, k, _) in sheets {
            c[k] *= share;
        }
    }
}

impl Sky {
    pub(crate) fn wind_direction(e: V, n: V, u: f32, v: f32) -> V {
        let speed = ((u * u + v * v) as f64).sqrt();
        if speed < 1e-3 { e } else { add(sc(e, u as f64 / speed), n, v as f64 / speed) }
    }

    pub(crate) fn upwind(&self, d: V, along: V) -> [f32; 6] {
        self.land.read(unit(add(d, along, -45.0 / self.r)))
    }

    pub(crate) fn storm_wind(&self, d: V, f: &[f32; C]) -> [f32; 2] {
        let (east, north) = frame(d);
        let w = self.model.wind(d, f[ch::UL], f[ch::UL + 1], 0.95);
        [dot(w, east) as f32, dot(w, north) as f32]
    }

    pub(crate) fn cyclone_at(&self, d: V, tx: f64) -> Option<crate::cyclone::Core> {
        self.model.storms.iter().find_map(|st| crate::cyclone::core(st, d, self.r, tx as f32, self.hours))
    }

    pub fn column(&self, d: V, tx: f64, f: &[f32; C]) -> Col {
        if self.kind > 0 {
            return self.other(d, tx, f);
        }
        let r = self.r;
        let p = sc(d, r);
        let land = self.land.read(d);
        let hgt = match &self.relief {
            Some(g) if g.uv(d).is_some() => g.lift(d)[2],
            _ => (land[0] * 1e-3).max(0.0),
        };
        let sea = mix(f[ch::SEA].clamp(0.0, 1.0), if land[0] < 0.0 { 1.0f32 } else { 0.0 }, 0.25);
        let mut c = [0f32; K];
        let mut lens = 0f32;
        let v3 = |k: usize| sc([f[k] as f64, f[k + 1] as f64, f[k + 2] as f64], r);
        let (e, n) = frame(d);
        let dir = |u, v| Self::wind_direction(e, n, u, v);
        let (ul, vl, uh, vh) = (f[ch::UL], f[ch::UL + 1], f[ch::UH], f[ch::UH + 1]);
        let (wl, wh) = (dir(ul, vl), dir(uh, vh));
        let spl = (ul * ul + vl * vl).sqrt();
        let (rh0, rh1, rh2, rh3) = (f[ch::RH], f[ch::RH + 1], f[ch::RH + 2], f[ch::RH + 3]);
        let w = [f[ch::W], f[ch::W + 1], f[ch::W + 2], f[ch::W + 3]];
        let ts = f[ch::TS];
        let (ga, gb) = (generations(self.hours, 24.0), generations(self.hours, 6.0));
        let drift = |u: f32, v: f32, h: f64| -> V {
            let q = add(add(p, e, -(u as f64) * 3.6 * h), n, -(v as f64) * 3.6 * h);
            let l = dot(q, q).sqrt();
            sc(q, r / l)
        };
        let day = |k: &dyn Fn(V, u32) -> f32, a: usize, b: usize| -> f32 {
            let mut s = 0.0;
            for (g, x) in [(ga[0], a), (ga[1], b)] {
                if g.w > 0.01 {
                    s += g.w * k(v3(x), ((g.id - 3) * 1009) as u32)
                }
            }
            s
        };
        let hour = |k: &dyn Fn(V, u32) -> f32, u: f32, v: f32| -> f32 {
            hourly(&gb, |age, seed| [k(drift(u, v, age), seed)])[0]
        };
        let (cl, ch_) = (tx * f[ch::SL].max(1.0) as f64, tx * f[ch::SH].max(1.0) as f64);
        let gl = 1.49 * day(&|q, s| fbm(q, 900.0, 9.0, cl, 0.36, 11u32.wrapping_add(s)).0, ch::XL, ch::XL2);
        let gh = 1.49 * day(&|q, s| fbm(q, 900.0, 9.0, ch_, 0.36, 12u32.wrapping_add(s)).0, ch::XH, ch::XH2);
        let fl = if spl < 6.0 {
            0.0
        } else {
            1.49 * hour(
                &|q, s| streak(warp(q, 6.0, 70.0, 24), wl, 5.0, 34.0, tx, 0.36, 21u32.wrapping_add(s)),
                ul,
                vl,
            ) * 1.5
        };
        let fh = if uh * uh + vh * vh < 144.0 {
            0.0
        } else {
            1.49 * hour(
                &|q, s| streak(warp(q, 6.0, 70.0, 27), wh, 6.0, 34.0, tx, 0.36, 22u32.wrapping_add(s)),
                uh,
                vh,
            ) * 1.5
        };
        let (kl, kh) = (smooth(6.0, 16.0, spl) * 0.22, smooth(12.0, 35.0, (uh * uh + vh * vh).sqrt()) * 0.26);
        let (gl, gh) = (0.52 * gl + 0.78 * f[ch::TL] + kl * fl, 0.46 * gh + 0.80 * f[ch::TH] + kh * fh);
        let gx = 0.50 * f[ch::TH]
            + 0.8 * kh * fh
            + 1.1
                * 0.55
                * 1.49
                * day(
                    &|q, s| fbm(q, 420.0, 9.0, ch_.min(cl), 0.32, 14u32.wrapping_add(s)).0,
                    ch::XH,
                    ch::XH2,
                );
        let gm = 1.49 * hour(&|q, s| fbm(q, 60.0, 0.35, tx, 0.40, 13u32.wrapping_add(s)).0, ul, vl);
        let vm = 2.2 * fbm_rest(60.0, 0.35, tx, 0.40);
        let hc = self.cyclone_at(d, tx)
            .unwrap_or(crate::cyclone::Core { calm: 1.0, shallow: 1.0, ..Default::default() });
        let in_storm = hc.calm < 1.0;
        let wl = if in_storm {
            let [u, v] = self.storm_wind(d, f);
            dir(u, v)
        } else {
            wl
        };
        let calm = hc.calm;
        let calm_cu = hc.shallow;
        let clear = match (&self.fog, &self.relief) {
            (Some(_), Some(g)) => {
                let a = dot(d, g.c).clamp(-1.0, 1.0).acos() * r / g.half;
                1.0 - smooth(1.0, 1.8, a as f32)
            }
            (None, Some(g)) if !g.lee.is_empty() => {
                let a = dot(d, g.c).clamp(-1.0, 1.0).acos() * r / g.half;
                1.0 - smooth(1.0, 1.5, a as f32)
            }
            _ => 0.0,
        };
        let warm = smooth(283.0, 296.0, ts);
        let sink = smooth(-0.05, 0.05, f[ch::OM]) * (1.0 - smooth(0.50, 0.85, rh1));
        let cold =
            smooth(5.0, 9.5, f[ch::DT]) * smooth(5.0, 11.0, spl) * sea * (1.0 - smooth(0.7, 0.95, rh1));
        let sheet = (smooth(16.5, 23.0, f[ch::LTS]) * sink * (0.25 + 0.75 * sea) * smooth(0.55, 0.85, rh0))
            .max(0.75 * smooth(0.82, 1.0, rh0) * (1.0 - smooth(270.0, 285.0, ts)) * smooth(0.25, 0.7, rh1))
            .max(0.42 * smooth(0.60, 0.92, rh0) * (1.0 - smooth(276.0, 290.0, ts)) * (0.45 + 0.55 * sea))
            * (1.0 - cold);
        let front = smooth(0.02, 0.25, w[0] + w[1]) * (1.0 - warm);
        let full =
            (2.1 * sheet + 0.55 * front + 0.62 * gl * (0.35 + 0.65 * smooth(0.02, 0.35, sheet + front))
                - 0.66)
                * calm
                - 2.4 * clear;
        let mut tl = 0f32;
        let mut hl = 0f32;
        let mut heap = 0f32;
        let base0 = 0.45 + 1.4 * (1.0 - rh0).clamp(0.0, 0.7);
        let distances = |size| hourly(&gb, |age, seed| cells(drift(ul, vl, age), size, seed));
        let seen = |size: f64| 1.0 - smooth(0.10, 0.30, (tx / size) as f32);
        let lumps = |l: f64, s: u32| -> f32 {
            let v = seen(l * 0.8);
            if v <= 0.0 {
                return 0.0;
            }
            let q = warp(drift(ul, vl, gb[1].age - 3.0), l * 0.25, l * 1.3, s);
            v * (0.52 - worley(sc(q, 1.0 / l), s + 3).0) * 3.4
        };
        let mut rims = 0f32;
        let mut rimw = 0f32;
        if full > -1.15 {
            let coarse = smooth(-0.4, 0.4, gx + 0.4 * gl);
            let (mut e, mut cor, mut sn) = (0f32, 0f32, 0f32);
            for (sz, k) in [(21.0f64, 1.0 - coarse), (38.0, coarse)] {
                if k < 0.01 {
                    continue;
                }
                let v = 1.0 - smooth(0.045, 0.125, (tx / sz) as f32);
                sn += k * v;
                if v > 0.0 {
                    let [edge, corner] = distances(sz);
                    e += k * v * edge.max(0.0);
                    cor += k * v * corner.max(0.0);
                }
            }
            // source: GOES-16 0.5 km marine stratocumulus structure
            let cap = mix(0.30, 1.0, smooth(15.0, 21.0, f[ch::LTS]) * (1.0 - 0.7 * front));
            let (mut cf, mut miss, mut all, mut bumps) = (0f32, 0f32, 0f32, 0f32);
            for (i, (l, am)) in [
                (64.0f64, 0.62f32),
                (31.0, 0.70),
                (15.0, 0.52),
                (7.0, 0.28),
                (3.2, 0.16),
                (1.5, 0.10),
                (0.7, 0.07),
                (0.33, 0.05),
                (0.15, 0.035),
            ]
            .into_iter()
            .enumerate()
            {
                let v = 1.0 - smooth(0.16, 0.42, (tx / l) as f32);
                all += am * am;
                miss += am * am * (1.0 - v * v);
                if v <= 0.0 {
                    continue;
                }
                let am = am * if l > 10.0 { cap } else { 1.0 };
                let sd = 351 + 7 * i as u32;
                let dome = hour(
                    &|q, s| {
                        let q = warp(warp(q, l * 0.24, l * 0.9, sd), l * 0.10, l * 0.33, sd + 3);
                        let (a, b, _) = worley(sc(q, 1.0 / l), sd.wrapping_add(s));
                        2.6 * (0.52 - a) + 0.7 * (smooth(0.0, 0.22, b - a) - 0.72)
                    },
                    ul,
                    vl,
                );
                cf += am * v * dome;
                if l < 4.0 {
                    bumps += v * (0.085 * l as f32).min(0.045 + 0.012 * l as f32) * dome;
                }
            }
            let miss = miss / all;
            let pocket = {
                let g = 1.49
                    * hour(
                        &|q, s| fbm(warp(q, 14.0, 60.0, 393), 150.0, 9.0, tx, 0.55, 391u32.wrapping_add(s)).0,
                        ul,
                        vl,
                    );
                smooth(1.35, 2.1, g + 0.35 * gx)
            };
            let open = 1.0 - smooth(-0.30, 0.42, full + 0.22 * gx - 1.1 * pocket);
            let lump = 0.62 * lumps(5.5, 351) + 0.50 * lumps(2.4, 361) + 0.30 * lumps(1.1, 371);
            let wall = 1.0 - smooth(0.04, 0.42 + 0.10 * gm, e);
            let knot = 1.0 - smooth(0.05, 0.50, cor);
            let bare = smooth(290.0, 296.0, ts) * (1.0 - smooth(0.12, 0.45, sheet));
            let layer = 0.13 + 0.60 * full.min(1.1) - 0.9 * bare - 0.65 * pocket + 0.17 * gl + 0.10 * gh;
            let mc = layer + 0.16 * cf;
            let made = smooth(0.01, 0.16, sheet + 0.5 * front) * (1.0 - smooth(290.0, 297.0, ts));
            let mo = 0.60 * full - 0.30
                + (1.05 * wall * (0.50 + 0.80 * knot) - 0.42) * sn
                + 0.30 * gm
                + 0.24 * lump
                - 1.6 * (1.0 - made);
            let open_ = open;
            let open = open * (0.15 + 0.85 * made);
            let tc_ = soft(mc, 0.006 + 0.066 * miss).min(1.5);
            let to_ = soft(mo, 0.012 + 0.04 * vm + 0.42 * (1.0 - sn)).min(2.0);
            let t = mix(tc_, to_, open);
            let hc_ = 0.03
                + (0.34 * tc_.min(1.2).sqrt() * (1.0 + 0.34 * cf)).max(0.02 + 0.05 * tc_)
                + bumps * smooth(0.05, 0.5, tc_);
            let ho = (1.35
                * (0.35 + 0.65 * knot * sn)
                * to_.min(1.5).sqrt()
                * (1.0 + 0.30 * lump + 0.08 * gm).max(0.20)
                + 0.17 * lump * smooth(0.0, 0.4, to_))
            .max(0.03);
            let hh = mix(hc_, ho, open);
            let kc = 17.0 * tc_.powf(1.35) * (0.60 * cf).min(1.2).exp() * (1.0 - KEEP[1] * miss);
            let ko = 17.0
                * to_.powf(1.35)
                * (0.85 * lump * (0.4 + 0.6 * sn) + 0.12 * gm).min(1.3).exp()
                * (1.0 - KEEP[2] * (1.0 - sn) - 0.10 * vm);
            tl += mix(kc, ko, open);
            hl = hl.max(0.08 + hh);
            heap = heap.max(mix(0.30, 0.75, open) * smooth(0.0, 0.1, t));
            rimw = open_ * made * smooth(-1.15, -0.7, full);
            rims = rimw * sn * (1.5 * wall * (0.5 + 0.7 * knot) - 0.75);
        }
        if cold > 0.02 {
            let old = smooth(-0.6, 0.5, gl + 1.2 * (cold - 0.5));
            let v = seen(32.0);
            let (e, cor) = if v > 0.0 {
                let [edge, corner] = distances(32.0);
                (edge.max(0.0), corner.max(0.0))
            } else {
                (0.2, 0.4)
            };
            let knot = 1.0 - smooth(0.05, 0.5, cor);
            let wall = (1.0 - smooth(0.03, 0.24, e)) * (0.7 + 0.5 * knot) - 0.36;
            let vs = seen(7.0);
            let st = if vs > 0.0 {
                1.49 * hour(
                    &|q, s| streak(warp(q, 1.2, 14.0, 44), wl, 9.0, 9.0, tx, 0.35, 41u32.wrapping_add(s)),
                    ul,
                    vl,
                )
            } else {
                0.0
            };
            let lump = 0.62 * lumps(4.5, 381) + 0.50 * lumps(2.0, 391);
            let m = cold * 1.0 - 0.55
                + 0.30 * gl
                + mix(0.55 * st * vs, 1.25 * wall * v, old)
                + 0.24 * gm
                + 0.16 * lump;
            let t = soft(m, 0.02 + 0.06 * vm + 0.12 * (1.0 - mix(vs, v, old)));
            tl += 26.0
                * t.min(1.5).powf(1.2)
                * (0.25 * lump).exp()
                * (1.0 - 0.22 * (1.0 - mix(vs, v, old)) - 0.12 * vm);
            hl = hl.max((0.4 + 2.0 * t.min(1.2) * mix(0.6, 1.2, old)) * (1.0 + 0.2 * lump).max(0.3));
            heap = heap.max(smooth(0.0, 0.1, t));
        }
        let damp = smooth(0.42, 0.80, rh0);
        let supply = ((0.44 * sea * (0.35 + 0.65 * warm) + 0.24 * (1.0 - sea) * warm)
            * damp
            * (1.0 - 0.8 * smooth(0.05, 0.5, sheet) * (1.0 - rimw))
            * (1.0 - 0.7 * cold)
            * calm_cu
            + 0.04 * damp * calm_cu
            + 0.10 * rimw * calm_cu)
            .clamp(0.0, 0.5)
            * (1.0 - clear);
        const MAX_GAIN: f32 = 3.4;
        const LEAST_CU: f32 = 0.004;
        let (cu, clump) = if supply * MAX_GAIN > LEAST_CU {
            let va = seen(42.0);
            let arcs = if va > 0.0 {
                let e = distances(42.0)[0].max(0.0);
                va * smooth(-0.5, 0.9, gx + 0.3 * gh) * 1.9 * ((1.0 - smooth(0.03, 0.30, e)) - 0.42)
            } else {
                0.0
            } + (1.0 - va) * 0.24 * smooth(-0.5, 0.9, gx + 0.3 * gh);
            let rows = {
                let v = seen(9.0);
                if v > 0.0 {
                    v * 1.49
                        * hour(
                            &|q, s| {
                                streak(
                                    warp(q, 2.0, 26.0, 44),
                                    wl,
                                    6.0,
                                    11.0,
                                    tx.max(1.0),
                                    0.30,
                                    45u32.wrapping_add(s),
                                )
                            },
                            ul,
                            vl,
                        )
                } else {
                    0.0
                }
            } * smooth(3.0, 9.0, spl + 12.0 * (1.0 - hc.calm) * in_storm as u32 as f32);
            let call = 0.75 * rows + arcs * (1.0 - rimw) + 1.5 * rims;
            let clump = {
                let a = hour(
                    &|q, s| fbm(warp(q, 16.0, 70.0, 403), 190.0, 60.0, tx, 0.3, 401u32.wrapping_add(s)).0,
                    ul,
                    vl,
                );
                let visibility = 1.0 - smooth(0.12, 0.35, (tx / 62.0) as f32);
                let b = if visibility > 0.0 { hour(
                    &|q, s| {
                        let q = warp(warp(q, 11.0, 52.0, 409), 3.0, 13.0, 412);
                        let (x, y, _) = worley(sc(q, 1.0 / 62.0), 415u32.wrapping_add(s));
                        1.0 - smooth(0.02, 0.42, y - x)
                    },
                    ul,
                    vl,
                ) * visibility } else { 0.0 };
                1.49 * a + 1.5 * (b - 0.42)
            };
            let crowd_ =
                (1.05 * clump - 0.75 + 1.24 * smooth(0.12, 0.35, (tx / 62.0) as f32)).min(1.6) * (1.0 - rimw);
            let cu = supply
                * (1.55 * gl + 1.35 * gx + 0.42 * gm.clamp(-1.8, 1.8) + 0.09 * vm + 1.35 * call - 1.00 + crowd_)
                    .exp()
                    .min(MAX_GAIN);
            (cu, clump)
        } else {
            (0.0, 0.0)
        };
        let base_cu = (base0 * mix(1.0, 0.85, smooth(0.1, 0.6, sheet))).max(0.25) + hgt;
        let mut cu_top = 0f32;
        let mut core = 0f32;
        let mut cu_t = 0f32;
        let mut veil = 0f32;
        let big_ = smooth(-1.0, 0.9, clump);
        if cu > LEAST_CU {
            let deepn = mix(0.75, 1.25, smooth(0.35, 0.75, rh1));
            let mut crowd = 0f32;
            let mut shown = 0f32;
            let wn = unit(cross(d, wl));
            for (o, (sz, share, period)) in families::heaps(big_).into_iter().enumerate() {
                let v = 1.0 - smooth(0.10, 0.24, (tx / sz) as f32);
                let pr = (cu * share / 0.105 * mix(1.0, 0.42 + 2.3 * crowd, shown)).min(0.95);
                let mr = sz as f32 * 0.155;
                let tn = 26.0 * 0.62 * families::growth(mr) * deepn;
                if v < 1.0 {
                    let cov = 0.105 * (cu * share / 0.105).min(0.95) * (1.0 + 0.3 * gm).max(0.1);
                    veil += (1.0 - v) * blend(tn, cov) * KEEP[3]
                }
                if v > 0.0 {
                    let mut near_ = 0f32;
                    for g in &gb {
                        if g.w < 0.05 {
                            continue;
                        }
                        let q0 = drift(ul, vl, g.age - 3.0);
                        let q = warp(q0, sz * 0.05, sz * 0.22, 47);
                        spots(q, r, sz, 700 + 13 * o as u32 + ((g.id - 15) * 1013) as u32, 0.62, |dv, h| {
                            let key = h;
                            let (h, age) = families::birth(h, self.hours, period);
                            let life = (std::f32::consts::PI * age).sin().powf(1.2);
                            let k0 = families::supply(h, pr) * g.w;
                            let k = k0 * life;
                            if k0 <= 0.0 || (k <= 0.0 && self.catch.is_none()) {
                                return;
                            }
                            let rad = families::width(sz, h) * k.sqrt();
                            {
                                let whole = families::width(sz, h) * k0.sqrt();
                                let at = || crate::grow::spot(d, dv, r);
                                if let Some(m) = &self.catch {
                                    if whole * 1.25 > 0.035 {
                                        let sd = crate::grow::Seed {
                                            d: at(),
                                            base: base_cu,
                                            rad: whole * 1.25,
                                            top: families::growth(whole)
                                                * deepn
                                                * families::height(h)
                                                * 1.1,
                                            life: age,
                                            lean: [
                                                ((uh - ul) * 0.022).clamp(-0.7, 0.7),
                                                ((vh - vl) * 0.022).clamp(-0.7, 0.7),
                                            ],
                                            wind: [0.0; 2],
                                            id: h,
                                            stop: 0.0,
                                            kind: 0,
                                            feet: crate::grow::CUMULUS,
                                        };
                                        let q = dot(dv, dv);
                                        let mut m = m.lock().expect("catch mutex holds no poison");
                                        if m.get(&(key ^ g.id as u32)).is_none_or(|o| q < o.0) {
                                            m.insert(key ^ g.id as u32, (q, sd));
                                        }
                                    }
                                }
                                if let Some(hd) = &self.hold {
                                    if hd.has(at(), false, whole * 1.25) {
                                        near_ = near_.max(
                                            k * (1.0 - (dot(dv, dv) as f32).sqrt() / (rad * 3.2)).max(0.0),
                                        );
                                        return;
                                    }
                                }
                            }
                            if k <= 0.0 {
                                return;
                            }
                            near_ = near_.max(k * (1.0 - (dot(dv, dv) as f32).sqrt() / (rad * 3.2)).max(0.0));
                            let nh = if o < 2 { 8u32 } else { 5 };
                            let (mut hh, mut mm) = (0f32, 0f32);
                            for i in 0..nh {
                                let u = h.wrapping_mul(2654435761).rotate_left(5 * i);
                                let (an, l, s) = if i == 0 {
                                    (0.0, 0.0, 1.0)
                                } else {
                                    (
                                        (u & 255) as f32 * 0.02454,
                                        rad * (0.55 + 0.65 * (u >> 8 & 255) as f32 / 255.0),
                                        0.36 + 0.38 * (u >> 16 & 255) as f32 / 255.0,
                                    )
                                };
                                let (la, lc) = if o < 2 { (2.1, 0.75) } else { (1.45, 0.85) };
                                let x = dot(dv, wl) as f32 - la * l * an.cos();
                                let y = dot(dv, wn) as f32 - lc * l * an.sin();
                                let z = 1.0 - (x * x + y * y) / (rad * s).powi(2);
                                if z > 0.0 {
                                    hh = hh.max(z.powf(0.42) * s.powf(0.8));
                                    mm = 1.0 - (1.0 - mm) * (1.0 - z);
                                }
                            }
                            cu_top = cu_top.max(v * k * hh * families::growth(rad) * deepn * families::height(h));
                            core = core.max(v * mm);
                        });
                    }
                    crowd = crowd.max(near_ * v);
                    shown = shown.max(v);
                }
            }
            if cu_top > 0.0 {
                cu_t = 26.0 * cu_top * (0.6 + 0.4 * cu_top.min(2.5));
            }
        }
        let solid = smooth(0.0, 0.25, cu_top);
        if tl > 0.0 || cu_top > 0.0 || veil > 0.0 {
            let base = (base0 * mix(1.0, 0.85, smooth(0.1, 0.6, sheet))).max(0.25) + hgt;
            let deep_ = hl.max(cu_top).max(if veil > 0.0 { 0.35 } else { 0.0 }).max(0.05);
            c[0] = base;
            c[1] = base + deep_;
            c[2] = (tl + cu_t + veil) / deep_;
            c[10] = heap.max(solid);
            c[15] = core * smooth(0.0, 0.5, cu_t / (cu_t + tl + veil + 0.01));
        } else {
            c[0] = base0.max(0.25) + hgt;
            c[1] = c[0];
            c[2] = 0.0;
        }
        // source: Morning Glory bore cloud scale (~10 km spacing)
        if tx < 3.0 && full < -0.2 && cold < 0.02 && clear <= 0.0 {
            let mut best = 0f32;
            spots(p, r, 1100.0, 921, 0.42, |dv, h| {
                if (h & 255) > 90 {
                    return;
                }
                let an = (h >> 16 & 255) as f32 * 0.02464;
                let (x, y) = (dot(dv, e) as f32, dot(dv, n) as f32);
                let (u, v) = (x * an.cos() + y * an.sin(), y * an.cos() - x * an.sin());
                let v = v + u * u / 1900.0 + 1.6 * noise([u as f64 / 70.0, 0.5, (h & 63) as f64], 922);
                let nr = 1 + (h >> 8 & 3) as i32;
                for i in 0..nr {
                    let w = 1.15 * (0.75f32).powi(i);
                    let q = (v - 10.5 * i as f32) / w;
                    let end = smooth(300.0, 190.0, u.abs() + 40.0 * i as f32);
                    if q.abs() < 1.0 {
                        best = best.max((1.0 - q * q).sqrt() * end * 0.85f32.powi(i));
                    }
                }
            });
            if best > 0.05 && c[2] * (c[1] - c[0]) < 12.0 {
                let m = 0.95;
                let h = 0.62 * best;
                c[0] = m - 0.85 * h;
                c[1] = m + h * (1.0 + 0.08 * gm);
                c[2] = 26.0;
                c[10] = 0.0;
                c[15] = 0.0;
            }
        }
        if hc.low > 0.02 {
            c[0] = 0.5;
            c[1] = hc.low_top;
            c[2] = hc.low / (hc.low_top - 0.5).max(0.1);
            c[10] = 0.7;
            c[15] = 0.0;
        }
        let trop = 8.6 + 6.8 * smooth(278.0, 300.0, ts);
        let lw = (w[0] * 0.4 + w[1] + w[2]) * calm * (1.0 - 0.94 * smooth(288.0, 296.5, ts));
        let rh = 0.55 * smooth(0.72, 1.0, rh1) + 0.45 * smooth(0.70, 1.0, rh2);
        let af = 0.40 * (lw.max(1e-5) * 9.0).ln().clamp(-5.0, 2.4)
            + 0.85 * (rh - 0.45)
            + 0.42 * gx
            + 0.36 * gl
            + 0.17 * gm * (1.0 - 0.45 * smooth(2.0, 7.0, tx as f32))
            + 0.12;
        let fr = soft(af, 0.012 + vm * 0.073 + 0.05 * smooth(2.0, 7.0, tx as f32));
        let mut tf = (5.5 * fr.powf(1.25) * (0.95 * fr.min(2.4)).exp()).min(130.0);
        let sq = if tf > 1.0 && w[1] + w[2] > 0.12 {
            let v = seen(13.0);
            if v > 0.0 {
                v * (smooth(0.0, 0.4, distances(13.0)[0]) - 0.55)
            } else {
                0.0
            }
        } else {
            0.0
        };
        let burst = smooth(0.12, 0.6, w[1] + w[2]) * smooth(0.8, 1.6, fr);
        tf *= (0.9 * sq * burst).exp();
        let topf = (3.0 * w[1] + 6.0 * w[2] + 9.4 * w[3] + 0.08) / (w[1] + w[2] + w[3] + 0.02)
            + 1.1 * (fr - 0.7).clamp(-1.0, 1.4)
            + 0.45 * gm
            + 1.8 * sq * burst
            + 0.5 * gx;
        let cr = 1.15 * f[ch::CR] + (20.0 * w[2] + 12.0 * w[1] + 9.0 * w[3]) * smooth(291.0, 298.0, ts);
        let conv = (1.0 - (-(cr / 12.0).powf(1.15)).exp())
            * smooth(0.42, 0.88, rh1)
            * calm
            * smooth(286.0, 294.0, ts);
        let (mut td, mut dtop, mut an, mut atop, mut acl) = (0f32, 0f32, 0f32, 0f32, 0f32);
        let (mut athick, mut tower, mut shaft, mut halo) = (0f32, 0f32, 0f32, 0f32);
        if conv > 0.006 {
            let crowd = (1.05 * gl + 0.45 * gx - 0.55).exp().min(2.6);
            let sh = [uh - ul, vh - vl];
            let ss = (sh[0] * sh[0] + sh[1] * sh[1]).sqrt().max(1.0);
            let (sx, sy) = (sh[0] / ss, sh[1] / ss);
            let fib = 1.49
                * hour(
                    &|q, s| streak(warp(q, 3.0, 40.0, 58), wh, 7.0, 21.0, tx, 0.34, 61u32.wrapping_add(s)),
                    uh,
                    vh,
                );
            let pouch = {
                let v = 1.0 - smooth(0.12, 0.35, tx as f32);
                if v > 0.0 {
                    v * (0.5 - worley(sc(warp(p, 0.5, 5.0, 66), 1.0 / 2.1), 67).0).max(-0.3)
                } else {
                    0.0
                }
            };
            for (o, (sz, act, radius, count)) in families::STORMS.into_iter().enumerate() {
                let pr = (conv * crowd * act).min(0.97);
                let v = 1.0 - smooth(0.10, 0.25, (tx / sz) as f32);
                if v < 1.0 {
                    an += (1.0 - v) * blend(9.0, [0.35f32, 0.27, 0.23][o] * pr)
                }
                if v <= 0.0 {
                    continue;
                }
                for g in &gb {
                    if g.w < 0.05 {
                        continue;
                    }
                    let q0 = drift(0.6 * ul + 0.4 * uh, 0.6 * vl + 0.4 * vh, g.age - 3.0);
                    let q = warp(q0, sz * 0.022, sz * 0.55, 57);
                    spots(q, r, sz, 800 + 17 * o as u32 + ((g.id - 15) * 1013) as u32, 1.35, |dv, h| {
                        let a = (h & 255) as f32 / 255.0;
                        let k = smooth(0.0, 0.30, pr - a) * g.w;
                        if k <= 0.0 {
                            return;
                        }
                        let b = (h >> 8 & 255) as f32 / 255.0;
                        let (x, y) = (dot(dv, e) as f32, dot(dv, n) as f32);
                        let rad = sz as f32 * (0.26 + 0.18 * b) * (0.3 + 0.7 * k);
                        let (al, ac) = (x * sx + y * sy, x * sy - y * sx);
                        let lean = (ss / 20.0).min(1.4);
                        let zt = trop * [1.0f32, 0.97, 0.78][o] * (0.90 + 0.12 * b) * (0.80 + 0.20 * k);
                        let stop = rad * 0.62 / (0.7 + lean);
                        let run = (2.2 * stop + ss * 3.6 * (1.5 + 1.3 * b)).min(1.15 * sz as f32)
                            * (0.35 + 0.65 * k);
                        let q = crate::anvil::anvil(al, ac, stop, run, h, tx as f32);
                        let far = q.far;
                        if far < 2.7 {
                            halo = halo.max(
                                (1.0 - smooth(1.0, 2.7, far)) * [1.0, 1.0, 0.8][o] * (4.0 * k).min(1.0) * v,
                            );
                            let lid = zt - 0.5 * smooth(0.5, 1.6, far);
                            if lid > atop {
                                atop = lid
                            }
                        }
                        if q.t > 0.0 {
                            let own = if self
                                .storms_held
                                .iter()
                                .any(|q| q.has(crate::grow::spot(d, dv, r), true, 9.0))
                            {
                                mix(0.06, 1.0, smooth(-0.15 * stop, 0.9 * stop, al))
                            } else {
                                1.0
                            };
                            let t = v * k * q.t * [1.0, 1.0, 0.7][o] * own;
                            let ht_ = zt + q.top;
                            if ht_ > atop {
                                atop = ht_;
                            }
                            let hang = smooth(0.15, 0.4, q.e)
                                * smooth(4.2 * stop, 1.6 * stop, (al * al + ac * ac).sqrt());
                            athick = athick.max(q.thick + 1.15 * pouch * hang);
                            an += t;
                            acl = acl.max(smooth(-0.05, 0.3, q.e) * k);
                        }
                        let rc = radius * (0.75 + 0.5 * b) * k.sqrt();
                        let vt = v * (1.0 - smooth(0.22, 0.55, tx as f32 / rc));
                        let mut put = |hh: f32, mm: f32, peak: f32| {
                            if hh > 0.0 && vt > 0.0 {
                                let z = 1.0 + (peak - 1.0) * (hh / 0.93).min(1.0).powf(0.62);
                                dtop = dtop.max(z);
                                td = td.max(vt * k * 190.0 * smooth(0.02, 0.27, mm));
                                tower = tower.max(vt * mm.powf(2.2));
                            }
                        };
                        let at = || crate::grow::spot(d, dv, r);
                        let base_cb = base0.max(0.9) + hgt;
                        if let Some(m) = &self.catch {
                            if k > 0.12 && dot(dv, dv) < 16.0 {
                                let q = dot(dv, dv);
                                let key = h ^ g.id as u32;
                                let mut m = m.lock().expect("catch mutex holds no poison");
                                if m.get(&key).is_none_or(|o| q < o.0) {
                                    let lean = [
                                        ((uh - ul) * 0.010).clamp(-0.35, 0.35),
                                        ((vh - vl) * 0.010).clamp(-0.35, 0.35),
                                    ];
                                    let c0 = at();
                                    let mk = |x: f32, y: f32, w: f32, z: f32, id: u32, kind: u8, life: f32| {
                                        let (px, py) = (x * sx + y * sy, x * sy - y * sx);
                                        crate::grow::Seed {
                                            d: unit(add(add(c0, e, px as f64 / r), n, py as f64 / r)),
                                            base: base_cb,
                                            rad: w,
                                            top: z - base_cb,
                                            life,
                                            lean,
                                            wind: [sx, sy],
                                            id,
                                            stop,
                                            kind,
                                            feet: crate::grow::CUMULUS,
                                        }
                                    };
                                    let peak = (zt + 1.3 * k).min(2.4 + 3.0 * rc);
                                    m.insert(key, (q, mk(0.0, 0.0, rc * 0.82, peak, h, 1, 0.5)));
                                    for i in 1..=count {
                                        let (u, dx, dy, width, peak) = families::follower(h, i, rc, zt);
                                        m.insert(
                                            key.wrapping_add(i * 0x9e3779),
                                            (
                                                q,
                                                mk(
                                                    dx,
                                                    dy,
                                                    width * 0.95,
                                                    peak,
                                                    u,
                                                    2,
                                                    0.35 + 0.2 * (u >> 9 & 255) as f32 / 255.0,
                                                ),
                                            ),
                                        );
                                    }
                                }
                            }
                        }
                        let held = self.storms_held.iter().chain(self.hold.as_ref()).any(|q| q.has(at(), true, 9.0));
                        if !held && al.abs() < 8.0 * rc && ac.abs() < 6.0 * rc {
                            let (hh, mm) = crate::cyclone::clump(h, al, ac, rc, 12, 0.9);
                            put(hh, mm, (zt + 1.3 * smooth(0.80, 0.95, hh) * k).min(1.5 + 2.4 * rc));
                            for i in 1..=count {
                                let (u, dx, dy, width, peak) = families::follower(h, i, rc, zt);
                                let (hh, mm) = crate::cyclone::clump(u, al - dx, ac - dy, width, 7, 1.0);
                                put(hh, mm, peak);
                            }
                        }
                        {
                            let (px, py) = (al - 0.55 * rc, ac);
                            shaft = shaft.max(
                                v * k
                                    * 60.0
                                    * (1.0
                                        - smooth(
                                            0.45,
                                            0.95,
                                            (px * px + py * py).sqrt() / rc * (1.0 + 0.2 * gm),
                                        )),
                            );
                        }
                    });
                }
            }
        }
        let ht = hc.deep;
        let tm = tf + td + ht;
        if tm > 0.02 {
            let wa = [tf / tm, td / tm, ht / tm];
            let ns = smooth(0.0, 0.7, (w[2] + w[3]) / (w[0] + w[1] + w[2] + w[3] + 1e-4) - 0.5);
            let b = mix(mix(1.4, 0.9, warm), 2.8, ns);
            c[3] = wa[0] * b + wa[1] * base0.max(0.9) + wa[2] * hc.base + hgt;
            let t = wa[0] * topf.clamp(b + 0.7, trop) + wa[1] * dtop + wa[2] * hc.top;
            c[4] = t.max(c[3] + 0.3);
            c[5] = tm / (c[4] - c[3]);
            c[9] = (wa[0] * (0.30 + 0.5 * burst) + smooth(0.0, 0.15, wa[1]) + wa[2] * hc.heap).min(1.0);
        } else {
            c[3] = base0.max(0.5) + hgt;
            c[4] = c[3] + 0.3;
        }
        let lee = if tx < 6.0 && spl > 4.0 {
            let q = self.upwind(d, wl);
            smooth(0.7, 2.2, (q[0] * 1e-3).max(0.0) - hgt + 0.5 * q[1].min(1.0)) * smooth(0.35, 0.7, rh1)
        } else {
            0.0
        };
        let vs = seen(8.0);
        let shear = unit(add(add([0.0; 3], wh, ((uh * uh + vh * vh) as f64).sqrt()), wl, -spl as f64));
        let across = unit(cross(d, if lee > 0.3 { wl } else { shear }));
        let patch = smooth(0.5, 1.4, gh - 0.5 * gl + 0.4 * gm + 1.5 * lee);
        let rip = if vs > 0.0 && patch > 0.0 {
            1.49 * hour(
                &|q, s| streak(warp(q, 2.0, 40.0, 84), across, 2.4, 6.0, tx, 0.45, 81u32.wrapping_add(s)),
                0.6 * ul,
                0.6 * vl,
            )
        } else {
            0.0
        };
        let am = 1.9 * (0.5 * rh1 + 0.5 * rh2 - 0.70)
            + 0.20 * (w[1].max(w[2]).max(1e-5) * 14.0).ln().clamp(-3.0, 1.0)
            + 0.50 * gx
            + 0.22 * gl
            + 0.95 * lee
            - 0.50
            - 0.22 * warm;
        let ta = soft(
            am + (0.55 * rip * vs * patch) + 0.22 * patch + 0.20 * gm * (1.0 - 0.4 * patch),
            0.02 + 0.03 * vm + 0.08 * (1.0 - vs),
        ) * calm;
        let (mut ta, mut feather) = (ta, 0f32);
        if ta > 0.15 && tx < 8.0 && ts < 303.0 {
            spots(p, r, 120.0, 901, 0.3, |dv, h| {
                if (h & 255) > 70 {
                    return;
                }
                let b = (h >> 8 & 255) as f32 / 255.0;
                let an = (h >> 16 & 255) as f32 * 0.02464;
                let (x, y) = (dot(dv, e) as f32, dot(dv, n) as f32);
                let (u, v) = (x * an.cos() + y * an.sin(), y * an.cos() - x * an.sin());
                let long = 5.0 + 13.0 * b;
                let wide = 3.0 + 4.0 * b;
                let q = ((u / long).powi(2) + (v / wide).powi(2)).sqrt() * (1.0 + 0.10 * gm);
                ta *= smooth(0.86, 1.04, q);
                feather = feather.max(smooth(
                    0.62,
                    0.15,
                    ((u / long).powi(2) + (2.6 * v / wide).powi(2)).sqrt() + 0.18 * gm,
                ));
            });
        }
        {
            let z = 3.4 + 2.4 * warm + 0.5 * gl + 0.12 * rip * patch * vs + hgt * 0.6;
            let th = 0.25 + 0.35 * ta.min(1.6);
            c[12] = z;
            c[13] = z + th;
            c[14] = if ta > 0.004 { (6.5 * ta.powf(1.3)).min(22.0) / th } else { 0.0 };
        }
        if let Some(g) = &self.relief {
            let [w, cap, wide] = g.lift(d);
            if !g.lee.is_empty() {
                let mo = if g.damp >= 0.0 { g.damp } else { smooth(0.18, 0.45, 0.5 * (rh1 + rh2)) };
                let bend = 0.10 * gx + 0.02 * gm;
                let a = w + bend - mix(0.24, 0.045, mo);
                if a > 0.0 {
                    let th = (2.6 * a).min(1.5);
                    let z = 3.4 + 2.4 * warm + 0.5 * gl + 0.35 * w;
                    let t = 26.0 * a.powf(0.8);
                    if t > c[14] * (c[13] - c[12]) {
                        c[12] = z;
                        c[13] = z + th + 0.02;
                        c[14] = t / (th + 0.02);
                        c[10] = c[10].max(0.0);
                        lens = 1.0;
                    }
                }
                let lcl = wide + 0.75 * base0;
                let up_ = cap - lcl + 0.16 * gm + 0.05;
                if up_ > 0.0 && c[2] * (c[1] - c[0]) < 8.0 {
                    c[0] = lcl - 0.03;
                    c[1] = lcl + up_.max(0.05) + 0.10;
                    c[2] = 34.0
                        * smooth(0.0, 0.10, up_)
                        * (0.55 + 0.45 * smooth(-0.6, 0.9, gm + 0.5 * lumps(1.1, 371)));
                    c[10] = 0.35;
                }
            }
        }
        c[23] = lens;
        let ice_share = smooth(-1.2, 0.8, gh);
        let st = 1.49
            * day(&|q, s| streak(q, wh, 6.0, 60.0, ch_, 0.38, 71u32.wrapping_add(s)), ch::XH, ch::XH2)
            * 0.6
            + if ice_share > 0.0 {
                0.8 * 1.49 * hour(
                    &|q, s| streak(warp(q, 5.0, 60.0, 74), wh, 7.0, 26.0, tx, 0.36, 72u32.wrapping_add(s)),
                    uh,
                    vh,
                )
                * ice_share
            } else { 0.0 };
        let ic = 3.6 * (rh3 - 0.84)
            + 0.40 * (w[3].max(1e-5) * 22.0).ln().clamp(-3.0, 1.8)
            + 0.50 * gh
            + 0.30 * gx
            + 0.36 * st
            + 0.17 * gm
            - 0.14
            - 0.24 * warm;
        let ti = (1.25 * soft(ic, 0.03 + vm * 0.02).powf(1.35)).min(5.0) * calm;
        let ti = ti * (1.0 - smooth(0.0, 0.42, halo));
        let (ti, tuft) = if ti > 0.002 && tx < 1.2 {
            let v = 1.0 - smooth(0.35, 1.2, tx as f32);
            let th_ = 1.49
                * hour(
                    &|q, s| streak(warp(q, 1.4, 11.0, 77), wh, 8.0, 5.5, tx, 0.30, 75u32.wrapping_add(s)),
                    uh,
                    vh,
                );
            let tf_ = 1.49 * hour(&|q, s| fbm(q, 4.5, 0.4, tx, 0.5, 76u32.wrapping_add(s)).0, uh, vh);
            let a = 1.05 * th_ + 0.55 * tf_;
            let thin = v * (1.0 - smooth(1.5, 4.5, ti));
            (ti * mix(1.0, (1.15 * a - 0.80).exp().min(4.5), thin), thin)
        } else {
            (ti, 0.0)
        };
        let ti = ti + 1.4 * feather;
        let hi_ = hc.ice;
        let hi = ti + an + hi_;
        {
            let ta_ = trop - 1.6 + 0.35 * gh;
            let s = smooth(0.0, 0.95, acl);
            let lid = if atop > 0.0 { atop } else { ta_ };
            let over = s.max(smooth(0.42, 0.74, halo));
            let (mut top, keep) = one_sheet(ta_, lid, over);
            if hi_ > 0.0 {
                top = mix(top, hc.ice_top, hi_ / (hi + 1e-6))
            }
            let th = 0.45
                + 1.15 * tuft * (ti / (hi + 1e-4))
                + (athick - 0.3).max(0.0) * (an / (an + ti + 0.01))
                + 1.2 * ti / (ti + 3.0);
            let th = mix(th, hc.ice_thick.max(0.2), hi_ / (hi + 1e-6));
            c[6] = top - th;
            c[7] = top;
            c[8] = if hi * keep > 0.004 { hi * keep / th } else { 0.0 };
        }
        {
            let (pe, pn) = (e, n);
            let _ = (pe, pn);
            c[20] = uh - ul;
            c[21] = vh - vl;
        }
        c[11] = shaft + hc.rain;
        c[22] = tower * smooth(0.0, 0.3, td / (td + tf + 0.01));
        hold_water(&mut c, f[ch::VAPOUR], ts);
        c
    }
}

#[cfg(test)]
mod tests {
    use super::one_sheet;

    #[test]
    fn hangs_no_ice_between_a_high_veil_and_a_low_anvil() {
        for i in 0..=100 {
            let (top, keep) = one_sheet(14.0, 9.0, i as f32 / 100.0);
            assert!(keep < 1e-3 || top > 13.9 || top < 9.1, "{top} km keeps {keep}");
            let (near, all) = one_sheet(14.0, 13.6, i as f32 / 100.0);
            assert!((near - (14.0 - 0.4 * i as f32 / 100.0)).abs() < 1e-4 && all == 1.0);
        }
        assert_eq!([one_sheet(14.0, 9.0, 0.0), one_sheet(14.0, 9.0, 1.0)], [(14.0, 1.0), (9.0, 1.0)]);
    }
}
