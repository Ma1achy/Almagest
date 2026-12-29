//! A number and its slope, carried together. Stands for the old program's complex step (Im f(x + i e) / e), whose answers are the same to rounding.
use std::ops::*;
#[derive(Clone, Copy, Debug)] pub struct D { pub re: f64, pub im: f64 }
pub fn c(re: f64) -> D { D { re, im: 0. } }
pub fn var(re: f64) -> D { D { re, im: 1. } }
impl D {
    pub fn sqrt(self) -> D { let s = self.re.sqrt(); D { re: s, im: if self.im == 0. { 0. } else { self.im / (2. * s) } } }
    pub fn exp(self) -> D { let e = self.re.exp(); D { re: e, im: self.im * e } }
    pub fn ln(self) -> D { D { re: self.re.ln(), im: self.im / self.re } }
    pub fn atan(self) -> D { D { re: self.re.atan(), im: self.im / (1. + self.re * self.re) } }
    pub fn sin(self) -> D { D { re: self.re.sin(), im: self.im * self.re.cos() } }
    pub fn cos(self) -> D { D { re: self.re.cos(), im: -self.im * self.re.sin() } }
    pub fn powf(self, p: f64) -> D { D { re: self.re.powf(p), im: self.im * p * self.re.powf(p - 1.) } }
    pub fn powi(self, p: i32) -> D { D { re: self.re.powi(p), im: self.im * p as f64 * self.re.powi(p - 1) } }
}
impl Add for D { type Output = D; fn add(self, o: D) -> D { D { re: self.re + o.re, im: self.im + o.im } } }
impl Sub for D { type Output = D; fn sub(self, o: D) -> D { D { re: self.re - o.re, im: self.im - o.im } } }
impl Mul for D { type Output = D; fn mul(self, o: D) -> D { D { re: self.re * o.re, im: self.re * o.im + self.im * o.re } } }
impl Div for D { type Output = D; fn div(self, o: D) -> D { let q = self.re / o.re; D { re: q, im: (self.im - q * o.im) / o.re } } }
impl Neg for D { type Output = D; fn neg(self) -> D { D { re: -self.re, im: -self.im } } }
impl Add<f64> for D { type Output = D; fn add(self, o: f64) -> D { D { re: self.re + o, im: self.im } } }
impl Sub<f64> for D { type Output = D; fn sub(self, o: f64) -> D { D { re: self.re - o, im: self.im } } }
impl Mul<f64> for D { type Output = D; fn mul(self, o: f64) -> D { D { re: self.re * o, im: self.im * o } } }
impl Div<f64> for D { type Output = D; fn div(self, o: f64) -> D { D { re: self.re / o, im: self.im / o } } }
impl Add<D> for f64 { type Output = D; fn add(self, o: D) -> D { o + self } }
impl Sub<D> for f64 { type Output = D; fn sub(self, o: D) -> D { D { re: self - o.re, im: -o.im } } }
impl Mul<D> for f64 { type Output = D; fn mul(self, o: D) -> D { o * self } }
impl Div<D> for f64 { type Output = D; fn div(self, o: D) -> D { c(self) / o } }
impl AddAssign for D { fn add_assign(&mut self, o: D) { *self = *self + o } }
impl SubAssign for D { fn sub_assign(&mut self, o: D) { *self = *self - o } }
