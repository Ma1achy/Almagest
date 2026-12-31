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

const GAL_LENS_AREA: f32 = 0.60006175;
fn galLensAxis(q: f32) -> f32 { return min(0.95, 0.74 * sqrt(q / 0.37)); }
fn galBarPart(u: f32, v: f32, c: f32) -> f32 {
  let a = log2(max(vec2f(u, v), vec2f(1e-6)));
  let e = exp2(c * a.x) + exp2(c * a.y);
  if (e >= 1.0) { return 0.0; }
  return exp(-2.904 * pow(e, 1.0 / (0.72 * c))) - 0.0548;
}

// source: e0d9805e3 stellar-field.wgsl al_bar, the slender bar of the accepted look, and cloud/galaxy-real bar_density, Gadotti (2011) generalised ellipse with a rounder lens inside it, .4 of the light (makers/cosmos/galaxy/physics/stellar/bar.ts).
fn galBarDensity(base: u32, p: vec3f, dz: f32, slim: bool) -> f32 {
  let bar = galHead(base, GALAXY_HEAD_STELLAR_BAR);
  let bulge = galHead(base, GALAXY_HEAD_STELLAR_BULGE);
  let major = max(0.04, bar.z);
  let x = dot(p.xy, bar.xy);
  let u = abs(x) / major;
  if (u >= 1.0) { return 0.0; }
  let y = dot(p.xy, vec2f(-bar.y, bar.x));
  let minor = max(0.025, bar.w);
  let disc = galHead(base, GALAXY_HEAD_STELLAR_DISC);
  let hz = mix(0.72, 0.4, bulge.w) * max(0.01, disc.x);
  // source: backup/asymmetry stellar-field.wgsl, a bar's ends need not be alike.
  let ends = 1.0 + disc.y * (x / major) * smoothstep(0.62, 0.9, u);
  if (slim) {
    let s = max(0.015, bulge.x / 1.678);
    let lobe = 0.25 * major * bulge.w * tanh(min(10.0, dot(p.xy, p.xy) / (s * s))) * exp(-4.0 * u * u);
    return ends * (1.0 - u * u) * exp(-abs(y) / minor) * galSheet(p.z, hz + 0.5 * lobe, dz) / (2.666667 * major * minor);
  }
  let axis = minor / major;
  let v = abs(y) / major;
  let lens = galLensAxis(axis);
  let light = 0.6 * galBarPart(u, v / (0.8 * axis), 2.7) / (0.65276 * 0.8 * axis) + 0.4 * galBarPart(2.0 * u, 2.0 * v / lens, 2.05) / (GAL_LENS_AREA * 0.25 * lens);
  if (light <= 0.0) { return 0.0; }
  let thin = hz * GAL_SECH2_CONV;
  let r2 = dot(p.xy, p.xy) / (major * major);
  let wings = galSheet(p.z, thin + bulge.w * max(0.12 * major - thin, 0.0) * (1.0 - exp(-25.0 * r2)) * exp(-7.98 * r2 * r2 * sqrt(r2)), dz);
  return ends * light * wings / (major * major);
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

// source: e0d9805e3 stellar-field.wgsl own_layer, few groups of young stars stand over one place, each at its own height.
fn galOwnLayer(light: vec2f, tall: vec4f, lay: vec4f) -> vec4f {
  let at = tall.xz / max(light, vec2f(1e-9));
  let wide = sqrt(max(tall.yw / max(light, vec2f(1e-9)) - at * at, vec2f(0.01))) / 0.9069;
  let known = vec2<bool>(tall.y > 0.0, tall.w > 0.0);
  let middle = lay.x + lay.z * select(vec2f(0.0), at, known);
  let high = lay.z * select(vec2f(1.0), wide, known);
  return vec4f(middle.x, high.x, middle.y, high.y);
}

// source: OURS, the part of the starlight last asked for that comes from stars under 100 Myr
var<private> gal_young_light: vec3f;

fn galStarStand(base: u32, uv: vec2f, foot: f32, half: f32) -> vec4f {
  let tall = galHeadU(base, GALAXY_HEAD_STAR_MAPS);
  return galSampleMip(base + tall.x, tall.y, tall.z, uv, log2(max(foot * f32(tall.y) / (2.0 * half), 1.0)), false);
}

// source: e0d9805e3 stellar-field.wgsl disc_density, al_disc and stellar_emissivity. The star map holds old stars, knots, the skirt and middle-aged stars or the pattern of young ones, the layer map the planes and heights of gas and stars.
fn galStarlight(base: u32, colour: u32, p: vec3f, foot: f32, slant: f32, dz: f32, keeps: vec4f) -> vec3f {
  let style = galHeadU(base, GALAXY_HEAD_PLACE).w;
  let accepted = (style & GAL_STYLE_ACCEPTED) != 0u;
  let h = galHead(base, GALAXY_HEAD_STELLAR_DISC).x;
  let halves = galHead(base, GALAXY_HEAD_MAP_EXTENTS).xy;
  let half = halves.x;
  let uv = (p.xy / half + 1.0) * 0.5;
  let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  let maps = galHeadU(base, GALAXY_HEAD_MAPS);
  let size = galHeadU(base, GALAXY_HEAD_MAP_SIZES);
  let lay = galSampleLevel(base + maps.w, 0u, size.w, clamp((p.xy / halves.y + 1.0) * 0.5, vec2f(0.0), vec2f(1.0)), false);
  let r = length(p.xy);
  let z = p.z - lay.y;
  let spectra = colour + GALAXY_COLOUR_POPULATIONS;
  let thick = exp(-r / 0.423) * select(galSlab(z, 2.15 * h, dz), galSheet(z, 2.15 * h, dz), accepted) / (6.283185 * 0.423 * 0.423);
  gal_young_light = vec3f(0.0);
  var j = volume_store[spectra + 4u].xyz * thick;
  if (inside && min(abs(z), abs(p.z - lay.x)) < 8.0 * h + dz) {
    let finer = f32(size.y) / (2.0 * half);
    let lod = log2(max(foot * finer, 1.0));
    let surf = galSampleMip(base + maps.z, size.y, size.z, uv, lod, false);
    var young = vec2f(0.0);
    if (surf.y + surf.z > 0.0) {
      // source: cloud/galaxy-real dust-volume-march.wgsl star_local: the map holds no heights, so the young are read no finer than their layer is thick across the ray, or each group stands upright
      let wide = select(1.2 * lay.z * slant, 0.0, accepted);
      let soft = max(lod, log2(max(wide * finer, 1.0)));
      var groups = surf.yz;
      if (soft > lod) { groups = galSampleMip(base + maps.z, size.y, size.z, uv, soft, false).yz; }
      let own = galOwnLayer(groups, galStarStand(base, uv, max(foot, wide), half), lay);
      young = groups * vec2f(galSheet(p.z - own.x, own.y, dz), galSheet(p.z - own.z, own.w, dz));
    }
    if (accepted) {
      let inner = exp(-r / 0.55);
      let field = surf.x * galSheet(z, 0.68 * h, dz);
      if ((style & GAL_STYLE_PLACED) == 0u) {
        let pattern = surf.w * galSheet(z, 0.25 * h, dz);
        young = vec2f(pattern * (1.0 - inner) / 0.75, 4.0 * pattern * inner);
      }
      j += volume_store[spectra + 3u].xyz * (keeps.x * field * (1.0 - inner) / 0.75) + volume_store[spectra + 6u].xyz * (keeps.w * 4.0 * field * inner);
    } else {
      j += volume_store[spectra + 3u].xyz * (keeps.x * surf.x * galSlab(z, 0.68 * h, dz)) + volume_store[spectra + 6u].xyz * (keeps.w * surf.w * galSheet(z, lay.w, dz));
    }
    gal_young_light = volume_store[spectra + 5u].xyz * (keeps.y * young.x) + volume_store[spectra + 7u].xyz * (keeps.z * young.y);
    j += gal_young_light;
  }
  j += volume_store[spectra].xyz * galBulgeDensity(base, p, foot, dz, accepted);
  let bar = galBarDensity(base, p, dz, (style & GAL_STYLE_SLIM_BAR) != 0u);
  if (bar > 0.0) { j += volume_store[spectra + 2u].xyz * bar; }
  return j + volume_store[spectra + 1u].xyz * galHaloDensity(base, p, foot);
}

// source: Navarro, Frenk and White (1997), density of a dark halo, in the blue it is shown in.
fn galDarkMatter(base: u32, p: vec3f) -> vec3f {
  let mass = max(galHead(base, GALAXY_HEAD_HALO_EXT).x, 0.05);
  let x = max(length(p), 0.05) / (1.6 * pow(mass, 0.333));
  return vec3f(0.12, 0.35, 0.85) * (0.04 * mass / (x * (1.0 + x) * (1.0 + x)));
}
