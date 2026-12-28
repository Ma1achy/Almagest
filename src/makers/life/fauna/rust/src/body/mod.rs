//! source: cloud/animals-2 540087f4c and cloud/dinosaurs
pub mod body;
pub mod bones;
pub mod flesh;
#[path = "math.rs"] pub mod m;
pub mod mesh;
pub mod parts;
pub mod record;
pub mod skin;
pub use body::{Body, Skin, Who};
pub fn par<T, F: Fn(usize) -> T>(n: usize, f: F) -> Vec<T> {
    (0..n).map(f).collect()
}
