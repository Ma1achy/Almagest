//! The far light of the usual disc for `far-table.ts`: by feeding rate, angle above the plane and temperature as seen; mean of 8 seeds and moments.
//! cargo run --release --example far > table.f32
use hole_disc::{model::{Disc, Record}, ray::{Eye, BINS}};
use std::io::Write;
const RATES: [f64; 7] = [1e-6, 3.1622776601683795e-6, 1e-5, 3.1622776601683795e-5, 1e-4, 3.1622776601683795e-4, 1e-3];
const ABOVE: [f64; 10] = [0.3, 3.0, 7.0, 12.0, 20.0, 30.0, 45.0, 60.0, 75.0, 88.0];
fn main() {
    let jobs: Vec<(usize, u64)> = (0..RATES.len()).flat_map(|r| (0..8).map(move |s| (r, s))).collect(); let next = std::sync::atomic::AtomicUsize::new(0);
    let sum = std::sync::Mutex::new(vec![0f64; RATES.len() * ABOVE.len() * BINS]);
    std::thread::scope(|s| { for _ in 0..3 { s.spawn(|| loop {
        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= jobs.len() { break; } let (r, k) = jobs[i];
        let mut rec = Record::thin(); rec.rate = RATES[r]; rec.pattern.seed = 11 + k as i64; let d = Disc::new(rec, true); let e = Eye { disc: &d, table: &[], time: 1e5 + 7919.0 * k as f64, frozen: false };
        for (a, up) in ABOVE.iter().enumerate() { let v = e.spread(90.0 - up, 80, d.ln_star()); let mut o = sum.lock().unwrap(); for (b, x) in v.iter().enumerate() { o[(r * ABOVE.len() + a) * BINS + b] += x / 8.0; } }
        eprintln!("rate {:e} seed {}", RATES[r], 11 + k);
    }); } });
    let o: Vec<u8> = sum.into_inner().unwrap().iter().flat_map(|&x| (x as f32).to_le_bytes()).collect(); std::io::stdout().write_all(&o).unwrap();
}
