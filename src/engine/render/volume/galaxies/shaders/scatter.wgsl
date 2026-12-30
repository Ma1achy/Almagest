const GAL_DUST_MASS_PER_H: f32 = 1.398e-26;

fn galShadowColumn(p: vec3f, c: vec3f, coldH: f32) -> f32 {
  let r = length(c - p);
  if (r <= 1e-6) { return 0.0; }
  let dz = c.z - p.z;
  let h = max(coldH, 1e-5);
  var mean = 1.0;
  if (abs(dz) < 0.01 * h) {
    mean = galSech2(0.5 * (p.z + c.z), h);
  } else {
    let a = clamp(0.906899682 * p.z / h, -20.0, 20.0);
    let b = clamp(0.906899682 * c.z / h, -20.0, 20.0);
    mean = 0.5 * (tanh(b) - tanh(a)) / dz;
  }
  return max(0.001, r * mean);
}

fn galReadShadowPair(shadowBase: u32, dims: vec3u, rel: vec3f) -> array<vec4f, 2> {
  let c = clamp(rel * vec3f(dims) - vec3f(0.5), vec3f(0.0), vec3f(dims) - vec3f(1.0001));
  let i0 = vec3u(c);
  let i1 = min(i0 + vec3u(1u), dims - vec3u(1u));
  let f = c - vec3f(i0);
  var out0 = vec4f(0.0);
  var out1 = vec4f(0.0);
  for (var dz = 0u; dz < 2u; dz++) {
    let wz = select(1.0 - f.z, f.z, dz == 1u);
    let iz = select(i0.z, i1.z, dz == 1u);
    for (var dy = 0u; dy < 2u; dy++) {
      let wy = select(1.0 - f.y, f.y, dy == 1u);
      let iy = select(i0.y, i1.y, dy == 1u);
      for (var dx = 0u; dx < 2u; dx++) {
        let wx = select(1.0 - f.x, f.x, dx == 1u);
        let ix = select(i0.x, i1.x, dx == 1u);
        let cell = ((iz * dims.y + iy) * dims.x + ix) * 2u;
        let w = wx * wy * wz;
        out0 += volume_store[shadowBase + cell] * w;
        out1 += volume_store[shadowBase + cell + 1u] * w;
      }
    }
  }
  return array<vec4f, 2>(out0, out1);
}

fn galDustIrEmit(colour: u32, pAbs: f32, power: f32, qPah: f32) -> vec3f {
  let dirBase = colour + GALAXY_COLOUR_DUST_IR;
  let h = volume_store[dirBase + 61u];
  let nq = u32(h.y);
  let nu = u32(h.z);
  if (nq < 2u || nu < 2u) { return vec3f(0.0); }
  let logU = log2(max(pAbs * GAL_DUST_MASS_PER_H / max(h.x, 1e-30), 1e-30)) * 0.30103;
  var qi = 0u;
  var qf = 0.0;
  let qLo = volume_store[dirBase + 56u].x;
  let qHi = volume_store[dirBase + 56u + ((nq - 1u) >> 2u)][(nq - 1u) & 3u];
  let qv = clamp(qPah, qLo, qHi);
  for (var k = 1u; k < nq; k++) {
    let node = volume_store[dirBase + 56u + (k >> 2u)][k & 3u];
    if (node >= qv || k == nq - 1u) {
      let prev = volume_store[dirBase + 56u + ((k - 1u) >> 2u)][(k - 1u) & 3u];
      qi = k - 1u;
      qf = clamp((qv - prev) / max(node - prev, 1e-12), 0.0, 1.0);
      break;
    }
  }
  var ui = 0u;
  var uf = 0.0;
  let uLo = volume_store[dirBase + 58u].x;
  let uHi = volume_store[dirBase + 58u + ((nu - 1u) >> 2u)][(nu - 1u) & 3u];
  let uv = clamp(logU, uLo, uHi);
  for (var k = 1u; k < nu; k++) {
    let node = volume_store[dirBase + 58u + (k >> 2u)][k & 3u];
    if (node >= uv || k == nu - 1u) {
      let prev = volume_store[dirBase + 58u + ((k - 1u) >> 2u)][(k - 1u) & 3u];
      ui = k - 1u;
      uf = clamp((uv - prev) / max(node - prev, 1e-12), 0.0, 1.0);
      break;
    }
  }
  let a = mix(volume_store[dirBase + ui * nq + qi].xyz, volume_store[dirBase + ui * nq + qi + 1u].xyz, qf);
  let b = mix(volume_store[dirBase + (ui + 1u) * nq + qi].xyz, volume_store[dirBase + (ui + 1u) * nq + qi + 1u].xyz, qf);
  return mix(a, b, uf) * power;
}
// source: good-march vt-sample.wgsl vt_emit3, eight shadowed groups of stars scattered by dust, and Draine and Li (2007) for its own warmth. For one unit of dust depth.
fn galDustLight(base: u32, colour: u32, p: vec3f, rayDir: vec3f, coldH: f32) -> vec3f {
  let extinction = volume_store[colour + GALAXY_COLOUR_EXTINCTION].xyz;
  let albedo = volume_store[colour + GALAXY_COLOUR_ALBEDO];
  let phase = volume_store[colour + GALAXY_COLOUR_PHASE];
  let warm = volume_store[colour + GALAXY_COLOUR_WARM];
  if (albedo.w <= 0.0 && warm.z <= 0.0) { return vec3f(0.0); }
  let dims = galHeadU(base, GALAXY_HEAD_SHADOW_DIMS);
  let halfXy = galHead(base, GALAXY_HEAD_SHADOW_DIMS).w;
  let z = clamp(p.z / galHead(base, GALAXY_HEAD_SHADOW_EXT).x, -1.0, 1.0);
  let at = vec3f(p.xy / halfXy, sign(z) * pow(abs(z), 0.4)) * 0.5 + 0.5;
  let parts = galHeadU(base, GALAXY_HEAD_PARTS);
  let shadow = galReadShadowPair(base + parts.y, dims.xyz, at);
  var scattered = vec3f(0.0);
  var absorbed = 0.0;
  for (var g = 0u; g < parts.w; g++) {
    let centre = galHead(base, GALAXY_HEAD_GROUPS + g);
    let light = volume_store[colour + GALAXY_COLOUR_GROUPS + g];
    let away = p - centre.xyz;
    let dist2 = dot(away, away) + centre.w * centre.w;
    let depth = shadow[g >> 2u][g & 3u] * galShadowColumn(p, centre.xyz, coldH);
    let seen = 1.0 / (4.0 * GAL_PI * dist2);
    scattered += light.xyz * (seen * 4.0 * GAL_PI) * phase_hg3(vec3f(dot(away, -rayDir) / sqrt(max(dist2, 1e-8))), phase.xyz) * exp(-min(extinction * depth, vec3f(40.0)));
    absorbed += light.w * seen * exp(-min(depth, 40.0));
  }
  var bounced = extinction * albedo.xyz * scattered * albedo.w;
  if (warm.z > 0.0) { bounced += galDustIrEmit(colour, warm.x * warm.y * absorbed, warm.x * absorbed, phase.w); }
  return bounced;
}
