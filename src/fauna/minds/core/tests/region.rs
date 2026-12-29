//! Nobody jumps, whatever hour, window or fate; and one moment is one moment.
use rosse_exact_minds::{chase::*, herd::*, plan::*};
use rosse_motion::m::*;
/// The fastest anyone's plan moves between two steps, over whole days, for every group, looked at closely where windows meet.
#[test]
fn plans_have_no_jumps() {
    let bad = std::sync::Mutex::new(vec![]);
    std::thread::scope(|s| { for (g, day) in [((Kind::Deer, 0u16), 38i64), ((Kind::Deer, 1), 200), ((Kind::Deer, 3), 364 + 365 * 700), ((Kind::Boar, 0), 90), ((Kind::Hunter, 0), 100), ((Kind::Hunter, 1), 5000)] { let bad = &bad; s.spawn(move || {
        let r = Region::new(9); let mut worst = (0.0f64, 0, 0);
        for w in day * PARTS - 1..(day + 2) * PARTS { for i in 0..g.0.slots() as usize {
            let mut look = |a: i64, b: i64, every: i64| { let mut st = a; while st < b { let (p, q) = (r.plain(g, i, st), r.plain(g, i, st + 1)); let enc = r.at_encounter(g, st).is_some(); if p.here && q.here && !enc { let d = (p.p - q.p).len() * 30.0; if d > worst.0 { worst = (d, st, i); } } st += every; } };
            look(w * WINS - 5, w * WINS + 60, 1); look(w * WINS, (w + 1) * WINS, 331);
        } }
        println!("{g:?} day {day}: fastest plan {:.2} m/s at step {} member {}", worst.0, worst.1, worst.2);
        if worst.0 > 4.0 { bad.lock().unwrap().push((g, worst)); }
    }); } });
    assert!(bad.lock().unwrap().is_empty(), "{:?}", bad.lock().unwrap());
}
/// Tracks through encounters: nobody moves faster than a body can, and everyone comes out where the plan goes on.
#[test]
fn encounters_leave_no_seam() {
    let r = Region::new(9); let b = r.books.year(3); let mut n = 0;
    for h in b.hunts.iter().take(8) {
        let g = (Kind::Deer, h.prey.group); let f = h.at * 30; let hg = (Kind::Hunter, h.hunter.group);
        let mut worst = (0.0f64, 0, 0); let mut seam = 0.0f64;
        for i in 0..33usize { let (gg, i) = if i == 32 { (hg, 0) } else { (g, i) }; let mut was = r.one(gg, i, f - 40);
            for st in f - 39..f + LONG + 60 { let o = r.one(gg, i, st); if o.p.0 < 5e6 && was.p.0 < 5e6 { let d = (o.p - was.p).len() * 30.0; if d > worst.0 { worst = (d, st - f, i); } if !(60..LONG - 40).contains(&(st - f)) { seam = seam.max(d); } } was = o; } }
        let run = r.run(&r.at_encounter(g, f).unwrap());
        println!("hunt {n}: planned {}, came out {}, take {} over at {:.1} s; fastest {:.1} m/s (step {}, {}), at the seams {:.2} m/s", if h.caught { "caught" } else { "escapes" }, if run.catch.is_some() { "caught" } else { "escapes" }, run.take, run.over as f64 / 30.0, worst.0, worst.1, worst.2, seam);
        assert_eq!(h.caught, run.catch.is_some()); assert!(worst.0 < 17.5, "{worst:?}"); assert!(seam < 1.6); n += 1;
    }
}
