//! One moment, reached in every way we could think of. The states must be equal bit for bit.
use rosse_exact_minds::{digest::*, time::*};
fn ways(t: T, seed: u64) -> Vec<(&'static str, Vec<T>)> {
    let d = |n: i64, hz: i64, sign: i128| (0..=n).map(|i| T(t.0 + sign * (n - i) as i128 * SECOND / hz as i128)).collect::<Vec<_>>();
    let mut wild: Vec<T> = vec![T(t.0 - 900 * SECOND)]; for i in 0..60u64 { let r = rosse_motion::m::chance(seed, i); wild.push(T(t.0 + ((r * 24.0 - 16.0) * SECOND as f64) as i128)); } wild.push(t);
    let mut uneven = vec![]; let mut x = t.0 - 9 * SECOND; let mut i = 0; while x < t.0 { uneven.push(T(x)); x += ((0.002 + 0.09 * rosse_motion::m::chance(seed ^ 9, i)) * SECOND as f64) as i128; i += 1; } uneven.push(t); uneven.push(t);
    vec![("a jump", vec![t]), ("10 s at 30 a second", d(300, 30, -1)), ("10 s at 120 a second", d(1200, 120, -1)), ("10 s backwards at 60", d(600, 60, 1)), ("uneven frames, a pause", uneven), ("here and there", wild)]
}
fn check(kind: usize) {
    for (seed, year) in [(9u64, 3i64), (9, 1_000_000_000), (21, -1_000_000_007)] {
        let w = World::new(seed); let t = moment(&w, kind, year); let mut first = None;
        for (name, times) in ways(t, seed) {
            let w = World::new(seed); let a = show(&w, kind, &times, 5);
            let f = *first.get_or_insert(a); println!("{:6} year {year}: {name:26} {a:016x}", KINDS[kind]); assert_eq!(a, f, "{} by {name}", KINDS[kind]);
        }
        // other things loaded before and between, and everything kept thrown away in the middle
        let w = World::new(seed); show(&w, kind, &[moment(&w, kind, year - 1_000_000)], 5); assert_eq!(Some(show(&w, kind, &[t], 5)), first, "{} from a million years off", KINDS[kind]);
        for k in 0..5 { show(&w, k, &[moment(&w, k, year + 1)], 2); } let a = show(&w, kind, &[t], 5); w.r.forget(); assert_eq!(a, show(&w, kind, &[t], 5)); assert_eq!(Some(a), first, "{} with other things loaded", KINDS[kind]);
        // split over workers, each with a world of its own: 1, 3 and 8
        for n in [1usize, 3, 8] { let all: Vec<u64> = std::thread::scope(|s| (0..n).map(|_| s.spawn(move || { let w = World::new(seed); show(&w, kind, &[t], 5) })).collect::<Vec<_>>().into_iter().map(|h| h.join().unwrap()).collect()); assert!(all.iter().all(|a| Some(*a) == first)); }
    }
}
#[test] fn a_herd_on_its_way() { check(0) }
#[test] fn a_hunt() { check(1) }
#[test] fn a_flock_under_a_hawk() { check(2) }
#[test] fn a_tree_in_autumn() { check(3) }
#[test] fn a_gust() { check(4) }
#[test] fn no_borrowed_maths_or_clocks() {
    for dir in ["src", "../../motion/core/src"] { for f in std::fs::read_dir(dir).unwrap_or_else(|e| panic!("{dir}: {e}")) { let p = f.unwrap().path(); let s = std::fs::read_to_string(&p).unwrap(); if p.ends_with("det.rs") { continue; }
        for w in [".sin(", ".cos(", ".sin_cos(", ".tan(", ".atan(", ".atan2(", ".asin(", ".acos(", ".exp(", ".ln(", ".powf(", ".powi(", ".tanh(", ".cbrt(", ".hypot(", ".mul_add(", "Instant", "SystemTime", "rand::"] { assert!(!s.contains(w), "{} uses {w}", p.display()); } } }
}
