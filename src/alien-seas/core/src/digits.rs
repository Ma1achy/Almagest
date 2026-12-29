//! The functions of single numbers as every other machine rounds them. The makers' programs gave the same islands on two processors, to the last body; this core did not: wasm brings its own `sinf` and its kin, a last digit off now and then, and
//! where a seat is drawn triangle by triangle one digit moves all seats after it. Here each is worked out in double and rounded once, which is what the makers' machines come to.
macro_rules! one { ($($n:ident $f:ident),*) => { $(#[no_mangle] pub extern "C" fn $n(x: f32) -> f32 { (x as f64).$f() as f32 })* } }
one!(sinf sin, cosf cos, tanf tan, asinf asin, acosf acos, atanf atan, sinhf sinh, coshf cosh, tanhf tanh, expf exp, exp2f exp2, expm1f exp_m1, logf ln, log1pf ln_1p, log2f log2, log10f log10, cbrtf cbrt);
#[no_mangle] pub extern "C" fn powf(x: f32, y: f32) -> f32 { (x as f64).powf(y as f64) as f32 }
#[no_mangle] pub extern "C" fn atan2f(y: f32, x: f32) -> f32 { (y as f64).atan2(x as f64) as f32 }
#[no_mangle] pub extern "C" fn hypotf(x: f32, y: f32) -> f32 { ((x as f64) * (x as f64) + (y as f64) * (y as f64)).sqrt() as f32 }
