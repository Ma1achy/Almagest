//! What things are made of, by wavelength, and the bands that turn them into channels. No finished colours: every number is a reflectance, a temperature or a flow of light.
use super::math::*;
pub const KNOTS: [f64; 8] = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6]; // um
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Pat { Plain, Blanket, Cells, Panel, Radiator, Regolith, Printed, Rock, Grass, Water, Fouled, Tank, Cloth, Windows, Glass, Lamp, Mirror, Leaf, Bark, Roof, Wall, Road, Weave, Shell, Foil, /** diffuse, half of the light goes through */ Veil, /** a net or grid of wires; size = open share */ Mesh, /** sawn wood */ Grain, /** rock where it is steep, snow where it lies */ Drift }
#[derive(Clone, Copy, Debug)]
pub struct Mat { pub name: &'static str, pub rho: [f64; 8], /** light turned back at once at normal incidence; for metals the whole */ pub f0: f64, pub metal: bool, pub rough: f64, pub pat: Pat, /** size of the pattern, m */ pub size: f64, /** K; 0: from the light it takes in */ pub temp: f64, /** light given out, klm/m2, and its colour temperature */ pub glow: f64, pub kelvin: f64, /** drawn as a lamp in the light list, so not counted twice */ pub listed: bool, /** 0 new .. 1 worn out */ pub worn: f64 }
pub const fn m(name: &'static str, rho: [f64; 8], f0: f64, metal: bool, rough: f64, pat: Pat, size: f64) -> Mat { Mat { name, rho, f0, metal, rough, pat, size, temp: 0.0, glow: 0.0, kelvin: 4000.0, listed: false, worn: 0.35 } }
macro_rules! mats { ($($id:ident = $e:expr;)*) => { #[allow(non_camel_case_types, dead_code, clippy::upper_case_acronyms)] #[derive(Clone, Copy, PartialEq, Debug)] #[repr(u16)] pub enum K { $($id),* } pub fn table() -> Vec<Mat> { vec![$($e),*] } } }
// Reflectances: paints, metals and minerals are round values from the literature's ranges (PRIOR unless the document names a source); last knot is one minus emissivity.
mats! {
    CLOTH = m("glass cloth over blanket", [0.35, 0.74, 0.78, 0.79, 0.80, 0.72, 0.6, 0.12], 0.03, false, 0.6, Pat::Blanket, 0.75);
    WHITE = m("white zinc paint", [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], 0.04, false, 0.45, Pat::Panel, 1.6);
    ALU = m("anodised aluminium", [0.40, 0.46, 0.47, 0.47, 0.46, 0.6, 0.65, 0.4], 0.45, true, 0.38, Pat::Panel, 1.2);
    BARE = m("bare aluminium", [0.90, 0.90, 0.90, 0.89, 0.86, 0.95, 0.96, 0.97], 0.9, true, 0.22, Pat::Plain, 1.0);
    STEEL = m("stainless steel", [0.42, 0.52, 0.56, 0.60, 0.66, 0.77, 0.82, 0.9], 0.6, true, 0.3, Pat::Panel, 2.5);
    GOLD = m("gold-faced film", [0.30, 0.42, 0.68, 0.86, 0.96, 0.98, 0.98, 0.95], 0.8, true, 0.12, Pat::Foil, 0.35);
    FOIL = m("silvered film", [0.85, 0.90, 0.91, 0.90, 0.88, 0.95, 0.96, 0.25], 0.9, true, 0.10, Pat::Foil, 0.3);
    CELL = m("solar cell under glass", [0.05, 0.035, 0.025, 0.022, 0.05, 0.25, 0.25, 0.15], 0.04, false, 0.06, Pat::Cells, 0.08);
    KAPTON = m("amber film", [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], 0.05, false, 0.3, Pat::Cloth, 0.4);
    RAD = m("radiator, white over aluminium", [0.14, 0.80, 0.85, 0.86, 0.86, 0.74, 0.5, 0.08], 0.04, false, 0.35, Pat::Radiator, 0.22);
    HOTRAD = m("carbon radiator", [0.05, 0.05, 0.05, 0.055, 0.06, 0.07, 0.08, 0.10], 0.04, false, 0.6, Pat::Radiator, 0.4);
    DARK = m("black paint", [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], 0.04, false, 0.5, Pat::Plain, 1.0);
    RUBBER = m("seal, grey rubber", [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], 0.04, false, 0.6, Pat::Plain, 1.0);
    GLASS = m("window", [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.15], 0.043, false, 0.02, Pat::Glass, 1.0);
    ROOM = Mat { glow: 3.0, kelvin: 3200.0, temp: 295.0, ..m("lit room", [0.4, 0.5, 0.52, 0.55, 0.6, 0.6, 0.5, 0.1], 0.04, false, 0.7, Pat::Plain, 1.0) };
    LAMP = Mat { glow: 60.0, kelvin: 4800.0, temp: 330.0, listed: true, ..m("lamp", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    RED = Mat { glow: 8.0, kelvin: 1000.0, listed: true, ..m("red lamp", [0.5, 0.05, 0.05, 0.5, 0.5, 0.5, 0.5, 0.1], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    YELLOW = m("yellow hand rail", [0.04, 0.06, 0.42, 0.62, 0.68, 0.6, 0.4, 0.1], 0.04, false, 0.4, Pat::Plain, 1.0);
    TANK = m("sprayed foam tank", [0.10, 0.22, 0.38, 0.52, 0.6, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Tank, 1.0);
    TITAN = m("titanium", [0.32, 0.43, 0.48, 0.52, 0.56, 0.62, 0.68, 0.85], 0.5, true, 0.34, Pat::Plain, 1.0);
    REGO = m("lunar soil", [0.055, 0.085, 0.105, 0.122, 0.150, 0.24, 0.27, 0.05], 0.0, false, 1.0, Pat::Regolith, 1.0);
    SINTER = m("sintered soil", [0.045, 0.065, 0.078, 0.09, 0.11, 0.17, 0.2, 0.06], 0.04, false, 0.6, Pat::Printed, 0.12);
    CONC = m("concrete", [0.2, 0.30, 0.33, 0.35, 0.38, 0.4, 0.36, 0.06], 0.04, false, 0.8, Pat::Panel, 6.0);
    ROCK = m("rock", [0.08, 0.13, 0.155, 0.18, 0.22, 0.28, 0.28, 0.1], 0.03, false, 0.9, Pat::Rock, 3.0);
    GRASS = m("grass and herbs", [0.025, 0.032, 0.085, 0.055, 0.42, 0.24, 0.1, 0.03], 0.02, false, 0.8, Pat::Grass, 1.0);
    LEAF = m("leaves", [0.02, 0.028, 0.078, 0.042, 0.45, 0.25, 0.09, 0.03], 0.035, false, 0.45, Pat::Leaf, 0.3);
    BARK = m("bark", [0.05, 0.08, 0.10, 0.13, 0.25, 0.35, 0.28, 0.05], 0.03, false, 0.9, Pat::Bark, 0.2);
    WATER = m("water", [0.02, 0.022, 0.02, 0.012, 0.004, 0.001, 0.001, 0.01], 0.02, false, 0.03, Pat::Water, 2.0);
    ROOF = m("clay tile", [0.05, 0.08, 0.13, 0.27, 0.35, 0.4, 0.35, 0.07], 0.03, false, 0.8, Pat::Roof, 0.25);
    LIME = m("limewash", [0.3, 0.55, 0.62, 0.66, 0.7, 0.7, 0.6, 0.07], 0.03, false, 0.85, Pat::Wall, 1.0);
    ROAD = m("path", [0.12, 0.18, 0.21, 0.24, 0.28, 0.32, 0.3, 0.06], 0.03, false, 0.9, Pat::Road, 1.0);
    CITY = Mat { glow: 0.35, kelvin: 3500.0, temp: 285.0, ..m("wall of windows", [0.2, 0.3, 0.32, 0.33, 0.35, 0.4, 0.4, 0.12], 0.05, false, 0.3, Pat::Windows, 3.2) };
    FOULED = m("steel under sea growth", [0.05, 0.10, 0.14, 0.13, 0.25, 0.1, 0.05, 0.03], 0.03, false, 0.85, Pat::Fouled, 1.0);
    SAND = m("sea sand", [0.15, 0.24, 0.30, 0.35, 0.4, 0.4, 0.35, 0.05], 0.02, false, 0.95, Pat::Rock, 0.7);
    MIRROR = m("thin aluminium mirror", [0.90, 0.91, 0.91, 0.90, 0.87, 0.95, 0.97, 0.98], 0.9, true, 0.04, Pat::Mirror, 40.0);
    SAILCELL = Mat { temp: 0.0, ..m("collector face", [0.04, 0.034, 0.026, 0.022, 0.05, 0.2, 0.3, 0.1], 0.05, false, 0.16, Pat::Panel, 900.0) };
    SAILBACK = m("collector back", [0.10, 0.12, 0.13, 0.13, 0.14, 0.12, 0.1, 0.05], 0.04, false, 0.5, Pat::Panel, 900.0);
    SILK = m("spun strand", [0.18, 0.32, 0.36, 0.37, 0.4, 0.4, 0.3, 0.15], 0.05, false, 0.35, Pat::Weave, 0.5);
    SHELL = m("grown shell", [0.12, 0.26, 0.34, 0.42, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 1.4);
    AMBER = Mat { glow: 0.5, kelvin: 2200.0, temp: 240.0, ..m("lit membrane", [0.05, 0.10, 0.25, 0.45, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 0.8) };
    ICE = m("old ice", [0.70, 0.72, 0.70, 0.66, 0.55, 0.12, 0.06, 0.03], 0.02, false, 0.8, Pat::Rock, 30.0);
    HULL = m("hull plate, painted", [0.15, 0.42, 0.45, 0.47, 0.5, 0.45, 0.4, 0.1], 0.04, false, 0.5, Pat::Panel, 12.0);
    SPUNROCK = m("fused rock cladding", [0.06, 0.10, 0.12, 0.135, 0.16, 0.2, 0.2, 0.08], 0.04, false, 0.7, Pat::Printed, 3.0);
    OCHRE = m("ochre limewash", [0.10, 0.22, 0.42, 0.62, 0.68, 0.7, 0.6, 0.07], 0.03, false, 0.85, Pat::Wall, 1.0);
    ROSE = m("rose limewash", [0.18, 0.32, 0.38, 0.60, 0.68, 0.7, 0.6, 0.07], 0.03, false, 0.85, Pat::Wall, 1.0);
    BLUEW = m("blue limewash", [0.35, 0.58, 0.50, 0.36, 0.5, 0.6, 0.55, 0.07], 0.03, false, 0.85, Pat::Wall, 1.0);
    TIMBER = m("oiled timber", [0.05, 0.10, 0.18, 0.30, 0.48, 0.5, 0.4, 0.06], 0.035, false, 0.55, Pat::Bark, 0.10);
    AWNR = m("red cloth", [0.04, 0.05, 0.07, 0.52, 0.65, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Cloth, 0.35);
    AWNY = m("yellow cloth", [0.05, 0.10, 0.52, 0.72, 0.75, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Cloth, 0.35);
    AWNB = m("blue cloth", [0.20, 0.36, 0.20, 0.09, 0.4, 0.5, 0.5, 0.1], 0.03, false, 0.8, Pat::Cloth, 0.35);
    LINEN = m("undyed cloth", [0.25, 0.58, 0.66, 0.70, 0.72, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Cloth, 0.35);
    SKIND = m("skin", [0.10, 0.16, 0.24, 0.40, 0.55, 0.3, 0.15, 0.02], 0.03, false, 0.55, Pat::Plain, 1.0);
    HAIR = m("hair", [0.03, 0.03, 0.035, 0.045, 0.2, 0.3, 0.2, 0.05], 0.04, false, 0.5, Pat::Plain, 1.0);
    LEAFY = m("young leaves", [0.03, 0.045, 0.15, 0.085, 0.50, 0.28, 0.10, 0.03], 0.035, false, 0.45, Pat::Leaf, 0.3);
    BLOOM = m("blossom", [0.30, 0.55, 0.50, 0.75, 0.8, 0.5, 0.3, 0.04], 0.03, false, 0.6, Pat::Leaf, 0.3);
    WHEAT = m("ripe grain", [0.07, 0.13, 0.30, 0.42, 0.55, 0.45, 0.35, 0.05], 0.03, false, 0.8, Pat::Leaf, 0.3);
    LAWN = m("mown grass", [0.03, 0.04, 0.125, 0.075, 0.48, 0.26, 0.1, 0.03], 0.02, false, 0.8, Pat::Leaf, 0.3);
    SOIL = m("dug soil", [0.035, 0.05, 0.075, 0.115, 0.18, 0.26, 0.24, 0.05], 0.02, false, 0.95, Pat::Road, 1.0);
    PAVE = m("paving", [0.20, 0.31, 0.36, 0.41, 0.45, 0.45, 0.4, 0.06], 0.03, false, 0.8, Pat::Roof, 0.5);
    PANE = m("milk glass", [0.10, 0.86, 0.90, 0.90, 0.88, 0.7, 0.4, 0.08], 0.04, false, 0.35, Pat::Veil, 4.0);
    SKIN = m("envelope of clear film and fibre", [0.10, 0.70, 0.82, 0.84, 0.84, 0.7, 0.5, 0.1], 0.04, false, 0.25, Pat::Veil, 12.0);
    SLAG = m("slag brick", [0.09, 0.16, 0.195, 0.225, 0.26, 0.3, 0.28, 0.07], 0.04, false, 0.7, Pat::Panel, 9.0);
    COPPER = m("orange film", [0.04, 0.09, 0.30, 0.66, 0.85, 0.9, 0.9, 0.3], 0.5, true, 0.28, Pat::Foil, 1.2);
    REDROCK = m("iron-bearing rubble", [0.05, 0.075, 0.11, 0.175, 0.22, 0.28, 0.28, 0.08], 0.02, false, 0.95, Pat::Rock, 9.0);
    NIGHTL = Mat { glow: 26.0, kelvin: 2500.0, temp: 320.0, listed: true, ..m("house lamp", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    NIGHTWALL = Mat { glow: 0.55, kelvin: 2700.0, temp: 291.0, ..m("wall of rooms by lamplight", [0.2, 0.32, 0.36, 0.40, 0.42, 0.4, 0.4, 0.12], 0.04, false, 0.5, Pat::Windows, 2.9) };
    HEARTH = Mat { glow: 0.9, kelvin: 2650.0, temp: 294.0, ..m("room by lamplight", [0.3, 0.45, 0.5, 0.55, 0.6, 0.6, 0.5, 0.1], 0.04, false, 0.7, Pat::Plain, 1.0) };
    LAMPPIPE = Mat { glow: 1500.0, kelvin: 5600.0, temp: 340.0, listed: true, ..m("sun pipe", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    PIPEOFF = m("sun pipe, shut", [0.5, 0.6, 0.62, 0.62, 0.62, 0.6, 0.5, 0.1], 0.06, false, 0.2, Pat::Panel, 20.0);
    // for cloud/instruments
    BRASS = m("brass, lacquered", [0.28, 0.42, 0.66, 0.78, 0.86, 0.93, 0.95, 0.97], 0.7, true, 0.24, Pat::Plain, 1.0);
    SPECULUM = m("speculum metal, polished", [0.50, 0.60, 0.63, 0.67, 0.70, 0.80, 0.86, 0.93], 0.63, true, 0.05, Pat::Plain, 1.0);
    BRONZE = m("bronze gone brown", [0.10, 0.15, 0.22, 0.30, 0.42, 0.6, 0.65, 0.8], 0.3, true, 0.42, Pat::Plain, 1.0);
    IRON = m("cast iron, green-black paint", [0.03, 0.040, 0.050, 0.040, 0.05, 0.08, 0.1, 0.08], 0.045, false, 0.35, Pat::Plain, 1.0);
    OAK = m("oiled oak", [0.05, 0.09, 0.16, 0.24, 0.42, 0.40, 0.25, 0.08], 0.035, false, 0.5, Pat::Grain, 0.16);
    DEAL = m("weathered deal", [0.14, 0.20, 0.26, 0.30, 0.40, 0.38, 0.28, 0.08], 0.03, false, 0.8, Pat::Grain, 0.12);
    SILVERED = m("aluminium on glass", [0.90, 0.91, 0.91, 0.90, 0.87, 0.95, 0.97, 0.98], 0.9, true, 0.012, Pat::Plain, 1.0);
    GILDED = m("gold on beryllium", [0.36, 0.38, 0.78, 0.93, 0.975, 0.985, 0.985, 0.985], 0.85, true, 0.012, Pat::Plain, 1.0);
    NET = m("wire net", [0.35, 0.42, 0.44, 0.46, 0.5, 0.6, 0.65, 0.5], 0.5, true, 0.45, Pat::Mesh, 0.72);
    SHADE = m("doped-silicon film", [0.42, 0.46, 0.43, 0.56, 0.66, 0.70, 0.60, 0.22], 0.5, true, 0.13, Pat::Foil, 0.7);
    SNOW = m("snow", [0.93, 0.95, 0.94, 0.92, 0.80, 0.09, 0.05, 0.01], 0.02, false, 0.9, Pat::Road, 1.0);
    ALP = m("rock and lying snow", [0.08, 0.13, 0.155, 0.18, 0.22, 0.28, 0.28, 0.06], 0.02, false, 0.9, Pat::Drift, 3.0);
    COAT = m("wool coat", [0.03, 0.045, 0.040, 0.045, 0.20, 0.35, 0.3, 0.05], 0.02, false, 0.95, Pat::Plain, 1.0);
    FACE = m("skin", [0.08, 0.16, 0.22, 0.36, 0.50, 0.12, 0.05, 0.02], 0.028, false, 0.5, Pat::Plain, 1.0);
    BRICK = m("fired brick, lime joints", [0.07, 0.10, 0.15, 0.27, 0.36, 0.42, 0.38, 0.07], 0.03, false, 0.9, Pat::Roof, 0.22);
    MARBLE = m("marble", [0.45, 0.62, 0.66, 0.68, 0.70, 0.68, 0.5, 0.07], 0.04, false, 0.3, Pat::Wall, 1.2);
    SARSEN = m("weathered sandstone", [0.09, 0.15, 0.185, 0.215, 0.27, 0.33, 0.32, 0.08], 0.02, false, 0.95, Pat::Rock, 0.9);
    VELVET = m("optical black", [0.012, 0.012, 0.012, 0.012, 0.014, 0.02, 0.02, 0.02], 0.01, false, 0.9, Pat::Plain, 1.0);
    HIDE = m("stretched skin", [0.08, 0.16, 0.24, 0.33, 0.48, 0.38, 0.22, 0.05], 0.03, false, 0.55, Pat::Cloth, 1.5);
    HOTFAR = Mat { glow: 0.02, kelvin: 2200.0, temp: 295.0, ..m("dim red-lit room", [0.3, 0.32, 0.34, 0.36, 0.4, 0.5, 0.5, 0.1], 0.04, false, 0.7, Pat::Plain, 1.0) };
}
/// Planck's law, W m-2 sr-1 m-1, wavelength in um.
pub fn planck(um: f64, t: f64) -> f64 { if t <= 0.0 { return 0.0 } let l = um * 1e-6; let x = 0.014387768775 / (l * t); if x > 700.0 { 0.0 } else { 1.191042972e-16 / l.powi(5) / x.exp_m1() } }
pub const SIGMA: f64 = 5.670374419e-8;
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum BandKind { Visible, Near, Thermal }
#[derive(Clone, Copy)]
pub struct Band { pub kind: BandKind, pub um: [f64; 3], pub unit: [f64; 3] }
impl Band {
    /// Visible and near: 133 = sunlight at 1 au on a facing square metre (klx in the visible). Thermal: 1 = radiance of a black body at 300 K, each channel.
    pub fn new(kind: BandKind) -> Band {
        let um = match kind { BandKind::Visible => [0.61, 0.55, 0.465], BandKind::Near => [1.65, 0.85, 0.64], BandKind::Thermal => [12.0, 10.5, 8.5] };
        let unit = um.map(|l| if kind == BandKind::Thermal { 1.0 / planck(l, 300.0) } else { 133.0 / (planck(l, 5772.0) * SUN_SR) }); Band { kind, um, unit }
    }
    /// Radiance of a black body in the band's units.
    pub fn body(&self, t: f64) -> V { let f = |i: usize| planck(self.um[i], t) * self.unit[i]; v(f(0), f(1), f(2)) }
    /// Reflectance in the three channels.
    pub fn rho(&self, r: &[f64; 8]) -> V { let f = |i: usize| { let l = self.um[i]; for k in 0..7 { if l <= KNOTS[k + 1] { return mix(r[k], r[k + 1], clamp((l / KNOTS[k]).ln() / (KNOTS[k + 1] / KNOTS[k]).ln(), 0.0, 1.0)) } } r[7] }; v(f(0), f(1), f(2)) }
    /// A lamp's flow of light, klm/m2 of colour temperature t, as channels. Lamps are taken to give only visible light; their warmth is in their temperature.
    pub fn lamp(&self, klm: f64, t: f64) -> V { if t >= 5500.0 && self.kind != BandKind::Visible { /* sunlight led in, not made: the same thinning of a black body in every band */ return self.body(t) * (klm / Band::new(BandKind::Visible).body(t).lum()) } if self.kind != BandKind::Visible { if self.kind == BandKind::Near { return v(0.0, 0.0, klm) } return V::default() } let b = self.body(t); b * (klm / b.lum()) }
}
pub const SUN_SR: f64 = 6.794e-5; // of the Sun from 1 au
