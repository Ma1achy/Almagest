// source: cloud/planet-clouds-4
// source: cloud/whole-weather c5066c406
#![allow(dead_code, clippy::all)]
pub mod m; pub mod gcm; pub mod noise; pub mod weather; pub mod clouds; pub mod cyclone; pub mod sunvol; pub mod relief; pub mod fog; pub mod grow; pub mod anvil; pub mod state; pub mod kinds; pub mod shapes; pub mod ground; pub mod tell; pub mod door;
// source: cloud/sky-light via cloud/whole-weather c5066c406
#[allow(warnings)] #[path = "kinds/weather/core/src/light/base.rs"] pub mod base; #[allow(warnings)] #[path = "kinds/weather/core/src/light/air.rs"] pub mod air; #[allow(warnings)] #[path = "kinds/weather/core/src/light/glow.rs"] pub mod glow; #[allow(warnings)] #[path = "kinds/weather/core/src/light/phase.rs"] pub mod phase; #[allow(warnings)] #[path = "kinds/weather/core/src/light/field.rs"] pub mod field;
#[allow(warnings)] #[path = "kinds/weather/core/src/light/truth.rs"] pub mod truth; #[allow(warnings)] #[path = "kinds/weather/core/src/light/grid.rs"] pub mod grid; #[allow(warnings)] #[path = "kinds/weather/core/src/light/look.rs"] pub mod look; pub mod lamp;
pub fn writef(p: &str, d: &[f32]) { let b: Vec<u8> = d.iter().flat_map(|x| x.to_le_bytes()).collect(); std::fs::write(p, b).unwrap() }
