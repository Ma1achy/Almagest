fn vein(distance: f32, scale: f32, width: impl FnOnce() -> f32, colour: impl FnOnce() -> f32) -> Option<(f32, f32)> {
    let span = |amount: f32| scale * (0.35 + 1.3 * amount);
    if distance.abs() >= span(1.0).max(1e-4) {
        return None;
    }
    let wide = span(smooth(-0.5, 0.5, width()));
    let weight = smooth(1.0, 0.55, distance.abs() / wide.max(1e-4));
    if weight == 0.0 {
        return None;
    }
    Some((weight * smooth(-0.75, -0.2, colour()), wide))
}

impl Block {
    fn cut(&self, p: V, q: V, own: usize, gap: f32) -> (f32, Skin) {
        let pl = &self.plan;
        let r = pl.r;
        let u = p * (1.0 / r) + self.off;
        let s = self.plates(p, q, own).min(gap);
        let mut d = 0.0;
        let mut k = Skin { seam: s, ..Default::default() };
        let quiet = smooth(-0.35, 0.35, noise(u * 1.9 + V(5.0, 9.0, 1.0)));
        let w = 0.006 * r + 0.0016;
        d += (0.030 * r * (1.0 - 0.65 * pl.worn)) * (-(s / w).powi(2)).exp() * (0.25 + 0.75 * quiet);
        d += 0.016 * r * (-s / (0.05 * r)).exp();
        let sp = pl.layer * 2.2;
        let x = s / sp + 0.55 * noise(u * 4.0 + V(0.0, 0.0, 30.0));
        let i = x.floor();
        let f = x - i;
        let show = quiet
            * smooth(0.55, 0.05, s / (0.30 * r))
            * (0.35 + 0.65 * smooth(-0.3, 0.3, noise(V(i * 1.7, 3.0, 5.0) + self.off)));
        d += 0.42 * pl.layer * show * (smooth(0.0, 0.16, f) - f);
        k.layer = f * show;
        for (j, (fr, th, cover)) in self.flakes.iter().enumerate() {
            let n = fbm(u * *fr + V(j as f32 * 13.0, 0.0, 0.0), 4) - *cover;
            let e = smooth(-0.012, 0.014, n);
            d += th * r * e;
            k.fresh = k.fresh.max(smooth(0.0, 0.03, n) * smooth(0.30, 0.05, n));
        }
        let x = p - self.mid();
        let mut grain = None;
        for (n, e, w, l) in &self.scars {
            let t = x.dot(*n) - e * 0.8
                + 0.07 * r * noise(u * 2.3 + *n * 9.0)
                + 0.02 * r * noise(u * 9.0 + *n * 5.0)
                + *grain.get_or_insert_with(|| 0.006 * r * noise(u * 31.0));
            let Some((v, wide)) = vein(t, *w, || noise(u * 2.7 + *n * 20.0), || noise(u * 1.1 + *n * 33.0)) else {
                continue;
            };
            k.vein = k.vein.max(v);
            d += v * wide * (0.7 * l - 0.45);
        }
        let band = smooth(0.05, 0.4, noise(u * 1.3 + V(40.0, 0.0, 0.0)));
        if band > 0.0 {
            let c = p * (1.0 / (0.030 * r + 0.004)) + self.off;
            let n = noise(c);
            d += 0.010 * r * band * smooth(0.52, 0.72, n);
        }
        d += 0.0045 * r * noise(u * 24.0) + 0.0025 * r * noise(u * 55.0);
        (d, k)
    }
}

#[cfg(test)]
#[test]
fn outside_a_vein_no_detail_can_reach_the_point() {
    let width = 0.01;
    let (_, widest) = vein(0.0, width, || 1.0, || 1.0).unwrap();
    for distance in [widest, -widest, 1.0] {
        assert_eq!(vein(distance, width, || unreachable!("Skip width noise beyond the widest vein"), || 1.0), None);
    }
    assert_eq!(vein(0.01, width, || -1.0, || unreachable!("Skip colour when the vein ends")), None);
    assert_eq!(vein(0.0, width, || 1.0, || 1.0), Some((1.0, widest)));
    assert!(vein(widest.next_down(), width, || 1.0, || 1.0).is_some());
}
