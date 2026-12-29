//! One feather grown from its numbers: shaft, barbs that hook together, part and fray, and down at the base.
use crate::{lie::*, m::*, plume::*};

#[derive(Clone, Copy, Debug)]
pub struct Make {
    /// Barbs on each side that hold together, before any loss of detail.
    pub barbs: f32,
    /// Points along a barb.
    pub pts: usize,
    /// Half width of the outer (+) and inner (-) vane, as a share of the sheet's half width.
    pub outer: f32,
    pub inner: f32,
    /// Angle between barb and shaft in the middle, rad.
    pub angle: f32,
    /// Where the vane is widest, 0 root .. 1 tip.
    pub widest: f32,
    /// 0 pointed, 1 square ended.
    pub blunt: f32,
    /// Share of the length that is down.
    pub down: f32,
    /// Share of each barb whose barbules hook to the next.
    pub zip: f32,
    /// Width of the loose part of a barb against the spacing of barbs.
    pub loose: f32,
    /// How far loose barb ends wander, as a share of the half width.
    pub stray: f32,
    /// Places where the vane has come unzipped.
    pub splits: f32,
    /// Half thickness of the shaft at the root, m.
    pub shaft: f32,
    /// How bare the shaft shows above the vane.
    pub worn: f32,
    pub wet: f32,
    /// Share of full length grown; under 1 the lower part is still in its sheath.
    pub grown: f32,
    /// Barbs sweep toward the tip as they leave the shaft: little in quills, much in soft feathers.
    pub bend: f32,
}
impl Default for Make { fn default() -> Self { Make { barbs: 40.0, pts: 5, outer: 1.0, inner: 1.0, angle: 0.70, widest: 0.55, blunt: 0.5, down: 0.30, zip: 0.55, loose: 0.42, stray: 0.05, splits: 0.8, shaft: 0.0002, worn: 0.0, wet: 0.0, grown: 1.0, bend: 0.30 } } }

