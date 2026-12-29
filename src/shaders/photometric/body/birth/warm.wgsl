// Glow of a black body over that of 5772 K. `m.warm`: hc / (wavelength k 5772 K) of the three bands, in the record of the march that takes this in.
fn em1(x: vec3f) -> vec3f { return select(exp(x) - 1.0, x * (1.0 + 0.5 * x), x < vec3f(1e-3)); }
fn glow(t: f32) -> vec3f { let x = min(m.warm.xyz * 5772.0 / t, vec3f(80.0)); return em1(min(m.warm.xyz, vec3f(80.0))) / em1(x) * select(vec3f(1.0), vec3f(0.0), x >= vec3f(80.0)); }
