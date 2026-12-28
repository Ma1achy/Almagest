use crate::{vector::*, sky::Sky};
pub enum Dome { Earth(Sky),   Dusty { top: V, low: V, glow: V, haze: f32, hue: V }, Black { fill: V } }
pub struct Heaven { pub dome: Dome, pub sun: V,   pub e: V, pub mean: V, pub sunr: f32 }
impl Heaven {
    pub fn earth(az: f32, el: f32, haze: f32, cover: f32, seed: f32) -> Heaven { let (a, e) = (az.to_radians(), el.to_radians()); let mut s = Sky::new(V(a.cos() * e.cos(), a.sin() * e.cos(), e.sin()), V(20.0, 19.6, 18.4), 1.0, haze, cover); s.wind = seed; Heaven { sun: s.sun, e: s.e, mean: s.mean, dome: Dome::Earth(s), sunr: 0.0056 } }
    pub fn other(az: f32, el: f32, e: V, dome: Dome, sunr: f32) -> Heaven { let (a, h) = (az.to_radians(), el.to_radians()); let mut o = Heaven { sun: V(a.cos() * h.cos(), a.sin() * h.cos(), h.sin()), e, mean: V::default(), dome, sunr }; let mut m = V::default(); let n = 4000; for i in 0..n { let u = (i as f32 + 0.5) / n as f32; let r = u.sqrt(); let t = i as f32 * 2.3999632; m += o.at(V(r * t.cos(), r * t.sin(), (1.0 - u).sqrt()), false) * (1.0 / n as f32); } o.mean = m; o }
    pub fn at(&self, d: V, fine: bool) -> V { match &self.dome { Dome::Earth(s) => s.at(d, fine), Dome::Dusty { top, low, glow, .. } => { let c = d.dot(self.sun); let z = d.2.max(0.0); mix(*low, *top, z.powf(0.55)) + *glow * ((1.0 - c.min(1.0)) * -4.5).exp() + *glow * (2.2 * ((1.0 - c.min(1.0)) * -40.0).exp()) }, Dome::Black { fill } => *fill } }
    pub fn air(&self, d: V, t: f32, z: f32) -> (V, V) { match &self.dome { Dome::Earth(s) => s.air(d, t, z), Dome::Dusty { haze, hue, low, .. } => { let k = -haze * t; let tr = V((k * hue.0).exp(), (k * hue.1).exp(), (k * hue.2).exp()); let h = self.at(V(d.0, d.1, 0.02).unit(), false); (tr, mix(h, *low, 0.4) * (V::all(1.0) - tr)) }, Dome::Black { .. } => (V::all(1.0), V::default()) } }
}
