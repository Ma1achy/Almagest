//! What a bird costs at each fineness, and how far its carried coat lies from one laid anew in the same pose.
use fauna::bird::{genome::Sex, grow::{build, round}, kinds, made::{pose, HOWS}};
fn main() {
    let name = std::env::args().nth(1).unwrap_or("mallard".into()); let g = kinds::find(&name).one(1, Sex::Cock);
    for d in [1.0f32, 0.5, 0.2, 0.1, 0.05, 0.015] { for h in 0..HOWS { let q: Vec<_> = (0..6).map(|k| pose(&g, h, k as f32 / 6.0)).collect(); let t = std::time::Instant::now(); let r = round(&g, &q, d); let ms = t.elapsed().as_millis(); let a = &r[0]; let moves = (0..a.p.len()).filter(|i| r.iter().any(|m| (m.p[*i] - a.p[*i]).len() > 2e-5)).count();
        let mut off: Vec<f32> = vec![]; let mut same = 0; for (k, m) in r.iter().enumerate() { let b = build(&g, &q[k], d).0; if b.f == m.f { same += 1; off.extend(b.p.iter().zip(&m.p).map(|(x, y)| (*x - *y).len() * 1000.0)); } } off.sort_by(|a, b| a.partial_cmp(b).unwrap()); let at = |x: f32| off[((off.len() - 1) as f32 * x) as usize];
        println!("{d:5} does {h}: {} corners, {moves} move, {} triangles, {} feathers, {ms} ms; {same} of 6 nets as laid anew, off {:.2} mm at 99 %, {:.2} at most", a.p.len(), a.f.len(), a.rec.len(), at(0.99), at(1.0)); } }
}
