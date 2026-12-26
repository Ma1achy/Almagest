//! Faces by numbers. Every look a green engineer can have is this one row; two dials, courage and foolishness, say how it changes at rest and in danger.
/// Angles in degrees, lengths in metres on a head .30 m wide.
#[derive(Clone, Copy, Debug)]
pub struct Face {
    /// where each eye looks: outward to the engineer's left, and up (left eye, then right eye)
    pub gaze: [(f32, f32); 2],
    /// size of the pupils, 1 as at rest
    pub pupil: f32,
    /// how far each upper lid has come down (-1 out of sight, 0 the middle of the eye, 1 shut) and its lean (positive: inner end low, stern)
    pub lid: [(f32, f32); 2],
    /// how far the lower lids have come up, same measure
    pub under: f32,
    /// eyes wide: size against rest
    pub wide: f32,
    /// mouth: half its width along the face, height of its middle against rest, how far the corners stand above it, and one corner above the other
    pub half: f32, pub up: f32, pub lift: f32, pub skew: f32,
    /// opening above and below the line at its middle
    pub open: (f32, f32),
    /// share of the opening filled by the rows of teeth (1: rows meet), 0 for none seen
    pub teeth: f32,
    /// tongue seen, 0..1
    pub tongue: f32,
    /// cheeks pushed up, 0..1
    pub cheek: f32,
    /// wave along the lips, m
    pub wave: f32,
    /// brows: height over rest and lean, both sides
    pub brow: (f32, f32),
}
pub const CALM: Face = Face { gaze: [(0.0, 0.0), (0.0, 0.0)], pupil: 1.0, lid: [(-1.02, 0.0), (-1.02, 0.0)], under: -1.2, wide: 1.0, half: 0.124, up: 0.0, lift: 0.010, skew: 0.0, open: (0.0, 0.0), teeth: 0.0, tongue: 0.0, cheek: 0.0, wave: 0.0, brow: (0.0, 0.0) };
pub const GRIN: Face = Face { under: -0.90, half: 0.142, up: 0.0, lift: 0.030, open: (0.012, 0.036), teeth: 1.0, cheek: 1.0, brow: (0.012, -6.0), ..CALM };
pub const WORRY: Face = Face { gaze: [(-14.0, 16.0), (-14.0, 16.0)], pupil: 0.82, lid: [(-0.70, -16.0), (-0.70, -16.0)], wide: 1.04, half: 0.078, up: -0.004, lift: -0.017, skew: 0.006, open: (0.005, 0.008), teeth: 1.0, wave: 0.0035, brow: (0.014, -20.0), ..CALM };
pub const SCREAM: Face = Face { pupil: 0.58, lid: [(-1.3, 0.0), (-1.3, 0.0)], under: -1.4, wide: 1.13, half: 0.104, up: 0.004, lift: -0.012, open: (0.030, 0.070), teeth: 0.26, tongue: 1.0, brow: (0.030, -14.0), ..CALM };
pub const SQUINT: Face = Face { gaze: [(4.0, -3.0), (4.0, -3.0)], pupil: 0.9, lid: [(-0.12, 15.0), (-0.04, 13.0)], under: -0.36, half: 0.082, up: 0.004, lift: -0.012, skew: 0.012, brow: (-0.010, 16.0), ..CALM };
pub const PROUD: Face = Face { gaze: [(0.0, 12.0), (0.0, 12.0)], lid: [(-0.35, 0.0), (-0.35, 0.0)], under: -0.95, half: 0.106, up: 0.002, lift: 0.022, cheek: 0.5, brow: (0.010, 0.0), ..CALM };
pub const ASLEEP: Face = Face { lid: [(1.0, 0.0), (1.0, 0.0)], under: -0.55, half: 0.060, lift: 0.004, up: -0.006, skew: -0.004, open: (0.006, 0.020), teeth: 0.0, tongue: 0.4, brow: (0.004, -5.0), ..CALM };
/// Eyes that point different ways: the mark of a mind on two things or on none.
pub fn astray(mut f: Face, by: f32) -> Face { f.gaze[0].0 += by; f.gaze[1].0 -= 0.7 * by; f.gaze[0].1 += 0.45 * by; f.gaze[1].1 -= 0.35 * by; f }
pub fn named(n: &str) -> Face { match n { "calm" => CALM, "grin" => GRIN, "worry" => WORRY, "scream" => SCREAM, "squint" => SQUINT, "proud" => PROUD, "asleep" => ASLEEP, _ => panic!("no face {n}") } }
fn m(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }
fn m2(a: (f32, f32), b: (f32, f32), t: f32) -> (f32, f32) { (m(a.0, b.0, t), m(a.1, b.1, t)) }
/// Any face between two others.
pub fn blend(a: &Face, b: &Face, t: f32) -> Face { Face { gaze: [m2(a.gaze[0], b.gaze[0], t), m2(a.gaze[1], b.gaze[1], t)], pupil: m(a.pupil, b.pupil, t), lid: [m2(a.lid[0], b.lid[0], t), m2(a.lid[1], b.lid[1], t)], under: m(a.under, b.under, t), wide: m(a.wide, b.wide, t), half: m(a.half, b.half, t), up: m(a.up, b.up, t), lift: m(a.lift, b.lift, t), skew: m(a.skew, b.skew, t), open: m2(a.open, b.open, t), teeth: m(a.teeth, b.teeth, t), tongue: m(a.tongue, b.tongue, t), cheek: m(a.cheek, b.cheek, t), wave: m(a.wave, b.wave, t), brow: m2(a.brow, b.brow, t) } }
/// The face that a person of this courage and foolishness (0..1 each) shows at this danger (0 a quiet morning, 1 the wing has come off).
/// The brave stay calm, and if they are foolish as well they are delighted; the timid pass through worry to a scream; the foolish notice late.
pub fn felt(courage: f32, fool: f32, danger: f32) -> Face {
    let s = |x: f32| { let x = x.clamp(0.0, 1.0); x * x * (3.0 - 2.0 * x) };
    let noticed = s((danger - 0.45 * fool) / (1.0 - 0.45 * fool)); let fear = noticed * (1.0 - courage).powf(0.6); let joy = s(danger * 1.4) * courage * fool.sqrt(); let resolve = noticed * courage * (1.0 - fool);
    let rest = blend(&CALM, &PROUD, 0.7 * courage * (1.0 - fool)); let mut f = blend(&rest, &GRIN, (0.25 * fool * fool * (1.0 - danger) + joy).min(1.0)); f = blend(&f, &SQUINT, (0.9 * resolve).min(1.0));
    f = if fear < 0.5 { blend(&f, &WORRY, s(fear * 2.0)) } else { blend(&WORRY, &SCREAM, s(fear * 2.0 - 1.0)) }; astray(f, 26.0 * (fool - 0.35).max(0.0) * (1.0 - 0.6 * noticed))
}
