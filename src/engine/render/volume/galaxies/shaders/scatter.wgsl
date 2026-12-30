const GAL_DUST_MASS_PER_H: f32 = 1.398e-26;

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
// source: e0d9805e3 starlight.wgsl toward_eye: starlight after the mean dust, scattered by dust, and Draine and Li (2007) for its own warmth. For one unit of dust depth. A galaxy too small on the picture for its table warms its dust by eight groups of stars and scatters nothing yet.
fn galDustLight(base: u32, colour: u32, p: vec3f, rayDir: vec3f) -> vec3f {
  let extinction = volume_store[colour + GALAXY_COLOUR_EXTINCTION].xyz;
  let albedo = volume_store[colour + GALAXY_COLOUR_ALBEDO];
  let phase = volume_store[colour + GALAXY_COLOUR_PHASE];
  let warm = volume_store[colour + GALAXY_COLOUR_WARM];
  if (albedo.w <= 0.0 && warm.z <= 0.0) { return vec3f(0.0); }
  var lit = GalLitDust(vec3f(0.0), 0.0);
  if (volume_store[colour + GALAXY_COLOUR_LIT].x > 0.0) {
    lit = galLitDust(base, colour, p, rayDir, phase.xyz);
  } else if (warm.z > 0.0) {
    for (var g = 0u; g < galHeadU(base, GALAXY_HEAD_PARTS).z; g++) {
      let centre = galHead(base, GALAXY_HEAD_GROUPS + g);
      let away = p - centre.xyz;
      lit.absorbed += volume_store[colour + GALAXY_COLOUR_GROUPS + g].w / (dot(away, away) + centre.w * centre.w);
    }
  }
  var given = extinction * albedo.xyz * lit.seen * (albedo.w / (4.0 * GAL_PI));
  if (warm.z > 0.0) { given += galDustIrEmit(colour, warm.x * warm.y * lit.absorbed / (4.0 * GAL_PI), warm.x * lit.absorbed / (4.0 * GAL_PI), phase.w); }
  return given;
}
