// Three non-negative fluxes in 32 bits: 9, 8 and 8 bits of mantissa (green
// has the most) on a shared 7-bit exponent, from 2^-50 to 2^76. The error is
// below 0.4% of the brightest band. The exponent sits in bits 24..30 and never
// takes its end values, so the word also reads as an ordinary f32: no backend
// may flush or rewrite it as a denormal or NaN.
const PACKED_BLACK = 0x01000000u;

fn fit_light(value: vec3f, ceiling: f32) -> vec3f {
  let top = max(value.x,max(value.y,value.z));
  let light = max(value,vec3f(0));
  if (top <= ceiling) { return light; }
  return (light / top) * ceiling;
}

fn pack_light(rgb: vec3f) -> u32 {
  let top = max(rgb.x,max(rgb.y,rgb.z));
  // Bit tests, so NaN and infinity count as no light under fast maths too.
  let e = i32((bitcast<u32>(top)>>23u)&255u)-126;
  if (!(top>0.) || e < -49 || e==129) { return PACKED_BLACK; }
  let scale = bitcast<f32>(u32(135-clamp(e,-49,76))<<23u);
  var bands = max(rgb,vec3f(0))*scale;
  if (e >= 76) { bands = fit_light(bands,255.); }
  let q = vec3u(min(bands*vec3f(1,2,1)+.5,vec3f(255,511,255)));
  let word = (u32(min(e,76)+50)<<24u)|(q.x<<16u)|((q.y&255u)<<8u)|q.z;
  // The ninth bit of green is the sign.
  return word|((q.y>>8u)<<31u);
}

fn unpack_light(w: u32) -> vec3f {
  let scale = bitcast<f32>((((w>>24u)&127u)+69u)<<23u);
  let q = vec3f(f32((w>>16u)&255u),.5*f32(((w>>8u)&255u)|(((w>>31u)&1u)<<8u)),f32(w&255u));
  return q*scale;
}
