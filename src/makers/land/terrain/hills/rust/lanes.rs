use std::arch::wasm32::*;
use std::ops::{Add, AddAssign, Div, Mul, Sub};

#[derive(Clone, Copy)]
pub struct Wide(v128);

impl Wide {
    pub const COUNT: usize = 2;

    pub fn zero() -> Self {
        Self(f64x2(0.0, 0.0))
    }

    pub fn read(f: impl Fn(usize) -> f64) -> Self {
        Self(f64x2(f(0), f(1)))
    }

    pub fn values(self) -> [f64; Self::COUNT] {
        [f64x2_extract_lane::<0>(self.0), f64x2_extract_lane::<1>(self.0)]
    }

    pub fn floor(self) -> Self {
        Self(f64x2_floor(self.0))
    }

    pub fn pick(table: &[f64], h: [usize; Self::COUNT], offset: usize) -> Self {
        Self::read(|i| table[offset + h[i]])
    }

    pub fn corners(x: Self, y: Self, z: Self, at: impl Fn(f64, f64, f64, usize) -> usize) -> [[usize; Self::COUNT]; 8] {
        let [x, y, z] = [x, y, z].map(Self::values);
        std::array::from_fn(|i| std::array::from_fn(|lane| at(x[lane], y[lane], z[lane], i)))
    }
}

macro_rules! operation {
    ($op:ident, $method:ident, $simd:ident) => {
        impl $op for Wide {
            type Output = Wide;
            fn $method(self, rhs: Wide) -> Wide { Wide($simd(self.0, rhs.0)) }
        }
        impl $op<f64> for Wide {
            type Output = Wide;
            fn $method(self, rhs: f64) -> Wide { Wide($simd(self.0, f64x2(rhs, rhs))) }
        }
        impl $op<Wide> for f64 {
            type Output = Wide;
            fn $method(self, rhs: Wide) -> Wide { Wide($simd(f64x2(self, self), rhs.0)) }
        }
    };
}
operation!(Add, add, f64x2_add);
operation!(Sub, sub, f64x2_sub);
operation!(Mul, mul, f64x2_mul);
operation!(Div, div, f64x2_div);
impl AddAssign for Wide {
    fn add_assign(&mut self, rhs: Self) { *self = *self + rhs; }
}
