//! One clock: whole parts of 2^-32 second in 96 bits (kept here in an i128). Nothing in this crate adds up seconds.
use rosse_motion::m::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct T(pub i128);
pub const SECOND: i128 = 1 << 32;
/// Group steps and body steps a second. Step numbers are 64 bits, which reach 9.7 billion years each way at 30 a second. 1/30 s is no whole number of parts, so a step is a number and its time is found from it, never the other way round.
pub const GROUP_HZ: i64 = 30;
pub const BODY_HZ: i64 = 120;

impl T {
    pub fn secs(s: i64) -> T { T(s as i128 * SECOND) }
    /// Whole seconds and thousandths, for tests and films.
    pub fn milli(ms: i64) -> T { T((ms as i128 * SECOND).div_euclid(1000)) }
    pub fn add_milli(self, ms: i64) -> T { T(self.0 + (ms as i128 * SECOND).div_euclid(1000)) }
    /// Seconds since `o` as a small double. The difference is taken in whole numbers first.
    pub fn since(self, o: T) -> f64 { (self.0 - o.0) as f64 * (1.0 / 4294967296.0) }
    /// Number of the last step at or before this moment, and the share of the way to the next.
    pub fn step(self, hz: i64) -> (i64, f64) {
        let x = self.0 * hz as i128;
        (x.div_euclid(SECOND) as i64, x.rem_euclid(SECOND) as f64 * (1.0 / 4294967296.0))
    }
    /// Which numbered window of `len` whole seconds holds this moment, and how many seconds of it have gone. `offset` (seconds) shifts the windows of one address against another's.
    pub fn window(self, len: i64, offset: i64) -> (i64, f64) {
        let l = len as i128 * SECOND;
        let x = self.0 - offset as i128 * SECOND;
        (x.div_euclid(l) as i64, x.rem_euclid(l) as f64 * (1.0 / 4294967296.0))
    }
}
/// The moment of step n, seconds after step `from`. Whole numbers until the last division, so all who ask get the same bits.
pub fn step_since(n: i64, from: i64, hz: i64) -> f64 { (n - from) as f64 / hz as f64 }

/// Hash of an address and what it is asked for.
pub fn key(a: u64, b: i64, use_: u64) -> u64 { hash(hash(a, b as u64), use_) }
pub fn pick(a: u64, b: i64, use_: u64) -> f64 { chance(hash(a, b as u64), use_) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn steps_far_from_now_are_as_sharp_as_near_ones() {
        for far in [0i64, 1_000_000_000 * 31_557_600, -9_000_000_000 * 31_557_600] {
            let t = T::secs(far);
            for n in 0..240i64 {
                let q = T(t.0 + (n as i128 * SECOND + 29) / 30);
                assert_eq!(q.step(30).0, far * 30 + n);
            }
            let (k, s) = T(t.0 + SECOND / 2).window(8, 3);
            assert!(s >= 0.0 && s < 8.0 && k as i128 * 8 + 3 <= far as i128);
        }
    }
}
