//! source: cloud/earth-cousins beast.rs
#![allow(clippy::all, non_snake_case)]
pub use rosse_animals::m;
pub mod nums;
pub mod beast;
use rosse_animals::{cast::*, m::*, out::*};
pub fn one(line: &str, net: &[f32], eye: V, px: f32, t: f32) -> Pack {
    let g = Ground::of(net);
    let mut k = Pack::default(); let kb = beast::Kit::new(&mut k); let w: Vec<&str> = line.split_whitespace().collect(); let f = |i: usize| w[i].parse::<f32>().unwrap(); let q = nums::Nums::read(&w[5..]);
    let b = beast::Beast::read(&q, f(5)); let doing = match w[1] { "graze" => Doing::Graze, "look" => Doing::Look, "alert" => Doing::Alert, x => Doing::Go(x.trim_start_matches("go:").parse().unwrap()) }; let act = Actor { x: f(2), y: f(3), head: f(4).to_radians(), doing, seed: f(5), who: Who::Doe, winter: false, sees: Some((eye.0, eye.1)), curve: q.get("curve", 0.0) };
    beast::draw(&b, &act, &g, t, px, 0.6, 9.81 * q.get("g", 1.0), &mut k, &kb); k
}
