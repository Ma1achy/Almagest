//! The numbers of the plan must add up over a thousand years.
use rosse_exact_minds::plan::*;
use std::collections::{HashMap, HashSet};
#[test]
fn a_thousand_years_add_up() {
    let seed = 9; let b = Books::new(seed); let (mut born, mut died, mut alive, mut hunts, mut kills, mut orphans) = (HashMap::new(), HashMap::new(), vec![], 0, 0, 0); let mut twins = 0;
    let mut seen: HashSet<Id> = HashSet::new(); let mut last: Vec<i64> = vec![-(1i64 << 50); 2]; let mut age = vec![0u32; 17]; let mut causes = HashMap::new();
    let t0 = std::time::Instant::now();
    for y in 0..1000 {
        let k = Book::new(seed, y);
        for q in &k.births { *born.entry(q.id.kind).or_insert(0) += 1; assert!(seen.insert(q.id)); if let Some(m) = q.mother { let f = k.deaths.iter().find(|d| d.id == m); assert!(f.is_none_or(|d| d.at > q.at) && m.born < q.id.born && female(seed, m)); } else if q.id.kind == Kind::Deer { orphans += 1; } }
        let mut mothers: Vec<Id> = k.births.iter().filter_map(|q| q.mother).collect(); mothers.sort(); let n = mothers.len(); mothers.dedup(); twins += n - mothers.len();
        for d in &k.deaths { *died.entry(d.id.kind).or_insert(0) += 1; assert!(d.at >= y * YEAR + SAFE * DAY && d.at < (y + 1) * YEAR, "{d:?}"); *causes.entry(format!("{:?}", d.cause)).or_insert(0) += 1; if d.id.kind == Kind::Deer { age[(y - d.id.born) as usize] += 1; } if y > 20 { assert!(seen.contains(&d.id)); } }
        alive.push(k.lives.iter().filter(|l| l.0.kind == Kind::Deer).count() - k.deaths.iter().filter(|d| d.id.kind == Kind::Deer).count());
        // a hunter hunts one at a time, is alive, and so is its prey
        let mut h = k.hunts.clone(); h.sort_by_key(|h| h.at);
        for q in &h { hunts += 1; kills += q.caught as i32; let g = q.hunter.group as usize; assert!(q.at - last[g] >= DAY / 2, "two hunts at once in {y}"); last[g] = q.at; for who in [q.hunter, q.prey] { let d = k.deaths.iter().find(|d| d.id == who); assert!(d.is_none_or(|d| d.at >= q.at), "{q:?} {d:?}"); assert!(k.lives.iter().any(|l| l.0 == who)); } }
    }
    println!("{:.1} us a year's book; born {born:?} died {died:?}; causes {causes:?}; deer alive at the year's end {}..{}; {hunts} hunts, {kills} kills; {orphans} calves without a mother in the herd, {twins} twins", t0.elapsed().as_secs_f64() * 1e3, alive.iter().min().unwrap(), alive.iter().max().unwrap());
    println!("ages at death {age:?}");
    for k in Kind::ALL { let (a, b) = (born[&k], died[&k]); assert!((a - b as i32).abs() <= k.groups() as i32 * k.slots() as i32, "{k:?} {a} {b}"); }
}
#[test]
fn any_year_is_read_without_the_ones_before() {
    let a = Books::new(5); for y in [0i64, 1_000_000_000, -4_000_000_000, 77] { let b = a.year(y); let c = Book::new(5, y); assert_eq!(format!("{b:?}"), format!("{c:?}")); let id = b.holder(Kind::Deer, 2, 9); let f = a.fate(id); assert!(f.born < f.died && f.born.div_euclid(YEAR) <= y && f.died.div_euclid(YEAR) >= y); }
}
