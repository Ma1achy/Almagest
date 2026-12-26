//! Numbers to hold against the old program: old <tables> <what> <args>; 64-bit numbers on the way in and on the way out.
use early::{field, layer, sphere, table::Tables};
use std::io::{Read, Write};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let t = Tables::read(&std::fs::read(&a[1]).unwrap());
    let mut b = vec![]; std::io::stdin().read_to_end(&mut b).unwrap();
    let given: Vec<f64> = b.chunks_exact(8).map(|c| f64::from_le_bytes(c.try_into().unwrap())).collect();
    let n = |i: usize| a[i].parse::<usize>().unwrap();
    let small = |v: Vec<f32>| v.iter().map(|&v| v as f64).collect();
    let out: Vec<f64> = match a[2].as_str() {
        "T" => field::project(&t, field::Source::T, &given, n(3), n(4), 7, [0.0; 3], 72),
        "E" => field::project(&t, field::Source::E, &given, n(3), n(4), 7, [0.0; 3], 72),
        "L" => field::project(&t, field::Source::L, &given, n(3), n(4), 7, [0.0; 3], 72),
        "rest" => { let (mu, _) = sphere::leggauss(n(3)); sphere::synthesise(&sphere::rest(&t, 7), &mu[n(4)..n(5)], 2 * n(3)) }
        "bend" => { let s = sphere::Sky::new(&t, 1536, 7, true, Some((&given, 384))); small(s.piece(n(3), n(4), n(5), n(6), |d| field::project(&t, field::Source::T, d, 0, 5, 7, [0.0; 3], 72))) }
        "bake" => small(layer::bake(&t, &layer::Slab { axis: [given[0], given[1], given[2]], half: [given[3], given[4]], du: given[5], dr: given[6], bands: given[7] as usize }, 7, [n(3), n(4)], [n(5), n(6)])),
        "cluster" => small(early::cluster::merger(&t, 960, 540, 32.0 / 60.0 * std::f64::consts::PI / 180.0 / 960.0, n(3), n(4), 110)),
        "deflect" => small(sphere::deflection(&given, n(3))),
        "fronts" => { let g: Vec<f32> = given[20..].iter().map(|&v| v as f32).collect(); let a = &given; small(early::gas::fronts(&g, n(3), &early::gas::Site { src: [a[0], a[1], a[2]], core: [a[3], a[4], a[5], a[6], a[7]], det: [a[8], a[9]], seed: a[10] as i64 }, a[11], a[12], a[13], a[14], a[15], 128, 256, n(4)..n(5), [a[16], a[17], a[18]], a[19])) }
        _ => panic!(),
    };
    std::io::stdout().write_all(&out.iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<u8>>()).unwrap();
}
