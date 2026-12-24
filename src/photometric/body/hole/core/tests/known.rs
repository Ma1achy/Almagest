//! The disc against its Python reference (known.py).
use hole_disc::{light, model::{Disc, Record}, swirl};

fn lines(kind: &str) -> Vec<Vec<f64>> {
    include_str!("known.txt").lines().filter_map(|l| { let mut w = l.split(' '); (w.next() == Some(kind)).then(|| w.map(|x| x.parse().unwrap()).collect()) }).collect()
}
/// The disc the known numbers were made with.
fn broad() -> Record { let mut r = Record::thin(); r.rate = 1e-4; r.floor = 0.15; let p = &mut r.pattern; p.life = 0.35; p.cells = 10.0; p.slope = 0.3; p.warp = 0.6; p.tall = 2.0; p.born = 3.0; p.lean = 1.0; p.wide = 5.0; p.ease = 0.2; r }
fn near(a: f64, b: f64, by: f64, what: &str) { assert!((a - b).abs() <= by, "{what}: {a} against {b}"); }
fn columns(d: &Disc, i: usize) -> [f64; 10] { let w = d.rows[i]; [w.ln_t, w.ln_h, w.ln_tau, w.contrast, w.spread_t, w.skin, w.keep, w.extra, w.q0, w.q1] }

/// Inside the last stable orbit the known numbers have the false bright ring that this core no longer makes.
fn inside(d: &Disc, i: usize) -> bool { (d.lr0 + d.dlr * i as f64).exp() < d.ri }
#[test]
fn gas_that_falls_in_is_not_heated_anew() {
    // As it sends its light it is never hotter than the disc's hottest, and gets no jump at the last orbit.
    let d = Disc::new(Record::thin(), true); let t: Vec<f64> = d.thin_rows().iter().map(|r| r[0] as f64).collect(); let at = |r: f64| (((r.ln() - d.lr0) / d.dlr) as usize).min(t.len() - 1);
    let most = t[at(6.05)..].iter().cloned().fold(f64::MIN, f64::max); for i in 0..at(5.95) { assert!(t[i] <= most + 1e-3, "row {i}"); } near(t[at(5.95)], t[at(6.05)], 0.05, "across the last orbit");
}
#[test]
fn rows_by_radius() {
    let d = Disc::new(broad(), false); let mut r = broad(); r.spin = 0.6; r.spread = 17.0; let spun = Disc::new(r, false);
    let full = Disc::new(broad(), true);
    for v in lines("row") { let i = v[0] as usize; let (a, b) = (columns(&d, i), columns(&full, i)); for k in 0..if inside(&d, i) { 7 } else { 8 } { near(a[k], v[k + 1], if k == 6 { 1e-3 } else { 1e-4 * v[k + 1].abs().max(1.0) }, &format!("row {i} column {k}")); } /* 6: a mean over the pattern, sampled otherwise */ if !inside(&d, i) { for k in 8..10 { near(b[k] / v[k + 1], 1.0, 0.08, &format!("row {i} column {k}, balanced")); } } }
    for v in lines("spun") { let i = v[0] as usize; let a = columns(&spun, i); for k in 0..if inside(&spun, i) { 7 } else { 10 } { near(a[k], v[k + 1], if k == 6 { 1e-3 } else { 1e-4 * v[k + 1].abs().max(1.0) }, &format!("spun row {i} column {k}")); } }
    let e = &lines("ease")[0]; near(d.ease, e[0], 1e-6, "ease"); let l = &lines("law")[0];
    for s in [0.5, 1.0, 1.75] { near(s * s * (d.mass_law[0] + d.mass_law[1] * s), s * s * (l[0] + l[1] * s), 0.04, "mean of the lumps"); }
}
#[test]
fn colours() { let t = light::eye(); for v in lines("eye") { for k in 0..3 { let (a, b) = (t[v[0] as usize][k] as f64, v[k + 1]); if b > (v[1].max(v[2]) - 14.0).max(-190.0) { // blue of gas too cool to have any is left out: under a millionth
        near(a, b, 2e-3, &format!("ln colour row {} channel {k}", v[0])); } } } }
#[test]
fn pattern() { let d = Disc::new(broad(), false); for v in lines("field") { let o = swirl::fields(v[0], v[1], v[2], v[3], &d.record.pattern, v[4]); for k in 0..4 { near(o[k], v[5 + k], 1e-6, "field"); } } }
#[test]
fn gas() {
    let mut d = Disc::new(broad(), false); let l = &lines("law")[0]; d.mass_law = [l[0], l[1]];
    for v in lines("gas") { let (rho, above, _) = d.density(v[0], v[1], v[2], v[3], v[4]); near(rho / v[5].max(1e-9), if v[5] > 1e-9 { 1.0 } else { 0.0 }, 2e-4, "gas"); if v[5] > 1e-9 { near(above / v[6], 1.0, 2e-4, "depth above"); } }
}
#[test]
fn clocks() {
    let d = Disc::new(broad(), false); let t = (1e5 * hole_disc::model::unit_s(d.record.mass) * 4294967296.0) as i128; let c = d.clocks(t);
    for v in lines("clock") { let r = c[v[0] as usize]; for k in 0..if v[2] < 1e5 { 4 } else { 3 } { near(r[k] as f64, v[k + 1], if k < 2 { 1e-2 + 1e-7 * v[2] } else { 0.0 }, &format!("clock {} {k}", v[0])); } }
    let far = 13_800_000_000i128 * 31_557_600 << 32; // the age of the universe: no loss of phase, and going there and back gives the same bits
    let (a, b) = (d.clocks(far), d.clocks(far + (1i128 << 32) * 600)); assert_ne!(a, b); assert_eq!(a, d.clocks(far));
    for (x, y) in a.iter().zip(&b) { let life = x[1]; let step = 600.0 / hole_disc::model::unit_s(d.record.mass) as f32; let moved = (y[0] - x[0]).rem_euclid(life); assert!((moved - step).abs() < 1e-4 * life + 1e-3, "{moved} {step}"); }
}
#[test]
fn heat_out_is_heat_made() { let d = Disc::new(broad(), true); for v in lines("ring") { near(d.ring(v[0].ln(), 6, 256, 0.03), v[1], 0.08, "ring"); /* settled for the mean of 8 seeds, the Python for its own */ near(d.ring(v[0].ln(), 6, 256, 0.03), 1.0, 0.2, "light over heat"); } }
