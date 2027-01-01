// source: Tessendorf 2001, Simulating Ocean Water; spreading of Donelan, Hamilton and Hui 1985
use crate::tiles::fft2;
use almagest_math::smooth;
use planet_water::noise::Rand;
use std::f32::consts::TAU;

pub const CELLS: usize = 64;
// source: OURS, eight waves of its longest across a tile, so that its shortest spans four texels
pub const WAVES_ACROSS: f32 = 8.0;
// source: sea-maker/core foam.rs ages, the seconds since a place may have broken
pub const AGES_S: [f64; 8] = [0.0, 0.5, 1.0, 1.7, 2.5, 3.5, 4.7, 6.0];

pub struct Octave {
    pub longest_m: f32,
    pub beta: f32,
    pub gravity: f32,
    pub tension: f32,
    pub seed: u32,
}

struct Mode {
    at: usize,
    kx: f32,
    ky: f32,
    k: f32,
    turn: f64,
    amp: [f32; 2],
}

fn wave(i: usize) -> f32 {
    if i < CELLS / 2 { i as f32 } else { i as f32 - CELLS as f32 }
}

impl Octave {
    fn modes(&self) -> Vec<Mode> {
        let dk = TAU / (WAVES_ACROSS * self.longest_m);
        let k0 = TAU / self.longest_m;
        let mut chance = Rand(self.seed as u64);
        let mut modes = vec![];
        let mut variance = 0.0;
        for at in 0..CELLS * CELLS {
            let (a, b) = (chance.n() as f32, chance.n() as f32);
            let (i, j) = (wave(at % CELLS), wave(at / CELLS));
            let (kx, ky) = (dk * i, dk * j);
            let k = kx.hypot(ky);
            if k < k0 || k >= 2.0 * k0 {
                continue;
            }
            let c = 1.0 / (self.beta * ky.atan2(kx)).cosh();
            let much = c / (k * k);
            variance += 0.5 * k * k * much * much * (a * a + b * b);
            // source: the share of a wave's power that straight lines between texels keep, (2 + cos k d) / 3
            let kept = |n: f32| ((2.0 + (TAU * n / CELLS as f32).cos()) / 3.0).sqrt();
            let lifted = much / (kept(i) * kept(j));
            let turn = ((self.gravity * k + self.tension * k * k * k) as f64).sqrt();
            modes.push(Mode { at, kx, ky, k, turn, amp: [a * lifted, b * lifted] });
        }
        let scale = 1.0 / variance.sqrt();
        for m in &mut modes {
            m.amp = [m.amp[0] * scale, m.amp[1] * scale];
        }
        modes
    }

    fn sum(modes: &[Mode], seconds: f64, put: impl Fn(&Mode, [f32; 2]) -> [f32; 2]) -> Vec<[f32; 2]> {
        let mut p = vec![[0.0f32; 2]; CELLS * CELLS];
        for m in modes {
            let turned = (m.turn * seconds) % std::f64::consts::TAU;
            let (s, c) = (turned.sin() as f32, turned.cos() as f32);
            let h = [m.amp[0] * c + m.amp[1] * s, m.amp[1] * c - m.amp[0] * s];
            // source: a real sea is the mean of its modes and their mirrored conjugates
            let (i, j) = (m.at % CELLS, m.at / CELLS);
            let back = (CELLS - j) % CELLS * CELLS + (CELLS - i) % CELLS;
            let here = put(m, [0.5 * h[0], 0.5 * h[1]]);
            let mirrored = Mode { at: back, kx: -m.kx, ky: -m.ky, k: m.k, turn: 0.0, amp: [0.0; 2] };
            let there = put(&mirrored, [0.5 * h[0], -0.5 * h[1]]);
            p[m.at] = [p[m.at][0] + here[0], p[m.at][1] + here[1]];
            p[back] = [p[back][0] + there[0], p[back][1] + there[1]];
        }
        fft2(&mut p, CELLS);
        p
    }

