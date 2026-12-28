use super::{math::*, mats::*};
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
/// A line of half width w at every whole number; returns 0..1, held at its mean when finer than the footprint.
fn line(x: f64, w: f64, foot: f64) -> f64 {
    let d = (x - x.round()).abs();
    let e = foot.max(1e-6);
    let sharp = 1.0 - step(w - e * 0.5, w + e * 0.5, d);
    mix(sharp, 2.0 * w, step(0.3, 0.9, foot))
}
fn h2(i: f64, j: f64, s: u64) -> f64 {
    unit(hash2(((i as i64 as u64) << 32) ^ (j as i64 as u64 & 0xffffffff), s))
}

#[allow(clippy::too_many_arguments)]
pub fn skin(mt: &Mat, band: &Band, p: V, uv: (f64, f64), tu: V, tv: V, ng: V, n: V, foot: f64, seed: u64) -> Surf {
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
                rho *= 1.0 + 0.25 * grime(0.7, 0.7)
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
            rho *= (1.0 - 0.45 * seam) * (1.0 + 0.10 * (id - 0.5));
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
            let d = clamp(0.25 + 0.35 * grime(0.6, 0.12), 0.0, 1.0) * worn;
            rho = rho * V::all(1.0).mix(band.rho(&[0.4, 0.62, 0.76, 0.86, 0.95, 1.0, 1.0, 1.0]), d)
        }
        Pat::Foil => {
            let q = v(u / z, w / z, seed as f64);
            let (a, b, id) = cells(q * 1.7 + V::all(0.4) * noise(q * 2.0, 5), 11);
            let k = near(z * 0.3);
            let h = |s: u64| unit(hash2(id as u64, s)) - 0.5;
            tilt = (0.55 * h(1) * k + 0.25 * k * noise(q * 6.0, 2), 0.55 * h(2) * k + 0.25 * k * noise(q * 6.0, 4));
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
            rho = bare.mix(growth, g) * clamp(1.0 + 0.22 * fbm(q * 5.0, 4, 0.55, foot * 6.5, 63), 0.4, 1.6);
            let b = |o: f64| (0.05 + 0.16 * g) * fbm(q * 4.0 + V::all(o), 5, 0.75, foot * 5.2, 64);
            tilt = (b(0.0), b(9.0));
            s.rough = mix(0.4, 0.95, g)
        }
        Pat::Leaf => {
            let own = unit(hash2(seed, 5));
            let warm = band.rho(&[0.03, 0.04, 0.125, 0.11, 0.45, 0.25, 0.09, 0.03]);
            rho = rho.mix(warm, 0.75 * own * own)
                * (0.70 + 0.7 * unit(hash2(seed, 6)))
                * clamp(1.0 + 0.35 * noise(p * 0.6, 71) + 0.3 * noise(p * 5.0, 72), 0.4, 1.9);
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
            tilt.1 = 0.45 * k * (x - 0.5);
            let g = |o: f64| 0.16 * fbm(v(u / z * 0.9 + o, w / z * 0.9, 4.0), 5, 0.6, f, 87);
            tilt.0 += g(0.0);
            tilt.1 += g(9.0);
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
