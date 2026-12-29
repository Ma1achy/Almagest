//! Every leaf is in one place, and the counts add up on any day.
use rosse_exact_minds::{flock::*, block::*, herd::Region, leaves::*, plan::*, season::*, time::*};
#[test]
fn leaves_add_up_on_ten_days() {
    let air = Weather::new(4); let land = |x: f64, y: f64| 0.1 * x + 0.05 * y; let o = Oak::new(77, rosse_motion::m::V(3.0, 4.0, 0.0), 11.0, 4000, Sky::home(), &air, &land);
    println!("{} rods, {} springs; buds open on day {:?}, light gone on day {:?}", o.tree.rods.len(), o.tree.modes.len(), o.sky.crossing(0.5, false), o.sky.crossing(0.46, true));
    let mut last = 0;
    for (y, d) in [(5, 10), (5, 50), (5, 120), (5, 215), (5, 235), (5, 245), (5, 260), (5, 300), (5, 364), (6, 200)] {
        let t = T::secs(YEAR * y + DAY * d + 40_000); let n = o.count(t); assert_eq!(n[0], n[1] + n[2] + n[3] + n[4]); let all = o.flying(t, 1); assert_eq!(all.len() as u32, n[2]);
        // from afar the same leaves, fewer of them
        let few = o.flying(t, 8); assert!(few.iter().all(|f| all.iter().any(|g| g.0.slot == f.0.slot && g.1.p == f.1.p))); let (tw, gr) = o.shares(t, 16);
        println!("year {y} day {d:3}: grown {:5}  twig {:4}  air {:2}  ground {:4}  rotted {:4} | from every 16th slot: twig {:4.0}, ground {:4.0}", n[0], n[1], n[2], n[3], n[4], tw * 4000.0, gr * 4000.0); last = n[3];
    } assert!(last > 0);
}
#[test]
fn a_leaf_lets_go_where_it_hung_and_lies_where_it_fell() {
    let air = Weather::new(4); let land = |x: f64, y: f64| 0.1 * x + 0.05 * y; let o = Oak::new(77, rosse_motion::m::V(3.0, 4.0, 0.0), 11.0, 4000, Sky::home(), &air, &land);
    for s in (0..4000).step_by(97) { let f = o.fall(s, 5); let a = o.drift(&f, 5, f.go); let h = o.hang(&o.bent(f.go), s); assert!((a.p - h).len() < 1e-9); let mut was = a.p; let mut t = f.go; while t < f.down.add_milli(1500) { t = t.add_milli(16); let p = o.drift(&f, 5, t); let v = air.at(p.p, 8.0, t).len(); let far = (p.p - was).len();
        // Faster than the wind and its own swing explain is no fault yet, a gust may carry it: a jump is a step that is not even inside.
        if far >= 0.016 * (1.7 * v + 7.0) { let mut q = was; for k in 1..=16 { let r = o.drift(&f, 5, T(t.0 - (t.0 - t.add_milli(-16).0) * (16 - k) / 16)).p; assert!((r - q).len() < 1.25 * far / 16.0, "leaf {s} jumps {} of {far} m in a sixteenth of a step, {} s after it let go", (r - q).len(), t.since(f.go)); q = r; } } was = p.p; } assert!((was - f.at).len() < 0.01, "{:?} {:?}", was, f.at); }
}
#[test]
fn the_flock_flies_without_a_jump() {
    let r = Region::new(9); let f = Flock::new(&r); let mut hawks = 0; let (mut worst, mut n) = (0.0f64, 0);
    for w in 0..72 * 4i64 { let a = w * SPANS; for st in (a..a + 220 * 30).step_by(60) { if !f.threats(st).is_empty() { hawks += 1; } for i in [0usize, 7, 23, 39] { let (p, q) = (f.plain(i, st), f.plain(i, st + 1)); if p.here && q.here { worst = worst.max((p.p - q.p).len() * 30.0); n += 1; } } } for i in 0..40 { let (p, q) = (f.plain(i, a - 1), f.plain(i, a)); if p.here && q.here { worst = worst.max((p.p - q.p).len() * 30.0); } } }
    println!("fastest plan of a bird {worst:.1} m/s over {n} looks, {hawks} steps with a hawk"); assert!(worst < 24.0 && hawks > 0);
}
