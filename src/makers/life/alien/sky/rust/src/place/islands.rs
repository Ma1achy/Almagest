use super::*;

pub struct Piece {
    pub isle: Isle,
    pub at: V,
    pub lean: (f32, f32),
    pub m: M,
    pub inv: M,
    pub name: &'static str,
}

pub fn drift(r: f32, seed: u32, t: f32) -> V {
    let day = 1.1e5 / 3600.0;
    let a = 6.2831853 * (t / day + bit(seed, 3));
    let q = 3.0 + 9.0 * (40.0 / (40.0 + r));
    let y = 6.2831853 * bit(seed, 4);
    let (c, s) = (q * a.cos(), 0.45 * q * a.sin());
    V(c * y.cos() - s * y.sin(), c * y.sin() + s * y.cos(), 0.25 * q * (a + 1.0).sin())
}
impl Piece {
    pub fn new(rec: Record, at: V, lean: (f32, f32), name: &'static str, hours: f32) -> Piece {
        let mut isle = Isle::new(rec);
        isle.level = at.2;
        isle.origin = (at.0, at.1);
        let at = at + drift(rec.r, rec.seed, hours);
        let z = V(lean.0, lean.1, 1.0).unit();
        let x = V(1.0, 0.0, -lean.0).unit();
        let y = z.cross(x);
        let m = M([x.0, y.0, z.0, at.0, x.1, y.1, z.1, at.1, x.2, y.2, z.2, at.2]);
        Piece { isle, at, lean, m, inv: m.inv(), name }
    }
}
pub fn group(hours: f32) -> Vec<Piece> {
    let pick = |seed: u32, r: f32, k: f32| {
        let mut c = Record::draw(seed);
        let q = r / c.r;
        c.r = r;
        c.t = (c.t * q * k).min(680.0);
        c.kind = Kind::Limestone;
        c.bed = 21.0;
        c.joints = [0.42, 1.98];
        c.dip = (0.9, 0.035);
        c
    };
    let mut o = vec![];
    let mut a = pick(1, 205.0, 1.10);
    a.age = 60.0;
    a.wet = 0.85;
    o.push(Piece::new(a, V(40.0, 0.0, 1330.0), (0.02, -0.03), "the Table", hours));
    let mut b = pick(7, 215.0, 1.15);
    b.age = 90.0;
    b.wet = 0.9;
    o.push(Piece::new(b, V(-492.0, 170.0, 1225.0), (-0.05, 0.02), "the Gate", hours));
    let mut c = pick(22, 122.0, 1.15);
    c.age = 25.0;
    c.wet = 0.7;
    o.push(Piece::new(c, V(300.0, -120.0, 1200.0), (0.06, 0.02), "the Split", hours));
    let mut d = pick(14, 105.0, 1.30);
    d.age = 40.0;
    d.wet = 0.95;
    o.push(Piece::new(d, V(-226.0, -150.0, 1112.0), (0.04, 0.05), "the Hook", hours));
    let mut e = pick(33, 80.0, 1.15);
    e.age = 12.0;
    e.wet = 0.6;
    o.push(Piece::new(e, V(560.0, 260.0, 1440.0), (0.03, -0.06), "the Finger", hours));
    let mut f = pick(4, 260.0, 0.95);
    f.kind = Kind::Quartzite;
    f.bed = 13.0;
    f.age = 80.0;
    f.wet = 0.8;
    o.push(Piece::new(f, V(980.0, 1650.0, 1500.0), (0.03, 0.0), "the Far Table", hours));
    let mut g = pick(11, 190.0, 1.1);
    g.kind = Kind::Basalt;
    g.bed = 40.0;
    g.wet = 0.8;
    o.push(Piece::new(g, V(-1500.0, 1900.0, 1380.0), (-0.04, 0.03), "the Pipes", hours));
    let mut l = pick(4, 74.0, 0.8);
    l.age = 70.0;
    l.wet = 0.9;
    l.bed = 12.0;
    o.push(Piece::new(l, V(-487.0, -1411.0, 1010.0), (0.03, 0.03), "the Lookout", hours));
    for (k, (s, r, x, y, z)) in [
        (16u32, 120.0f32, -420.0f32, 2700.0f32, 1650.0f32),
        (27, 170.0, 2300.0, 3300.0, 1450.0),
        (24, 210.0, 250.0, 4300.0, 1750.0),
        (6, 95.0, -2300.0, 3500.0, 1700.0),
        (35, 150.0, -900.0, 5200.0, 1500.0),
        (28, 70.0, 1250.0, 2500.0, 1190.0),
        (32, 80.0, 1700.0, 800.0, 1230.0),
    ]
    .into_iter()
    .enumerate()
    {
        let mut c = pick(s, r, 1.0);
        c.kind = if k % 3 == 1 { Kind::Quartzite } else { Kind::Limestone };
        o.push(Piece::new(c, V(x, y, z), (0.03, 0.02), "far", hours));
    }
    let main: Vec<(V, f32, f32)> = o.iter().take(5).map(|p| (p.at, p.isle.rec.r, p.isle.rec.t)).collect();
    for k in 0..44u32 {
        let h = hash(k as i32, 4, 4, 5150);
        let r = (6.5 * bit(h, 1).max(0.02).powf(-1.0 / 1.6)).min(44.0);
        let q = main[(bit(h, 2) * 5.0) as usize];
        let to = main[(bit(h, 3) * 5.0) as usize].0 - q.0;
        let a = if to.len() > 1.0 { to.1.atan2(to.0) } else { 6.28 * bit(h, 4) } + 1.5 * (bit(h, 5) - 0.5);
        let w = q.1 * (0.95 + 0.55 * bit(h, 6)) + r;
        let p = q.0 + V(a.cos() * w, a.sin() * w, -q.2 * (0.02 + 0.75 * bit(h, 7)));
        let mut c = Record::draw(700 + k);
        c.kind = Kind::Limestone;
        c.r = r;
        c.t = r * (1.1 + 1.3 * bit(h, 8));
        c.bed = 21.0f32.min(r * 0.5);
        c.joints = [0.42, 1.98];
        c.age = 8.0 + 30.0 * bit(h, 9);
        let x = Piece::new(c, p, (0.5 * (bit(h, 10) - 0.5), 0.5 * (bit(h, 11) - 0.5)), "crumb", hours);
        if o.iter().all(|y| {
            let m = y.isle.mass(y.inv.pt(p));
            m < -1.15 * r && (y.at - p).len() > r + if y.isle.rec.r < 50.0 { y.isle.rec.r } else { 0.0 }
        }) {
            o.push(x);
        }
    }
    o
}
