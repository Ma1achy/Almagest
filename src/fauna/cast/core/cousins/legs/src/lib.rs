//! The four-legged plan as cloud/earth-cousins had it: a state of its own beside ../animals, with a third pair of legs and other shares, on which its grazers were tuned.
#![allow(clippy::all, non_snake_case, dead_code)]
pub use shared::v32_noise as m;
#[path = "../../../animals/src/loft.rs"] pub mod loft; pub mod deer; pub mod head; pub mod body; pub mod skin; pub mod coat; #[path = "../../../animals/src/gait.rs"] pub mod gait; #[path = "../../../animals/src/out.rs"] pub mod out; pub mod cast;
