//! source: cloud/earth-cousins beast.rs
#![allow(clippy::all, non_snake_case)]
pub use animals::vector;
pub mod beast;
pub mod cast;
pub mod nums;
use crate::cast::*;
use animals::{vector::*, out::*};
#[derive(Debug)]
pub struct InvalidGrazer;

fn number(word: &str) -> Result<f32, InvalidGrazer> {
    let value = word.parse::<f32>().map_err(|_| InvalidGrazer)?;
    if !value.is_finite() {
        return Err(InvalidGrazer);
    }
    Ok(value)
}

pub fn one(line: &str, net: &[f32], eye: V, px: f32, t: f32) -> Result<Pack, InvalidGrazer> {
    let g = Ground::of(net);
    let mut k = Pack::default();
    let kb = beast::Kit::new(&mut k);
    let w: Vec<&str> = line.split_whitespace().collect();
    if w.len() < 6 {
        return Err(InvalidGrazer);
    }
    let seed = number(w[5])?;
    let q = nums::Nums::read(&w[6..])?;
    let doing = match w[1] {
        "graze" => Doing::Graze,
        "look" => Doing::Look,
        "alert" => Doing::Alert,
        x => Doing::Go(number(x.strip_prefix("go:").unwrap_or(x))?),
    };
    let act = Actor {
        x: number(w[2])?,
        y: number(w[3])?,
        head: number(w[4])?.to_radians(),
        doing,
        seed,
        who: Who::Doe,
        winter: false,
        sees: Some((eye.0, eye.1)),
        curve: q.get("curve", 0.0),
    };
    let b = beast::Beast::read(&q, seed);
    beast::draw(&b, &act, &g, t, px, 0.6, 9.81 * q.get("g", 1.0), &mut k, &kb);
    Ok(k)
}
