const PACKED_BLACK = 0x01000000u;

fn pack_light(rgb: vec3f) -> u32 {
  let top = max(rgb.x,max(rgb.y,rgb.z));
  let e = i32((bitcast<u32>(top)>>23u)&255u)-126;
  if (!(top>0.) || e < -49 || e==129) { return PACKED_BLACK; }
  let scale = bitcast<f32>(u32(135-clamp(e,-49,76))<<23u);
  let q = vec3u(min(max(rgb,vec3f(0))*scale*vec3f(1,2,1)+.5,vec3f(255,511,255)));
  let word = (u32(min(e,76)+50)<<24u)|(q.x<<16u)|((q.y&255u)<<8u)|q.z;
  return word|((q.y>>8u)<<31u);
}

fn unpack_light(w: u32) -> vec3f {
  let scale = bitcast<f32>((((w>>24u)&127u)+69u)<<23u);
  let q = vec3f(f32((w>>16u)&255u),.5*f32(((w>>8u)&255u)|(((w>>31u)&1u)<<8u)),f32(w&255u));
  return q*scale;
}
