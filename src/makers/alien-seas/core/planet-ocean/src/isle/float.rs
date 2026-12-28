use super::plan::*;
use crate::core::*;
use std::f32::consts::{PI, TAU};

#[derive(Clone, Debug, Default)]
pub struct Books {
    pub name: String,
    pub land: f32,
    pub shelf: f32,
    pub above: f32,
    pub below: f32,
    pub rock: f32,
    pub pore: f32,
    pub soil: f32,
    pub green: f32,
    pub walls: f32,
    pub weight: f32,
    pub pushed: f32,
    pub gas: f32,
    pub quills: usize,
    pub offered: usize,
    pub lift: f32,
    pub left: f32,
    pub flooded: f32,
    pub sunk: f32,
    pub lean: [f32; 2],
    pub draught: f32,
    pub up: f32,
    pub gm: f32,
    pub heave: f32,
    pub roll: f32,
    pub ride: Vec<[f32; 3]>,
    pub freeboard: f32,
    pub lens: f32,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Trim {
    pub sunk: f32,
    pub tx: f32,
    pub ty: f32,
}
impl Trim {
    #[inline]
    pub fn z(&self, p: V3) -> f32 {
        p[2] - self.sunk + self.tx * p[0] + self.ty * p[1]
    }
}
struct Cells {
    p: Vec<V3>,
    v: f32,
    top: Vec<[f32; 3]>,
}
fn cells_of(p: &Plan, h: f32) -> Cells {
    let r = p.room();
    let (nx, ny) = ((2.0 * r[0] / h) as usize, (2.0 * r[1] / h) as usize);
    let mut rows: Vec<(Vec<V3>, Vec<[f32; 3]>)> = vec![Default::default(); ny];
    par(&mut rows, 1, |j, o| {
        let y = -r[1] + (j as f32 + 0.5) * h;
        for i in 0..nx {
            let x = -r[0] + (i as f32 + 0.5) * h;
            let c = p.col(x, y);
            if c.top < -c.bot {
                continue;
            }
            let n = ((r[2] + r[3]) / h) as usize;
            let mut high = -99f32;
            for k in 0..n {
                let z = -r[3] + (k as f32 + 0.5) * h;
                if p.at(&c, [x, y, z], h) > 0.0 {
                    o[0].0.push([x, y, z]);
                    high = z;
                }
            }
            if high > -99.0 {
                o[0].1.push([x, y, high]);
            }
        }
    });
    let mut c = Cells { p: vec![], v: h * h * h, top: vec![] };
    for (a, b) in rows {
        c.p.extend(a);
        c.top.extend(b);
    }
    c
}

fn sums(p: &Plan, c: &Cells, q: &[Quill], t: Trim, salt: f32, flooded: f32, h: f32) -> ([f64; 8], Books) {
    let s = p.stuff;
    let mut b = Books::default();
    let (mut w, mut wx, mut wy, mut wz, mut l, mut lx, mut ly, mut lz) =
        (0f64, 0f64, 0f64, 0f64, 0f64, 0f64, 0f64, 0f64);
    let mut pull = |k: f32, a: V3| {
        w += k as f64;
        wx += (k * a[0]) as f64;
        wy += (k * a[1]) as f64;
        wz += k as f64 * a[2] as f64;
    };
    let mut push = |k: f32, a: V3| {
        l += k as f64;
        lx += (k * a[0]) as f64;
        ly += (k * a[1]) as f64;
        lz += k as f64 * a[2] as f64;
    };
    for a in &c.p {
        let wet = sat(0.5 - t.z(*a) / h);
        let (dry, sea) = (c.v * (1.0 - wet), c.v * wet);
        b.above += dry;
        b.below += sea;
        let rock = s.dry * c.v;
        let mut pore = 1000.0 * s.damp * dry + salt * (s.open - s.gas).max(0.0) * sea;
        if p.body == Body::Disc {
            pore = 1000.0 * flooded * 0.88 * c.v * sat(0.5 - a[2] / h);
        }
        b.rock += rock;
        b.pore += pore;
        pull(rock + pore, *a);
        push(salt * sea, *a);
        b.pushed += sea;
    }
    let da = h * h;
    for a in &c.top {
        let z = t.z(*a);
        if z > 0.2 {
            b.land += da;
            b.up = b.up.max(z);
            let (so, g) = (p.soil * da * smooth(0.4, 3.0, z), p.green * da * smooth(0.4, 3.0, z));
            b.soil += so;
            b.green += g;
            pull(so + g, *a);
        } else if z > -8.0 {
            b.shelf += da;
        }
    }
    for k in q {
        let m = [k.at[0], k.at[1], k.at[2] - 0.5 * k.len];
        let gas = k.gas();
        b.gas += gas;
        b.walls += k.wall();
        if gas > 0.0 {
            b.quills += 1;
        }
        b.draught = b.draught.max(-t.z([k.at[0], k.at[1], k.at[2] - k.len]));
        let bulk = gas / 0.86 + if k.broken { 0.0 } else { k.wall() / 1900.0 };
        pull(k.wall() + gas * 5.0 + (bulk - gas - k.wall() / 1900.0).max(0.0) * salt, m);
        push(salt * bulk * k.sunk(), [m[0], m[1], m[2] - 0.5 * k.at[2].max(0.0)]);
        b.pushed += bulk * k.sunk();
    }
    for a in &c.p {
        b.draught = b.draught.max(-t.z(*a));
    }
    for x in [&mut b.rock, &mut b.pore, &mut b.soil, &mut b.green, &mut b.walls] {
        *x *= 1e-3;
    }
    b.weight = (w * 1e-3) as f32;
    b.lift = (l * 1e-3) as f32;
    ([w, wx, wy, wz, l, lx, ly, lz], b)
}
pub fn settle(p: &Plan, salt: f32, g: f32) -> (Books, Trim, Vec<Quill>) {
    let h = if p.a > 60.0 { 2.4 } else { 1.0 };
    let c = cells_of(p, h);
    let all = p.quills();
    let offered = all.len();
    let mut q = all.clone();
    let mut t = Trim::default();
    let mut flooded = 0.0;
    if p.quill > 0.0 {
        let need = {
            let s = sums(p, &c, &[], t, salt, 0.0, h).1;
            (s.weight - s.lift) * 1e3
        };
        let mut order: Vec<usize> = (0..all.len()).collect();
        order.sort_by_key(|i| all[*i].id ^ 0x5a5a);
        let (mut have, mut keep) = (0.0, vec![false; all.len()]);
        order.sort_by_key(|i| all[*i].at[2] < 0.0);
        for i in order {
            if have >= need && all[i].at[2] < 0.0 {
                break;
            }
            let k = Quill {
                len: if all[i].broken { all[i].len / 0.12 } else { all[i].len },
                broken: false,
                ..all[i]
            };
            let v = k.gas() * (salt * k.sunk() - 5.0) - k.wall() * (1.0 - salt / 1900.0);
            if v > 0.0 {
                have += v;
                keep[i] = true;
            }
        }
        q = all.iter().enumerate().filter(|(i, _)| keep[*i]).map(|(_, k)| *k).collect();
    }
    if p.body == Body::Disc {
        let (mut a, mut b) = (0.0, 1.0);
        for _ in 0..18 {
            flooded = 0.5 * (a + b);
            let s = sums(p, &c, &q, t, salt, flooded, h).1;
            if s.weight > s.lift {
                b = flooded;
            } else {
                a = flooded;
            }
        }
    }
    for _ in 0..60 {
        let (s, _) = sums(p, &c, &q, t, salt, flooded, h);
        let (mut aw, mut ix, mut iy) = (0f64, 0f64, 0f64);
        for a in &c.top {
            let z = t.z(*a);
            if z > -0.5 * h {
                aw += (h * h) as f64;
                ix += (h * h * a[0] * a[0]) as f64;
                iy += (h * h * a[1] * a[1]) as f64;
            }
        }
        let k = salt as f64;
        let aw = aw.max(200.0);
        let df = s[0] - s[4];
        let (mx, my) = (s[1] - s[5], s[2] - s[6]);
        let arm = (s[3] / s[0] - s[7] / s[4]) * s[0];
        let (sx, sy) = ((k * ix - arm).max(0.15 * k * ix), (k * iy - arm).max(0.15 * k * iy));
        let step = 0.6;
        t.sunk += (step * (df / (k * aw))).clamp(-1.2, 1.2) as f32;
        t.tx -= (step * (mx - 0.0 * my) / sx).clamp(-0.02, 0.02) as f32;
        t.ty -= (step * my / sy).clamp(-0.02, 0.02) as f32;
        if df.abs() < 2e-5 * s[0] && mx.abs() < 1e-3 * s[0] && my.abs() < 1e-3 * s[0] {
            break;
        }
        if t.sunk > p.high + p.cliff + 8.0 {
            break;
        }
    }
    let (s, mut b) = sums(p, &c, &q, t, salt, flooded, h);
    b.name = p.name.into();
    b.offered = offered;
    b.flooded = flooded;
    b.sunk = t.sunk;
    b.lean = [t.tx.atan().to_degrees(), t.ty.atan().to_degrees()];
    b.left = (b.lift - b.weight) / b.weight;
    let (mut aw, mut iy, mut wide) = (0f32, 0f32, 0f32);
    for a in &c.top {
        let z = t.z(*a);
        if z > -0.5 * h {
            aw += h * h;
            iy += h * h * a[1] * a[1];
            wide = wide.max(a[1].abs());
        }
    }
    let v = (s[4] / salt as f64) as f32;
    let (kg, kb) = ((s[3] / s[0]) as f32, (s[7] / s[4]) as f32);
    b.gm = kb + iy / v.max(1.0) - kg;
    let m = s[0] as f32;
    let r = (aw / PI).sqrt();
    let am = salt * 2.0 / 3.0 * PI * r.powi(3) * 0.62;
    b.heave = TAU * ((m + am) / (salt * g * aw).max(1.0)).sqrt();
    let kxx = 0.32 * 2.0 * p.b;
    b.roll = TAU * kxx * (1.55 / (g * b.gm.max(0.05))).sqrt();
    b.freeboard = {
        let l: Vec<f32> = c.top.iter().map(|a| t.z(*a)).filter(|z| *z > 0.2).collect();
        l.iter().sum::<f32>() / l.len().max(1) as f32
    };
    for l in [15.0f32, 40.0, 90.0, 180.0, 350.0] {
        let w = (g * TAU / l).sqrt();
        b.ride.push([l, TAU / w, ride(b.heave, r, l, g)]);
    }
    b.lens = 1000.0 / (salt - 1000.0) * 0.08;
    (b, t, q)
}
pub fn ride(own: f32, r: f32, l: f32, g: f32) -> f32 {
    let k = TAU / l;
    let x = k * r;
    let mean = (2.0 * j1(x) / x).abs();
    let f = (g * k).sqrt() * own / TAU;
    mean / ((1.0 - f * f).powi(2) + (2.0 * 0.35 * f).powi(2)).sqrt()
}
pub fn j1(x: f32) -> f32 {
    let n = 64;
    (0..n)
        .map(|i| {
            let t = PI * (i as f32 + 0.5) / n as f32;
            (t - x * t.sin()).cos()
        })
        .sum::<f32>()
        / n as f32
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bessel() {
        assert!((j1(1.0) - 0.44005).abs() < 1e-3 && (j1(3.8317)).abs() < 1e-3);
    }
    #[test]
    fn long_swells_carry_it_and_short_ones_do_not() {
        assert!((ride(9.0, 60.0, 4000.0, 9.0) - 1.0).abs() < 0.1);
        assert!(ride(9.0, 60.0, 20.0, 9.0) < 0.03);
    }
    #[test]
    fn books_close() {
        for n in KEPT {
            let (b, _, _) = settle(&plan(n), 1021.0, 9.0);
            assert!(b.left.abs() < 2e-3, "{n}: {}", b.left);
            assert!(b.gm > 0.5, "{n} stands: {}", b.gm);
        }
    }
    #[test]
    fn a_shed_side_goes_down() {
        let (b, t, _) = settle(&plan("leaning"), 1021.0, 9.0);
        assert!(t.tx < -0.01, "lee side lost its quills: {t:?} {:?}", b.lean);
        let (c, _, _) = settle(&plan("quillborne"), 1021.0, 9.0);
        assert!(b.lean[0].abs() > 2.0 * c.lean[0].abs());
    }
    #[test]
    fn switches() {
        let w = crate::alien::world::world("anadyne");
        assert!(
            allowed(&plan("quillborne"), &w).is_err()
                && allowed(&plan("cinder-raft"), &w).is_ok()
                && allowed(&plan("reed-bog"), &w).is_ok()
                && allowed(&plan("old-one"), &w).is_err()
        );
        let on = crate::alien::world::World { imagined_life: true, imagined_land: true, ..w };
        assert!(allowed(&plan("old-one"), &on).is_ok());
    }
}
