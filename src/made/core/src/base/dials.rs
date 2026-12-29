//! Who has built, and where: off by default. A pure function of seed, address and dials.
use super::math::*;
/// People of Earth: none, or how far they have come by a year.
#[derive(Clone, Copy, Debug)] pub struct People { /** light years from home where outposts are found */ pub reach: f64, /** share of systems inside that range with one */ pub share: f64 }
#[derive(Clone, Copy, Debug)] pub struct Imagined { /** share of stars with builders */ pub share: f64, /** middle and spread of how high they stand, Kardashev */ pub level: f64, pub spread: f64 }
#[derive(Clone, Copy, Debug, Default)] pub struct Dials { pub people: Option<People>, pub imagined: Option<Imagined> }
#[derive(Clone, Copy, Debug, PartialEq)] pub enum Built { Outpost { seed: u64 }, Home { seed: u64, level: f64, /** share of the star's light taken by a swarm */ cover: f64 } }
/// `far`: light years from home. `light`: the star's, W.
pub fn at(seed: u64, address: u64, far: f64, light: f64, d: &Dials) -> Option<Built> {
    if let Some(p) = d.people { let h = hash2(seed ^ 0x9e01, address); if far <= p.reach && unit(h) < p.share * (1.0 - 0.8 * (far / p.reach.max(1e-9)).powi(2)) { return Some(Built::Outpost { seed: h }) } }
    if let Some(i) = d.imagined { let h = hash2(seed ^ 0x9e02, address); if unit(h) < i.share { let mut r = R(h); let level = (i.level + i.spread * r.n()).clamp(-0.2, 2.0); let w = 10f64.powf(10.0 * level + 6.0); return Some(Built::Home { seed: h, level, cover: (w / light).min(0.95) }) } } None }
