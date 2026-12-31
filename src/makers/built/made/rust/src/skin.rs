use crate::{base::math::*, band::{Band, BandKind}, finish::{Mat, Pat}};
#[derive(Clone, Copy)]
pub struct Surf {
    pub rho: V,
    pub f0: V,
    pub metal: bool,
    pub rough: f64,
    pub n: V,
    pub glow: V,
    pub temp: f64,
    pub clear: bool,
    pub thru: f64,
    pub dust: bool,
    pub listed: bool,
    pub absorb: f64,
}
/// A line of half width w at every whole number; returns the share of the footprint it covers.
fn line(x: f64, w: f64, foot: f64) -> f64 {
    let d = (x - x.round()).abs();
    let e = foot.max(1e-6);
    let sharp = ((d + e * 0.5).min(w) - (d - e * 0.5).max(-w)).max(0.0) / e;
    mix(sharp, 2.0 * w, step(0.3, 0.9, foot))
}
fn h2(i: f64, j: f64, s: u64) -> f64 {
    unit(hash2(((i as i64 as u64) << 32) ^ (j as i64 as u64 & 0xffffffff), s))
}

#[allow(clippy::too_many_arguments)]
pub fn skin<const CRAFT: bool>(mt: &Mat, band: &Band<CRAFT>, p: V, uv: (f64, f64), tu: V, tv: V, ng: V, n: V, foot: f64, seed: u64) -> Surf {
    let mut rho = band.rho(&mt.rho);
    let mut s = Surf {
        rho,
        f0: V::all(mt.f0),
        metal: mt.metal,
        rough: mt.rough,
        n,
        glow: V::default(),
        temp: mt.temp,
        clear: false,
        thru: 0.0,
        dust: false,
        listed: mt.listed,
        absorb: 0.0,
    };
    let (u, w) = uv;
    let z = mt.size;
    let f = foot / z;
    let mut tilt = (0.0, 0.0);
    let worn = mt.worn;
    let near = |x: f64| 1.0 - step(0.2, 0.8, foot / x);
    let grime = |a: f64, b: f64| -> f64 { fbm(v(u * a, w * b, seed as f64 * 0.37), 4, 0.55, foot * a.max(b), 91) };
    match mt.pat {
        Pat::Plain => {
            rho *= 1.0 + 0.10 * worn * grime(0.8, 0.8);
            s.rough *= 1.0 + 0.3 * grime(3.0, 3.0)
        }
        Pat::Panel | Pat::Wall | Pat::Tank => {
            let (a, b) = (u / z, w / (z * 1.7));
            let row = b.floor();
            let a2 = a + if (row as i64) & 1 == 0 { 0.0 } else { 0.37 };
            let id = h2(a2.floor(), row, seed ^ 5);
            let fade = 1.0 - step(0.6, 2.0, f);
            let k = if mt.pat == Pat::Panel { 1.0 } else { 0.15 };
            rho *= 1.0 + (id - 0.5) * 0.22 * k * fade * (0.4 + worn);
            s.rough *= 1.0 + (h2(a2.floor(), row, seed ^ 9) - 0.5) * 0.5 * k * fade;
            let seam = line(a2, 0.0045, f).max(line(b, 0.0028, f)) * k;
            let ea = (a2 - a2.round()).abs() * z;
            let eb = (b - b.round()).abs() * z * 1.7;
            let gap = 0.035 * z.min(3.0);
            let bolt = if near(0.03 * z) > 0.0 && k == 1.0 {
                let g = |along: f64, off: f64| {
                    let t = along / (z / 9.0);
                    let d = (((t - t.round()) * z / 9.0).powi(2) + (off - gap).powi(2)).sqrt();
                    1.0 - step(0.006 * z.min(3.0), 0.009 * z.min(3.0), d)
                };
                g(w, ea).max(g(u, eb)) * near(0.03 * z)
            } else {
                0.0
            };
            rho *= 1.0 - 0.72 * seam - 0.25 * bolt;
            let run = grime(1.6 / z.min(4.0), 0.22 / z.min(4.0));
            let blot = grime(0.5 / z.min(6.0), 0.5 / z.min(6.0));
            let dirt = clamp(0.5 + 0.9 * run + 0.6 * blot, 0.0, 1.4) * worn;
            let tan = band.rho(&[0.3, 0.55, 0.72, 0.85, 0.95, 1.0, 1.0, 1.0]);
            rho = rho * (V::all(1.0).mix(tan, clamp(dirt * 0.55, 0.0, 1.0))) * (1.0 - 0.18 * dirt);
            tilt = (
                0.012 * fbm(v(u / z * 1.3, w / z * 1.3, id * 9.0), 3, 0.5, f, 7) * k,
                0.012 * fbm(v(u / z * 1.3 + 40.0, w / z * 1.3, id * 9.0), 3, 0.5, f, 7) * k,
            );
            if mt.pat != Pat::Panel {
                let g = |o: f64| 0.18 * fbm(v(u * 3.0 + o, w * 3.0, 2.0), 4, 0.6, foot * 3.0, 17);
                tilt = (g(0.0), g(33.0));
                rho *= 1.0 + 0.7143 * worn * grime(0.7, 0.7)
            }
        }
        Pat::Blanket => {
            let (a, b) = (u / z, w / z);
            let id = h2(a.floor(), b.floor(), seed);
            let (x, y) = (a - a.floor() - 0.5, b - b.floor() - 0.5);
            let k = near(z * 0.6);
            let puff = 0.22 * k;
            tilt = (puff * (2.0 * x).powi(3) * 2.0, puff * (2.0 * y).powi(3) * 2.0);
            let q = v(u * 5.0, w * 5.0, id * 30.0);
            let wr = 0.30 * near(0.15);
            tilt.0 += wr * fbm(q, 4, 0.6, foot * 5.0, 3);
            tilt.1 += wr * fbm(q + v(50., 7., 0.), 4, 0.6, foot * 5.0, 3);
            let seam = line(a, 0.008, f).max(line(b, 0.008, f));
            rho *= (1.0 - 0.45 * seam) * (1.0 + 0.10 * (id - 0.5) * (1.0 - step(0.6, 2.0, f)));
            let d = clamp(0.45 + grime(0.35, 0.35) + 0.5 * grime(1.7, 0.3), 0.0, 1.3) * worn;
            rho = rho * V::all(1.0).mix(band.rho(&[0.35, 0.60, 0.76, 0.88, 0.96, 1.0, 1.0, 1.0]), d * 0.8)
        }
        Pat::Cells => {
            let (a, b) = (u / z, w / z);
            let k = 1.0 - step(0.25, 0.9, f);
            let (x, y) = ((a - a.round()).abs(), (b - b.round()).abs());
            let gap = line(a, 0.022, f).max(line(b, 0.022, f));
            let corner = if x + y < 0.14 { k } else { 0.0 };
            let bus = line(a * 3.0 + 0.5, 0.02, f * 3.0) * 0.6;
            let id = h2((a + 0.5).floor(), (b + 0.5).floor(), seed);
            let big = line(u / (z * 14.0), 0.012, f / 14.0).max(line(w / (z * 26.0), 0.008, f / 26.0));
            let silver = band.rho(&[0.5, 0.55, 0.56, 0.56, 0.6, 0.6, 0.6, 0.3]);
            let tone = 1.0 + 0.5 * (id - 0.5) * k;
            rho = (rho * tone).mix(silver, clamp(gap.max(corner) * 0.55 + bus * 0.35, 0.0, 1.0)).mix(V::all(0.10), big);
            let str_id = h2((u / (z * 14.0)).round(), (w / (z * 26.0)).round(), seed ^ 77);
            tilt = (
                0.012 * (id - 0.5) * k + 0.02 * (str_id - 0.5),
                0.012 * (h2((b + 0.5).floor(), (a + 0.5).floor(), seed) - 0.5) * k,
            )
        }
        Pat::Radiator => {
            let a = u / z;
            let tube = line(a, 0.12, f);
            let b = w / (z * 14.0);
            let gap = line(b, 0.004, f / 14.0);
            let id = h2(b.floor(), (u / (z * 9.0)).floor(), seed);
            rho *= (1.0 - 0.8 * gap) * (1.0 + 0.06 * (id - 0.5)) * (1.0 - 0.05 * tube);
            let x = a - a.round();
            tilt.0 = if x.abs() < 0.12 { x * 3.0 * near(z * 0.2) } else { 0.0 };
            let dirt = grime(0.6, 0.12);
            let d = clamp(if CRAFT { 0.3 + dirt } else { 0.25 + 0.35 * dirt }, 0.0, 1.0) * worn;
            rho = rho * V::all(1.0).mix(band.rho(&[0.4, 0.62, 0.76, 0.86, 0.95, 1.0, 1.0, 1.0]), d)
        }
        Pat::Foil => {
            let x = if CRAFT { u / z + 0.8 * noise(v(u * 6.0, w * 6.0, 2.0), 72) } else { u / z };
            let q = v(x, w / z, seed as f64);
            let (a, b, id) = cells(q * 1.7 + V::all(0.4) * noise(q * 2.0, 5), 11);
            let k = near(z * 0.3);
            let h = |s: u64| unit(hash2(id as u64, s)) - 0.5;
            tilt = (0.55 * h(1) * k + 0.25 * k * noise(q * 6.0, 2), 0.55 * h(2) * k + 0.25 * k * noise(q * 6.0, 4));
            if CRAFT {
                let sag = 0.45 * noise(v(u * 1.7, w * 1.1, 3.0), 71) * near(0.5);
                tilt.0 += sag;
                tilt.1 += 0.7 * sag;
                rho *= 1.0 - 0.35 * line(u / 0.62, 0.012, foot / 0.62).max(line(w / 0.85, 0.008, foot / 0.85));
            }
            s.rough += 0.10 * step(0.0, 0.2, 0.12 - (b - a)) * k + (1.0 - k) * 0.3
        }
        Pat::Cloth => {
            tilt = (0.10 * fbm(v(u / z, w / z, 0.0), 4, 0.6, f, 5), 0.10 * fbm(v(u / z, w / z, 9.0), 4, 0.6, f, 5));
            rho *= 1.0 - 0.3 * line(w / z, 0.02, f);
            s.thru = 0.25
        }
        Pat::Mirror => {
            tilt = (0.004 * fbm(v(u / z, w / z, 0.0), 3, 0.6, f, 5), 0.004 * fbm(v(u / z, w / z, 9.0), 3, 0.6, f, 5));
            let e = line(u / z, 0.004, f).max(line(w / z, 0.004, f));
            rho *= 1.0 - 0.7 * e
        }
        Pat::Regolith => {
            let g = |o: f64| {
                let q = p + V::all(o);
                0.42 * fbm(q * 0.9, 5, 0.70, foot * 0.9, 21) + 0.75 * fbm(q * 14.0, 6, 0.86, foot * 14.0, 22)
            };
            let k = 0.30;
            tilt = (k * g(0.0), k * g(71.3));
            rho *= 1.0 + 0.16 * fbm(p * 0.05, 6, 0.6, foot * 0.05, 8) + 0.10 * fbm(p * 7.0, 4, 0.7, foot * 7.0, 9);
            s.dust = true
        }
        Pat::Printed => {
            let wob = 0.25 * fbm(v(u / z * 0.4, w / z * 0.15, 3.0), 3, 0.5, f, 6);
            let a = w / z + wob;
            let x = a - a.floor() - 0.5;
            let k = 1.0 - step(0.15, 0.6, f);
            tilt.1 = 1.1 * x * k;
            let id = h2(a.floor(), 1.0, seed);
            rho *= (1.0 + 0.22 * (id - 0.5) * k) * (1.0 - 0.35 * k * step(0.40, 0.5, x.abs()));
            let g =
                |o: f64| 0.18 * fbm(v(u * 6.0 / z.max(0.3) + o, w * 6.0 / z.max(0.3), 1.0), 4, 0.6, foot * 6.0 / z.max(0.3), 12);
            tilt.0 += g(0.0);
            tilt.1 += g(9.0);
            rho *= 1.0 + 0.25 * grime(0.25 / z.max(0.3), 0.25 / z.max(0.3))
        }
        Pat::Rock | Pat::Bark => {
            let q = p / z;
            let k = if mt.pat == Pat::Bark { v(6., 6., 1.0) } else { v(1., 1., 1.6) };
            let g = |o: f64| 0.5 * fbm(q * k + V::all(o), 8, 0.72, f, 31);
            tilt = (g(0.0), g(50.0));
            let l = fbm(v(q.0 * 0.3, q.1 * 0.3, q.2 * 2.2) + V::all(0.4 * noise(q, 3)), 5, 0.6, f * 2.0, 14);
            rho *= clamp(1.0 + 0.35 * l, 0.4, 1.8)
        }
        Pat::Grass => {
            let g = |o: f64| 0.55 * fbm(p * 2.2 + V::all(o), 5, 0.85, foot * 2.2, 41);
            tilt = (g(0.0), g(50.0));
            let patch = fbm(p * 0.02, 6, 0.6, foot * 0.02, 44);
            let dry = step(-0.1, 0.7, patch + 0.3 * noise(p * 0.004, 4));
            let straw = band.rho(&[0.05, 0.09, 0.16, 0.19, 0.36, 0.38, 0.3, 0.05]);
            rho = rho.mix(straw, 0.65 * dry) * clamp(1.0 + 0.5 * fbm(p * 3.0, 4, 0.8, foot * 3.0, 47), 0.3, 2.0);
            s.thru = 0.15
        }
        Pat::Water => {
            let g = |o: f64| 0.06 * fbm(v(p.0 / z + o, p.1 / z * 1.4, p.2 / z), 5, 0.65, f, 51);
            tilt = (g(0.0), g(50.0));
            s.rough = 0.03 + 0.10 * step(0.2, 3.0, f)
        }
        Pat::Fouled => {
            let q = p * 1.3;
            let g = 0.25 + 0.75 * step(-0.6, 0.5, fbm(q, 4, 0.45, foot * 1.3, 61) + 0.55 * ng.2);
            let bare = band.rho(&[0.2, 0.35, 0.42, 0.44, 0.45, 0.4, 0.3, 0.2]);
            let kind = fbm(q * 0.4, 3, 0.5, foot * 0.5, 66);
            let red = band.rho(&[0.06, 0.06, 0.07, 0.24, 0.3, 0.1, 0.05, 0.03]);
            let growth = rho.mix(red, step(0.1, 0.35, kind));
            let (amount, falloff, bumps) = if CRAFT {
                (0.3, 0.6, 0.06 + 0.28 * g)
            } else {
                (0.22, 0.55, 0.05 + 0.16 * g)
            };
            rho = bare.mix(growth, g) * clamp(1.0 + amount * fbm(q * 5.0, 4, falloff, foot * 6.5, 63), 0.4, 1.6);
            let b = |o: f64| bumps * fbm(q * 4.0 + V::all(o), 5, 0.75, foot * 5.2, 64);
            tilt = (b(0.0), b(9.0));
            s.rough = mix(0.4, 0.95, g)
        }
        Pat::Leaf => {
            if !CRAFT {
                let own = unit(hash2(seed, 5));
                let warm = band.rho(&[0.03, 0.04, 0.125, 0.11, 0.45, 0.25, 0.09, 0.03]);
                rho = rho.mix(warm, 0.75 * own * own)
                    * (0.70 + 0.7 * unit(hash2(seed, 6)));
            }
            rho *= clamp(1.0 + 0.35 * noise(p * 0.6, 71) + 0.3 * noise(p * 5.0, 72), 0.4, 1.9);
            let g = |o: f64| 0.5 * fbm(p * 7.0 + V::all(o), 3, 0.8, foot * 7.0, 73);
            tilt = (g(0.0), g(9.0));
            s.thru = 0.38
        }
        Pat::Roof => {
            let (a, b) = (u / z, w / (z * 1.3));
            let id = h2(a.floor(), b.floor(), seed);
            let k = 1.0 - step(0.3, 1.0, f);
            tilt = ((a - a.floor() - 0.5) * 0.9 * k, 0.12 * k);
            rho *= (1.0 + 0.5 * (id - 0.5) * k) * (1.0 - 0.5 * line(b, 0.06, f)) * (1.0 + 0.3 * grime(0.4, 0.4))
        }
        Pat::Road => {
            rho *= 1.0 + 0.3 * grime(0.7, 0.7);
            let g = |o: f64| 0.2 * fbm(p * 4.0 + V::all(o), 4, 0.8, foot * 4.0, 81);
            tilt = (g(0.0), g(9.0))
        }
        Pat::Weave => {
            let a = (u + w * 0.55) / z;
            let b = (u - w * 0.55) / z;
            let k = 1.0 - step(0.2, 0.8, f);
            let over = ((a.floor() + b.floor()) as i64) & 1 == 0;
            let (x, y) = (a - a.floor() - 0.5, b - b.floor() - 0.5);
            if over {
                tilt = (0.9 * x * k, 0.0)
            } else {
                tilt = (0.0, 0.9 * y * k)
            }
            rho *= (1.0 - 0.5 * k * step(0.38, 0.5, x.abs().max(y.abs()))) * (1.0 + 0.3 * grime(0.3 / z, 0.1 / z))
        }
        Pat::Shell => {
            let r = w / z + 0.15 * noise(v(u / z * 0.12, w / z * 0.12, 1.0), 85);
            let k = 1.0 - step(0.1, 0.6, f);
            let x = r - r.floor();
            tilt.1 = (if CRAFT { 0.25 } else { 0.45 }) * k * (x - 0.5);
            if !CRAFT {
                let g = |o: f64| 0.16 * fbm(v(u / z * 0.9 + o, w / z * 0.9, 4.0), 5, 0.6, f, 87);
                tilt.0 += g(0.0);
                tilt.1 += g(9.0);
            }
            let fine = noise(v(r * 7.0, u / z * 0.3, 2.0), 88) * near(z * 0.1);
            rho *= (1.0 + 0.10 * (h2(r.floor(), 3.0, seed) - 0.5) * k + 0.12 * grime(0.4, 0.4) + 0.2 * fine)
                * (1.0 - 0.3 * k * step(0.85, 1.0, x));
            s.thru = 0.12
        }
        Pat::Windows => {
            let (a, b) = (u / 2.4, w / z);
            let (i, j) = (a.floor(), b.floor());
            let (x, y) = (a - i, b - j);
            let k = 1.0 - step(0.35, 1.2, foot / 2.4);
            let flat = h2((i / 4.0).floor(), j, seed ^ 3);
            let own = h2(i, j, seed);
            let inw = if x > 0.12 && x < 0.88 && y > 0.25 && y < 0.85 { 1.0 } else { 0.0 };
            let street = h2((u / 90.0).floor(), (w / 70.0).floor(), seed ^ 8);
            let on = if flat < 0.25 + 0.5 * street && own < 0.85 { 1.0 } else { 0.03 };
            let shade = 0.35 + 0.9 * y * (0.6 + 0.4 * own);
            let mean = 0.42 * 0.46 * (0.25 + 0.5 * street) * 0.9;
            let g = mix(mean, inw * on * shade * (0.4 + 1.2 * flat), k);
            s.glow = band.lamp(mt.glow / PI, mix(2700.0, 4600.0, h2((i / 4.0).floor(), j, seed ^ 21))) * g;
            rho *= mix(0.75, 1.0 - 0.85 * inw, k) * (1.0 + 0.3 * grime(0.05, 0.05));
            s.rough = mix(0.35, if inw > 0.0 { 0.04 } else { 0.6 }, k);
            if inw < 0.5 {
                tilt.0 = 0.1 * k * noise(v(u, w, 0.0), 4)
            }
        }
        Pat::Tiles => {
            let (a, b) = (u / z, w / z);
            let row = b.floor();
            let hex = mt.name.ends_with("sided");
            let (gap, id, ex, ey, k) = {
                let k = near(z * 0.8);
                if hex {
                    let r3 = 0.8660254;
                    let q = v(u / z, w / z / r3, 0.0);
                    let mut best = (9.0, 9.0, 0.0, 0.0, 0.0, 0.0);
                    let j0 = q.1.round();
                    for dj in -1..=1 {
                        let j = j0 + dj as f64;
                        let off = if (j as i64) & 1 == 0 { 0.0 } else { 0.5 };
                        let i0 = (q.0 - off).round();
                        for di in -1..=1 {
                            let i = i0 + di as f64;
                            let (x, y) = (q.0 - off - i, (q.1 - j) * r3);
                            let d = x * x + y * y;
                            if d < best.0 {
                                best = (d, best.0, i, j, x, y)
                            } else if d < best.1 {
                                best.1 = d
                            }
                        }
                    }
                    let e = (best.1 - best.0) * 0.5;
                    (mix(1.0 - step(0.006, 0.02 + f, e), 0.035, step(0.3, 0.9, f)), h2(best.2, best.3, seed), best.4, best.5, k)
                } else {
                    let a2 = a + 0.5 * row;
                    (
                        line(a2, 0.0075, f).max(line(b, 0.0075, f)),
                        h2(a2.floor(), row, seed),
                        a2 - a2.floor() - 0.5,
                        b - row - 0.5,
                        k,
                    )
                }
            };
            let fresh = if id > 0.94 { 1.0 } else { 0.0 };
            let pale = if mt.rho[2] < 0.1 {
                (id - 0.45) * 0.7 + 0.35 * worn * (0.5 + grime(0.7, 0.25)).max(0.0) - 0.45 * fresh
            } else {
                (id - 0.5) * 0.12 - 0.12 * fresh
            };
            rho *= 1.0 + pale * mix(0.25, 1.0, k);
            if mt.rho[2] < 0.1 {
                let salt = band.rho(&[0.10, 0.20, 0.22, 0.235, 0.26, 0.3, 0.3, 0.1]);
                let streak = step(0.12, 0.75, grime(4.0, 0.35)) * worn * 0.38;
                rho = rho.mix(salt, streak)
            }
            rho *= 1.0 - 0.75 * gap;
            s.rough = clamp(s.rough + 0.25 * (id - 0.5) * k + 0.2 * gap, 0.05, 1.0);
            tilt = (
                0.030 * (h2(id * 1e6, 1.0, 5) - 0.5) * k + 0.05 * ex * k,
                0.030 * (h2(id * 1e6, 2.0, 5) - 0.5) * k + 0.05 * ey * k,
            )
        }
        Pat::Weld => {
            let b = w / z;
            let row = b.floor();
            let sheets = h2(row, 3.0, seed);
            // source: a ring of Starship is one coil, 28.3 m round and 1.83 m high; other barrels are of sheets, ESTIMATE
            let sheet = if mt.metal { 15.45 } else { 3.4 };
            let a = u / (z * sheet) + sheets;
            let ring = line(b, 0.006, f);
            let seam = line(a, 0.0075 / sheet, f / sheet);
            let id = h2(a.floor(), row, seed ^ 21);
            let k = 1.0 - step(0.5, 2.0, f);
            let heat = (-((b - b.round()).abs() / 0.03).powi(2)).exp().max((-((a - a.round()).abs() * sheet / 0.034).powi(2)).exp())
                * near(z * 0.1);
            let can = near(z * 0.8);
            let g = |o: f64| fbm(v(u / z * 1.5 + o, w / z * 1.8, id * 3.0 + row), 3, 0.5, f * 1.5, 7);
            let depth = if mt.metal { 0.040 } else { 0.009 };
            tilt = (depth * g(0.0) * can, depth * g(40.0) * can);
            if mt.metal {
                rho *= 1.0 - 0.22 * heat;
                // source: ESTIMATE from photographs of Starship S20 and of the fifth flight: rings of one mill differ little, the mirrored land and sky do the rest
                rho *= (1.0 + 0.03 * (id - 0.5) * k) * (1.0 - 0.10 * ring - 0.07 * seam);
                s.rough = clamp(s.rough * (0.97 + 0.16 * id * k + 0.7 * heat), 0.08, 1.0);
                tilt.1 += 0.06 * ring * can
            } else {
                rho *= 1.0 - 0.10 * ring - 0.07 * seam;
                tilt.1 += 0.05
                    * (if b > b.round() { 1.0 } else { -1.0 })
                    * (-((b - b.round()).abs() / 0.012).powi(2)).exp()
                    * near(z * 0.05)
            }
            let dirt = clamp(0.35 + 0.9 * grime(1.4, 0.10), 0.0, 1.3) * worn;
            rho = rho * V::all(1.0).mix(band.rho(&[0.4, 0.62, 0.72, 0.8, 0.9, 1.0, 1.0, 1.0]), dirt * 0.30);
            s.rough *= 1.0 + 0.25 * grime(2.0, 2.0)
        }
        Pat::Ribs => {
            let a = u / z;
            let x = a - a.round();
            let k = 1.0 - step(0.2, 0.45, f);
            let side = step(0.16, 0.22, x.abs()) * (1.0 - step(0.26, 0.32, x.abs()));
            tilt.0 = 1.1 * side * x.signum() * k;
            rho *= 1.0 - 0.30 * side * k - 0.12 * (1.0 - k);
            s.rough = mix(0.75, s.rough, k);
            let b = w / (z * 5.0);
            rho *= 1.0 - 0.25 * line(b, 0.02, f / 5.0);
            let bolt = {
                let d = ((x * z).powi(2) + (((w / 0.07) - (w / 0.07).round()) * 0.07).powi(2)).sqrt();
                (1.0 - step(0.005, 0.008, d)) * near(0.03)
            };
            rho *= 1.0 - 0.35 * bolt;
            rho *= 1.0 - 0.16 * worn * clamp(0.5 + grime(1.0, 0.2), 0.0, 1.0)
        }
        Pat::Tubes => {
            let a = u / z;
            let x = a - a.round();
            let k = near(z);
            tilt.0 = 1.3 * x * 2.0 * k;
            rho *= 1.0 - 0.45 * step(0.38, 0.5, x.abs()) * k - 0.12 * (1.0 - k);
            s.rough = mix(0.5, s.rough, k);
            rho *= 1.0 + 0.25 * grime(0.8, 1.6)
        }
        Pat::Wound => {
            let q = |t: f64| {
                let a = (u * t.cos() + w * t.sin()) / z;
                (a, a - a.floor())
            };
            let ((a, x), (b, y)) = (q(0.72), q(-0.72));
            let k = near(z * 0.7);
            let over = h2(a.floor(), b.floor(), seed) > 0.5;
            let (g, along) = if over { (x, 0.72f64) } else { (y, -0.72) };
            let e = (g - 0.5) * 0.10 * k;
            tilt = (e * along.cos(), e * along.sin());
            rho *= 1.0 + 0.45 * (h2(if over { a.floor() } else { b.floor() }, 5.0, seed) - 0.4) * k;
            s.rough *= 0.8 + 0.5 * h2(if over { a.floor() } else { b.floor() }, 6.0, seed)
        }
        Pat::Scales => {
            let bend = 0.35 * noise(v(u / z * 0.25, w / z * 0.18, 4.0), 41);
            let b = w / z * 0.8 + bend;
            let j = b.floor();
            let mut best = (9.0, 0.0, 0.0, 0.0);
            for dj in 0..=1 {
                let row = j - dj as f64;
                let a = u / z + 0.5 * (row as i64 & 1) as f64 + 0.18 * h2(row, 2.0, seed);
                let i = a.floor();
                let (x, y) = (a - i - 0.5, b - row);
                let id = h2(i, row, seed);
                let edge = 1.66 - 2.0 * x * x - 0.12 * id;
                if y < edge {
                    best = (y / edge, x, id, edge - y);
                    break;
                }
            }
            let k = near(z * 0.7);
            let (y, x, id, e) = best;
            tilt = (0.5 * x * k, (0.22 * (y - 0.4)) * k);
            let rim = 1.0 - step(0.0, 0.07 + f, e);
            let grow = (y * 9.0 + 2.0 * noise(v(u / z * 2.0, w / z * 2.0, 7.0), 43)).sin() * near(z * 0.08);
            rho *= (1.0 + 0.40 * (id - 0.5) * k + 0.10 * grow) * (1.0 - 0.45 * rim * k) * (1.0 + 0.3 * grime(0.4 / z, 0.4 / z));
            s.rough = clamp(s.rough * (0.8 + 0.5 * id + 0.6 * rim), 0.05, 1.0);
            if mt.rho[2] > 0.4 {
                let film = 0.5 + 0.5 * (n.dot(tu) * 6.0 + id * 4.0 + V(0.0, 2.1, 4.2).0).cos();
                s.f0 = V(0.10 + 0.10 * film, 0.10 + 0.06 * (1.0 - film), 0.09 + 0.10 * (1.0 - film))
            }
        }
        Pat::Veins => {
            let q = v(u / z, w / z, seed as f64 * 0.1);
            let wob = v(noise(q * 1.3, 61), noise(q * 1.3 + V::all(9.0), 61), 0.0) * 0.5;
            let (a, b, _) = cells(q + wob, 62);
            let (c, d, _) = cells(q * 3.1 + wob * 2.0, 63);
            let big = 1.0 - step(0.02, 0.13 + f, b - a);
            let small = (1.0 - step(0.02, 0.12 + f * 3.1, d - c)) * near(z * 0.2);
            let vein = big.max(0.55 * small);
            rho = rho.mix(band.rho(&[0.03, 0.035, 0.03, 0.11, 0.25, 0.12, 0.06, 0.03]), 0.75 * vein);
            let g = |o: f64| 0.16 * fbm(q * 3.0 + V::all(o), 5, 0.65, f * 3.0, 64);
            tilt = (g(0.0), g(30.0));
            rho *= 1.0 + 0.4 * grime(0.7 / z, 0.7 / z);
            s.thru = 0.15
        }
        Pat::Veil => {
            let e = line(u / z, 0.010, f).max(line(w / z, 0.010, f));
            rho *= (1.0 - 0.5 * e) * (1.0 - 0.10 * clamp(0.5 + grime(0.2, 0.05), 0.0, 1.0));
            s.thru = 0.55
        }
        Pat::Drift => {
            let q = p / z;
            let g = |o: f64| 0.5 * fbm(q * v(1., 1., 1.6) + V::all(o), 8, 0.72, f, 31);
            let lie = n.2.abs() + 0.10 * fbm(p / 38.0, 7, 0.62, foot / 38.0, 61) + 0.05 * fbm(p / 1.7, 5, 0.6, foot / 1.7, 62)
                - 0.10 * fbm(q * v(1., 1., 1.6), 4, 0.6, f, 31);
            let k = step(0.895, 0.935, lie);
            tilt = (g(0.0) * (1.0 - 0.88 * k), g(50.0) * (1.0 - 0.88 * k));
            rho *= clamp(1.0 + 0.35 * fbm(v(q.0 * 0.3, q.1 * 0.3, q.2 * 2.2), 5, 0.6, f * 2.0, 14), 0.4, 1.8);
            rho = rho.mix(
                band.rho(&[0.90, 0.93, 0.92, 0.90, 0.78, 0.09, 0.05, 0.01]) * (1.0 + 0.05 * fbm(p * 3.0, 4, 0.6, foot * 3.0, 63)),
                k,
            )
        }
        Pat::Mesh if CRAFT => {}
        Pat::Mesh => {
            let g = |o: f64| 0.5 * fbm(p * 30.0 + V::all(o), 2, 0.7, 0.0, 95);
            tilt = (g(0.0), g(9.0))
        }
        Pat::Grain => {
            let (a, b) = (u / z, w / z);
            let k = 1.0 - step(0.2, 0.8, f);
            let ring = (a * 9.0 + 2.5 * noise(v(a * 1.2, b * 0.13, seed as f64), 96)).sin();
            let id = h2(a.floor(), 0.0, seed);
            rho *= (1.0 + 0.30 * (id - 0.5) * (1.0 - step(0.5, 1.5, f)))
                * (1.0 + 0.16 * ring * k)
                * (1.0 - 0.55 * line(a, 0.02, f))
                * (1.0 + 0.3 * grime(0.7, 3.0) * worn);
            tilt.0 = 0.10 * ring * k
        }
        Pat::Glass => s.clear = true,
        Pat::Lamp => s.glow = band.lamp(mt.glow / PI, mt.kelvin),
    }
    if mt.glow > 0.0 && mt.pat != Pat::Lamp && mt.pat != Pat::Windows {
        s.glow = band.lamp(mt.glow / PI, mt.kelvin)
    }
    if CRAFT {
        if mt.temp > 650.0 && band.kind != BandKind::Thermal && mt.glow <= 0.0 {
            let e = V::all(1.0) - rho.map(|x| x.min(1.0));
            let t = if mt.wear.hot > 0.0 {
                let q = (p.0 * p.0 + (p.1 + 0.35 * mt.wear.hot).powi(2)).sqrt() / mt.wear.hot;
                mt.temp * (1.0 - 0.17 * q * q + 0.03 * fbm(p * 3.0, 5, 0.6, foot * 3.0, 201)).max(0.4)
            } else {
                mt.temp
            };
            s.glow = s.glow + band.body(t) * e
        }
        let we = &mt.wear;
        if we.soot > 0.0 && p.2 < we.sz.1 {
            let h = clamp((p.2 - we.sz.0) / (we.sz.1 - we.sz.0), 0.0, 1.0);
            let run = 1.25 * fbm(v(p.0 * 2.6, p.1 * 2.6, p.2 * 0.030 + seed as f64), 5, 0.66, foot * 2.6, 131);
            let blot = fbm(p * 0.35, 4, 0.6, foot * 0.35, 133);
            let c = clamp(we.soot * (1.25 * (1.0 - h).powf(0.8) + 0.7 * run * (1.0 - h * 0.7) + 0.08 * blot - 0.10), 0.0, 0.93);
            let coal = band.rho(&[0.030, 0.034, 0.037, 0.041, 0.05, 0.07, 0.08, 0.06]);
            if mt.metal {
                s.metal = c < 0.55;
            }
            rho = rho.mix(coal, c);
            s.rough = mix(s.rough, 0.88, c)
        }
        if we.char_ > 0.0 {
            let side = if we.wind.len() < 0.1 {
                1.0
            } else {
                step(-0.25, 0.45, ng.dot(we.wind) * 0.0 + (p - v(0., 0., p.2)).norm().dot(we.wind))
            };
            let run = fbm(v(p.0 * 1.6, p.1 * 1.6, p.2 * 0.28), 5, 0.65, foot * 1.6, 141);
            let c = clamp(we.char_ * (0.35 + 0.75 * side + 0.75 * run), 0.0, 0.95);
            let burnt = band.rho(&[0.035, 0.045, 0.055, 0.072, 0.11, 0.18, 0.2, 0.07]);
            let tan = band.rho(&[0.08, 0.15, 0.21, 0.29, 0.38, 0.4, 0.35, 0.08]);
            rho = rho.mix(tan, step(0.05, 0.4, c)).mix(burnt, step(0.35, 0.85, c));
            s.metal = s.metal && c < 0.3;
            s.rough = mix(s.rough, 0.85, c)
        }
        if we.frost > 0.0 && p.2 > we.fz.0 && p.2 < we.fz.1 {
            let edge = ((p.2 - we.fz.0).min(we.fz.1 - p.2) / 0.5).min(1.0);
            let run = fbm(v(p.0 * 1.3, p.1 * 1.3, p.2 * 0.22), 6, 0.62, foot * 1.3, 151);
            let fine = fbm(p * 5.0, 5, 0.75, foot * 5.0, 153);
            let c = clamp(we.frost * (1.5 * edge - 0.35 + 1.1 * run + 0.35 * fine), 0.0, 1.0);
            let ice = band.rho(&[0.80, 0.85, 0.86, 0.85, 0.80, 0.25, 0.15, 0.04]) * (0.92 + 0.12 * fine);
            let c = step(0.1, 0.6, c);
            rho = rho.mix(ice, c);
            if c > 0.4 {
                s.metal = false;
                s.f0 = V::all(0.02)
            }
            s.rough = mix(s.rough, 0.85, c);
            let g = |o: f64| 0.5 * fbm(p * 7.0 + V::all(o), 5, 0.75, foot * 7.0, 155);
            tilt.0 += c * g(0.0);
            tilt.1 += c * g(21.0)
        }
        if we.blue > 0.0 {
            let h = 0.5 + 0.5 * (p.2 * 5.0 + 1.5 * fbm(p * 1.5, 3, 0.6, foot * 1.5, 161)).sin();
            let straw = V(0.95, 0.72, 0.45);
            let blue = V(0.50, 0.58, 0.85);
            rho = rho * V::all(1.0).mix(straw.mix(blue, h), we.blue * 0.55)
        }
        if we.age > 0.0 {
            let q = p * 1.0;
            let (d, _, id) = cells(q * 7.0, 171);
            let pit = (1.0 - step(0.05, 0.10, d)) * if (id & 7) == 0 { near(0.05) } else { 0.0 };
            let dull = clamp(we.age * (0.7 + 0.6 * fbm(q * 0.6, 5, 0.6, foot * 0.6, 173)), 0.0, 1.0);
            let dust = band.rho(&[0.07, 0.12, 0.155, 0.19, 0.25, 0.3, 0.3, 0.06]);
            rho = rho.mix(dust, dull * 0.62) * (1.0 - 0.7 * pit);
            if dull > 0.75 {
                s.metal = false
            }
            s.rough = mix(s.rough, 0.9, dull)
        }
    }
    let l = (tilt.0 * tilt.0 + tilt.1 * tilt.1).sqrt();
    if l > 1.2 {
        tilt.0 *= 1.2 / l;
        tilt.1 *= 1.2 / l
    }
    s.n = (s.n - tu * tilt.0 - tv * tilt.1).norm();
    let cap = 0.97;
    s.rho = rho.map(|x| clamp(x, 0.0, cap));
    if mt.metal {
        s.f0 = s.rho
    }
    s.rough = clamp(s.rough, 0.02, 1.0);
    s.absorb = 1.0 - (mt.rho[2] * 0.5 + mt.rho[4] * 0.5);
    s
}

#[cfg(test)]
mod tests {
    use super::line;
    #[test]
    fn a_line_finer_than_the_footprint_keeps_its_share() {
        for foot in [0.001, 0.02, 0.1, 0.25, 0.5, 2.0] {
            for w in [0.0028, 0.022, 0.12] {
                let n = 20000;
                let mean = (0..n).map(|i| line(i as f64 / n as f64, w, foot)).sum::<f64>() / n as f64;
                assert!((mean / (2.0 * w) - 1.0).abs() < 0.03, "{foot} {w} {mean}")
            }
        }
    }
}
