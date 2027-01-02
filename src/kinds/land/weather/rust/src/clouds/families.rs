// source: cloud/planet-clouds-4 clouds.rs, size families, life in hours, widths and heights in km.
use super::{smooth, hash};

pub fn heaps(cluster: f32) -> [(f64, f32, f64); 5] {
    [
        (23.0, 0.035 * cluster, 2.6),
        (11.0, 0.15 * cluster, 1.7),
        (5.2, 0.30 * (0.4 + 0.6 * cluster), 1.0),
        (2.5, 0.30, 0.6),
        (1.2, 0.28, 0.35),
    ]
}

pub fn growth(radius: f32) -> f32 {
    3.0 * (1.0 - (-0.36 * radius.powf(0.8)).exp())
}

pub fn birth(source: u32, hours: f64, period: f64) -> (u32, f32) {
    let clock = hours / period + (source >> 4 & 0xffff) as f64 / 65536.0;
    (hash(source as i32, clock.floor() as i32, 21, 6), clock.fract() as f32)
}

pub fn supply(id: u32, probability: f32) -> f32 {
    smooth(0.0, 0.25, probability * 1.12 - (id & 255) as f32 / 255.0)
}

pub fn width(size: f64, id: u32) -> f32 {
    let rank = (id >> 8 & 255) as f32 / 255.0;
    size as f32 * 0.098 * (1.55 * rank.powf(1.6)).exp2()
}

pub fn height(id: u32) -> f32 {
    0.70 + 0.75 * ((id >> 16 & 255) as f32 / 255.0)
}

pub const STORMS: [(f64, f32, f32, u32); 3] = [
    (170.0, 0.50, 9.0, 7), (72.0, 0.75, 7.2, 5), (30.0, 0.9, 4.6, 3),
];

pub fn follower(id: u32, i: u32, radius: f32, top: f32) -> (u32, f32, f32, f32, f32) {
    let key = hash(id as i32, i as i32, 8, 5);
    let part = (key & 255) as f32 / 255.0;
    let distance = radius * (0.55 + 0.62 * i as f32);
    let angle = 0.55 + 0.9 * part - 0.4;
    let width = radius * (0.62 - 0.045 * i as f32);
    let peak = top * (0.86 - 0.115 * i as f32 + 0.10 * part).max(0.18).min((1.0 + 2.6 * width) / top);
    (key, -distance * angle.cos(), distance * angle.sin(), width, peak)
}
