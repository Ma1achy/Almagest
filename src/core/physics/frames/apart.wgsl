// source: Dekker 1971, a place in two floats, a high part and what it leaves over; the Metal Shading Language Specification 1.6, D3D11 without "precise" and SPIR-V without NoContraction let a compiler reorder sums, and WGSL has no way to forbid it: (a - b) + (c - d) taken as (a + c) - (b + d) loses the low parts, half a metre at the radius of the Earth. The difference of the high parts, exact for places near each other (Sterbenz 1974), goes through a whole-number operation with a word that only the memory knows, always nought; no law of sums reaches across that
fn apart(high: vec3f, low: vec3f, fromHigh: vec3f, fromLow: vec3f, nought: f32) -> vec3f {
  let far = bitcast<vec3f>(bitcast<vec3u>(high - fromHigh) ^ vec3u(bitcast<u32>(nought)));
  return far + (low - fromLow);
}
