//! Mean gas when strands too fine for a cell are faded. The law takes s^2 (b k^p + c s k^q) off, k: share of the spread that is kept; the third moment goes faster than the second.
use hole_disc::{model::{Disc, Record}, swirl};
fn main() {
    let d = Disc::new(Record::thin(), true); let p = &d.record.pattern; let a = [0.8566748838545029f64, 0.733891856627126, 0.6287067210378087, 0.5385972572236101]; let n = 60_000; let feet = [0.0, 0.002, 0.004, 0.006, 0.008, 0.012, 0.016, 0.024, 0.032, 0.05]; let ss = [0.6f64, 1.08, 1.55, 1.75, 2.1];
    let v: Vec<Vec<(f64, f64)>> = std::thread::scope(|t| feet.map(|f| t.spawn(move || (0..n).map(|i| { let u = |k: usize| (0.5 + a[k] * (i + 1) as f64).fract(); let o = swirl::fields(1.5 + 1.8 * u(0), 6.283185 * u(1), 0.05 * (u(2) - 0.5), 1e6 * u(3), p, f); (swirl::lumps(&o, p.ridge), 1.0 - o[3]) }).collect::<Vec<_>>())).map(|h| h.join().unwrap()).to_vec());
    let gas = |w: &[(f64, f64)], s: f64, a: f64, b: f64| w.iter().map(|&(l, k)| (s * l - s * s * (d.mass_law[0] * k.powf(a) + d.mass_law[1] * s * k.powf(b))).exp()).sum::<f64>() / w.len() as f64;
    let mut best = (9.0, 0.0, 0.0); for i in 0..9 { for j in 0..13 { let (x, y) = (1.0 + 0.125 * i as f64, 1.0 + 0.25 * j as f64); let e = ss.iter().map(|&s| { let g = gas(&v[0], s, x, y); v[1..].iter().map(|w| (gas(w, s, x, y) / g - 1.0).powi(2)).sum::<f64>() }).sum::<f64>(); if e < best.0 { best = (e, x, y); } } }
    println!("best {:?}, rms {:.4}", best, (best.0 / 45.0).sqrt());
    for (x, y) in [(1.0, 1.0), (1.5, 1.5), (best.1, best.2)] { println!("powers {x} {y}"); for s in ss { let g = gas(&v[0], s, x, y); println!("  s {s}: {}", v[1..].iter().map(|w| format!("{:.3}", gas(w, s, x, y) / g)).collect::<Vec<_>>().join(" ")); } }
    println!("kept {}", v.iter().map(|w| format!("{:.2}", w.iter().map(|o| o.1).sum::<f64>() / n as f64)).collect::<Vec<_>>().join(" "));
}
