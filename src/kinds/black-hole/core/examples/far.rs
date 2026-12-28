use hole_disc::{model::{Disc, Record}, ray::{Eye, BINS}};
use std::io::Write;
const RATES: [f64; 7] = [1e-6, 3.1622776601683795e-6, 1e-5, 3.1622776601683795e-5, 1e-4, 3.1622776601683795e-4, 1e-3];
const ABOVE: [f64; 10] = [0.3, 3.0, 7.0, 12.0, 20.0, 30.0, 45.0, 60.0, 75.0, 88.0];
fn range(args: &[usize]) -> std::io::Result<std::ops::Range<usize>> {
    match args {
        [] => Ok(0..RATES.len()),
        &[lo, hi] if lo <= hi && hi < RATES.len() => Ok(lo..hi + 1),
        _ => Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "give the first and last rate indices in order")),
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args = std::env::args().skip(1).map(|x| x.parse()).collect::<Result<Vec<_>, _>>()?;
    let rates = range(&args)?;
    let first = rates.start;
    let jobs: Vec<(usize, u64)> = rates.flat_map(|r| (0..8).map(move |s| (r, s))).collect(); let next = std::sync::atomic::AtomicUsize::new(0);
    let sum = std::sync::Mutex::new(vec![0f64; RATES.len() * ABOVE.len() * BINS]);
    std::thread::scope(|s| { for _ in 0..3 { s.spawn(|| loop {
        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= jobs.len() { break; } let (r, k) = jobs[i];
        let mut rec = Record::thin(); rec.rate = RATES[r]; rec.pattern.seed = 11 + k as i64; let d = Disc::new(rec, true); let e = Eye { disc: &d, table: &[], time: 1e5 + 7919.0 * k as f64, frozen: false, pixel: 0.0 };
        for (a, up) in ABOVE.iter().enumerate() { let v = e.spread(90.0 - up, 80, d.ln_star()); let mut o = sum.lock().expect("only addition into the fixed rate bins holds the lock"); for (b, x) in v.iter().enumerate() { o[(r * ABOVE.len() + a) * BINS + b] += x / 8.0; } }
        eprintln!("rate {:e} seed {}", RATES[r], 11 + k);
    }); } });
    let o: Vec<u8> = sum.into_inner().expect("the scope joined every writer without a panic").iter().skip(first * ABOVE.len() * BINS).take(jobs.len() / 8 * ABOVE.len() * BINS).flat_map(|&x| (x as f32).to_le_bytes()).collect(); std::io::stdout().write_all(&o)?;
    Ok(())
}

#[test]
fn rates_must_be_an_ordered_pair_within_the_table() {
    assert_eq!(range(&[0, 2]).unwrap(), 0..3);
    for bad in [&[1][..], &[1, 0], &[0, RATES.len()]] {
        assert_eq!(range(bad).unwrap_err().kind(), std::io::ErrorKind::InvalidInput);
    }
}