/// Height of the outline at `x` along the shaft, 0..1.
pub fn outline(m: &Make, x: f32) -> f32 {
    let up = smooth(-0.25, m.widest, x);
    let t = sat((x - m.widest) / (1.0 - m.widest));
    let p = 1.8 + 4.0 * m.blunt;
    up * (1.0 - (1.0 - 0.16 - 0.30 * m.blunt) * t.powf(p))
}
/// Grows feather `f` on `sheet` and adds it to `out`.
pub fn grow(f: Feather, m: &Make, sheet: &Sheet, out: &mut Plume) {
    let id = out.feathers.len() as u32;
    let mut r = Rng::new(f.seed as u64, 0xFEA7);
    let (len, half) = (f.len, f.half);
    out.feathers.push(f);
    // shaft: a strip with a rounded normal, thin at the tip, standing a little over the vane
    let ns = 8;
    let first = out.pts.len() as u32;
    for i in 0..ns {
        let a = 0.985 * i as f32 / (ns - 1) as f32;
        let (p, n) = sheet.at(a, 0.0);
        let (q, _) = sheet.at(a + 0.02, 0.0);
        let w = m.shaft * (1.0 - 0.88 * a.powf(0.8));
        out.pts.push(Pt { p: p + n * (0.7 * w), s: (q - p).cross(n).unit() * -w });
    }
    out.barbs.push(Barb { feather: id, first, n: ns as u8, part: Part::Shaft, from: 0.0, to: 1.0, out: 0.0, bend: 0.0 });
    if m.grown < 1.0 { // the waxy sheath still round the lower part
        let first = out.pts.len() as u32;
        for i in 0..5 { let a = (0.05 + 0.75 * (1.0 - m.grown)) * i as f32 / 4.0; let (p, n) = sheet.at(a, 0.0); let (q, _) = sheet.at(a + 0.02, 0.0); let w = m.shaft * 2.6 * (1.0 - 0.3 * (i as f32 / 4.0).powi(3)); out.pts.push(Pt { p: p + n * w, s: (q - p).cross(n).unit() * -w }); }
        out.barbs.push(Barb { feather: id, first, n: 5, part: Part::Sheath, from: 0.0, to: 0.5, out: 0.0, bend: 0.0 });
    }
    let bare = if m.grown < 1.0 { 0.8 * (1.0 - m.grown) } else { 0.02 };
    for side in [1.0f32, -1.0] {
        let wide = if side > 0.0 { m.outer } else { m.inner };
        if wide <= 0.0 { continue; }
        // splits: a gap that opens toward the edge
        let mut gaps = [(0.0f32, 0.0f32, 0.0f32); 4];
        let ng = ((m.splits * 2.0 * r.u() + r.u() * 0.8) as usize).min(4);
        for g in gaps.iter_mut().take(ng) { *g = (0.35 + 0.6 * r.u(), (0.03 + 0.09 * r.u()) * (1.0 + m.worn), 0.05 + 0.07 * r.u()); }
        let nb = m.barbs.max(4.0) as usize;
        let phase = r.u() * 50.0;
        let clump = 3.0 + 4.0 * r.u();
        for i in 0..nb {
            let u = (i as f32 + 0.5) / nb as f32;
            let x0 = bare + (0.985 - bare) * u;
            let spacing = len * (0.985 - bare) / nb as f32;
            let downy = x0 < m.down * (0.85 + 0.3 * noise(V(u * 6.0, phase, side)));
            if downy && i % 2 == 1 { continue; } // most of the down is under other feathers
            let o = outline(m, x0);
            let tipk = smooth(0.84, 1.0, x0); let ang = m.angle * (1.12 - 0.52 * x0 * x0);
            let tips = if m.worn > 0.0 && r.u() < 0.6 * m.worn * smooth(0.55, 1.0, x0) { 0.45 + 0.5 * r.u() } else { 1.0 };
            let ly = o * wide * (1.0 + (0.12 * (1.0 - m.zip) + 0.012) * (r.u() - 0.7)) * if downy { 1.15 } else { tips }; // in half widths
            let dx = ly * half / ang.tan() / len * (1.0 + 0.9 * (m.bend - 0.3).max(0.0));
            // the last barbs run on past the shaft's end and close the tip between them
            let (ly, dx) = if downy { (ly, dx) } else { (ly * (1.0 - 0.94 * tipk), dx * (1.0 - 0.10 * tipk)) }; // in lengths
            let first = out.pts.len() as u32;
            let part = if downy { Part::Down } else { Part::Vane };
            let k = if downy { m.pts + 1 } else { m.pts };
            let z = (m.zip + 0.16 * noise(V(u * 9.0, phase + 3.0, side)) + 0.05 * (r.u() - 0.5)).clamp(0.05, 1.0);
            // two neighbours are the same curve moved along the shaft, so the room between them is that step times the sine of the way the barb runs here
            let room = |s: f32| { let (da, dy) = (dx * len * ((1.0 - m.bend) + 2.0 * m.bend * s), ly * half * ((1.0 + m.bend) - 2.0 * m.bend * s).max(0.0)); 0.5 * spacing * (dy / da.hypot(dy).max(1e-9)).max(0.12 + 0.45 * tipk) * (1.10 + 0.25 * m.zip) };
            let (wob, lif) = (V(r.u() - 0.5, r.u() - 0.5, 0.0), r.u() - 0.5);
            // wet or old barbs draw together in bundles
            let bundle = m.wet.max(0.35 * m.worn);
            let home = ((i as f32 / clump).floor() + 0.5) * clump;
            let pull = bundle * (home - i as f32) * spacing / len;
            let mut pos = [V::all(0.0); 8];
            let mut nor = [V::all(0.0); 8];
            let roll = 0.05 * (r.u() - 0.5) + if m.zip < 0.99 { 0.10 * noise(V(u * 5.0, phase, 9.0 * side)) } else { 0.0 };
            for j in 0..k {
                let s = j as f32 / (k - 1) as f32;
                let mut a = x0 + dx * ((1.0 - m.bend) * s + m.bend * s * s) + pull * s * s;
                let mut y = side * ly * ((1.0 + m.bend) * s - m.bend * s * s);
                for g in gaps.iter().take(ng) { let d = x0 - g.0; a += g.1 * d.signum() * (-d.abs() / g.2).exp() * s * s * half / len * 2.0; }
                let free = smooth(z, 1.0, s);
                // loose ends wander, each with a slow curve of its own
                let w2 = noise(V(u * 60.0, s * 1.7, phase + 20.0)) * 0.8;
                a += m.stray * free * wob.0 * 2.0 * half / len;
                y += m.stray * free * (wob.1 * 1.4 + w2);
                let (p, n) = sheet.at(a, y);
                let mut h = m.stray * free * lif * half * 1.2;
                if downy { h += half * 0.16 * s * (noise(V(u * 31.0, s * 4.0, phase)) + 0.3); }
                pos[j] = p + n * h;
                nor[j] = n;
            }
            if downy { for j in 1..k { let s = j as f32 / (k - 1) as f32; let q = V(noise(V(u * 40.0, s * 5.0, phase)), noise(V(u * 40.0, s * 5.0, phase + 9.0)), 0.0); let (e, f) = basis(nor[j]); pos[j] = pos[j] + (e * q.0 + f * q.1) * (0.22 * half * s); } }
            for j in 0..k {
                let s = j as f32 / (k - 1) as f32;
                let t = (pos[(j + 1).min(k - 1)] - pos[j.max(1) - 1]).unit();
                let width = room(s); let w = if downy { width * 0.55 * (1.0 - 0.6 * s) } else { let free = smooth(z - 0.05, z + 0.22, s); width * (1.0 + (m.loose * (1.0 - 0.45 * s) * (1.0 - 0.5 * m.wet) - 1.0) * free) * if j == k - 1 { sat(0.35 + 1.1 * (m.zip - 0.55).max(0.0) / 0.35) } else { 1.0 } };
                let c = t.cross(nor[j]).unit() * -side;
                let across = (c + nor[j] * roll).unit();
                out.pts.push(Pt { p: pos[j], s: across * w });
            }
            out.barbs.push(Barb { feather: id, first, n: k as u8, part, from: x0, to: x0 + dx, out: side * ly, bend: m.bend });
        }
    }
}
