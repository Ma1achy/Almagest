#[test]
fn patterns_keep_the_mean() {
    let n = 256;
    let m = Map::new(n, 0.8, 0.0, 0.0, vec![0.3; n * n]);
    let g = gather(&m, &vec![0.8; n * n], 1.9, 7.5, None, 5);
    let mean = g.v.iter().sum::<f32>() / g.v.len() as f32;
    let sd = (g.v.iter().map(|x| (x - mean).powi(2)).sum::<f32>() / g.v.len() as f32).sqrt();
    println!("pattern mean {mean:.3} of 0.300, spread {sd:.2}");
    assert!((mean - 0.3).abs() < 0.015 && sd > 0.25);
    let none = gather(&m, &vec![0.0; n * n], 1.9, 7.5, None, 5);
    assert_eq!(none.v, m.v)
}
#[test]
fn far_is_the_mean_of_near() {
    let s = site(clim(8.0, 9.0, 620.0, 640.0, 0.72, 0.2, 3.0), 47.0);
    let n = 128;
    let f = |fp: f64, n: usize, dx: f32| {
        let h: Vec<f32> = (0..n * n)
            .map(|k| {
                let (x, y) = (((k % n) as f64 + 0.5) * dx as f64, ((k / n) as f64 + 0.5) * dx as f64);
                26.0 * crate::terrain_noise::fbm([x, y, 1.0], 420.0, 12.0, fp, 0.9, 4).0
            })
            .collect();
        let warm = [1.0; 12];
        Shape::new(Map::new(n, dx, 0.0, 0.0, h), [1.0, 0.0], &suns(47.0, 23.4, &warm), None, 0.0)
    };
    let fine = f(4.0, n, 4.0);
    let fill = |q: &mut Spot, _x: f64, _y: f64, _f: f32| {
        q.rock = Rock::named("till");
        q.age = 1e4
    };
    let mut a = [0f32; 3];
    let mut kinds = vec![0f32; all().len()];
    let mut c = 0f32;
    let mut slope = 0f32;
    for k in 0..n * n {
        let (x, y) = fine.h.xy(k);
        let mut q = Spot::read(&fine, x, y);
        fill(&mut q, x, y, 4.0);
        let (_, m) = ask(&s, &q);
        a[0] += m.cov.tree;
        a[1] += m.cov.shrub;
        a[2] += m.cov.herb;
        c += 1.0;
        slope += q.gx * q.gx + q.gy * q.gy;
        for i in 0..kinds.len() {
            kinds[i] += m.share[i] * if all()[i].layer == Layer::Tree { m.cov.tree } else { 0.0 }
        }
    }
    for x in a.iter_mut() {
        *x /= c
    }
    for x in kinds.iter_mut() {
        *x /= c
    }
    let far = coarse(
        &s,
        &{
            let mut q = Spot::FLAT;
            q.h = fine.h.v.iter().sum::<f32>() / c;
            fill(&mut q, 0.0, 0.0, 64.0);
            q
        },
        (slope / c).sqrt(),
        14.0,
    );
    println!("near {a:.3?} far {:.3} {:.3} {:.3}", far.0.tree, far.0.shrub, far.0.herb);
    assert!((far.0.tree - a[0]).abs() < 0.06 && (far.0.herb - a[2]).abs() < 0.05);
    let d: f32 = of(Layer::Tree).iter().map(|k| (far.1[*k] - kinds[*k]).abs()).sum();
    println!("tree kinds differ by {d:.3} of the ground in all");
    assert!(d < 0.12)
}

