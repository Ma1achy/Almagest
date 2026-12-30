// source: good-march stellar-field.wgsl & Sormani et al. 2022 boxy bulge + Prugniel-Simien Sersic.
fn galBulgeDensity(base: u32, p: vec3f, voxel: f32, dz: f32, accepted: bool) -> f32 {
  let bar = galHead(base, GALAXY_HEAD_STELLAR_BAR);
  let bulge = galHead(base, GALAXY_HEAD_STELLAR_BULGE);
  let fit = galHead(base, GALAXY_HEAD_BULGE_FIT);
  let x = dot(p.xy, bar.xy);
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let s = max(0.015, bulge.x / 1.678);
  var dens = 0.0;
  if (bulge.w > 0.0) {
    if (accepted) {
      let elong = mix(1.0, 1.26, bulge.w);
      let v = vec2f(x / elong, y * elong) / s;
      let box = mix(length(v), sqrt(length(v * v)), bulge.w);
      let height = max(0.005, 2.0 * s * bulge.y * (1.0 - 0.25 * bulge.w));
      let split = bulge.w * 1.85 * s * tanh(min(10.0, dot(v, v))) * exp(-0.012 * box * box);
      let vert = galSheet(p.z, height + 0.5 * split, dz);
      dens += bulge.w * exp(-box) * vert / (mix(6.283185, 7.4163, bulge.w) * s * s);
    } else {
      let zs = 1.272 * s * max(0.05, bulge.y);
      let z1 = sqrt(zs * zs + 0.037 * dz * dz);
      let q = vec3f(x / (0.883 * s), y / (0.706 * s), p.z / z1);
      let t = exp(-exp2(0.4365 * log2(max(dot(q, q), 1e-12))));
      let arm = x / (1.353 * s) + vec2f(0.409, -0.409) * q.z;
      let cross = exp(-arm * arm - (y * y) / (0.714 * s * s));
      let peanut = 2.0 * t / (1.0 + t * t) * (1.0 + 0.626 * (cross.x + cross.y)) * exp(-dot(p, p) / (62.0 * s * s)) / (55.54 * s * s * z1);
      dens += bulge.w * peanut;
    }
  }
  if (bulge.w < 1.0) {
    let re = max(0.025, bulge.x);
    let flat = max(0.2, bulge.y);
    let rb = max(0.35 * voxel, length(vec3f(p.xy, p.z / flat))) / re;
    let lrb = log2(max(rb, 1e-6));
    let sph = max(fit.z * exp2((-1.44269504089 * fit.x) * exp2(lrb / max(bulge.z, 0.5)) - fit.y * lrb) - fit.w, 0.0) / (flat * re * re * re);
    dens += (1.0 - bulge.w) * sph;
  }
  return dens;
}

// source: Gadotti 2011 generalised-ellipse bar plus optional round lens.
fn galBarDensity(base: u32, p: vec3f, dz: f32, accepted: bool, hasLens: bool) -> f32 {
  let bar = galHead(base, GALAXY_HEAD_STELLAR_BAR);
  let bulge = galHead(base, GALAXY_HEAD_STELLAR_BULGE);
  let disc = galHead(base, GALAXY_HEAD_STELLAR_DISC);
  let lens = galHead(base, GALAXY_HEAD_LENS_PARAMS);
  let major = max(0.04, bar.z);
  let u = abs(dot(p.xy, bar.xy)) / major;
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let s = max(0.015, bulge.x / 1.678);
  let hzBase = mix(0.72, 0.4, bulge.w) * max(0.01, disc.x);
  var barLight = 0.0;
  if (u < 1.0) {
    let minor = max(0.025, bar.w);
    if (accepted) {
      let lobe = 0.25 * major * bulge.w * tanh(min(10.0, dot(p.xy, p.xy) / (s * s))) * exp(-4.0 * u * u);
      let wings = galSheet(p.z, hzBase + 0.5 * lobe, dz);
      barLight = (1.0 - u * u) * exp(-abs(y) / minor) * wings / (2.666667 * major * minor);
    } else {
      let a = log2(max(vec2f(u, abs(y) / minor), vec2f(1e-6)));
      let e = exp2(2.7 * a.x) + exp2(2.7 * a.y);
      if (e < 1.0) {
        let light = exp(-2.904 * pow(e, 0.514403)) - 0.0548;
        let hz = hzBase * GAL_SECH2_CONV;
        let r2 = dot(p.xy, p.xy) / (major * major);
        let wings = galSheet(p.z, hz + bulge.w * max(0.12 * major - hz, 0.0) * (1.0 - exp(-25.0 * r2)) * exp(-7.98 * r2 * r2 * sqrt(r2)), dz);
        barLight = light * wings / (0.65276 * major * minor);
      }
    }
  }
  if (hasLens && lens.y > 0.0) {
    let lr = max(0.1, lens.x);
    let q = length(p.xy) / lr;
    let lensFace = exp(-q * q * 1.45) * (1.0 - smoothstep(0.85, 1.35, q)) / (2.17 * lr * lr);
    let lensVert = galSheet(p.z, hzBase * 1.25, dz);
    barLight = mix(barLight, lensFace * lensVert, lens.y);
  }
  return barLight;
}

