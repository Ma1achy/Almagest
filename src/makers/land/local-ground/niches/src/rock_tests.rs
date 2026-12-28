fn small(n: &str, z: f32) -> scene::Out {
    scene::build(&*crate::lands::named(n).expect("the test names a built-in land"), z)
}
fn over(f: &Field, pass: impl Fn(&Cell) -> bool, g: impl Fn(&Cell) -> f32) -> (f32, usize) {
    let (mut s, mut n) = (0f64, 0usize);
    for c in &f.cells {
        if pass(c) {
            s += g(c) as f64;
            n += 1
        }
    }
    ((s / n.max(1) as f64) as f32, n)
}
fn part(c: &Cell, l: Layer, names: &[&str]) -> f32 {
    c.top[l as usize].iter().filter(|t| t.1 > 0.0 && names.contains(&all()[t.0 as usize].name.as_str())).map(|t| t.1).sum()
}
const FERNS: [&str; 8] =
    ["hartstongue", "wall-fern", "green-spleenwort", "fern", "lady-fern", "cave-fern", "maidenhair", "filmy-fern"];
#[test]
fn corner_pavement_ferns_in_the_cracks() {
    let o = small("pavement", 0.45);
    let f = &o.lv[2];
    let fern = |c: &Cell| part(c, Layer::Herb, &FERNS) * c.cov.herb;
    let (a, n) = over(f, |c| c.p.light < 0.35, fern);
    let (b, m) = over(f, |c| c.p.light > 0.8, fern);
    println!("ferns: {a:.3} in cracks ({n} cells), {b:.3} on the open top ({m})");
    assert!(n > 200 && a > 0.08 && a > 4.0 * b)
}
#[test]
fn corner_serpentine_barren() {
    let o = small("rocks", 0.4);
    let f = &o.lv[1];
    let (a, _) = over(f, |c| c.p.metal > 0.9, |c| c.cov.tree);
    let (b, _) = over(f, |c| c.p.metal < 0.05, |c| c.cov.tree);
    let own = |c: &Cell| {
        part(c, Layer::Shrub, &["serpentine-shrub", "juniper", "gorse"])
            + part(
                c,
                Layer::Herb,
                &["serpentine-flower", "metal-violet", "serpentine-fern", "thrift", "stonecrop", "harebell", "fescue"],
            )
    };
    let (x, _) = over(f, |c| c.p.metal > 0.9, own);
    let (y, _) = over(f, |c| c.p.metal < 0.05, own);
    println!("wood {a:.2} on serpentine, {b:.2} beside; its own kinds {x:.2} against {y:.2}");
    assert!(a < 0.3 * b && x > 2.0 * y)
}
#[test]
fn corner_salt_pan_rings() {
    let o = small("pan", 0.6);
    let peak = |n: &str, l: Layer| -> f32 {
        let mut b = [(0f32, 0f32); 10];
        for f in &o.lv[..2] {
            for c in &f.cells {
                let q = &mut b[(c.p.s as usize).min(9)];
                q.0 += part(c, l, &[n]) * if l == Layer::Herb { c.cov.herb } else { c.cov.shrub };
                q.1 += 1.0
            }
        }
        (0..10).filter(|k| b[*k].1 > 60.0).max_by(|a, c| (b[*a].0 / b[*a].1).total_cmp(&(b[*c].0 / b[*c].1))).unwrap() as f32
    };
    let (bare, n) = over(&o.lv[0], |c| c.cov.salt > 0.8, |c| c.p.s);
    let v = [("inland-samphire", Layer::Herb), ("saltgrass", Layer::Herb), ("saltbush", Layer::Shrub), ("joshua", Layer::Shrub)]
        .map(|a| peak(a.0, a.1));
    println!("bare crust {bare:.1} ({n}); samphire, saltgrass, saltbush, joshua thickest at salt {v:?}");
    assert!(n > 20 && bare > 6.5 && v[0] >= v[1] && v[1] >= v[2] && v[2] > v[3])
}
#[test]
fn corner_hanging_garden() {
    let o = small("seep", 0.6);
    let f = &o.lv[2];
    let wet = ["maidenhair", "hartstongue", "wall-fern", "fern", "marsh-marigold", "lady-fern"];
    let (a, n) = over(f, |c| c.p.seep > 0.45 && c.p.slope > 0.8, |c| c.cov.herb + c.cov.moss);
    let (b, _) = over(f, |c| c.p.seep < 0.02 && c.p.slope > 0.8, |c| c.cov.herb + c.cov.moss);
    let (x, _) = over(f, |c| c.p.seep > 0.45 && c.p.slope > 0.8, |c| part(c, Layer::Herb, &wet));
    println!("on steep rock: green {a:.2} at the seep ({n}), {b:.2} away; ferns lead with {x:.2}");
    assert!(n > 60 && a > 2.5 * b && x > 0.3)
}
#[test]
fn corner_sinkhole_wood() {
    let o = small("sink", 0.4);
    let f = &o.lv[1];
    let (z0, z1) =
        f.cells.iter().enumerate().fold((1e9f32, -1e9f32), |a, (k, _)| (a.0.min(f.shape.h.v[k]), a.1.max(f.shape.h.v[k])));
    let mut s = [[0f32; 3]; 2];
    for (k, c) in f.cells.iter().enumerate() {
        let t = (f.shape.h.v[k] - z0) / (z1 - z0);
        let q = if t < 0.25 {
            0
        } else if t > 0.85 {
            1
        } else {
            continue;
        };
        s[q][0] += c.cov.tree;
        s[q][1] += 1.0;
        s[q][2] += c.p.hum
    }
    println!(
        "wood {:.2} on the floor, {:.2} on the plateau; damp {:.2} and {:.2}",
        s[0][0] / s[0][1],
        s[1][0] / s[1][1],
        s[0][2] / s[0][1],
        s[1][2] / s[1][1]
    );
    assert!(s[0][0] / s[0][1] > 2.5 * s[1][0] / s[1][1] && s[0][2] / s[0][1] > s[1][2] / s[1][1] + 0.05)
}
#[test]
fn corner_fog_oasis() {
    let o = small("fog", 0.5);
    let f = &o.lv[0];
    let green = |lo: f32, hi: f32| {
        let (mut s, mut n) = (0.0, 0.0);
        for (k, c) in f.cells.iter().enumerate() {
            let h = f.shape.h.v[k];
            if h > lo && h < hi {
                s += c.cov.tree + c.cov.shrub + c.cov.herb;
                n += 1.0
            }
        }
        s / f32::max(n, 1.0)
    };
    let (a, b, c) = (green(20.0, 380.0), green(600.0, 800.0), green(980.0, 3000.0));
    println!("green below the fog {a:.3}, in it {b:.3}, above it {c:.3}");
    assert!(b > 0.15 && b > 6.0 * a.max(0.005) && b > 3.0 * c.max(0.005))
}
#[test]
fn corner_inselberg_pools() {
    let o = small("dome", 0.6);
    let f = &o.lv[2];
    let (dry, _) = over(f, |c| c.p.rock > 0.9 && c.p.pond == 0.0, |c| c.cov.herb);
    let (rim, n) = over(f, |c| c.p.rock < 0.6, |c| c.cov.herb);
    let pools = f.cells.iter().filter(|c| c.p.pond > 0.02).count();
    println!("herbs {dry:.2} on bare rock, {rim:.2} where grit gathers ({n}); {pools} cells of pool");
    assert!(pools > 50 && rim > 2.0 * dry)
}
