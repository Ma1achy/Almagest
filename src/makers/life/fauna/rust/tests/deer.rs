use fauna::{
    body::{vector::V, Who},
    clip::*,
    form::{form, middle},
    *,
};
fn hind() -> body::Body {
    grow(0, Who { seed: 7, ..Who::default() })
}
fn frame(c: &Clip, i: usize, k: usize) -> ([f32; 4], V) {
    let w = &c.words[(i * c.bones + k) * WORDS..];
    let h = |x: u32| ((x & 0xffff) as u16 as i16 as f32 / 32767.0, (x >> 16) as u16 as i16 as f32 / 32767.0);
    let (a, b) = (h(w[0]), h(w[1]));
    ([a.0, a.1, b.0, b.1], V(f32::from_bits(w[2]), f32::from_bits(w[3]), f32::from_bits(w[4])))
}
#[test]
fn the_loop_closes_and_no_foot_slides_or_sinks() {
    let b = hind();
    let c = graze(&b, 9.81, 3, 15.0);
    let rest = b.bones.rest();
    let at = |i: usize, k: usize, p: V| {
        let (q, t) = frame(&c, i, k);
        spin(q, p) + t
    };
    for k in 0..c.bones {
        let p = rest[k].p;
        let d = (at(0, k, p) - at(c.frames - 1, k, p)).len();
        assert!(d < 0.03, "{} jumps {d}", b.bones.b[k].name);
    }
    let mut worst = 0.0f32;
    let mut low = 9.0f32;
    let mut slid = 0;
    let mut n = 0;
    for m in b.marks.iter().filter(|m| m.name.starts_with("foot")) {
        let p = m.at.at(&b.bones, &rest);
        for i in 1..c.frames - 24 {
            let (a, z) = (at(i - 1, m.at.b, p), at(i, m.at.b, p));
            low = low.min(z.2);
            if a.2 < 0.004 && z.2 < 0.004 {
                let d = (z - a).len();
                n += 1;
                if d > 0.004 {
                    slid += 1;
                }
                worst = worst.max(d);
            }
        }
    }
    println!("lowest {low}, {slid} of {n} slid, worst {worst}, roams {}", c.reach_m);
    assert!(low > -0.004, "{low}");
    assert!((slid as f32) < 0.02 * n as f32, "{slid} of {n}, {worst}");
    assert!(c.reach_m < 4.0);
}
#[test]
fn it_feeds_at_the_ground_and_looks_up_between() {
    let b = hind();
    let c = graze(&b, 9.81, 3, 5.0);
    let k = b.bones.get("head");
    let rest = b.bones.rest();
    let p = rest[k].at(b.bones.b[k].len, 0.0, 0.0);
    let z: Vec<f32> = (0..c.frames)
        .map(|i| {
            let (q, t) = frame(&c, i, k);
            (spin(q, p) + t).2
        })
        .collect();
    let low = z.iter().fold(9.0f32, |a, b| a.min(*b));
    let high = z.iter().fold(0.0f32, |a, b| a.max(*b));
    println!("mouth {low} .. {high}");
    assert!(low > -0.02 && low < 0.08, "{low}");
    assert!(high > 1.0, "{high}");
}
#[test]
fn a_finer_level_keeps_the_outline() {
    let b = hind();
    let (a, z) = (b.skin_split(3.0, 0), b.skin_split(3.0, 1));
    let v = |s: &body::Skin| middle(&s.m.p, &s.m.t).1;
    assert!((v(&a) / v(&z) - 1.0).abs() < 0.01, "{} {}", v(&a), v(&z));
    let far = v(&b.skin_split(5.0, 0));
    println!("volume {} {} {}", far, v(&a), v(&z));
    assert!((far / v(&z) - 1.0).abs() < 0.02);
    assert_eq!(z.m.t.len(), 4 * a.m.t.len());
    let mut d: Vec<f32> = a.m.p.iter().zip(&z.m.p).map(|(p, q)| (*p - *q).len()).collect();
    d.sort_by(|a, b| a.total_cmp(b));
    println!("moved {} / {} m", d[d.len() / 2], d[d.len() * 99 / 100]);
    assert!(d[d.len() * 99 / 100] < 0.008);
}
#[test]
fn the_same_animal_twice() {
    let b = hind();
    let (a, z) = (form(&b, coat_of("red-deer"), 6.0, 0, 500), form(&hind(), coat_of("red-deer"), 6.0, 0, 500));
    assert!(a.words == z.words && a.index == z.index && a.hair == z.hair);
    assert!((a.hair.len() as i32 / 24 - 500).abs() < 3);
    println!("{} corners, {} triangles", a.words.len() / 8, a.index.len() / 3);
}

#[test]
fn no_leg_is_lost_in_a_coarse_skin() {
    for (seed, male, age) in [(7, 0.0, 1.0), (14, 0.0, 1.0), (8, 1.0, 1.0), (5, 0.0, 0.35), (6, 0.0, 0.0)] {
        let b = grow(0, Who { seed, male, age, ..Who::default() });
        let (s, z) = (b.skin_split(5.0, 0), b.skin_split(3.0, 0));
        let rest = b.bones.rest();
        for n in ["mcarp", "mtars", "radius", "tibia"] {
            for side in ["l", "r"] {
                let k = b.bones.get(&format!("{n}.{side}"));
                for q in 4..8 {
                    let at = rest[k].at(b.bones.b[k].len * q as f32 / 8.0, 0.0, 0.0);
                    let round = |s: &body::Skin| {
                        let mut l = 0.0f32;
                        for t in &s.m.t {
                            let p = t.map(|i| s.m.p[i as usize]);
                            let h = p.map(|v| (v - at).dot(rest[k].a));
                            if p.iter().any(|v| (*v - at).len() > 0.08) {
                                continue;
                            }
                            let mut c = vec![];
                            for e in 0..3 {
                                let (a, b) = (e, (e + 1) % 3);
                                if (h[a] > 0.0) != (h[b] > 0.0) {
                                    c.push(p[a] + (p[b] - p[a]) * (h[a] / (h[a] - h[b])));
                                }
                            }
                            if c.len() == 2 {
                                l += (c[0] - c[1]).len();
                            }
                        }
                        l
                    };
                    let (a, f) = (round(&s), round(&z));
                    assert!(a > 0.7 * f && f > 0.05, "{n}.{side} of {seed} at {q}/8: {a} against {f}");
                }
            }
        }
    }
}
