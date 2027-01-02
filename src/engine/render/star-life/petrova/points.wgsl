// source: cloud/star-life petrova-points.wgsl (star-life/arc.py strands and Huygens one-face lobe).
struct ArcView {
  eye: vec4f,
  shine: vec4f,
  hour: vec4f,
  share: vec4f,
}

@group(0) @binding(0) var<uniform> arc: ArcView;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read> strands: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> lit: array<vec4f>;

// source: cloud/star-life arc.py three traveling lump periods in days.
const LUMP_DAYS = vec3f(1.9, 0.47, 0.16);
// source: Huygens sub-wavelength drive lobe factor 3 / (16 * pi).
const HUYGENS_LOBE = 0.0596831;
const TWO_PI = 6.2831853;

struct LitStrandPoint {
  place: vec4f,
  light: vec4f,
}

fn light_strand_point(i: u32) -> LitStrandPoint {
  let many = u32(arc.shine.w);
  let s = strands[i / many];
  let u = f32(i % many) / f32(many - 1u);
  let near = min(u, 1.0 - u) * 2.0;
  let part = 0.5 * near * sqrt(near);
  let gone = select(1.0 - part, part, u < 0.5);
  let day = select(1.0 - gone, gone, s.w > 0.5) * arc.shine.z;
  let lump = exp(dot(arc.share.xyz, sin(TWO_PI * (day / LUMP_DAYS - arc.hour.xyz) + s.xyz)) + arc.share.w);
  let place = given[2u * i];
  let face = given[2u * i + 1u];
  let depth = face.w * lump;
  let push = length(face.xyz);
  let cosine = dot(face.xyz, normalize(arc.eye.xyz - place.xyz)) / max(push, 1e-6);
  let light = depth * push * HUYGENS_LOBE * (1.0 + cosine) * (1.0 + cosine) * select(arc.shine.y, arc.shine.x, s.w > 0.5);
  let wayFrac = select(1.0 - 0.5 * near * near * near, 0.5 * near * near * near, u < 0.5);
  let px = (0.02 + 0.9 * pow(4.0 * wayFrac * (1.0 - wayFrac), 0.85)) * arc.eye.w / max(length(arc.eye.xyz - place.xyz), 1e-3);
  let left = 1.0 - arc.hour.w * smoothstep(1.0, 4.0, px);
  return LitStrandPoint(place, vec4f(light * left, depth, 0.0, 0.0));
}

@compute @workgroup_size(64)
fn light_strands(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (2u * i + 1u >= arrayLength(&given)) { return; }
  let res = light_strand_point(i);
  lit[2u * i] = res.place;
  lit[2u * i + 1u] = res.light;
}
