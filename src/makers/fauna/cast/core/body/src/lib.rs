#[path = "../../living-ground/draw/src/m.rs"] pub mod m;
pub mod bones; pub mod body; pub mod film; pub mod flesh; pub mod mesh; pub mod out; pub mod parts; pub mod record; pub mod skin; 
pub use body::{Body, Skin, Who};
pub fn par<T>(n: usize, f: impl Fn(usize) -> T) -> Vec<T> { (0..n).map(f).collect() }
#[path = "../../src/files.rs"] mod files;
pub use files::text;
pub fn file(path: &str) -> Option<String> {
    let name = path.rsplit_once('/').map_or(path, |(_, name)| name);
    text(name).map(str::to_owned)
}
