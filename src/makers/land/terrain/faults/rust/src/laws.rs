use crate::math::*;
/// Greatest slip of a grown fault over its length. Ratios run from .001 to .1 (Kim and Sanderson 2005 and later compilations, SEARCH); .02 sits in the middle in logarithm.
pub const SLIP: f32 = 0.02;
/// source: Gudmundsson, Thingvellir boundary fault 68 m / 7.7 km (search)
pub const GAPE: f32 = 68.0 / 7700.0;
/// source: Thingvellir fault throw 40 m / 7.7 km (search)
pub const DROP: f32 = 40.0 / 7700.0;
/// source: Bonnet et al. 2001 (search); 1.7 ESTIMATE
pub const C: f32 = 1.7;
/// source: Thingvellir swarm 57 m, 0.62 km, 7.7 km (search)
pub const THING: [f32; 3] = [57.0, 620.0, 7700.0];
/// Overlap over separation where two fault tips pass each other: mean 4.2 over nine orders of size, scatter about a factor of three (Long 2011, SEARCH).
pub const RELAY: f32 = 4.2;
/// source: ESTIMATE, earthquake slip/length ~5e-5
pub const QUAKE: f32 = 5.0e-5;
/// source: Faulkner et al. 2011 (search); cap 100 m ESTIMATE
pub fn damage(slip: f32) -> f32 { (0.5 * slip).min(100.0) }
/// source: exponential fault damage decay (search)
pub fn broken(a: f32, slip: f32) -> f32 { exp(-a.abs() / damage(slip).max(0.05)) }
/// source: ESTIMATE, slip profile s in -1..1
#[inline] pub fn along(s: f32) -> f32 { let q = (1.0 - s * s).max(0.0); 0.5 * q.sqrt() + 0.5 * q }
/// How many faults per m2 longer than l must there be for the extension `strain` (share of width), if each opens `gape` times its length?  strain = sum(gape L * L) per area.
pub fn count(strain: f32, gape: f32, l: f32, lmin: f32, lmax: f32) -> f32 { let a = strain * (2.0 - C) / (C * gape * (pow(lmax, 2.0 - C) - pow(lmin, 2.0 - C))); a * (pow(l, -C) - pow(lmax, -C)).max(0.0) }
/// source: Goehring thesis (Pe ~ 0.2, search); k ~ 0.9 ESTIMATE
pub fn column(z: f32) -> f32 { (0.2 * z / (2.0 * 0.81)).clamp(0.12, 3.0) }
/// Bands on column faces scale with the width (Goehring and Morris 2008, SEARCH); a fifth of it (PRIOR: 9 cm on 44 cm in ground-close).
pub const BAND: f32 = 0.2;
/// source: Hanks et al. 1984 (search; kappa 1.1-16 m2/kyr)
pub fn scarp_slope(high: f32, kyr: f32, kappa: f32) -> f32 { let t = high / (2.0 * 0.65); (0.65 * 0.65f32).min({ let v = high / (2.0 * (std::f32::consts::PI * (kappa * kyr + t * t / std::f32::consts::PI).max(1e-6)).sqrt()); v * v }).sqrt() }
/// source: planet-lava cooling (K vs s)
pub fn skin(sec: f32, air: f32) -> f32 { let l = ln(sec.max(0.01)) * 0.434_294_5; let p = [(-2.0, 1420.0), (0.0, 1356.0), (1.0, 1222.0), (2.0, 969.0), (3.556, 577.0), (5.0, 380.0), (6.5, air)]; for k in 0..6 { if l <= p[k + 1].0 { return mix(p[k].1, p[k + 1].1, ((l - p[k].0) / (p[k + 1].0 - p[k].0)).clamp(0.0, 1.0)) } } air }
/// Length of ropes: folds of a stiff skin on a runny body; crust 1 to 2 cm makes ropes some 5 times as long, and a second set is about 5 times longer again on basalt (GSA 2018 abstract after Fink and Fletcher 1978, SEARCH).
pub fn rope(crust: f32) -> [f32; 2] { [5.0 * crust, 25.0 * crust] }
/// Thickness of lava that stands on a slope: yield stress / (density gravity sine) (Hulme 1974, SEARCH).
pub fn flow_thick(yield_: f32, g: f32, slope: f32) -> f32 { yield_ / (2600.0 * g * slope.max(0.004)) }
/// Eruption column: rate (kg/s) = 140 H^4.14 with H in km (Mastin 2014, SEARCH), turned round.
pub fn plume(kg: f32) -> f32 { pow(kg / 140.0, 1.0 / 4.14) * 1000.0 }
/// Cinder cones: height .18 of the base when fresh (Porter 1972, SEARCH), crater .40 of it (PRIOR), down to .08 and gentler with age (SEARCH).
pub fn cinder(age_myr: f32) -> (f32, f32) { (mix(0.18, 0.08, smooth(0.0, 2.5, age_myr)), 0.40) }
/// Dike thickness over length .01 to .001 near the ground (SEARCH); 2900 m by 2.3 m mean, 7.2 m most at Ship Rock (Delaney and Pollard 1981, SEARCH).
pub const DIKE: f32 = 2.3 / 2900.0;