    pub fn texels(&self, seconds: f64, long: bool) -> Vec<f32> {
        let modes = self.modes();
        // source: sea-maker/core tiles.rs, short waves draw together less
        let lean = |k: f32| (1.0 - 0.55 * smooth(1.5, 14.0, k)) / k;
        // source: two real fields in one transform, the second turned by a right angle
        let pair = |a: [f32; 2], b: [f32; 2]| [a[0] - b[1], a[1] + b[0]];
        let by = |k: f32, h: [f32; 2]| [-k * h[1], k * h[0]];
        // source: the square of the slopes as straight lines between the texels show them, one on the mean
        let shown = 1.0 / modes.iter().map(|m| 0.5 * m.k * m.k * (m.amp[0] * m.amp[0] + m.amp[1] * m.amp[1])).sum::<f32>();
        let slopes = Self::sum(&modes, seconds, |m, h| pair(by(m.kx, h), by(m.ky, h)));
        let folding = |age: f64, next: f64| {
            let now = Self::sum(&modes, seconds - age, |m, h| [m.k * m.k * lean(m.k) * h[0], m.k * m.k * lean(m.k) * h[1]]);
            let then = Self::sum(&modes, seconds - next, |m, h| [m.k * m.k * lean(m.k) * h[0], m.k * m.k * lean(m.k) * h[1]]);
            (now, then)
        };
        let rows = if long { 4 } else { 1 };
        let mut level = vec![0.0f32; 4 * rows * CELLS * CELLS];
        let ages: Vec<_> = if long { AGES_S.chunks(2).map(|a| folding(a[0], a[1])).collect() } else { vec![folding(0.0, 0.0)] };
        for o in 0..CELLS * CELLS {
            let t = &mut level[4 * rows * o..];
            let [x, y] = slopes[o];
            t[..4].copy_from_slice(&[x, y, shown * (x * x + y * y), ages[0].0[o][0]]);
            if long {
                for (q, (a, b)) in ages.iter().enumerate() {
                    t[8 + 2 * q] = a[o][0];
                    t[9 + 2 * q] = b[o][0];
                }
            }
        }
        if long {
            let heights = Self::sum(&modes, seconds, |m, h| pair(h, by(lean(m.k) * m.kx, h)));
            let across = Self::sum(&modes, seconds, |m, h| by(lean(m.k) * m.ky, h));
            for o in 0..CELLS * CELLS {
                level[4 * rows * o + 4..4 * rows * o + 7].copy_from_slice(&[heights[o][0], heights[o][1], across[o][0]]);
            }
        }
        let mut all = level.clone();
        let mut n = CELLS;
        while n > 8 {
            let m = n / 2;
            let words = 4 * rows;
            let mut next = vec![0.0f32; words * m * m];
            for (q, o) in next.iter_mut().enumerate() {
                let (cell, word) = (q / words, q % words);
                let (i, j) = (cell % m * 2, cell / m * 2);
                let of = |i: usize, j: usize| level[words * (j * n + i) + word];
                *o = 0.25 * (of(i, j) + of(i + 1, j) + of(i, j + 1) + of(i + 1, j + 1));
            }
            all.extend_from_slice(&next);
            level = next;
            n = m;
        }
        all
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn octave(longest_m: f32, beta: f32) -> Octave {
        Octave { longest_m, beta, gravity: 9.81, tension: 7.3e-5, seed: 5 }
    }
    fn mean(v: &[f32], words: usize, word: usize, f: impl Fn(f32) -> f32) -> f32 {
        let n = CELLS * CELLS;
        (0..n).map(|o| f(v[words * o + word])).sum::<f32>() / n as f32
    }
    #[test]
    fn has_unit_slope_at_any_moment() {
        for t in [0.0, 3.7, 1e6] {
            let v = octave(32.0, 1.1).texels(t, true);
            let m = mean(&v, 16, 2, |x| x);
            assert!((m - 1.0).abs() < 0.2, "{m}");
            assert!(mean(&v, 16, 4, |x| x).abs() < 1e-3);
        }
    }
    #[test]
    fn slopes_are_the_rise_of_its_heights() {
        let o = octave(32.0, 2.8);
        let v = o.texels(2.0, true);
        let step = WAVES_ACROSS * 32.0 / CELLS as f32;
        let h = |i: usize, j: usize| v[16 * (j % CELLS * CELLS + i % CELLS) + 4];
        let (mut bad, mut all) = (0.0f32, 0.0f32);
        for q in 0..CELLS * CELLS {
            let (i, j) = (q % CELLS, q / CELLS);
            // source: central difference of five points
            let d = (8.0 * (h(i + 1, j) - h(i + CELLS - 1, j)) - h(i + 2, j) + h(i + CELLS - 2, j)) / (12.0 * step);
            bad += (d - v[16 * q]).powi(2);
            all += v[16 * q].powi(2);
        }
        assert!(bad / all < 0.02, "{}", bad / all);
    }
    #[test]
    fn waves_run_ahead_and_draw_together_on_their_crests() {
        let v = octave(32.0, 2.8).texels(2.0, true);
        let n = CELLS * CELLS;
        let both: f32 = (0..n).map(|o| v[16 * o + 4] * v[16 * o + 3]).sum();
        assert!(both > 0.0);
        let later = octave(32.0, 2.8).texels(2.5, true);
        for o in 0..n {
            assert!((v[16 * o + 3] - later[16 * o + 9]).abs() < 1e-3);
        }
        let step = |s: usize| -> f32 { (0..n).map(|o| later[16 * (o / CELLS * CELLS + (o + s) % CELLS)] * v[16 * o]).sum() };
        assert!(step(1) > step(CELLS - 1));
    }
}
