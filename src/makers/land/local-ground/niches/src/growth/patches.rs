pub fn young(p: &Place, floor: f32, k: &Kind) -> f32 {
    weight(k, p, floor.max(0.01))
}
fn visible_patch(length: f64, footprint: f32, sample: impl FnOnce() -> f32) -> (f32, f32) {
    let seen = smooth(1.2, 3.6, (length / footprint.max(1e-3) as f64) as f32);
    if seen == 0.0 {
        return (0.0, seen);
    }
    (sample() * seen, seen)
}

pub fn clump(k: usize, x: f64, y: f64, seed: u32, fp: f32) -> f32 {
    let c = all()[k].clump.max(0.3) as f64;
    let f = |l: f64, s: u32| {
        visible_patch(l, fp, || crate::terrain_noise::noise([x / l, y / l, k as f64 * 7.31], seed + 131 * k as u32 + s))
    };
    let (a, sa) = f(c, 0);
    let (b, sb) = f(c * 0.37, 7);
    let q = 1.25f32;
    let s2 = 0.42 * (sa * sa + 0.45 * sb * sb);
    exp(q * (a + 0.67 * b) - 0.5 * q * q * s2)
}
pub fn pool(province: u32, k: usize) -> f32 {
    if province == 0 {
        return 1.0;
    }
    if crate::terrain_noise::hash(k as i32, 77, 5, province) >> 16 < 22000 {
        0.02
    } else {
        1.0
    }
}

pub fn coarse(site: &Site, s: &Spot, steep: f32, deep: f32) -> (Cover, Vec<f32>) {
    let n = all().len();
    let mut k = vec![0f32; n];
    let mut c = Cover::default();
    let north = if site.lat < 0.0 { -1.0 } else { 1.0 };
    let mut w = 0.0;
    for (fi, (ux, uy)) in [(0.0f32, 1.0f32), (1.0, 0.0), (0.0, -1.0), (-1.0, 0.0)].into_iter().enumerate() {
        for (gi, g) in [0.42f32, 0.86, 1.44].into_iter().enumerate() {
            let hollow = if (fi + gi) % 2 == 0 { 1.0 } else { -1.0 };
            let sl = steep * g;
            let l = smooth(5.0, 55.0, site.lat.abs()) * 0.95 / (1.0 + 0.25 * sl);
            let mut q = *s;
            q.gx += ux * sl;
            q.gy += uy * sl;
            q.sun = ((1.0 + l * uy * north * sl) / (1.0 + 0.35 * sl * sl) * (1.0 - 0.22 * steep)).max(0.1);
            q.sky = 1.0 / (1.0 + 0.5 * sl * sl);
            q.fill = 0.12 * hollow * smooth(0.0, 0.3, sl);
            q.lee = 0.42 * steep + 0.10 * hollow;
            q.area = s.area * if hollow > 0.0 { 2.4 } else { 0.5 };
            q.h += -0.4 * deep * hollow;
            q.cold += (0.5 * deep / 60.0 * 8.0 * hollow).max(0.0);
            let (p, v) = place(site, &q, &Back::default());
            let b = Back { shade: v.tree, wood: v.tree, needle: v.needle * v.tree, nurse: v.tree, sponge: v.moss };
            let _ = p;
            let (p, v) = place(site, &q, &b);
            let m = grow(site, &p, &v, 1.0, &|_| 1.0);
            w += 1.0;
            let o = &m.cov;
            c.tree += o.tree;
            c.shrub += o.shrub;
            c.herb += o.herb;
            c.moss += o.moss;
            c.rock += o.rock;
            c.sand += o.sand;
            c.salt += o.salt;
            c.bare += o.bare;
            c.snow += o.snow;
            c.tall += o.tall;
            c.npp += o.npp;
            for i in 0..n {
                k[i] += m.share[i]
                    * match all()[i].layer {
                        Layer::Tree => o.tree,
                        Layer::Shrub => o.shrub,
                        Layer::Herb => o.herb,
                        Layer::Moss => o.moss,
                        _ => 0.0,
                    }
            }
        }
    }
    for x in [
        &mut c.tree,
        &mut c.shrub,
        &mut c.herb,
        &mut c.moss,
        &mut c.rock,
        &mut c.sand,
        &mut c.salt,
        &mut c.bare,
        &mut c.snow,
        &mut c.tall,
        &mut c.npp,
    ] {
        *x /= w
    }
    for x in k.iter_mut() {
        *x /= w
    }
    (c, k)
}
