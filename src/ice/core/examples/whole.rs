//! For proofs of the shader (tools/planetary/ice-light.py): the old maker's own picture. whole NUMBERS OUT W H SS: 22 numbers of a ring, 11 of what is wanted, 15 of the camera, 24 parts of crowding, in 64 bits; then a star, 8, and the stuff, 34, in the file NUMBERS.f32; the sheet, four a pixel, in NUMBERS.sheet.
use ice::light::*;
fn main() {
    let a: Vec<String> = std::env::args().collect(); let bytes = |f: String| std::fs::read(f).unwrap(); let v: Vec<f64> = bytes(a[1].clone()).chunks(8).map(|c| f64::from_le_bytes(c.try_into().unwrap())).collect(); let f32s = |f: String| -> Vec<f32> { bytes(f).chunks(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect() };
    let (l, r) = (f32s(format!("{}.f32", a[1])), f32s(format!("{}.sheet", a[1]))); let (w, h, ss): (i64, i64, i64) = (a[3].parse().unwrap(), a[4].parse().unwrap(), a[5].parse().unwrap()); let back = vec![0f32; (w * h * 3) as usize]; let mut o = vec![0f32; (w * h * 14) as usize]; let mut info = [0f64; 10];
    rings_render(v.as_ptr(), v[22..].as_ptr(), 0.0, 112, v[33..].as_ptr(), l.as_ptr() as *const Lamp, 1, l[8..].as_ptr() as *const Stuff, w, h, ss, back.as_ptr(), r.as_ptr(), v[48..].as_ptr(), (v.len() - 48) as i64, o.as_mut_ptr(), info.as_mut_ptr());
    std::fs::write(&a[2], o.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<u8>>()).unwrap(); println!("{} pieces", info[0]);
}
