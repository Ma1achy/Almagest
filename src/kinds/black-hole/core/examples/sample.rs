//! The numbers of `USUAL` in model.rs: mean of 8 seeds, and how far single seeds lie from it. cargo run --release --example sample
use hole_disc::model::{Disc, Record};
fn main() {
    let mut all = vec![]; for seed in 1..=8 { let mut r = Record::thin(); r.pattern.seed = seed; let d = Disc::new(r, false); let s = d.settling(); println!("{seed}: law {:.5} {:.5} settle {:.5?}", d.mass_law[0], d.mass_law[1], s); all.push((d.mass_law, s)); }
    let m = |f: &dyn Fn(&([f64; 2], [f64; 3])) -> f64| all.iter().map(f).sum::<f64>() / all.len() as f64;
    println!("law: [{:.5}, {:.5}], settle: [{:.5}, {:.5}, {:.5}]", m(&|a| a.0[0]), m(&|a| a.0[1]), m(&|a| a.1[0]), m(&|a| a.1[1]), m(&|a| a.1[2]));
    for r in [7.0f64, 10.0, 13.0, 16.9] { let l = r.ln(); let v: Vec<f64> = all.iter().map(|a| (a.1[0] + l * (a.1[1] + l * a.1[2])).exp()).collect(); println!("r {r}: light over heat before settling {:.3?}", v); }
}
