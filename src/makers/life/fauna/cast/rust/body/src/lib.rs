mod axis;
pub mod body;
pub mod bones;
#[cfg(feature = "posed")]
pub mod film;
mod fitting;
#[path = "features/flesh.rs"] pub mod flesh;
pub use almagest_math::vector;
pub mod mesh;
pub mod parts;
#[cfg(feature = "posed")]
mod posed;
pub mod record;
pub mod skin;
pub use body::{Body, Skin, Who};
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> {
    (0..n).map(f).collect()
}
#[cfg(feature = "posed")]
#[path = "../../src/files.rs"]
mod files;
#[cfg(feature = "posed")]
pub use files::text;
#[cfg(feature = "posed")]
pub fn file(path: &str) -> Option<String> {
    let name = path.rsplit_once('/').map_or(path, |(_, name)| name);
    text(name).map(str::to_owned)
}
