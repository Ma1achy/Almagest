//! What whole-weather's makers (state, kinds, shapes, ground) say, as rows of numbers: the door hands them out, and the old program built with this file gives the numbers they are held to.
use crate::{ground::*, kinds::*, shapes::*, state::*};

/// A place from twelve numbers: latitude, longitude, height m, sea 0 or 1, dampness, current K, km to the coast, where the sea's wind comes from, ridge km, its half width, how far past its crest, heat of a fire.
pub fn site(v: &[f32]) -> Site { Site { lat: v[0], lon: v[1], high: v[2], sea: v[3] > 0.5, wet: v[4], current: v[5], coast: v[6], coast_from: v[7], ridge: v[8], half: v[9], past: v[10], fire: v[11] } }
/// Numbers a layer takes.
pub const LAYER: usize = 25;
fn layer(s: &Sheet) -> [f32; LAYER] { let h = s.hill; [s.key as f32, s.base, s.top, s.cover, s.ext, s.ice, s.cell, s.lumpy, s.rolls, s.dir, s.turrets, s.fray, s.fall, s.trail[0], s.trail[1], s.threads, s.holes, s.breaking[0], s.breaking[1], s.pouches, s.drift[0], s.drift[1], s.pits, h[0], h[1]] }
/// The sky over a place: star's height and bearing, warmth at the ground, wind, the patterns' clock, height of the lid of the weather; heaps 11; storm 26; rain 6; fog 7; high clouds 2; low air 6; plume 8;
/// trail 1; how many layers; then 25 numbers a layer and the last three of its hill.
pub fn sky(w: &World, s: &Site, secs: f64) -> Vec<f32> {
    let (a, k) = say(w, s, ticks(secs)); let c = a.c; let mut o = vec![c.el, c.az, c.t, c.wind, c.clock, c.tropo];
    let h = &k.heaps; o.extend([h.base, h.deep, h.cover, h.wide, h.vigour, h.lean[0], h.lean[1], h.street, h.dir, h.torn, 0.0]);
    let t = &k.storm; o.extend([t.base, t.top, t.on, t.wide, t.ice_from, t.roof, t.reach, t.rise, t.shear, t.turn, t.wall, t.funnel, t.gust, t.shelf, t.roll, t.pouches, t.cap, t.rain, t.hail, t.flashes, t.apart, t.lean[0], t.lean[1], t.dir, 0.0, 0.0]);
    let r = &k.rain; o.extend([r.kind as u8 as f32, r.rate, r.lands, r.from, r.showers, r.fork]); let f = &k.fog; o.extend([f.deep, f.ext, f.night, f.sea, f.steam, f.slope, f.ice]); o.extend([k.upper.pearl, k.upper.shining]);
    let l = &k.low; o.extend([l.dew, l.frost, l.dust, l.wall, l.devils, l.sight]); let p = &k.plume; o.extend([p.base, p.top, p.wide, p.on, p.lean[0], p.lean[1], p.smoke, p.heat]); o.push(k.trail); o.push(k.sheets.len() as f32);
    for q in &k.sheets { o.extend(layer(q)); o.extend(&q.hill[2..5]); } o
}
/// Extinction, 1/km, of drops, crystals, dust and rain of the layers there at places `at` (x east, y north, z up, km, and the size that is seen), and how far the next cloud is at least.
pub fn layers(w: &World, s: &Site, secs: f64, at: &[f32]) -> Vec<f32> {
    let (a, k) = say(w, s, ticks(secs)); at.chunks(4).flat_map(|p| { let mut o = [0f32; 5]; o[4] = 1e3; for q in k.sheets.iter().filter(|q| q.cover >= 0.02) { let (e, way) = q.at([p[0], p[1], p[2]], p[3], a.c.clock, None); for i in 0..4 { o[i] += e[i] } o[4] = o[4].min(way); } o }).collect()
}
/// A storm's roof and what hangs on it, asked in the same way; the storm stands at `mid`.
pub fn roof(w: &World, s: &Site, secs: f64, mid: [f32; 2], at: &[f32]) -> Vec<f32> {
    let (_, k) = say(w, s, ticks(secs)); let r = Roof { s: k.storm, at: mid, age: 0.5, key: 21 }; at.chunks(4).flat_map(|p| { let (e, way) = r.at([p[0], p[1], p[2]], p[3]); [e[0], e[1], e[2], e[3], way] }).collect()
}
