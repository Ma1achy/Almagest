// source: cloud/planet-clouds-4
// source: cloud/whole-weather c5066c406
#![allow(clippy::all)]
mod m; mod gcm; mod noise; mod weather; mod clouds; mod cyclone; mod sunvol; mod relief; mod fog; mod grow; mod anvil; mod state; mod kinds; mod shapes; mod ground; mod tell; mod door;
// source: cloud/sky-light via cloud/whole-weather c5066c406
#[path = "light/base.rs"] mod base; #[path = "light/air.rs"] mod air; #[path = "light/glow.rs"] mod glow; #[path = "light/phase.rs"] mod phase; #[path = "light/field.rs"] mod field;
#[path = "light/truth.rs"] mod truth; #[path = "light/grid.rs"] mod grid; #[path = "light/look.rs"] mod look; mod lamp;
#[path = "light/tables.rs"] mod tables;
pub fn writef(p: &str, d: &[f32]) { let b: Vec<u8> = d.iter().flat_map(|x| x.to_le_bytes()).collect(); std::fs::write(p, b).unwrap() }
