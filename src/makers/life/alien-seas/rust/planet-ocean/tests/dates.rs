use planet_ocean::{
    alien::{
        life::Life,
        mesh::Place,
        plan,
        seas::{make, moment, try_scene, Scene},
        ways::{swim, Swimmer},
    },
    dive::{light::N, scenes::Opts, trace::Dive},
};
use std::collections::HashMap;

const VIEWS: [&str; 6] = ["ice", "giant", "twilight", "purple", "vents", "climb"];
fn chosen() -> Vec<&'static str> {
    let only = std::env::var("VIEW").ok();
    VIEWS.iter().copied().filter(|v| only.as_deref().map_or(true, |o| o == *v)).collect()
}

fn read(name: &str, kind: &str) -> String {
    std::fs::read_to_string(format!("{}/../../../../../../tests/unit/makers/life/alien-seas/dates/{name}.{kind}", env!("CARGO_MANIFEST_DIR")))
        .expect("the fixtures stand in tests/unit")
}

fn opened(name: &str) -> (Scene, Dive, Opts) {
    plan::tell(plan::read_lines(&read(name, "plans")).expect("the plans are as the generator writes them"));
    let v = try_scene(name).expect("a sea of this name");
    let o = Opts { k: 0.2, ss: 1, steps: 40, fine: 1.0, band: "visible".into() };
    let s = make(&v, &o).expect("its floor forms");
    (v, s, o)
}

fn at(v: &Scene, s: &mut Dive, o: &Opts, t: f64, hour: f32) -> Life {
    let mut v = v.clone();
    v.hour = hour;
    moment(s, &v, o, t, 1.0, &mut None);
    s.alien.take().expect("the sea is peopled")
}

fn numbers(line: &str) -> Vec<f64> {
    line.split_whitespace().skip(1).map(|w| w.parse().expect("the fixture was written from numbers")).collect()
}

fn entries(q: Place) -> [f32; 12] {
    let k = |v: [f32; 3]| [v[0] * q.s, v[1] * q.s, v[2] * q.s];
    let (x, y, z) = (k(q.x), k(q.y), k(q.z));
    [q.o[0], q.o[1], q.o[2], x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]
}

#[test]
fn six_dates_of_each_sea_are_as_the_old_program_set_them_out() {
    for name in chosen() {
        let (v, mut s, o) = opened(name);
        let old = read(name, "old");
        let mut lines = old.lines();
        let (mut largest, mut colour, mut points) = (0f64, 0f64, 0);
        let mut differ = |a: f64, b: f64, what: &str| {
            let d = (a - b).abs() / b.abs().max(1.0);
            assert!(d < 1e-5, "{name} {what}: {a}, old {b}");
            d
        };
        while let Some(head) = lines.next() {
            let d = numbers(head);
            let l = at(&v, &mut s, &o, d[0], d[1] as f32);
            let tris: usize = l.meshes.iter().map(|m| m.f.len()).sum();
            let have = [l.inst.len(), l.embers.len(), l.meshes.len(), l.hides.len(), tris];
            assert_eq!(have.map(|n| n as f64), [d[2], d[3], d[4], d[5], d[6]], "{name} at {}: copies, lamps, shapes, hides, triangle words", d[0]);
            let corners: f64 = l.meshes.iter().flat_map(|m| m.p.iter().flatten()).map(|x| x.abs() as f64).sum();
            largest = largest.max(differ(corners, d[7], "corners"));
            let b = &s.water.bands;
            let mut sums = [0f64; 6];
            for h in &l.hides {
                for (side, x) in [h.a, h.b].iter().enumerate() {
                    for (band, nm) in [610.0f32, 550.0, 465.0].iter().enumerate() {
                        let u = ((nm - b.lo) / (b.hi - b.lo) * N as f32 - 0.5).clamp(0.0, N as f32 - 1.001);
                        let i = u as usize;
                        sums[3 * side + band] += (x[i] + (x[i + 1] - x[i]) * (u - i as f32)) as f64;
                    }
                }
            }
            for k in 0..6 {
                colour = colour.max(differ(sums[k], d[8 + k], "colour"));
            }
            let mut all = [0f64; 8];
            for i in &l.inst {
                let e = entries(i.m);
                for k in 0..3 {
                    all[k] += e[k] as f64;
                    all[3 + k] += (e[3 + 3 * k] as f64).hypot(e[4 + 3 * k] as f64).hypot(e[5 + 3 * k] as f64);
                }
                all[6] += i.tone as f64;
                all[7] += i.glow as f64;
            }
            for k in 0..8 {
                largest = largest.max(differ(all[k], d[14 + k], "sum"));
            }
            for _ in 0..20 {
                let line = lines.next().expect("twenty points follow a date");
                let p = numbers(line);
                let i = &l.inst[p[0] as usize];
                assert_eq!(i.id as f64, p[1], "{name}: the copy at {}", p[0]);
                for (a, b) in entries(i.m).iter().chain([&i.tone, &i.glow]).zip(&p[2..]) {
                    largest = largest.max(differ(*a as f64, *b, "point"));
                }
                points += 1;
            }
        }
        println!("dates {name}: {points} points, largest {largest:.2e}, colour {colour:.2e}");
    }
}

#[test]
fn a_swimmer_is_where_the_whole_sea_made_again_would_put_it() {
    for name in chosen() {
        let (v, mut s, o) = opened(name);
        let first = at(&v, &mut s, &o, 30.0, 12.0);
        for later in [0.0f64, 1.25, 3.0, 6.5, 15.0, 30.0] {
            let then = at(&v, &mut s, &o, 30.0 + later, 12.0);
            let there: HashMap<(bool, u32), [f32; 12]> = then
                .swimmers
                .iter()
                .map(|w| ((matches!(w, Swimmer::Rider { .. }), then.inst[w.inst()].id), entries(then.inst[w.inst()].m)))
                .collect();
            let riding: std::collections::HashSet<usize> = first
                .swimmers
                .iter()
                .filter(|w| matches!(w, Swimmer::Rider { .. }))
                .map(|w| w.inst())
                .collect();
            let (mut seen, mut far, mut largest, mut riders, mut most) = (0, 0, 0f32, 0, 0f32);
            for (i, place) in swim(&first.swimmers, later as f32) {
                let Some(b) = there.get(&(riding.contains(&i), first.inst[i].id)) else { continue };
                let gap = entries(place).iter().zip(b).map(|(a, b)| (a - b).abs()).fold(0f32, f32::max);
                if riding.contains(&i) {
                    riders += 1;
                    most = most.max(entries(place)[..3].iter().zip(&b[..3]).map(|(a, b)| (a - b).powi(2)).sum::<f32>().sqrt());
                    continue;
                }
                seen += 1;
                if gap > 1e-3 {
                    far += 1;
                } else {
                    largest = largest.max(gap);
                }
            }
            println!(
                "swim {name} +{later}: {} swimmers, {seen} met again, {far} moved otherwise, largest {largest:.1e}; {riders} riders within {most:.2} m",
                first.swimmers.len()
            );
            assert!(far * 20 <= seen, "{name} +{later}: {far} of {seen}");
        }
    }
}
