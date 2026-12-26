//! Gas and pattern at given places, read at a given width: blur PTS.f32 FOOT OUT.f32. For holding the shader's text beside it.
use hole_disc::model::{Disc, Record};
fn main() {
    let a: Vec<String> = std::env::args().collect(); let foot: f64 = a[2].parse().unwrap(); let d = Disc::new(Record::thin(), true); let b = std::fs::read(&a[1]).unwrap(); let v: Vec<f64> = b.chunks(4).map(|c| f32::from_le_bytes(c.try_into().unwrap()) as f64).collect();
    let o: Vec<u8> = v.chunks(4).flat_map(|p| { let (g, _, f) = d.density(p[0], p[1], p[2], p[3], foot); [g, f[0], f[1], f[2], f[3]] }).flat_map(|x| (x as f32).to_le_bytes()).collect(); std::fs::write(&a[3], o).unwrap();
}
