//! source: ESTIMATE, reflectances 0.35-10.6 um
use super::{mats::*, mesh::Mesh, stuff};
macro_rules! paints { ($($id:ident = $e:expr;)*) => { #[allow(non_camel_case_types, clippy::upper_case_acronyms)] #[derive(Clone, Copy, PartialEq, Debug)] #[repr(u16)] pub enum P { $($id),* } pub fn paints() -> Vec<Mat> { vec![$($e),*] } } }
const fn g(name: &'static str, r: [f64; 8], rough: f64) -> Mat {
    m(name, r, 0.02, false, rough, Pat::Plain, 0.02)
}
const fn hair(name: &'static str, r: [f64; 8]) -> Mat {
    m(name, r, 0.03, false, 0.62, Pat::Plain, 0.02)
}
paints! {
    PEA0 = g("pea green", [0.05, 0.095, 0.350, 0.165, 0.5, 0.25, 0.1, 0.03], 0.92); PEA1 = g("pea green, yellower", [0.05, 0.095, 0.370, 0.215, 0.5, 0.25, 0.1, 0.03], 0.92);
    PEA2 = g("pea green, deep", [0.045, 0.085, 0.280, 0.120, 0.45, 0.25, 0.1, 0.03], 0.92); PEA3 = g("pea green, pale", [0.07, 0.150, 0.420, 0.245, 0.52, 0.25, 0.1, 0.03], 0.92);
    FRECKLE = g("freckle", [0.03, 0.04, 0.190, 0.100, 0.4, 0.2, 0.1, 0.03], 0.92); GREY = g("grey clay", [0.4, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.06], 0.95);
    WHITE_EYE = m("white of the eye", [0.6, 0.82, 0.84, 0.84, 0.8, 0.3, 0.1, 0.03], 0.035, false, 0.22, Pat::Plain, 0.02); PUPIL = m("pupil", [0.006; 8], 0.04, false, 0.12, Pat::Plain, 0.02);
    TOOTH = m("tooth", [0.4, 0.68, 0.76, 0.78, 0.8, 0.4, 0.2, 0.04], 0.03, false, 0.45, Pat::Plain, 0.02); TONGUE = g("tongue", [0.06, 0.12, 0.13, 0.42, 0.6, 0.2, 0.1, 0.03], 0.6); MOUTH = g("inside of the mouth", [0.02, 0.022, 0.024, 0.085, 0.3, 0.1, 0.05, 0.03], 0.7);
    HDARK = hair("hair, dark", [0.014, 0.017, 0.020, 0.027, 0.08, 0.2, 0.15, 0.04]); HBROWN = hair("hair, brown", [0.022, 0.032, 0.052, 0.098, 0.25, 0.4, 0.3, 0.04]); HFAIR = hair("hair, fair", [0.08, 0.17, 0.34, 0.50, 0.6, 0.5, 0.4, 0.04]); HRUST = hair("hair, rust", [0.025, 0.035, 0.085, 0.26, 0.42, 0.45, 0.35, 0.04]); HGREY = hair("hair, grey", [0.16, 0.25, 0.27, 0.28, 0.35, 0.4, 0.3, 0.04]); HWHITE = hair("hair, white", [0.4, 0.64, 0.68, 0.70, 0.7, 0.5, 0.3, 0.04]);
    CREAMC = g("canvas, undyed", [0.25, 0.50, 0.60, 0.66, 0.7, 0.55, 0.4, 0.08], 0.95); OCHRE = g("canvas, orange", [0.05, 0.065, 0.230, 0.560, 0.65, 0.55, 0.4, 0.08], 0.95); BLUEC = g("canvas, washed blue", [0.12, 0.27, 0.22, 0.15, 0.35, 0.45, 0.35, 0.08], 0.95); BRICKC = g("canvas, brick", [0.04, 0.050, 0.080, 0.340, 0.5, 0.5, 0.4, 0.08], 0.95); TEALC = g("canvas, teal", [0.05, 0.16, 0.20, 0.080, 0.2, 0.4, 0.3, 0.08], 0.95);
    TAPE = m("silver tape", [0.42, 0.50, 0.50, 0.50, 0.5, 0.5, 0.5, 0.3], 0.06, false, 0.42, Pat::Plain, 0.02); STRAP = g("strap", [0.04, 0.06, 0.085, 0.13, 0.25, 0.4, 0.3, 0.07], 0.8); GLOVE = g("work glove", [0.09, 0.16, 0.26, 0.40, 0.5, 0.5, 0.35, 0.07], 0.9); BOOT = g("boot", [0.035, 0.050, 0.068, 0.100, 0.2, 0.35, 0.3, 0.07], 0.65); SOLE = g("sole", [0.03, 0.035, 0.038, 0.042, 0.06, 0.08, 0.08, 0.06], 0.85);
    JAR = m("blown glass", [0.05; 8], 0.043, false, 0.02, Pat::Glass, 1.0); TIN = m("tin", [0.50, 0.60, 0.62, 0.64, 0.64, 0.7, 0.75, 0.85], 0.6, true, 0.34, Pat::Plain, 0.1); BRASS = m("brass", [0.30, 0.45, 0.76, 0.88, 0.92, 0.95, 0.95, 0.9], 0.7, true, 0.3, Pat::Plain, 0.2); LEMON = m("yellow plastic", [0.04, 0.05, 0.45, 0.70, 0.72, 0.6, 0.4, 0.06], 0.045, false, 0.35, Pat::Plain, 0.1);
    WOOD = g("deal", [0.07, 0.17, 0.27, 0.38, 0.5, 0.5, 0.35, 0.07], 0.75); PAPER = g("paper, blue print", [0.10, 0.34, 0.20, 0.12, 0.6, 0.6, 0.4, 0.06], 0.9); CHALK = g("white line", [0.5, 0.75, 0.78, 0.78, 0.8, 0.6, 0.4, 0.06], 0.9); FLOOR = g("backdrop", [0.2, 0.26, 0.25, 0.24, 0.3, 0.3, 0.3, 0.06], 0.95);
    TURF = m("turf", [0.03, 0.045, 0.125, 0.085, 0.42, 0.24, 0.1, 0.03], 0.01, false, 0.95, Pat::Rock, 0.5); BLADE = g("grass blade", [0.03, 0.050, 0.170, 0.095, 0.45, 0.25, 0.1, 0.03], 0.7); STRAW = g("dry blade", [0.08, 0.17, 0.30, 0.36, 0.5, 0.5, 0.35, 0.05], 0.8); LEAF = g("leaf", [0.025, 0.040, 0.130, 0.060, 0.45, 0.25, 0.09, 0.03], 0.6); BARK = m("bark", [0.05, 0.085, 0.115, 0.15, 0.25, 0.35, 0.28, 0.05], 0.02, false, 0.9, Pat::Bark, 0.2);
    CONC = m("concrete", [0.2, 0.30, 0.33, 0.35, 0.38, 0.4, 0.36, 0.06], 0.03, false, 0.85, Pat::Panel, 2.0); ENAMEL = m("white enamel", [0.15, 0.62, 0.70, 0.72, 0.74, 0.65, 0.5, 0.09], 0.04, false, 0.4, Pat::Panel, 0.8); SOOT = g("soot", [0.018, 0.02, 0.022, 0.025, 0.03, 0.04, 0.05, 0.06], 0.95); PAD = g("cushion", [0.05, 0.07, 0.10, 0.22, 0.3, 0.4, 0.3, 0.07], 0.9); MOON = m("grey dust", [0.08, 0.13, 0.15, 0.17, 0.2, 0.25, 0.27, 0.05], 0.0, false, 1.0, Pat::Rock, 0.8);
    GLOWP = Mat { glow: 0.9, kelvin: 3000.0, ..g("lit dial", [0.5; 8], 0.5) }; TEA = g("tea", [0.02, 0.03, 0.07, 0.20, 0.3, 0.1, 0.1, 0.03], 0.3);
}
fn base() -> u16 {
    K::HOTFAR as u16 + 1 + stuff::paints().len() as u16
}
pub fn id(p: P) -> u16 {
    static B: std::sync::OnceLock<u16> = std::sync::OnceLock::new();
    *B.get_or_init(base) + p as u16
}
pub fn ready(s: &mut super::trace::Scene) {
    stuff::ready_paint(s);
}
pub fn with(m: &mut Mesh, p: P, f: impl FnOnce(&mut Mesh)) {
    let n = m.t.len();
    f(m);
    let k = id(p);
    for t in &mut m.t[n..] {
        t.mat = k
    }
}
