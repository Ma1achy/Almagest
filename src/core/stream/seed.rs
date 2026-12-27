//! A seed for each use of a seed: stream.ts explains it and has the same bits. Taken into a crate with `#[path = ".../src/core/stream/seed.rs"] mod stream;`.

const fn stir(x: u32) -> u32 {
    let mut h = x;
    h = (h ^ (h >> 16)).wrapping_mul(0x21f0aaad);
    h = (h ^ (h >> 15)).wrapping_mul(0x735a2d97);
    h ^ (h >> 15)
}
/// The number of a stream's name, worked out when compiled: `const LANES: u32 = stream_id("star.lanes");`.
pub const fn stream_id(name: &str) -> u32 {
    let (b, mut h, mut i) = (name.as_bytes(), 0x811c9dc5u32, 0);
    while i < b.len() { h = (h ^ b[i] as u32).wrapping_mul(0x01000193); i += 1; }
    h
}
/// Seeds up to 2^53; those over 32 bits are folded first.
pub const fn seed32(seed: u64) -> u32 { let hi = (seed >> 32) as u32; if hi == 0 { seed as u32 } else { seed as u32 ^ stir(hi) } }
pub const fn stream_of(seed: u64, id: u32, index: i32) -> u32 { stir(stir(stir(seed32(seed)).wrapping_add(id)).wrapping_add(index as u32)) }
pub const fn stream(seed: u64, name: &str, index: i32) -> u32 { stream_of(seed, stream_id(name), index) }
