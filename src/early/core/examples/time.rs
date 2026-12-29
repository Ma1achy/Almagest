//! Seconds of the parts of one piece of the sky.
use early::{field, sphere, table::Tables};
use std::time::Instant;
fn main() {
    let t = Tables::read(&std::fs::read("../tables.bin").unwrap());
    let s = Instant::now(); let k = sphere::Sky::new(&t, 1536, 7, false, None); println!("nodes {:?}", s.elapsed());
    let s = Instant::now(); let a = sphere::rest(&t, 7); println!("random {:?}", s.elapsed());
    let (mu, _) = sphere::leggauss(1536);
    let s = Instant::now(); sphere::synthesise(&a, &mu[704..832], 3072); println!("rings {:?}", s.elapsed());
    for tile in [48, 104, 160] { for b in [2, 4, 5] { let s = Instant::now(); k.piece(704, 128, 1024, 256, |d| field::project(&t, field::Source::T, d, b, b, 7, [0.0; 3], tile)); println!("tile {tile} band {b} {:?}", s.elapsed()); } }
    let mut v = early::fft::Volume::new([128; 3]); let s = Instant::now(); v.forward(); println!("fft 128 {:?}", s.elapsed());
}
