//! Grazers that `makers/alien/old/life-core/kinship.ts` drifts from Earth's four-legged plan, grown from changed numbers (cloud/earth-cousins, makers/fauna/cast/core/cousins/src/beast.rs whole). Its birds wait for the birds' own turn.
#![allow(clippy::all, non_snake_case)]
pub use rosse_animals::m;
pub mod nums;
pub mod beast;
use rosse_animals::{cast::*, m::*, out::*};
/// One line of a cast (`beast how x y head seed name=number ...`), seen from `eye` with `px` metres to a pixel at its place: by the lines of the old main.rs.
pub fn one(line: &str, net: &[f32], eye: V, px: f32, t: f32) -> Pack {
    let g = Ground::of(net);
    let mut k = Pack::default(); let kb = beast::Kit::new(&mut k); let w: Vec<&str> = line.split_whitespace().collect(); let f = |i: usize| w[i].parse::<f32>().unwrap(); let q = nums::Nums::read(&w[5..]);
    let b = beast::Beast::read(&q, f(5)); let doing = match w[1] { "graze" => Doing::Graze, "look" => Doing::Look, "alert" => Doing::Alert, x => Doing::Go(x.trim_start_matches("go:").parse().unwrap()) }; let act = Actor { x: f(2), y: f(3), head: f(4).to_radians(), doing, seed: f(5), who: Who::Doe, winter: false, sees: Some((eye.0, eye.1)), curve: q.get("curve", 0.0) };
    beast::draw(&b, &act, &g, t, px, 0.6, 9.81 * q.get("g", 1.0), &mut k, &kb); k
}
