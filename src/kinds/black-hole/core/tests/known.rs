//! Colours, clocks and heat of the disc (known.py). Pattern, rows, gas and light are held to the accepted study in known4.rs.
use hole_disc::{light, model::{Disc, Record}};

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
fn colours() { let t = light::eye(); for v in lines("eye") { for k in 0..3 { let (a, b) = (t[v[0] as usize][k] as f64, v[k + 1]); if b > (v[1].max(v[2]) - 14.0).max(-190.0) { // blue of gas too cool to have any is left out: under a millionth
        near(a, b, 2e-3, &format!("ln colour row {} channel {k}", v[0])); } } } }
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
