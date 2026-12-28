use sea::door::*;
use std::io::Write;
fn checked(status: i32) -> std::io::Result<()> {
    if status == 0 {
        Ok(())
    } else {
        Err(std::io::Error::other(format!("sea request failed with status {status}")))
    }
}
fn main() -> std::io::Result<()> {
    let (from, step, winds, n) = (4.0f32, 1.0f32, 33usize, 256usize);
    let read = || unsafe { std::slice::from_raw_parts(at(), size()) }.to_vec();
    let sets = [[30.0f32, 150.0, 700.0, 3000.0], [400.0, 1600.0, 6400.0, 0.0]];
    let cut = 512.0 / n as f32;
    let (mut levels, mut far, mut sg) = (vec![], vec![], 0.0);
    checked(sea(9.81, 9.0, 0.0, 5e5, 48.0, 1e9, 7, 256, 5, 0.012))?;
    checked(fill(0.0))?;
    for i in 0..winds {
        let u = from + step * i as f32;
        for s in sets {
            let h = s.map(|x| x / cut);
            checked(foam(60.0, u, 1.15 * u, 0.0, h[0], h[1], h[2], h[3], 0.0, 0.0, n, 0.15))?;
            let a = read();
            sg = a[0];
            let pages = s.iter().filter(|x| **x > 0.0).count();
            levels.extend(a[3..3 + 32 * pages].iter().map(|x| x / sg));
            far.extend_from_slice(&a[3 + 32 * pages..]);
            far.truncate(32);
        }
        eprintln!("{u}");
    }
    let mut o = vec![from, step, winds as f32, 7.0, 32.0, sg];
    o.extend(levels);
    o.extend(far);
    std::io::stdout().write_all(&o.iter().flat_map(|x| x.to_le_bytes()).collect::<Vec<_>>())
}