fn galHaloDensity(base: u32, p: vec3f, voxel: f32) -> f32 {
  let geom = galHead(base, GALAXY_HEAD_HALO_GEOM);
  let fit = galHead(base, GALAXY_HEAD_HALO_FIT);
  let re = max(0.1, geom.x);
  let flat = max(0.2, geom.y);
  let rh = max(0.35 * voxel, length(vec3f(p.xy, p.z / flat))) / re;
  let lrh = log2(max(rh, 1e-6));
  let density = max(fit.z * exp2((-1.44269504089 * fit.x) * exp2(lrh / max(geom.z, 0.5)) - fit.y * lrh) - fit.w, 0.0);
  return density / (flat * re * re * re);
}

struct GalLayers {
  old: f32,
  young: f32,
  heights: vec4f,
}

fn galLayers(base: u32, p: vec3f, height: f32, accepted: bool) -> GalLayers {
  let disc = galHead(base, GALAXY_HEAD_STELLAR_DISC);
  if (accepted) {
    let r = length(p.xy);
    let past = max(r - 1.0, 0.0);
    let warp = disc.y * 0.1 * past * past * (p.y * cos(disc.z) - p.x * sin(disc.z)) / max(r, 1e-6);
    return GalLayers(p.z - warp, p.z - warp, vec4f(0.68, 0.68, 0.25, 0.25) * height);
  }
  let uv = (p.xy / galHead(base, GALAXY_HEAD_MAP_EXTENTS).y + 1.0) * 0.5;
  var layer = vec4f(0.0, 0.0, 0.25 * height, 0.45 * height);
  if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
    layer = galSampleLevel(base + galHeadU(base, GALAXY_HEAD_MAPS).w, galHeadU(base, GALAXY_HEAD_MAP_SIZES).w, uv, false);
  }
  let young = max(0.16 * height, layer.z);
  return GalLayers(p.z - layer.y, p.z - layer.x, vec4f(0.68 * height, max(0.35 * height, layer.w), young, max(0.12 * height, young)));
}

// source: the star map holds four whole surfaces, each with an integral of one: old, middle or inner old, young, knots or inner young.
fn galStarlight(base: u32, colour: u32, p: vec3f, foot: f32, dz: f32) -> vec3f {
  let style = galHeadU(base, GALAXY_HEAD_PLACE).w;
  let accepted = (style & GAL_STYLE_ACCEPTED) != 0u;
  let height = galHead(base, GALAXY_HEAD_STELLAR_DISC).x;
  let layers = galLayers(base, p, height, accepted);
  let r = length(p.xy);
  let thick = exp(-r / 0.423) * select(galSlab(layers.old, 2.15 * height, dz), galSheet(layers.old, 2.15 * height, dz), accepted) / (6.283185 * 0.423 * 0.423);
  let spectra = colour + GALAXY_COLOUR_POPULATIONS;
  var j = volume_store[spectra + 4u].xyz * thick;

  if (min(abs(layers.old), abs(layers.young)) < 8.0 * height + dz) {
    let half = galHead(base, GALAXY_HEAD_MAP_EXTENTS).x;
    let uv = (p.xy / half + 1.0) * 0.5;
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
      let size = galHeadU(base, GALAXY_HEAD_MAP_SIZES);
      let lod = log2(max(foot * f32(size.y) / (2.0 * half), 1.0));
      let surface = galSampleMip(base + galHeadU(base, GALAXY_HEAD_MAPS).z, size.y, size.z, uv, lod, false);
      let first = select(galSlab(layers.old, layers.heights.x, dz), galSheet(layers.old, layers.heights.x, dz), accepted);
      j += volume_store[spectra + 3u].xyz * (surface.x * first)
        + volume_store[spectra + 6u].xyz * (surface.y * galSheet(layers.old, layers.heights.y, dz))
        + volume_store[spectra + 5u].xyz * (surface.z * galSheet(layers.young, layers.heights.z, dz))
        + volume_store[spectra + 7u].xyz * (surface.w * galSheet(layers.young, layers.heights.w, dz));
    }
  }

  j += volume_store[spectra].xyz * galBulgeDensity(base, p, foot, dz, accepted);
  let bar = galBarDensity(base, p, dz, accepted, (style & GAL_STYLE_LENS) != 0u);
  if (bar > 0.0) { j += volume_store[spectra + 2u].xyz * bar; }
  j += volume_store[spectra + 1u].xyz * galHaloDensity(base, p, foot);
  return j;
}

// source: Navarro, Frenk and White (1997), density of a dark halo, in the blue it is shown in.
fn galDarkMatter(base: u32, p: vec3f) -> vec3f {
  let mass = max(galHead(base, GALAXY_HEAD_SHADOW_EXT).y, 0.05);
  let x = max(length(p), 0.05) / (1.6 * pow(mass, 0.333));
  return vec3f(0.12, 0.35, 0.85) * (0.04 * mass / (x * (1.0 + x) * (1.0 + x)));
}
