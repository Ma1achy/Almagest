// Starlight on dust, the two cheap passes (host: engine/volume/starlight.ts).
//   to_bands    when the bands or the galaxy change: the table's age groups and
//               opacities weighted into the picture's three bands (each galaxy at its own redshift), and into the
//               power the dust absorbs. The absorbed power takes the
//               catalogue's own spectrum, never the displayed bands.
//   toward_eye  when the eye or the bands change: light scattered toward the
//               eye and the dust's infrared, on the eye's table.
// #import ./starlight-table.wgsl
// #import ./starlight-view.wgsl

struct SfBands {
  // Light of each population with the stars of its compact H II regions, over its own (per galaxy, 8 each).
  gain: array<vec4f, 8>,
  // Absorbed power per unit of light received, over the total luminosity:
  // [group], two vectors over the eight opacities of heat_k.
  heat: array<vec4f, 8>,
  heat_k: array<vec4f, 2>,
  // x total luminosity of the scene's stars (1e6 L_sun)
  total: vec4f,
  // The part of heat given back as the dust's red glow, laid out the same.
  glow: array<vec4f, 8>,
}
@group(0) @binding(0) var<storage, read> sf_moments_in: array<u32>;
@group(0) @binding(1) var<storage, read> peak: array<u32, 256>;
@group(0) @binding(2) var<uniform> sb: SfBands;
@group(0) @binding(3) var out_bands: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var t_bands: texture_3d<f32>;
@group(0) @binding(5) var s_phase: sampler;                  // x repeats, y and z clamp
@group(0) @binding(6) var out_eye: texture_storage_3d<rgba16float, write>;

// Layers of the band table, stacked in z:
//   0 mean per band, w absorbed power; 1..6 the moments 1..8 of the three
//   bands in order; 7 the bulge's beam per band beyond second order, w its spread; 8 x the red glow's power.
const SF_LAYERS: u32 = 9u;

const SF_POP_GROUP: array<u32, 8> = array<u32, 8>(3u, 3u, 3u, 1u, 2u, 0u, 1u, 0u);
var<private> group_flux: array<vec3f, 4>;
fn sf_band_flux() -> vec3f {
  group_flux = array<vec3f, 4>(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    for (var p = 0u; p < 8u; p++) {
      let i = 32u * s + 8u + 3u * p;
      group_flux[SF_POP_GROUP[p]] += bitcast<vec3f>(vec3u(peak[i], peak[i + 1u], peak[i + 2u])) * sb.gain[2u * s + p / 4u][p % 4u];
    }
  }
  return max(group_flux[0] + group_flux[1] + group_flux[2] + group_flux[3], vec3f(1e-30));
}
struct SfNode { i: u32, f: f32 }
fn sf_node(k: f32) -> SfNode {
  let x = sf_opacity(k);
  var i = 0u;
  while (i < 2u && x > sf_opacity(SF_K[i + 1u])) { i++; }
  let a = sf_opacity(SF_K[i]);
  return SfNode(i, clamp((x - a) / (sf_opacity(SF_K[i + 1u]) - a), -0.6, 6.0));
}
var<private> cell_base: u32;
fn sf_read(b: u32, g: u32, m: u32) -> f32 {
  let i = 36u * b + 9u * g + m;
  return unpack2x16float(sf_moments_in[cell_base + i / 2u])[i % 2u];
}

