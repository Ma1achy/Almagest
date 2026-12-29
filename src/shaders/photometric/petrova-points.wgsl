// The strands of the Petrova line for one eye and one hour: lumps that travel with the cells, and light by the way each driving face looks (star-life/arc.py: strands, draw). Out come points as threads.wgsl takes them.
struct ArcView { eye: vec4f, shine: vec4f, hour: vec4f, share: vec4f }    // eye, radii, focal length; light of a cell over its shadow, out and back, in the star's own at 26 um; days in flight, points a strand; turns of the three lumps since the study's moment, how far the veils take over; their strengths, even share
@group(0) @binding(0) var<uniform> arc: ArcView;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;    // place, half width; driving face, depth
@group(0) @binding(2) var<storage, read> strands: array<vec4f>;  // phases of the lumps, 1 on the way out
@group(0) @binding(3) var<storage, read_write> lit: array<vec4f>;
const LUMP_DAYS = vec3f(1.9, 0.47, 0.16);
@compute @workgroup_size(64) fn light_strands(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (2u * i + 1u >= arrayLength(&given)) { return; }
  let many = u32(arc.shine.w); let s = strands[i / many]; let u = f32(i % many) / f32(many - 1u);
  let near = min(u, 1.0 - u) * 2.0; let part = 0.5 * near * sqrt(near); let gone = select(1.0 - part, part, u < 0.5);
  let day = select(1.0 - gone, gone, s.w > 0.5) * arc.shine.z;
  let lump = exp(dot(arc.share.xyz, sin(6.2831853 * (day / LUMP_DAYS - arc.hour.xyz) + s.xyz)) + arc.share.w);
  let place = given[2u * i]; let face = given[2u * i + 1u]; let depth = face.w * lump;
  let push = length(face.xyz); let c = dot(face.xyz, normalize(arc.eye.xyz - place.xyz)) / max(push, 1e-6);
  // A face smaller than its wave makes no beam: (1 + cos)^2.
  let light = depth * push * 0.0596831 * (1.0 + c) * (1.0 + c) * select(arc.shine.y, arc.shine.x, s.w > 0.5);
  // Near by the tufts are cloths (petrova-veil.wgsl), but where one is only a few pixels wide.
  let f = select(1.0 - 0.5 * near * near * near, 0.5 * near * near * near, u < 0.5); let px = (0.02 + 0.9 * pow(4.0 * f * (1.0 - f), 0.85)) * arc.eye.w / max(length(arc.eye.xyz - place.xyz), 1e-3); let left = 1.0 - arc.hour.w * smoothstep(1.0, 4.0, px);
  lit[2u * i] = place; lit[2u * i + 1u] = vec4f(light * left, depth, 0.0, 0.0);
}
