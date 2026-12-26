// Dust infrared emission as a field function (BRICKS.md 5.5; from
// phys/nebular-lines a40d892e dust_ir_emit3): a voxel emits exactly the power
// its dust absorbs of the starlight, with the spectrum of Draine & Li
// (2007) MW3.1 dust heated by one MMP83 intensity U, bilinear in
// (log U, q_PAH). Twin: engine/volume/dust-ir.ts dustIrEmit3.
//
// The table is the renderer's own compiled band LUT (spectra.ts
// compileBandLut, diffuse-dust rows): per frame channel the band flux per
// 1e6 L_sun,bol of emitted power, with every channel mix, film stock and the
// observer's flux scale already applied. Its grid is the SED table's
// (q_PAH x U_min); the host (engine/volume/dust-ir.ts dustIrTable) writes:
//   rows [iu * nq + iq]          xyz band flux per unit power, w 0
//   row  DIR_AXES + 0, + 1       q_PAH nodes (8 slots)
//   row  DIR_AXES + 2 .. + 4     log10 U nodes (12 slots)
//   row  DIR_AXES + 5            x P(U = 1) per H (erg/s), y nq, z nu, w 0
//   row  DIR_AXES + 6            xyz band flux per 1e6 L_sun of the dust's red glow
// Each galaxy has DIR_BLOCKS blocks, its light taken at its own redshift. Block 0 is the table of the layer
// being marched; 1 to 4 hold those of the display and its filter layers, for a march that carries
// several (light-layers.ts).
const DIR_ROWS: u32 = 64u;
const DIR_AXES: u32 = 56u;
const DIR_BLOCKS: u32 = 5u;
const DUST_MASS_PER_H: f32 = 1.398e-26;
@group(1) @binding(21) var<uniform> vt_dust_ir: array<vec4f, 4u * DIR_BLOCKS * DIR_ROWS>;

fn dust_red_glow(sys: u32) -> vec3f { return vt_dust_ir[DIR_BLOCKS * sys * DIR_ROWS + DIR_AXES + 6u].xyz; }

fn dir_node(first: u32, k: u32) -> f32 { return vt_dust_ir[first + k / 4u][k % 4u]; }

struct DirAxis { i: u32, f: f32 }
fn dir_axis(first: u32, n: u32, x: f32) -> DirAxis {
  let v = clamp(x, dir_node(first, 0u), dir_node(first, n - 1u));
  var hi = 1u;
  while (hi < n - 1u && dir_node(first, hi) < v) { hi++; }
  let lo = dir_node(first, hi - 1u);
  return DirAxis(hi - 1u, (v - lo) / max(dir_node(first, hi) - lo, 1e-12));
}

// p_abs: absorbed power per gram of dust (erg s^-1 g^-1), which sets U;
// power: absorbed power per volume (renderer units: 1e6 L_sun,bol per world
// unit^3). Returns band flux per world unit^3 (the LUT's flux units).
fn dust_ir_emit3(sys: u32, p_abs: f32, power: f32, q_pah: f32) -> vec3f { return dust_ir_block(sys, 0u, p_abs, power, q_pah); }
// The axes are the same in every block.
fn dust_ir_block(sys: u32, tab: u32, p_abs: f32, power: f32, q_pah: f32) -> vec3f {
  let b0 = (DIR_BLOCKS * sys + tab) * DIR_ROWS;
  let h = vt_dust_ir[DIR_AXES + 5u];
  let nq = u32(h.y);
  let nu = u32(h.z);
  let q = dir_axis(DIR_AXES, nq, q_pah);
  let u = dir_axis(DIR_AXES + 2u, nu, log2(max(p_abs * DUST_MASS_PER_H / h.x, 1e-30)) * 0.30103);
  let a = mix(vt_dust_ir[b0 + u.i * nq + q.i].xyz, vt_dust_ir[b0 + u.i * nq + q.i + 1u].xyz, q.f);
  let b = mix(vt_dust_ir[b0 + (u.i + 1u) * nq + q.i].xyz, vt_dust_ir[b0 + (u.i + 1u) * nq + q.i + 1u].xyz, q.f);
  return mix(a, b, u.f) * power;
}