@compute @workgroup_size(8, 8, 1)
fn to_bands(@builtin(global_invocation_id) id: vec3u) {
  let dim = vec3u(SF_DIM);
  let sys = id.z / dim.z;
  let z = id.z % dim.z;
  cell_base = ((((sys * dim.z + z) * dim.y) + id.y) * dim.x + id.x) * SF_WORDS;
  let total = sf_band_flux();
  let k = vt_band(sys, VT_BAND_EXT).xyz;
  var node: array<SfNode, 3>;
  for (var c = 0u; c < 3u; c++) { node[c] = sf_node(k[c]); }
  var m: array<vec3f, 9>;
  var beam = vec3f(0.0);
  var spread = 0.0;
  var heat = 0.0;
  var glow = 0.0;
  for (var g = 0u; g < 4u; g++) {
    var ln: vec4f;
    for (var b = 0u; b < 4u; b++) { ln[b] = log(max(sf_read(b, g, 0u), 1e-7)); }
    for (var c = 0u; c < 3u; c++) {
      let n = node[c];
      let mean = exp(mix(ln[n.i], ln[n.i + 1u], n.f)) * group_flux[g][c] / total[c];
      m[0][c] += mean;
      let f = clamp(n.f, 0.0, 1.0);
      var v: array<f32, 9>;
      for (var q = 1u; q < 9u; q++) {
        v[q] = mean * mix(sf_read(n.i, g, q) * exp(-ln[n.i]), sf_read(n.i + 1u, g, q) * exp(-ln[n.i + 1u]), f);
        m[q][c] += v[q];
      }
      if (g == 3u) {
        // The bulge and bar as one beam: weight and spread from its first two orders.
        let f1 = max(length(vec3f(v[1], v[2], v[3])), 1e-20);
        let a = vec3f(v[1], v[2], v[3]) / f1;
        let p2 = 1.5 * (2.0 * (v[4] * a.x * a.y + v[5] * a.y * a.z + v[6] * a.x * a.z) + 0.5 * v[7] * (a.x * a.x - a.y * a.y)
          + v[8] / 3.0 * (a.z * a.z - 0.5 * (a.x * a.x + a.y * a.y)));
        let s = clamp(p2 / f1, clamp(f1 / max(mean, 1e-20), 0.01, 0.97), 0.97);
        beam[c] = min(f1 / s, mean);
        spread += s / 3.0;
      }
    }
    for (var q = 0u; q < 8u; q++) {
      let n = sf_node(sb.heat_k[q / 4u][q % 4u]);
      let light = exp(mix(ln[n.i], ln[n.i + 1u], n.f));
      heat += sb.heat[2u * g + q / 4u][q % 4u] * light;
      glow += sb.glow[2u * g + q / 4u][q % 4u] * light;
    }
  }
  vt_load(sys);
  let geom = vt_tables[vt_sys_row + VT_SYS_GEOM];
  let r = SF_R0 * exp(SF_LN * (f32(id.y) + 0.5) / SF_DIM.y);
  let h = SF_HEIGHTS * vt_gas_row(log(r / geom.x) / geom.y, 0u).x;
  let fall = sf_fall(r * r, sf_height_at(2.0 * (f32(z) + 0.5) / SF_DIM.z - 1.0, h));
  let at = vec3u(id.xy, sys * dim.z * SF_LAYERS + z);
  textureStore(out_bands, at, vec4f(m[0], heat) * fall);
  // Eight moments of three bands, four numbers a layer.
  for (var l = 0u; l < 6u; l++) {
    var v: vec4f;
    for (var h = 0u; h < 4u; h++) { let i = 4u * l + h; v[h] = m[1u + i / 3u][i % 3u] * fall; }
    textureStore(out_bands, at + vec3u(0u, 0u, (l + 1u) * dim.z), v);
  }
  textureStore(out_bands, at + vec3u(0u, 0u, 7u * dim.z), vec4f(beam * fall, spread));
  textureStore(out_bands, at + vec3u(0u, 0u, 8u * dim.z), vec4f(glow * fall, 0.0, 0.0, 0.0));
}

