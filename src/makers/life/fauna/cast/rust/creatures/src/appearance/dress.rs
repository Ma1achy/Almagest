use crate::{kin::*, *};
use ::body::vector::{mix, noise, smooth, V};
use motion::math::hash;
fn v(c: [f64; 3]) -> V {
    V(c[0] as f32, c[1] as f32, c[2] as f32)
}
fn cloud(p: V, s: f32) -> f32 {
    noise(p * s) - 0.5 + 0.5 * (noise(p * (s * 2.3) + V::all(7.0)) - 0.5)
}
pub fn dress(a: &mut Animal, k: &Kind) {
    let c = &k.cloth;
    let f = &k.form;
    let d = f.deep as f32;
    let off = V::all((hash(k.fam, 3) % 997) as f32 * 0.1);
    let own = V::all((f.seed % 991) as f32 * 0.1);
    let (x0, x1) = a.s.m.p.iter().fold((1e9f32, -1e9f32), |q, p| (q.0.min(p.0), q.1.max(p.0)));
    let bones = &a.b.bones.b;
    let (dark, warm, pale, sign) = (v(c.dark), v(c.warm), v(c.pale), v(c.sign));
    // source: Murray 1981 stripe spacing by body size
    let big = smooth(600.0, 4000.0, k.mass as f32);
    let freq = 5.5 / d;
    let col: Vec<V> = a
        .s
        .m
        .p
        .iter()
        .zip(&a.s.m.n)
        .zip(&a.s.b.w)
        .map(|((p, n), w)| {
            let b = &bones[w[0].0 as usize];
            let nm = b.name.as_str();
            let limb = ["limb", "arm", "hand", "toe", "fin"].iter().any(|x| nm.starts_with(x));
            let q = *p + own;
            let wob = cloud(q, 2.2 / d);
            let up = n.2 + 0.35 * wob;
            let u = (p.0 - x0) / (x1 - x0).max(1e-4);
            let seg = if limb {
                nm.bytes().rev().skip_while(|c| !c.is_ascii_digit()).map(|c| (c - b'0') as f32).next().unwrap_or(0.0)
            } else {
                0.0
            };
            let mut x = mix(warm, dark, smooth(0.35, 1.0, up) * 0.45 + 0.12 * wob);
            x = mix(x, pale, smooth(-0.05, -0.75, up) * if limb { 0.35 } else { 0.85 });
            let s = match c.mark {
                Mark::Plain => 0.0,
                Mark::Bars => {
                    let y = p.0 * freq + 2.6 * cloud(*p + off, 1.4 / d) + if limb { p.2 * freq * 1.2 } else { 0.35 * p.2 * freq };
                    smooth(0.10, 0.45, y.sin() + 0.25 * wob) * smooth(-0.8, 0.1, up)
                }
                Mark::Spots => smooth(0.60, 0.68, noise(q * (3.6 / d)) + 0.05 * wob) * smooth(-0.6, 0.2, up),
                Mark::Net => {
                    let e = (noise(q * (2.6 / d)) - 0.5).abs();
                    smooth(0.05, 0.015, e)
                }
                Mark::Saddle => smooth(0.18, 0.34, (u - 0.45).abs() + 0.10 * wob) * smooth(0.0, 0.5, up) * 0.9,
                Mark::Bands => {
                    let y = u * 5.0 + 0.25 * wob;
                    smooth(0.42, 0.48, y.fract()) * smooth(0.98, 0.92, y.fract())
                }
            } * (1.0 - 0.8 * big);
            x = mix(x, dark, s.clamp(0.0, 1.0) * 0.85);
            if limb {
                x = mix(x, dark, smooth(0.8, 2.6, seg) * 0.7);
            }
            if nm.starts_with("head") {
                x = mix(x, dark, 0.35);
            }
            x * (0.86 + 0.28 * noise(q * (22.0 / d)) + 0.12 * noise(q * (70.0 / d)))
        })
        .collect();
    a.col = col;
    a.light = c.shine as f32;
    a.sail = mix(sign, warm, 0.25);
    a.horn = mix(dark, pale, 0.32);
    a.fit =
        a.s.b
            .w
            .iter()
            .map(|w| {
                let n = &bones[w[0].0 as usize].name;
                let last = |k: &str| n.starts_with(k);
                if last("head") {
                    0.42
                } else if last("limb") || last("arm") {
                    if n.contains("-0") {
                        0.75
                    } else {
                        0.42
                    }
                } else if last("hand") || last("toe") {
                    0.25
                } else if last("neck") || last("tail") {
                    0.62
                } else {
                    1.0
                }
            })
            .collect();
    a.lids = v(c.sign);
    let s = d * (1.0 + 0.25 * (hash(k.fam, 8) % 100) as f32 / 100.0);
    a.hide = Some(match c.hide {
        Hide::Bare => crate::pic::Hide { kind: 0, size: 0.075 * s, deep: 0.075 },
        Hide::Fur => crate::pic::Hide { kind: 1, size: 0.050 * s, deep: 0.45 },
        Hide::Scales => crate::pic::Hide { kind: 2, size: 0.050 * s, deep: 0.30 },
        Hide::Plates => crate::pic::Hide { kind: 3, size: 0.125 * s, deep: 0.15 },
        Hide::Down => crate::pic::Hide { kind: 4, size: 0.060 * s, deep: 0.35 },
    });
}
