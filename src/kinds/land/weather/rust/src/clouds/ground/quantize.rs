// source: IEEE 754 binary32 and binary16 exponents (bias 127 and 15), 23 and 10 stored fraction bits.
// source: cloud page packing rounds halfway cases away from zero, including subnormals.
const BIAS: u32 = 127 - 15;
const DROP: u32 = 23 - 10;

#[inline]
fn magnitude(value: f32) -> u32 {
    let bits = value.abs().to_bits();
    if bits < (BIAS + 1) << 23 {
        return (value.abs() * 16_777_216.0).round() as u32;
    }
    ((bits + (1 << (DROP - 1))) >> DROP) - (BIAS << 10)
}

#[inline]
pub(crate) fn half(value: f32) -> u32 {
    if !value.is_finite() || value == 0.0 {
        return 0;
    }
    let sign = (value.to_bits() >> 16) & 0x8000;
    sign | magnitude(value).min(0x7bff)
}

#[inline]
pub(crate) fn full(code: u32) -> f32 {
    let size = code & 0x7fff;
    let value = if size < 1024 { size as f32 / 16_777_216.0 } else { f32::from_bits((size + (BIAS << 10)) << DROP) };
    if code & 0x8000 == 0 { value } else { -value }
}

#[inline]
pub(super) fn rounded(value: f32) -> f32 {
    if !value.is_finite() || value == 0.0 {
        return 0.0;
    }
    full(magnitude(value)).copysign(value)
}

pub(crate) fn byte(x: f32, lo: f32, hi: f32) -> f32 {
    (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * 255.0).round()
}

#[test]
fn every_half_height_and_tie_keeps_its_word_and_boundary() {
    let height = |code: u32| {
        let exponent = (code >> 10) as i32;
        let fraction = code & 1023;
        let units = if exponent == 0 { fraction } else { fraction + 1024 };
        units as f32 * 2.0f32.powi(exponent.max(1) - 25)
    };
    for sign in [0, 0x8000] {
        let direction = if sign == 0 { 1.0 } else { -1.0 };
        for code in 1..=0x7bff {
            let value = height(code);
            for input in [value, (height(code - 1) + value) * 0.5] {
                assert_eq!(half(direction * input), sign | code);
                assert_eq!(rounded(direction * input), direction * value);
            }
        }
    }
    assert_eq!(half(-0.0), 0);
    assert_eq!(half(1e6), 0x7bff);
    assert_eq!(half(f32::INFINITY), 0);
}
