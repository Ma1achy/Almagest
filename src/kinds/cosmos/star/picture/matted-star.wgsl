fn sc_apply_star_life(
  baseNmgy: vec3f,
  b: Ball,
  d: vec3f,
  normal: vec3f,
  mu: f32,
  flags: u32,
  ax0: vec3f,
  ax1: vec3f,
  ax2: vec3f,
  h8: vec4f,
  h9: vec4f,
  h10: vec4f,
  h11: vec4f,
  h12: vec4f,
) -> vec3f {
  let coverMean = h11.w;
  if (coverMean <= 0.0) { return baseNmgy; }
  let hasSun = (flags & SC_FLAG_SUN) != 0u;
  if (hasSun) { sun_load(); }
  let localN = normalize(vec3f(dot(normal, ax0), dot(normal, ax1), dot(normal, ax2)));
  let away = b.dist / b.radius;
  let eyeCam = -b.dir * away;
  let rayO = vec3f(dot(eyeCam, ax0), dot(eyeCam, ax1), dot(eyeCam, ax2));
  let rayD = normalize(vec3f(dot(d, ax0), dot(d, ax1), dot(d, ax2)));
  let ray = b.dir * b.dist + normal * b.radius;
  let foot = length(ray) / (view.focal * b.radius) * view.grain;
  let matSeed = bitcast<u32>(h8.y);
  let cut = h8.z;
  let soft = h8.w;
  let days = h10.z;
  let rot = h10.w;
  let superSize = max(h12.x, 1e-3);
  let through = sl_mat_through(rayO, rayD, localN, mu, foot, matSeed, cut, soft, days, rot, superSize, hasSun);
  let cover = 1.0 - through;
  let taken = vec3f(h12.y, h12.z, h12.w);
  let warmth = vec3f(h9.w, h10.x, h10.y);
  let petrova = select(h9.xyz * cover, vec3f(0.0), (flags & SC_FLAG_THREADS) != 0u);
  return baseNmgy * (vec3f(1.0) - taken * cover) + warmth * (taken * cover) + petrova;
}
