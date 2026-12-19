// Minimal host for neb-fields.wgsl: evaluates the composition and nebular
// field functions at given states (tests, and the reference binding layout
// for the fill and the march).
// #import ./neb-fields.wgsl

@group(0) @binding(0) var<storage, read> vt_comp: array<vec4f>;
@group(0) @binding(1) var<storage, read> vt_neb: array<vec4f>;
@group(0) @binding(2) var<uniform> u_neb: NebFrame;
// x total 12 + log O/H, y F*, z age (yr), w log U.
@group(0) @binding(3) var<storage, read> probe_in: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> probe_out: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&probe_in)) { return; }
  let p = probe_in[i];
  probe_out[4u * i] = comp_sample(p.x, p.y);
  probe_out[4u * i + 1u] = neb_weight(p.x, p.z, p.w);
  probe_out[4u * i + 2u] = vec4f(neb_emit3(vec4f(1.0, 0.5, 0.2, p.x)), comp_fstar(p.y * 100.0));
  probe_out[4u * i + 3u] = vec4f(comp_dust(p.x, p.y, 0.2), 0.0, 0.0);
}
