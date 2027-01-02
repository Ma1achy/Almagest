// #import ../../../../engine/render/volume/clouds/sky-sunvol.wgsl
@compute @workgroup_size(4, 8) fn stars(@builtin(global_invocation_id) g: vec3u) {
  let id = vec2u(2u * g.x, g.y) + sunFill.fromRect.xy;
  let n = sunFill.at.y;
  if (2u * g.x >= sunFill.fromRect.z || g.y >= sunFill.fromRect.z || id.x >= n || id.y >= n) { return; }
  let k = sunFill.at.w;
  let me = sunFill.at.x + (k * n + id.y) * n + id.x;
  var pair: vec2f;
  for (var i = 0u; i < 2u; i++) {
    pair[i] = sun_fill_at(sunFill.fromRect.w, id + vec2u(i, 0u), n, k);
  }
  toward[me >> 1u] = pack2x16float(min(pair, vec2f(6e4)));
}