@compute @workgroup_size(8, 8, 1)
fn toward_eye(@builtin(global_invocation_id) id: vec3u) {
  let dim = vec3u(SFE_DIM);
  let sys = id.z / dim.z;
  let row = vt_systems[sys].tables.y;
  let r0 = vt_tables[row];
  let r1 = vt_tables[row + VT_EYE_TOWARD];
  let r2 = vt_tables[row + VT_EYE_EYE];
  let t = 2.0 * f32(id.x) / (SFE_DIM.x - 1.0) - 1.0;
  let a = sfe_turn_at(sign(t) * sfe_unpack(abs(t), r0.z));
  let away = r1.xy * a.x + vec2f(-r1.y, r1.x) * a.y;
  let d = max(r0.w * sfe_unpack(f32(id.y) / (SFE_DIM.y - 1.0), r1.z), 1e-4);
  let q = 2.0 * (f32(id.z % dim.z) + 0.5) / SFE_DIM.z - 1.0;
  let pl = vec3f(r0.xy + away * d, sfe_height_at(q));
  vt_load(sys);
  let geom = vt_tables[vt_sys_row + VT_SYS_GEOM];
  let radius = max(length(pl.xy), 1e-9);
  let u = log(radius / geom.x) / geom.y;
  let rows = vt_gas_row(u, 0u);
  let turns = (atan2(pl.y, pl.x) - rows.w) / 6.283185307;
  let layer = bitcast<vec4u>(vt_tables[vt_sys_row + VT_SYS_COMP + VT_PART_INFO]).x;
  let aux = vt_gas_sample(2u * layer + 1u, u, turns - floor(turns), 1.0);
  let z0 = aux.x;
  // The layer's mean depth face-on, for the shade of its strands (dv_step_light).
  let deep_v = dot(vt_gas_sample(2u * layer, u, turns - floor(turns), 1.0), vec4f(1.0)) + aux.w;
  let dz = pl.z - z0;
  let at = sf_table_uvw(pl.xy, rows.w, sf_height(dz, SF_HEIGHTS * rows.x));
  let deep = f32(SF_LAYERS * max(vt_frame.epoch.z, 1u));
  let base = f32(sys * SF_LAYERS);
  var s: array<vec4f, 9>;
  for (var l = 0u; l < SF_LAYERS; l++) { s[l] = textureSampleLevel(t_bands, s_phase, vec3f(at.xy, (at.z + base + f32(l)) / deep), 0.0); }
  let fall = 1.0 / sf_fall(radius * radius, dz);
  for (var l = 0u; l < 7u; l++) { s[l] *= fall; }
  s[7] = vec4f(s[7].xyz * fall, s[7].w);
  let red = s[8].x * fall * sb.total.x;
  // Light moves along minus the direction it is seen in, so the cosine with
  // the way out to the eye is that of the direction from the eye.
  let o = normalize(pl - r2.xyz);
  let y = sf_moments(o);
  let g = vt_band(sys, VT_BAND_PHASE).xyz;
  var first = vec3f(0.0);
  var second = vec3f(0.0);
  for (var m = 0u; m < 8u; m++) {
    let i = 3u * m;
    let v = vec3f(s[1u + i / 4u][i % 4u], s[1u + (i + 1u) / 4u][(i + 1u) % 4u], s[1u + (i + 2u) / 4u][(i + 2u) % 4u]);
    if (m < 3u) { first += v * y[m + 1u]; }
    // P2 of the cosine from the second moments (3 for the two factors of each product).
    else if (m < 6u) { second += 3.0 * v * y[m + 1u]; }
    else if (m == 6u) { second += 0.75 * v * y[7]; }
    else { second += 0.25 * v * y[8]; }
  }
  let b = g * s[7].w;
  let c = dot(o, -pl / max(length(pl), 1e-9));
  let beam = vec3f(vt_hg(c, b.x), vt_hg(c, b.y), vt_hg(c, b.z)) - vec3f(1.0) - 3.0 * b * c - 5.0 * b * b * (1.5 * c * c - 0.5);
  let seen = max(s[0].xyz + 3.0 * g * first + 5.0 * g * g * second + s[7].xyz * beam, vec3f(0.0));
  let lw = vt_local_per_world(sys);
  let total = sf_band_flux();
  let fr = vt_band(sys, VT_BAND_EXT);
  let alb = vt_band(sys, VT_BAND_ALBEDO);
  let ir = vt_band(sys, VT_BAND_WARM);
  let per = lw * lw / 12.566370614;
  // The power given back in the red leaves the infrared.
  var j = fr.xyz * alb.xyz * alb.w * seen * total * per + dust_red_glow(sys) * red * per;
  if (ir.w > 0.0) {
    let absorbed = (s[0].w * sb.total.x - red) * per;
    j += dust_ir_emit3(sys, ir.y * absorbed, absorbed, ir.z);
  }
  textureStore(out_eye, id, vec4f(j * fr.w * sfe_flatten(pl), 0.053 * pow(max(deep_v, 0.0), 0.75)));
}
