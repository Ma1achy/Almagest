fn row_pixel(x: i32, y: i32, flux: bool) -> vec4f {
  if (flux) { return radiance(vec2i(x,y)); }
  return src[idx(vec2i(x,y))];
}
fn row_child(k: i32, y: i32, flux: bool) -> vec4f {
  if (k >= size().x) { return row_pixel(k-size().x,y,flux); }
  return dst[idx(vec2i(k,y))];
}
fn prefix(gid: vec3u, flux: bool) {
  let y = i32(gid.x);
  if (y>=size().y) { return; }
  for (var i=size().x-1; i>0; i--) {
    dst[idx(vec2i(i,y))] = row_child(2*i,y,flux) + row_child(2*i+1,y,flux);
  }
}
@compute @workgroup_size(64)
fn prefix_flux(@builtin(global_invocation_id) gid: vec3u) { prefix(gid,true); }
@compute @workgroup_size(64)
fn prefix_rows(@builtin(global_invocation_id) gid: vec3u) { prefix(gid,false); }

fn row_node(k: i32, y: i32, flux: bool) -> vec4f {
  if (k >= size().x) { return row_pixel(k-size().x,y,flux); }
  return rows[idx(vec2i(k,y))];
}
fn row_sum(left: f32, right: f32, y: i32, flux: bool) -> vec4f {
  let a = clamp(left,0.,cfg[0].x);
  let b = clamp(right,0.,cfg[0].x);
  if (b <= a) { return vec4f(0); }
  if (i32(a) == i32(b)) { return (b-a)*row_pixel(i32(a),y,flux); }
  var sum = vec4f(0);
  if (fract(a)>0.) { sum += (1.-fract(a))*row_pixel(i32(a),y,flux); }
  if (fract(b)>0.) { sum += fract(b)*row_pixel(i32(b),y,flux); }
  var lo = i32(ceil(a))+size().x;
  var hi = i32(b)+size().x;
  while (lo < hi) {
    if ((lo & 1) != 0) { sum += row_node(lo,y,flux); lo++; }
    if ((hi & 1) != 0) { hi--; sum += row_node(hi,y,flux); }
    lo = lo >> 1u;
    hi = hi >> 1u;
  }
  return sum;
}
fn extendedChord(x: f32,y: i32,r: f32) -> vec3f {
  let width = cfg[0].x;
  var sum = row_sum(x-r,x+r,y,false).rgb;
  if (x<r) { sum += min(2.0*r,r-x)*row_pixel(0,y,false).rgb; }
  if (x+r>width) { sum += min(2.0*r,x+r-width)*row_pixel(i32(width)-1,y,false).rgb; }
  return sum;
}
