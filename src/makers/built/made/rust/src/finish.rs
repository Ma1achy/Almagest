use crate::base::math::*;
#[derive(Clone, Copy, PartialEq, Debug)]
#[repr(u32)]
pub enum Pat {
    Plain = 0,
    Blanket = 1,
    Cells = 2,
    Panel = 3,
    Radiator = 4,
    Regolith = 5,
    Printed = 6,
    Rock = 7,
    Grass = 8,
    Water = 9,
    Fouled = 10,
    Tank = 11,
    Cloth = 12,
    Windows = 13,
    Glass = 14,
    Lamp = 15,
    Mirror = 16,
    Leaf = 17,
    Bark = 18,
    Roof = 19,
    Wall = 20,
    Road = 21,
    Weave = 22,
    Shell = 23,
    Foil = 24,
    Veil = 25,
    Mesh = 26,
    Grain = 27,
    Drift = 28,
    Tiles = 32,
    Weld = 33,
    Ribs = 34,
    Tubes = 35,
    Wound = 36,
    Scales = 37,
    Veins = 38,
}
#[derive(Clone, Copy, Debug)]
pub struct Wear {
    pub soot: f64,
    pub sz: (f64, f64),
    pub frost: f64,
    pub fz: (f64, f64),
    pub char_: f64,
    pub wind: V,
    pub age: f64,
    pub blue: f64,
    pub hot: f64,
}
pub const CLEAN: Wear = Wear {
    soot: 0.0,
    sz: (0.0, 1.0),
    frost: 0.0,
    fz: (0.0, 0.0),
    char_: 0.0,
    wind: V(0., -1., 0.),
    age: 0.0,
    blue: 0.0,
    hot: 0.0,
};
#[derive(Clone, Copy, Debug)]
pub struct Mat {
    pub name: &'static str,
    pub rho: [f64; 8],
    pub f0: f64,
    pub metal: bool,
    pub rough: f64,
    pub pat: Pat,
    pub size: f64,
    pub temp: f64,
    pub glow: f64,
    pub kelvin: f64,
    pub listed: bool,
    pub worn: f64,
    pub wear: Wear,
    pub tanned: Option<[f64; 8]>,
}
pub const fn m(name: &'static str, rho: [f64; 8], f0: f64, metal: bool, rough: f64, pat: Pat, size: f64) -> Mat {
    Mat { name, rho, f0, metal, rough, pat, size, temp: 0.0, glow: 0.0, kelvin: 4000.0, listed: false, worn: 0.35, wear: CLEAN, tanned: None }
}
// source: ESTIMATE from photographs of tanks fresh from the works and some weeks on the pad
const TANS_IN_WEEKS: f64 = 5.0;
impl Mat {
    pub fn in_sun(self, weeks: f64) -> Mat {
        let Some(old) = self.tanned else { return self };
        let share = 1.0 - (-weeks / TANS_IN_WEEKS).exp();
        let mut rho = self.rho;
        for k in 0..8 {
            rho[k] = mix(rho[k], old[k], share)
        }
        Mat { rho, ..self }
    }
    pub fn under(self, over: &Mat, share: f64) -> Mat {
        let mut rho = self.rho;
        for k in 0..8 {
            rho[k] = mix(rho[k], over.rho[k], share)
        }
        Mat { rho, f0: mix(self.f0, over.f0, share), rough: mix(self.rough, over.rough, share), ..self }
    }
}
macro_rules! mats { ($($id:ident = $e:expr;)*) => { #[allow(non_camel_case_types, dead_code, clippy::upper_case_acronyms)] #[derive(Clone, Copy, PartialEq, Debug)] #[repr(u16)] pub enum K { $($id),* } pub fn table() -> Vec<Mat> { vec![$($e),*] } } }
pub(crate) use mats;

// source: ESTIMATE, literature reflectance ranges
pub const CLOTH: Mat = m("glass cloth over blanket", [0.35, 0.74, 0.78, 0.79, 0.80, 0.72, 0.6, 0.12], 0.03, false, 0.6, Pat::Blanket, 0.75);
pub const WHITE: Mat = m("white zinc paint", [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], 0.04, false, 0.45, Pat::Panel, 1.6);
pub const ALU: Mat = m("anodised aluminium", [0.40, 0.46, 0.47, 0.47, 0.46, 0.6, 0.65, 0.4], 0.45, true, 0.38, Pat::Panel, 1.2);
pub const BARE: Mat = m("bare aluminium", [0.90, 0.90, 0.90, 0.89, 0.86, 0.95, 0.96, 0.97], 0.9, true, 0.22, Pat::Plain, 1.0);
pub const STEEL: Mat = m("stainless steel", [0.42, 0.52, 0.56, 0.60, 0.66, 0.77, 0.82, 0.9], 0.6, true, 0.3, Pat::Panel, 2.5);
pub const CELL: Mat = m("solar cell under glass", [0.05, 0.035, 0.025, 0.022, 0.05, 0.25, 0.25, 0.15], 0.04, false, 0.06, Pat::Cells, 0.08);
pub const KAPTON: Mat = m("amber film", [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], 0.05, false, 0.3, Pat::Cloth, 0.4);
pub const RAD: Mat = m("radiator, white over aluminium", [0.14, 0.80, 0.85, 0.86, 0.86, 0.74, 0.5, 0.08], 0.04, false, 0.35, Pat::Radiator, 0.22);
pub const HOTRAD: Mat = m("carbon radiator", [0.05, 0.05, 0.05, 0.055, 0.06, 0.07, 0.08, 0.10], 0.04, false, 0.6, Pat::Radiator, 0.4);
pub const DARK: Mat = m("black paint", [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], 0.04, false, 0.5, Pat::Plain, 1.0);
pub const RUBBER: Mat = m("seal, grey rubber", [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], 0.04, false, 0.6, Pat::Plain, 1.0);
pub const GLASS: Mat = m("window", [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.15], 0.043, false, 0.02, Pat::Glass, 1.0);
pub const LAMP: Mat = Mat { glow: 60.0, kelvin: 4800.0, temp: 330.0, listed: true, ..m("lamp", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
pub const RED: Mat = Mat { glow: 8.0, kelvin: 1000.0, listed: true, ..m("red lamp", [0.5, 0.05, 0.05, 0.5, 0.5, 0.5, 0.5, 0.1], 0.04, false, 0.5, Pat::Lamp, 1.0) };
pub const YELLOW: Mat = m("yellow hand rail", [0.04, 0.06, 0.42, 0.62, 0.68, 0.6, 0.4, 0.1], 0.04, false, 0.4, Pat::Plain, 1.0);
pub const TANK: Mat = m("sprayed foam tank", [0.10, 0.22, 0.38, 0.52, 0.6, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Tank, 1.0);
pub const TITAN: Mat = m("titanium", [0.32, 0.43, 0.48, 0.52, 0.56, 0.62, 0.68, 0.85], 0.5, true, 0.34, Pat::Plain, 1.0);
pub const REGO: Mat = m("lunar soil", [0.055, 0.085, 0.105, 0.122, 0.150, 0.24, 0.27, 0.05], 0.0, false, 1.0, Pat::Regolith, 1.0);
pub const SINTER: Mat = m("sintered soil", [0.045, 0.065, 0.078, 0.09, 0.11, 0.17, 0.2, 0.06], 0.04, false, 0.6, Pat::Printed, 0.12);
pub const CONC: Mat = m("concrete", [0.2, 0.30, 0.33, 0.35, 0.38, 0.4, 0.36, 0.06], 0.04, false, 0.8, Pat::Panel, 6.0);
pub const ROCK: Mat = m("rock", [0.08, 0.13, 0.155, 0.18, 0.22, 0.28, 0.28, 0.1], 0.03, false, 0.9, Pat::Rock, 3.0);
pub const GRASS: Mat = m("grass and herbs", [0.025, 0.032, 0.085, 0.055, 0.42, 0.24, 0.1, 0.03], 0.02, false, 0.8, Pat::Grass, 1.0);
pub const LEAF: Mat = m("leaves", [0.02, 0.028, 0.078, 0.042, 0.45, 0.25, 0.09, 0.03], 0.035, false, 0.45, Pat::Leaf, 0.3);
pub const BARK: Mat = m("bark", [0.05, 0.08, 0.10, 0.13, 0.25, 0.35, 0.28, 0.05], 0.03, false, 0.9, Pat::Bark, 0.2);
pub const WATER: Mat = m("water", [0.02, 0.022, 0.02, 0.012, 0.004, 0.001, 0.001, 0.01], 0.02, false, 0.03, Pat::Water, 2.0);
pub const ROOF: Mat = m("clay tile", [0.05, 0.08, 0.13, 0.27, 0.35, 0.4, 0.35, 0.07], 0.03, false, 0.8, Pat::Roof, 0.25);
pub const LIME: Mat = m("limewash", [0.3, 0.55, 0.62, 0.66, 0.7, 0.7, 0.6, 0.07], 0.03, false, 0.85, Pat::Wall, 1.0);
pub const ROAD: Mat = m("path", [0.12, 0.18, 0.21, 0.24, 0.28, 0.32, 0.3, 0.06], 0.03, false, 0.9, Pat::Road, 1.0);
pub const CITY: Mat = Mat { glow: 0.35, kelvin: 3500.0, temp: 285.0, ..m("wall of windows", [0.2, 0.3, 0.32, 0.33, 0.35, 0.4, 0.4, 0.12], 0.05, false, 0.3, Pat::Windows, 3.2) };
pub const FOULED: Mat = m("steel under sea growth", [0.05, 0.10, 0.14, 0.13, 0.25, 0.1, 0.05, 0.03], 0.03, false, 0.85, Pat::Fouled, 1.0);
pub const SAND: Mat = m("sea sand", [0.15, 0.24, 0.30, 0.35, 0.4, 0.4, 0.35, 0.05], 0.02, false, 0.95, Pat::Rock, 0.7);
pub const MIRROR: Mat = m("thin aluminium mirror", [0.90, 0.91, 0.91, 0.90, 0.87, 0.95, 0.97, 0.98], 0.9, true, 0.04, Pat::Mirror, 40.0);
pub const SAILBACK: Mat = m("collector back", [0.10, 0.12, 0.13, 0.13, 0.14, 0.12, 0.1, 0.05], 0.04, false, 0.5, Pat::Panel, 900.0);
pub const SILK: Mat = m("spun strand", [0.18, 0.32, 0.36, 0.37, 0.4, 0.4, 0.3, 0.15], 0.05, false, 0.35, Pat::Weave, 0.5);
pub const SHELL: Mat = m("grown shell", [0.12, 0.26, 0.34, 0.42, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 1.4);
pub const AMBER: Mat = Mat { glow: 0.5, kelvin: 2200.0, temp: 240.0, ..m("lit membrane", [0.05, 0.10, 0.25, 0.45, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 0.8) };
pub const ICE: Mat = m("old ice", [0.70, 0.72, 0.70, 0.66, 0.55, 0.12, 0.06, 0.03], 0.02, false, 0.8, Pat::Rock, 30.0);
pub const HULL: Mat = m("hull plate, painted", [0.15, 0.42, 0.45, 0.47, 0.5, 0.45, 0.4, 0.1], 0.04, false, 0.5, Pat::Panel, 12.0);
pub const SPUNROCK: Mat = m("fused rock cladding", [0.06, 0.10, 0.12, 0.135, 0.16, 0.2, 0.2, 0.08], 0.04, false, 0.7, Pat::Printed, 3.0);
pub const LAMPPIPE: Mat = Mat { glow: 1500.0, kelvin: 5600.0, temp: 340.0, listed: true, ..m("sun pipe", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
pub const PIPEOFF: Mat = m("sun pipe, shut", [0.5, 0.6, 0.62, 0.62, 0.62, 0.6, 0.5, 0.1], 0.06, false, 0.2, Pat::Panel, 20.0);
