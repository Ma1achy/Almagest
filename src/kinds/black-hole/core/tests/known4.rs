//! The pattern against the numbers of cloud/disc-volume-4's own program (tests/known4.txt). Tolerance: 1e-9 for the noise, 1e-6 for the fields.
use hole_disc::{model::{Disc, Record}, swirl};
fn lines(key: &str) -> Vec<Vec<f64>> { include_str!("known4.txt").lines().filter_map(|l| l.strip_prefix(key)?.strip_prefix(' ')).map(|l| l.split(' ').map(|x| x.parse().unwrap()).collect()).collect() }
#[test] fn the_noise_is_the_studys() {
    let k = lines("noise"); assert_eq!(k.len(), 24);
    for v in k { let n = swirl::noise(v[0], v[1], v[2], v[3] as i64, v[4] as i64); assert!((n - v[5]).abs() < 1e-9, "{n} for {}", v[5]); }
}
#[test] fn the_pattern_is_the_studys() {
    let mut worst: f64 = 0.0;
    for state in ["thin", "opaque", "thick"] {
        let f = &lines(&format!("{state}.F"))[0]; let mut p = Record::thin().pattern;
        p.spin = f[0]; p.life = f[1]; p.cells = f[2]; p.octaves = f[3] as usize; p.slope = f[4]; p.warp = f[5]; p.rise = f[6]; p.tall = f[7]; p.ridge = f[8]; p.seed = f[9] as i64; p.born = f[14]; p.rough = f[15]; p.fine = f[21]; p.lean = f[29]; p.wide = 1.0; p.ease = 0.0; p.large = 1.0;
        let k = lines(&format!("{state}.fields")); assert_eq!(k.len(), 40);
        for v in k { let o = swirl::fields(v[0], v[1], v[2], v[3], &p, v[4]); for i in 0..4 { worst = worst.max((o[i] - v[5 + i]).abs()); } }
    }
    println!("worst difference of the pattern {worst:e}"); assert!(worst < 1e-6, "{worst:e}");
}
#[test] fn the_rows_are_the_studys() {
    // ln T, ln height, ln depth, contrast, spread of ln T, skin, heat kept, heat of thin gas; then the light of a layer with the study's own correction. The last three as ratios
    let names = ["ln T", "ln H", "ln tau", "contrast", "spread", "skin", "keep", "extra", "q0", "q1"]; let most = [2e-3, 2e-3, 5e-3, 1e-9, 1e-9, 1e-9, 5e-3, 1e-6, 1e-4, 1e-4]; let mut bad = vec![];
    for (state, r) in [("thin", Record::thin()), ("opaque", Record::opaque()), ("thick", Record::thick())] {
        let f = &lines(&format!("{state}.F"))[0]; let d = Disc::new(r, true); assert!((d.mass_law[0] - f[26]).abs() < 1e-12 && (d.mass_law[1] - f[27]).abs() < 1e-12); let h = &lines(&format!("{state}.head"))[0]; assert!((d.ri - h[0]).abs() < 1e-9 && (d.lr0 - h[2]).abs() < 1e-12);
        let mut worst = [0.0f64; 10];
        for v in lines(&format!("{state}.row")) {
            let w = d.rows[v[0] as usize]; let ours = [w.ln_t, w.ln_h, w.ln_tau, w.contrast, w.spread_t, w.skin, w.keep, w.extra, w.q0, w.q1];
            for i in 0..10 { let (a, b) = (ours[i], v[1 + i]); worst[i] = worst[i].max(if i >= 7 { (a / b - 1.0).abs() } else { (a - b).abs() }); }
        }
        println!("{state}: worst of T, H, tau, contrast, spread, skin, keep, extra, q0, q1: {}", worst.map(|x| format!("{x:.1e}")).join(" ")); for i in 0..10 { if worst[i] > most[i] { bad.push(format!("{state} {} {:.2e}", names[i], worst[i])); } }
    }
    assert!(bad.is_empty(), "{bad:?}");
}
#[test] fn the_skins_light_is_the_studys() {
    let mut worst: f64 = 0.0;
    for (state, r) in [("thin", Record::thin()), ("opaque", Record::opaque()), ("thick", Record::thick())] { let d = Disc::new(r, true); let h = &lines(&format!("{state}.head"))[0]; for v in lines(&format!("{state}.law")) {
        let lr = h[2] + (h[3] - h[2]) * v[0] / 23.0; let lt = 300f64.ln() + 1e6f64.ln() * v[1] / 159.0; let o = hole_disc::model::skin_law(&d, lr, lt); for k in 0..3 { worst = worst.max((o[k] - v[2 + k]).abs()); } } }
    println!("worst difference of the skin's law {worst:e}"); assert!(worst < 1e-3, "{worst:e}");
}
#[test] fn the_gas_is_the_studys() {
    let (mut a, mut b): (f64, f64) = (0.0, 0.0);
    for (state, r) in [("thin", Record::thin()), ("opaque", Record::opaque()), ("thick", Record::thick())] { let d = Disc::new(r, true); let k = lines(&format!("{state}.gas")); assert_eq!(k.len(), 40);
        for v in k { let (rho, above, _) = d.density(v[0], v[1], v[2], v[3], v[4]); if v[5] < 1e-11 { assert!(rho < 1e-10, "{state}: gas {rho:e} where the study has none"); continue; } a = a.max((rho / v[5] - 1.0).abs()); b = b.max((above / v[6] - 1.0).abs()); } }
    println!("worst share by which gas and depth differ {a:e} {b:e}"); assert!(a < 1e-6 && b < 1e-6, "{a:e} {b:e}");
}
#[test] fn the_light_is_the_studys() {
    let mut worst = [0.0f64; 2]; let mut n = 0;
    for (state, r) in [("thin", Record::thin()), ("opaque", Record::opaque()), ("thick", Record::thick())] { let d = Disc::new(r, true);
        for v in lines(&format!("{state}.source")) { let o = [v[2], v[3], v[4], v[5]]; let (lt, lb) = hole_disc::model::source(&d, v[0], v[1], &o, |_| v[6]); worst[0] = worst[0].max((lt - v[7]).abs()); worst[1] = worst[1].max((lb - v[8]).abs()); n += 1; } }
    println!("worst difference of ln T and ln brightness {worst:?}"); assert_eq!(n, 90); assert!(worst[0] < 2e-3 && worst[1] < 2e-3, "{worst:?}");
}
/// Rays through the disc without its pattern, seen from 5 degrees at 60: depth and light against the old program's (march.py at 480 x 270, 16 rays a pixel, both step lengths alike).
#[test] fn a_smooth_disc_is_seen_as_the_study_sees_it() {
    use hole_disc::{light, ray::{Eye, DEPTH, STEP}};
    let mut r = Record::thin(); r.sig = [0.0, 0.0]; r.sig_t = [0.0, 0.0]; r.hump = 0.0; r.tear = 0.0; let d = Disc::new(r, false); let table = light::eye(); let (w, h, n) = (480.0, 270.0, 4); let p = 2.0 * (48f64.to_radians() / 2.0).tan() / w; let i = 5f64.to_radians();
    let out = [0.0, i.cos(), i.sin()]; let e = Eye { disc: &d, table: &table, time: 1e5, frozen: false, pixel: p / 4.0 }; let eye = out.map(|x| x * (61.0 + 0.25 / 60.0)); let up = [0.0, -i.sin(), i.cos()];
    for (y, x, depth, lum) in [(195.0, 20.0, 0.606, 2.16e5), (195.0, 80.0, 0.708, 1.94e5), (200.0, 140.0, 0.597, 1.06e5), (195.0, 420.0, 0.811, 2.05e4), (165.0, 60.0, 3.177, 2.10e6), (60.0, 240.0, 1.477, 9.36e6)] {
        let (mut t, mut l) = (0.0, 0.0);
        for k in 0..n * n { let (a, b) = ((x + ((k % n) as f64 + 0.5) / 4.0 - w / 2.0) * p, (h / 2.0 - y - ((k / n) as f64 + 0.5) / 4.0) * p); let m = (1.0 + a * a + b * b).sqrt(); let c = e.look(eye, [-a / m, (-out[1] + b * up[1]) / m, (-out[2] + b * up[2]) / m], STEP, DEPTH); t += c.through / 16.0; l += (c.light[0] * 0.2126 + c.light[1] * 0.7152 + c.light[2] * 0.0722) / 16.0; }
        assert!((-t.ln() / depth - 1.0).abs() < 0.05 && (l / lum - 1.0).abs() < 0.03, "pixel {x} {y}: depth {} for {depth}, light {l:e} for {lum:e}", -t.ln());
    }
}
