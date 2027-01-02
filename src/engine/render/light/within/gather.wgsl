struct WithinGather {
  radiance: vec3f,
  taps: u32,
}

fn within_diffuse(base: u32, flags: u32) -> vec3f {
  let fraction = vec3u(flags >> 7u, flags >> 14u, flags >> 21u) & vec3u(127u);
  return surface_grid[base + 3u].xyz * (vec3f(fraction) / 127.0);
}

fn within_gather(pixel: vec2u, size: vec2u, base: u32, flags: u32) -> WithinGather {
  let reflected = surface_grid[base + 3u].xyz;
  let view = (flags >> 4u) & 7u;
  if ((flags & 4u) == 0u || view == 5u) { return WithinGather(reflected, 0u); }
  let rg = bitcast<u32>(surface_grid[base + 2u].w);
  let bp = bitcast<u32>(surface_grid[base + 3u].w);
  let radiusPx = bitcast<vec3f>(vec3u(rg << 16u, rg & 0xffff0000u, bp << 16u));
  let pixelM = bitcast<f32>(bp & 0xffff0000u);
  let thicknessM = surface_grid[base + 4u].w;
  if (view == 2u) { return WithinGather(radiusPx, 0u); }
  if (view == 3u) { return WithinGather(vec3f(thicknessM), 0u); }
  if (view == 4u) { return WithinGather(select(vec3f(1,0,0), vec3f(0,0,1), (flags & 8u) != 0u), 0u); }
  let centre = surface_grid[base];
  let normal = surface_grid[base + 1u].xyz;
  let local = within_diffuse(base, flags);
  var gathered = local;
  var taps = 0u;
  for (var band = 0u; band < 3u; band++) {
    let radius = radiusPx[band];
    // source: Christensen & Burley (2015), radial PDF 1/4 Exp(d) + 3/4 Exp(3d). Equal-probability strata and golden-angle azimuth.
    if (radius <= 0.5 / (3.0 * (1.0 + log(12.0)))) { continue; }
    var sum = 0.0;
    var weight = 0.0;
    var previous = 0.0;
    for (var i = 0u; i < 16u; i++) {
      let broad = i >= 4u;
      // source: mean of -log(u) in stratum j of n = 1 + log(n) + (j-1) log(j-1) - j log(j).
      if (i == 4u) { previous = 0.0; }
      let j = select(f32(i) + 1.0, f32(i) - 3.0, broad);
      let upper = j * log(j);
      let mean = 1.0 + select(log(4.0), log(12.0), broad) + previous - upper;
      previous = upper;
      let distancePx = radius * select(1.0, 3.0, broad) * mean;
      let angle = 2.39996323 * f32(i);
      let offset = vec2f(cos(angle), sin(angle)) * distancePx;
      let pos = vec2f(pixel) + offset;
      let start = vec2i(floor(pos));
      let part = fract(pos);
      if (distancePx <= 0.5) {
        sum += local[band];
        weight += 1.0;
        continue;
      }
      // source: linear pixel reconstruction with the inner half pixel assigned to the centre sample.
      let share = min(1.0, 2.0 * distancePx - 1.0);
      sum += local[band] * (1.0 - share);
      weight += 1.0 - share;
      for (var corner = 0u; corner < 4u; corner++) {
        let delta = vec2i(i32(corner & 1u), i32(corner >> 1u));
        let samplePx = start + delta;
        if (any(samplePx < vec2i(0)) || any(samplePx >= vec2i(size))) { continue; }
        let other = 5u * (u32(samplePx.y) * size.x + u32(samplePx.x));
        taps++;
        let neighbour = surface_grid[other];
        if (bitcast<u32>(neighbour.w) != bitcast<u32>(centre.w)) { continue; }
        let plane = surface_grid[other + 1u];
        let otherFlags = bitcast<u32>(plane.w);
        if ((otherFlags & 12u) != (flags & 12u)) { continue; }
        let alignment = max(0.0, dot(normal, plane.xyz));
        let separationM = length(vec2f(samplePx) - vec2f(pixel)) * pixelM;
        if (abs(neighbour.x - centre.x) > separationM + pixelM) { continue; }
        let bilinear = 1.0 - abs(part - vec2f(delta));
        let w = share * bilinear.x * bilinear.y * alignment;
        sum += w * within_diffuse(other, otherFlags)[band];
        weight += w;
      }
    }
    if (weight > 0.0) { gathered[band] = sum / weight; }
  }
  if (view == 1u) { return WithinGather(gathered, taps); }
  return WithinGather(reflected - local + gathered, taps);
}
