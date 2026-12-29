//! What things are made of, by wavelength, and the bands that turn them into channels. No finished colours: every number is a reflectance, a temperature or a flow of light.
use super::math::*;
pub const KNOTS: [f64; 8] = [0.35, 0.47, 0.55, 0.64, 0.85, 1.65, 2.2, 10.6]; // um
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Pat { Plain, Blanket, Cells, Panel, Radiator, Regolith, Printed, Rock, Grass, Water, Fouled, Tank, Cloth, Windows, Glass, Lamp, Mirror, Leaf, Bark, Roof, Wall, Road, Weave, Shell, Foil, /** fitted squares */ Tiles, /** rolled sheet with weld lines */ Weld, /** ribs along the hull */ Ribs, /** cooling tubes of a bell */ Tubes, /** wound tape */ Wound, /** grown plates that overlap */ Scales, /** veins under a skin */ Veins, /** of the shared tracer; no stuff here has it */ Mesh, /** stretched film: rays of creases from its three corners, rows of small ripples across */ Crease }
/// What use has left on a surface, by place in the craft's own frame (z along the thrust): soot thick at z.0 and gone at z.1, frost between two heights, char on the side that met the air.
#[derive(Clone, Copy, Debug)] pub struct Wear { pub soot: f64, pub sz: (f64, f64), pub frost: f64, pub fz: (f64, f64), pub char_: f64, pub wind: V, /** pits and dust of years */ pub age: f64, /** blued by heat, bells */ pub blue: f64, /** radius at which its own heat has fallen by a quarter: a shield glows most in the middle */ pub hot: f64 }
pub const CLEAN: Wear = Wear { soot: 0.0, sz: (0.0, 1.0), frost: 0.0, fz: (0.0, 0.0), char_: 0.0, wind: V(0., -1., 0.), age: 0.0, blue: 0.0, hot: 0.0 };
#[derive(Clone, Copy, Debug)]
pub struct Mat { pub name: &'static str, pub rho: [f64; 8], /** light turned back at once at normal incidence; for metals the whole */ pub f0: f64, pub metal: bool, pub rough: f64, pub pat: Pat, /** size of the pattern, m */ pub size: f64, /** K; 0: from the light it takes in */ pub temp: f64, /** light given out, klm/m2, and its colour temperature */ pub glow: f64, pub kelvin: f64, /** drawn as a lamp in the light list, so not counted twice */ pub listed: bool, /** 0 new .. 1 worn out */ pub worn: f64, pub wear: Wear }
pub const fn m(name: &'static str, rho: [f64; 8], f0: f64, metal: bool, rough: f64, pat: Pat, size: f64) -> Mat { Mat { name, rho, f0, metal, rough, pat, size, temp: 0.0, glow: 0.0, kelvin: 4000.0, listed: false, worn: 0.35, wear: CLEAN } }
macro_rules! mats { ($($id:ident = $e:expr;)*) => { #[allow(non_camel_case_types, dead_code, clippy::upper_case_acronyms)] #[derive(Clone, Copy, PartialEq, Debug)] #[repr(u16)] pub enum K { $($id),* } pub fn table() -> Vec<Mat> { vec![$($e),*] } } }
// Reflectances: paints, metals and minerals are round values from the literature's ranges (PRIOR unless the document names a source); last knot is one minus emissivity.
mats! {
    CLOTH = m("glass cloth over blanket", [0.35, 0.74, 0.78, 0.79, 0.80, 0.72, 0.6, 0.12], 0.03, false, 0.6, Pat::Blanket, 0.75);
    WHITE = m("white zinc paint", [0.12, 0.76, 0.82, 0.84, 0.85, 0.72, 0.5, 0.09], 0.04, false, 0.45, Pat::Panel, 1.6);
    ALU = m("anodised aluminium", [0.40, 0.46, 0.47, 0.47, 0.46, 0.6, 0.65, 0.4], 0.45, true, 0.38, Pat::Panel, 1.2);
    BARE = m("bare aluminium", [0.90, 0.90, 0.90, 0.89, 0.86, 0.95, 0.96, 0.97], 0.9, true, 0.22, Pat::Plain, 1.0);
    STEEL = m("stainless steel", [0.42, 0.52, 0.56, 0.60, 0.66, 0.77, 0.82, 0.9], 0.6, true, 0.3, Pat::Panel, 2.5);
    GOLD = m("gold-faced film", [0.30, 0.42, 0.68, 0.86, 0.96, 0.98, 0.98, 0.95], 0.8, true, 0.26, Pat::Foil, 0.11);
    FOIL = m("silvered film", [0.85, 0.90, 0.91, 0.90, 0.88, 0.95, 0.96, 0.25], 0.9, true, 0.24, Pat::Foil, 0.10);
    CELL = m("solar cell under glass", [0.05, 0.035, 0.025, 0.022, 0.05, 0.25, 0.25, 0.15], 0.04, false, 0.06, Pat::Cells, 0.08);
    KAPTON = m("amber film", [0.03, 0.06, 0.22, 0.42, 0.5, 0.5, 0.45, 0.2], 0.05, false, 0.3, Pat::Cloth, 0.4);
    RAD = m("radiator, white over aluminium", [0.14, 0.80, 0.85, 0.86, 0.86, 0.74, 0.5, 0.08], 0.04, false, 0.35, Pat::Radiator, 0.22);
    HOTRAD = m("carbon radiator", [0.05, 0.05, 0.05, 0.055, 0.06, 0.07, 0.08, 0.10], 0.04, false, 0.6, Pat::Radiator, 0.4);
    DARK = m("black paint", [0.03, 0.03, 0.03, 0.03, 0.04, 0.05, 0.06, 0.06], 0.04, false, 0.5, Pat::Plain, 1.0);
    RUBBER = m("seal, grey rubber", [0.06, 0.07, 0.075, 0.08, 0.1, 0.1, 0.1, 0.07], 0.04, false, 0.6, Pat::Plain, 1.0);
    GLASS = m("window", [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.15], 0.043, false, 0.02, Pat::Glass, 1.0);
    ROOM = Mat { glow: 1.6, kelvin: 3600.0, temp: 295.0, ..m("lit room", [0.4, 0.5, 0.52, 0.55, 0.6, 0.6, 0.5, 0.1], 0.04, false, 0.7, Pat::Plain, 1.0) };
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
    SAILCELL = Mat { temp: 0.0, ..m("collector face", [0.05, 0.05, 0.045, 0.045, 0.06, 0.2, 0.3, 0.1], 0.04, false, 0.12, Pat::Panel, 900.0) };
    SAILBACK = m("collector back", [0.10, 0.12, 0.13, 0.13, 0.14, 0.12, 0.1, 0.05], 0.04, false, 0.5, Pat::Panel, 900.0);
    SILK = m("spun strand", [0.18, 0.32, 0.36, 0.37, 0.4, 0.4, 0.3, 0.15], 0.05, false, 0.35, Pat::Weave, 0.5);
    SHELL = m("grown shell", [0.12, 0.26, 0.34, 0.42, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 1.4);
    AMBER = Mat { glow: 0.5, kelvin: 2200.0, temp: 240.0, ..m("lit membrane", [0.05, 0.10, 0.25, 0.45, 0.5, 0.5, 0.4, 0.1], 0.05, false, 0.3, Pat::Shell, 0.8) };
    ICE = m("old ice", [0.70, 0.72, 0.70, 0.66, 0.55, 0.12, 0.06, 0.03], 0.02, false, 0.8, Pat::Rock, 30.0);
    HULL = m("hull plate, painted", [0.15, 0.42, 0.45, 0.47, 0.5, 0.45, 0.4, 0.1], 0.04, false, 0.5, Pat::Panel, 12.0);
    SPUNROCK = m("fused rock cladding", [0.06, 0.10, 0.12, 0.135, 0.16, 0.2, 0.2, 0.08], 0.04, false, 0.7, Pat::Printed, 3.0);
    LAMPPIPE = Mat { glow: 1500.0, kelvin: 5600.0, temp: 340.0, listed: true, ..m("sun pipe", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    PIPEOFF = m("sun pipe, shut", [0.5, 0.6, 0.62, 0.62, 0.62, 0.6, 0.5, 0.1], 0.06, false, 0.2, Pat::Panel, 20.0);
    WTILE = m("white silica tile", [0.35, 0.72, 0.76, 0.78, 0.80, 0.7, 0.5, 0.15], 0.04, false, 0.7, Pat::Tiles, 0.20);
    BTILE = m("black glazed silica tile", [0.035, 0.036, 0.037, 0.038, 0.045, 0.06, 0.08, 0.12], 0.045, false, 0.42, Pat::Tiles, 0.153);
    HEXT = m("black tile, six-sided", [0.035, 0.036, 0.037, 0.038, 0.045, 0.06, 0.08, 0.12], 0.045, false, 0.45, Pat::Tiles, 0.29);
    CARBON = m("reinforced carbon", [0.075, 0.085, 0.09, 0.095, 0.11, 0.14, 0.16, 0.15], 0.05, false, 0.5, Pat::Panel, 0.8);
    QUILT = m("quilted silica blanket", [0.35, 0.72, 0.75, 0.76, 0.78, 0.7, 0.5, 0.15], 0.03, false, 0.8, Pat::Blanket, 0.18);
    WELD = m("rolled stainless rings", [0.45, 0.55, 0.58, 0.61, 0.67, 0.78, 0.83, 0.88], 0.6, true, 0.27, Pat::Weld, 1.83);
    PAINT = m("white paint over barrels", [0.12, 0.74, 0.80, 0.82, 0.83, 0.70, 0.5, 0.09], 0.04, false, 0.36, Pat::Weld, 3.0);
    BLACK = m("black paint over barrels", [0.03, 0.032, 0.033, 0.035, 0.04, 0.05, 0.06, 0.08], 0.04, false, 0.36, Pat::Weld, 3.0);
    OLIVE = m("field green paint", [0.03, 0.055, 0.075, 0.07, 0.15, 0.25, 0.2, 0.08], 0.04, false, 0.55, Pat::Weld, 1.6);
    GREYP = m("grey green paint", [0.12, 0.26, 0.31, 0.31, 0.35, 0.35, 0.3, 0.08], 0.04, false, 0.5, Pat::Weld, 2.2);
    RIBS = m("white ribbed skirt", [0.12, 0.74, 0.80, 0.82, 0.83, 0.70, 0.5, 0.09], 0.04, false, 0.4, Pat::Ribs, 0.19);
    RIBG = m("primed ribbed skirt", [0.08, 0.20, 0.27, 0.24, 0.3, 0.35, 0.3, 0.1], 0.04, false, 0.5, Pat::Ribs, 0.19);
    RIBK = m("black ribbed skirt", [0.03, 0.032, 0.033, 0.035, 0.04, 0.05, 0.06, 0.08], 0.04, false, 0.4, Pat::Ribs, 0.19);
    BELLM = m("bell of brazed tubes", [0.24, 0.31, 0.33, 0.36, 0.42, 0.55, 0.62, 0.7], 0.5, true, 0.34, Pat::Tubes, 0.024);
    BELLC = m("cooled copper and steel bell", [0.20, 0.27, 0.31, 0.38, 0.5, 0.7, 0.75, 0.8], 0.5, true, 0.3, Pat::Tubes, 0.012);
    NIOB = m("bell that glows to cool", [0.09, 0.11, 0.12, 0.14, 0.18, 0.25, 0.3, 0.3], 0.2, true, 0.42, Pat::Plain, 1.0);
    PIPE = m("steel pipe", [0.42, 0.50, 0.53, 0.56, 0.62, 0.75, 0.8, 0.86], 0.55, true, 0.3, Pat::Plain, 1.0);
    ABLAT = m("ablator, new", [0.06, 0.11, 0.17, 0.25, 0.35, 0.4, 0.35, 0.08], 0.03, false, 0.8, Pat::Tiles, 0.45);
    WOUND = m("wound fibre", [0.045, 0.05, 0.053, 0.057, 0.07, 0.09, 0.1, 0.12], 0.045, false, 0.3, Pat::Wound, 0.16);
    KEVLAR = m("woven fibre, straw", [0.10, 0.30, 0.42, 0.50, 0.6, 0.55, 0.4, 0.1], 0.04, false, 0.6, Pat::Weave, 0.14);
    SCALE = m("grown plates", [0.10, 0.17, 0.215, 0.235, 0.3, 0.3, 0.25, 0.1], 0.055, false, 0.32, Pat::Scales, 0.6);
    NACRE = m("laid shell, polished", [0.35, 0.58, 0.60, 0.62, 0.66, 0.6, 0.4, 0.1], 0.06, false, 0.40, Pat::Scales, 0.34);
    SKINV = m("living skin with vessels", [0.05, 0.075, 0.065, 0.15, 0.35, 0.2, 0.1, 0.04], 0.04, false, 0.35, Pat::Veins, 1.3);
    SLAG = m("cast stone", [0.05, 0.075, 0.085, 0.10, 0.13, 0.17, 0.17, 0.08], 0.05, false, 0.55, Pat::Rock, 1.6);
    BRASS = m("copper alloy", [0.24, 0.30, 0.55, 0.78, 0.9, 0.94, 0.95, 0.9], 0.6, true, 0.33, Pat::Panel, 0.9);
    BLUEM = m("oxide-blue plate", [0.16, 0.26, 0.22, 0.17, 0.2, 0.4, 0.5, 0.6], 0.3, true, 0.3, Pat::Panel, 1.4);
    TOWERG = m("pad steel, red lead", [0.03, 0.05, 0.065, 0.26, 0.33, 0.3, 0.25, 0.08], 0.04, false, 0.6, Pat::Plain, 1.0);
    TOWERS = m("pad steel, grey", [0.15, 0.24, 0.27, 0.28, 0.3, 0.3, 0.28, 0.1], 0.04, false, 0.6, Pat::Plain, 1.0);
    SAILF = m("sail film", [0.88, 0.90, 0.90, 0.89, 0.86, 0.94, 0.96, 0.6], 0.88, true, 0.24, Pat::Cloth, 14.0);
    CHUTE = m("orange and white cloth", [0.10, 0.12, 0.25, 0.62, 0.66, 0.6, 0.5, 0.1], 0.03, false, 0.8, Pat::Cloth, 0.8);
    FLOOR = m("floor", [0.30; 8], 0.03, false, 0.8, Pat::Plain, 1.0);
    DUNE = m("dry dune sand", [0.09, 0.17, 0.25, 0.34, 0.42, 0.47, 0.42, 0.06], 0.0, false, 1.0, Pat::Regolith, 1.0);
    GLOWRAD = Mat { temp: 1500.0, ..m("carbon cooler, glowing", [0.05, 0.05, 0.05, 0.055, 0.06, 0.07, 0.08, 0.10], 0.04, false, 0.6, Pat::Radiator, 0.8) };
    SPARK = Mat { glow: 3000.0, kelvin: 20000.0, listed: true, ..m("the point itself", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) };
    DOOR = Mat { glow: 9.0, kelvin: 5600.0, ..m("the sky of the other place", [0.02; 8], 0.05, false, 0.05, Pat::Water, 60.0) };
    VOID = m("nothing comes back", [0.0; 8], 0.0, false, 1.0, Pat::Plain, 1.0);
    XENO = m("xenonite, drawn", [0.020, 0.030, 0.095, 0.30, 0.42, 0.55, 0.58, 0.7], 0.3, true, 0.20, Pat::Plain, 1.0);
    XENOD = m("xenonite, rough", [0.004, 0.005, 0.011, 0.042, 0.08, 0.14, 0.16, 0.25], 0.05, true, 0.34, Pat::Plain, 1.0);
    PORT = m("port, blue-black", [0.05, 0.030, 0.014, 0.010, 0.02, 0.05, 0.05, 0.06], 0.06, false, 0.10, Pat::Plain, 1.0);
    FLAGR = m("red cloth", [0.03, 0.022, 0.03, 0.42, 0.5, 0.5, 0.4, 0.1], 0.03, false, 0.7, Pat::Plain, 1.0);
    FLAGB = m("blue cloth", [0.06, 0.16, 0.05, 0.022, 0.2, 0.3, 0.3, 0.1], 0.03, false, 0.7, Pat::Plain, 1.0);
    XENOG = m("xenonite, worn bright", [0.05, 0.085, 0.36, 0.78, 0.86, 0.9, 0.9, 0.92], 0.5, true, 0.24, Pat::Plain, 1.0);
    XENOF = m("xenonite, hammered", [0.10, 0.18, 0.42, 0.68, 0.80, 0.9, 0.9, 0.92], 0.5, true, 0.58, Pat::Plain, 1.0);
    PANE = m("dark window", [0.02, 0.02, 0.02, 0.02, 0.02, 0.03, 0.03, 0.12], 0.045, false, 0.05, Pat::Plain, 1.0);
    WSLAB = m("white tile, large", [0.35, 0.72, 0.76, 0.78, 0.80, 0.7, 0.5, 0.15], 0.04, false, 0.62, Pat::Tiles, 0.61);
    INKR = m("red paint", [0.04, 0.045, 0.05, 0.42, 0.5, 0.5, 0.4, 0.08], 0.04, false, 0.45, Pat::Plain, 1.0);
    INKB = m("blue paint", [0.12, 0.16, 0.06, 0.035, 0.05, 0.2, 0.2, 0.08], 0.04, false, 0.45, Pat::Plain, 1.0);
    SAILG = m("gold film, stretched", [0.30, 0.40, 0.66, 0.84, 0.95, 0.97, 0.98, 0.95], 0.7, false, 0.21, Pat::Crease, 100.0);
    ORANGE = m("orange paint", [0.03, 0.035, 0.07, 0.48, 0.56, 0.5, 0.4, 0.08], 0.04, false, 0.45, Pat::Plain, 1.0);
    FELT = m("felt blanket, laid flat", [0.35, 0.72, 0.76, 0.77, 0.79, 0.7, 0.5, 0.15], 0.03, false, 0.82, Pat::Tiles, 0.92);
    NAVYW = m("blue paint over barrels", [0.05, 0.065, 0.035, 0.026, 0.03, 0.12, 0.12, 0.08], 0.045, false, 0.34, Pat::Weld, 3.0);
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
    pub fn lamp(&self, klm: f64, t: f64) -> V { if self.kind != BandKind::Visible { if self.kind == BandKind::Near { return v(0.0, 0.0, klm) } return V::default() } let b = self.body(t); b * (klm / b.lum()) }
}
pub const SUN_SR: f64 = 6.794e-5; // of the Sun from 1 au
