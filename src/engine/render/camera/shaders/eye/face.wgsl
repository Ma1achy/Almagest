struct FacePass {
  size: vec4u,
  view: vec4f,
  skin: vec4f,
  hair: vec4f,
  iris: vec4f,
  light: vec4f,
}

@group(0) @binding(0) var<uniform> face: FacePass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> face_out: array<vec4f>;

// #import anatomy.wgsl

fn eyeball(p: vec2f, soft: f32) -> vec3f {
  let r = length(p);
  let turn = atan2(p.y, p.x);
  let normal = normalize(vec3f(p, sqrt(max(144.0 - r * r, 1.0))));
  let lit = 0.35 + 0.65 * max(dot(normal, face.light.xyz), 0.0);
  let white = vec3f(0.78, 0.74, 0.7) * lit;
  let threads = 0.75 + 0.14 * sin(turn * 61.0 + 2.0 * sin(r * 2.1)) + 0.11 * sin(turn * 37.0 + r * 3.0);
  let collar = 1.0 + 0.5 * exp(-pow((r - 2.6) * 1.6, 2.0));
  let rim = 1.0 - 0.75 * smoothstep(0.8, 1.0, r / face.view.w);
  let coloured = face.iris.rgb * threads * collar * rim * (0.6 + 0.4 * lit);
  var colour = mix(coloured, white, smoothstep(-0.35, 0.25, r - face.view.w));
  colour = mix(colour, vec3f(0.004), pupil_opening(p, soft));
  let bright = normalize(face.light.xyz + vec3f(0.0, 0.0, 1.0)).xy * 7.8;
  return colour + vec3f(1.3) * (1.0 - smoothstep(0.2, 0.62, length(p - bright)));
}

@compute @workgroup_size(8, 8)
fn eye_from_front(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= face.size.x || gid.y >= face.size.y) { return; }
  let soft = face.view.x;
  let p = (vec2f(gid.xy) + 0.5 - 0.5 * vec2f(face.size.xy)) * vec2f(soft, -soft) + face.view.yz;
  var colour = eyeball(p, soft);
  var bare = 1.0;
  for (var i = 0u; i < lid_count(); i++) {
    let lid = lid_of(i);
    let at = along_lid(lid, p);
    let margin = margin_of(lid, at.x);
    let inner = edge(at.y - margin.x, soft);
    let outer = edge(at.y - margin.z, 0.5);
    let beside = max(lid.corners.x - at.x, at.x - lid.corners.y);
    colour *= 1.0 - 0.55 * exp(-max(margin.x - at.y, 0.0) * 1.3) * max(lid.turn.y, 0.0);
    let well = (margin.x - at.y) / max(lid.tear.x, 1e-4);
    let shine = 0.12 + 0.3 * smoothstep(2.0, 9.0, length(vec2f(at.x + 5.0, 0.0)) * -1.0 + 11.0);
    colour += bare * shine * bell_of((well - 0.45) * 4.0) * select(0.0, 1.0, lid.tear.x > 0.0);
    let wet = face.skin.rgb * vec3f(1.12, 0.78, 0.74);
    let fold = 1.0 - 0.45 * (1.0 - smoothstep(-4.0, 1.0, beside)) * bell_of((at.y - margin.z - 4.2) * 1.8) * max(lid.turn.y, 0.0);
    let round_off = mix(0.72 + 0.28 * exp(-pow((at.y - margin.z - 1.6) * 0.32, 2.0)), 0.74, smoothstep(-3.0, 2.0, beside));
    let skin = face.skin.rgb * round_off * fold;
    colour = mix(colour, mix(wet, skin, max(outer, smoothstep(-0.6, 0.2, beside))), inner * (1.0 - lid.passes));
    bare *= 1.0 - inner;
  }
  var nearest = -100.0;
  for (var i = 0u; i < lash_count(); i++) {
    let lash = lash_of(i);
    let d = p - lash.at.xy;
    let run = length(lash.along.xy);
    let axis = lash.along.xy / max(run, 1e-4);
    let half_span = 0.5 * lash.span * run + 0.3 * lash.radius;
    let across = abs(d.x * axis.y - d.y * axis.x);
    let beside = max(abs(dot(d, axis)) - half_span, 0.0);
    let wide = lash.radius + 0.5 * soft;
    let cover = (1.0 - smoothstep(max(wide - soft, 0.0), wide + 0.3 * soft, length(vec2f(across, beside)))) * min(1.0, 2.0 * lash.radius / soft);
    if (cover <= 0.0) { continue; }
    let sheen = pow(max(1.0 - abs(dot(lash.along, normalize(face.light.xyz + vec3f(0.0, 0.0, 1.0)))), 0.0), 6.0);
    colour = mix(colour, face.hair.rgb * 0.6 + vec3f(0.1) * sheen, cover);
    nearest = max(nearest, lash.at.z);
  }
  face_out[gid.y * face.size.x + gid.x] = vec4f(colour, nearest);
}

fn bell_of(x: f32) -> f32 { return exp(-x * x); }
