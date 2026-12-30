struct FacePass {
  size: vec4u,
  view: vec4f,
  skin: vec4f,
  hair: vec4f,
  iris: vec4f,
  toward_sun: vec4f,
  sun: vec4f,
  sky: vec4f,
}

@group(0) @binding(0) var<uniform> face: FacePass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> face_out: array<vec4f>;

// #import anatomy.wgsl
// #import lid.wgsl
// #import noise.wgsl
// #import ../../../../../core/random/lattice.wgsl
// #import ../../../../../core/physics/light/fresnel.wgsl

const PI = 3.14159265;
const TEAR_INDEX = 1.336;

fn cornea_mm() -> f32 { return anatomy[3].z; }
fn globe_mm() -> f32 { return anatomy[3].w; }

fn sky_from(direction: vec3f) -> vec3f {
  return face.sky.rgb * mix(0.25, 1.0, smoothstep(-0.25, 0.35, direction.y));
}

fn lit(albedo: vec3f, normal: vec3f) -> vec3f {
  let sun = face.sun.rgb * max(dot(normal, face.toward_sun.xyz), 0.0) / PI;
  return albedo * (sun + sky_from(normal) * (0.6 + 0.4 * normal.z));
}

// source: a curved mirror of radii a and b seen from afar sends E F a b / 4 to a steradian; here spread over the picture cells that its image and the sun's half width of .00465 rad cover
fn glint(normal: vec3f, first: vec3f, second: vec3f, radii: vec2f) -> vec3f {
  let halfway = normalize(face.toward_sun.xyz + vec3f(0.0, 0.0, 1.0));
  let off = vec2f(dot(halfway, first), dot(halfway, second)) / max(dot(halfway, normal), 0.05);
  let wide = 0.5 * face.view.x / radii + vec2f(0.0023);
  let share = exp(-dot(off / wide, off / wide)) / (PI * wide.x * wide.y);
  return face.sun.rgb * fresnel(dot(halfway, face.toward_sun.xyz), TEAR_INDEX) * share / 4.0;
}

fn wet(normal: vec3f, below: vec3f) -> vec3f {
  let back = 2.0 * normal.z * normal - vec3f(0.0, 0.0, 1.0);
  let mirror = fresnel(normal.z, TEAR_INDEX);
  return below * (1.0 - mirror) + sky_from(back) * mirror;
}

fn eyeball(p: vec2f, soft: f32) -> vec3f {
  let r = length(p);
  let turn = atan2(p.y, p.x);
  let outward = p / max(r, 1e-4);
  let q = p * min(1.0, 8.6 / max(r, 1e-3));
  let globe = vec3f(q, sqrt(globe_mm() * globe_mm() - dot(q, q))) / globe_mm();
  let cornea = vec3f(p, sqrt(max(cornea_mm() * cornea_mm() - r * r, 1.0))) / cornea_mm();
  let rim = smoothstep(-0.5, 0.4, r - face.view.w);
  let normal = normalize(mix(cornea, globe, rim));
  let vessel = 1.0 - smoothstep(0.0, 0.05, abs(smooth_chance(vec2f(turn * 9.0, r / 3.0), 71u)));
  let white = mix(vec3f(0.72, 0.69, 0.64), vec3f(0.6, 0.3, 0.25), 0.35 * vessel * smoothstep(7.0, 11.0, r));
  let threads = 0.75 + 0.14 * sin(turn * 61.0 + 2.0 * sin(r * 2.1)) + 0.11 * sin(turn * 37.0 + r * 3.0);
  let collar = 1.0 + 0.5 * exp(-pow((r - 2.6) * 1.6, 2.0));
  var iris = face.iris.rgb * threads * collar * (1.0 - 0.75 * smoothstep(0.8, 1.0, r / face.view.w));
  iris *= 1.0 - pupil_opening(p, soft);
  let below = mix(lit(iris, vec3f(-0.5 * outward * r / cornea_mm(), 1.0)), lit(white, globe), rim);
  let across = vec3f(-outward.y, outward.x, 0.0);
  let nose = lid_of(0u);
  let corner = nose.corners.x + 1.9;
  let flesh = 1.0 - smoothstep(1.1, 2.6, length(p - vec2f(corner, margin_of(nose, corner).x - 0.5)));
  return wet(normal, mix(below, lit(vec3f(0.42, 0.16, 0.12), normalize(vec3f(-0.3, 0.1, 1.0))), flesh * select(0.4, 1.0, lash_count() > 0u))) + glint(normal, across, cross(normal, across), vec2f(mix(cornea_mm(), globe_mm(), rim)));
}

fn crease_line(lid: Lid, u: f32) -> f32 {
  let middle = 0.5 * (lid.corners.x + lid.corners.y);
  let aside = (u - middle) / (lid.corners.y - middle);
  return lid.fold * (1.0 - 0.42 * aside * aside);
}

fn crease_depth(lid: Lid, u: f32) -> f32 {
  let beside = max(lid.corners.x - u, u - lid.corners.y);
  return (1.0 - smoothstep(-6.0, 1.5, beside)) * mix(0.22, 1.0, max(lid.turn.y, 0.0));
}

fn skin_height(lid: Lid, u: f32, above: f32) -> f32 {
  let middle = 0.5 * (lid.corners.x + lid.corners.y);
  let aside = (u - middle) / (lid.corners.y - middle);
  let depth = crease_depth(lid, u);
  let fold = crease_line(lid, u);
  let crease = depth * (0.9 * (1.0 - exp(-pow(max(above - fold, 0.0) / 1.9, 2.0))) - 0.5 * exp(-pow((above - fold) / 0.4, 2.0)));
  let bowed = above + 1.6 * aside * aside;
  let folds = 0.045 * smooth_chance(vec2f(u / 4.6, bowed / 0.8), 72u) + 0.012 * smooth_chance(vec2f(u / 0.8, bowed / 0.3), 73u);
  let crows = 0.16 * smoothstep(0.8, 1.35, aside) * smooth_chance(vec2f(u / 9.0, (above - 0.5 * (u - lid.corners.y)) / 1.1), 75u);
  return crease + folds + crows - 0.3 * exp(-max(above, 0.0) / 0.35) * (1.0 - smoothstep(0.85, 1.0, abs(aside)));
}

fn lid_skin(lid: Lid, p: vec2f, u: f32, above: f32) -> vec3f {
  let r = length(p);
  let round_on = p * min(1.0, 9.5 / max(r, 1e-3)) / 13.5;
  let step = 0.06;
  let up_slope = (skin_height(lid, u, above + step) - skin_height(lid, u, above - step)) / (2.0 * step);
  let along_slope = (skin_height(lid, u + step, above) - skin_height(lid, u - step, above)) / (2.0 * step);
  let along = vec2f(lid.turn.y, -lid.turn.x);
  let normal = normalize(vec3f(round_on - lid.turn * up_slope - along * along_slope, sqrt(1.0 - dot(round_on, round_on))));
  let hollow = 1.0 - 0.6 * crease_depth(lid, u) * exp(-pow((above - crease_line(lid, u)) / 0.38, 2.0));
  let halfway = normalize(face.toward_sun.xyz + vec3f(0.0, 0.0, 1.0));
  // source: ESTIMATE of the skin's own sheen, a rough film of index 1.45
  let sheen = face.sun.rgb * 0.034 * 0.6 * pow(max(dot(normal, halfway), 0.0), 14.0) / PI;
  let mottled = 1.0 + 0.1 * smooth_chance(vec2f(u, above) / 1.7, 74u);
  return (lit(face.skin.rgb * mottled, normal) + sheen) * hollow;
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
    let beside = max(lid.corners.x - at.x, at.x - lid.corners.y);
    let blended = edge(at.y - margin.x, mix(soft, 5.0, smoothstep(0.0, 2.0, beside)));
    let inner = select(blended, max(blended, smoothstep(0.0, 0.25, beside)), i == 0u);
    let shadow = 1.0 - 0.6 * exp(-max(margin.x - at.y, 0.0) * 0.9) * max(lid.turn.y, 0.0);
    colour *= shadow;
    let well = margin.x - at.y;
    if (well > 0.0 && well < lid.tear.x && beside < 0.0) {
      let sine = clamp((lid.tear.x - well) / max(lid.tear.y, 1e-4), 0.0, 0.98);
      let q = p * min(1.0, 8.6 / max(length(p), 1e-3));
      let globe = vec3f(q, sqrt(globe_mm() * globe_mm() - dot(q, q))) / globe_mm();
      let up = normalize(vec3f(lid.turn, 0.0) - globe * dot(vec3f(lid.turn, 0.0), globe));
      let normal = normalize(globe * sqrt(1.0 - sine * sine) - up * sine);
      let along = normalize(cross(up, globe));
      colour = mix(colour, wet(normal, colour) + glint(normal, along, cross(normal, along), vec2f(13.0, lid.tear.y)) * shadow, bare);
    }
    let outer = max(edge(at.y - margin.z, 0.3), smoothstep(-0.6, 0.2, beside));
    let skin = lid_skin(lid, p, at.x, at.y - margin.z);
    let rim = lit(face.skin.rgb * vec3f(1.0, 0.72, 0.68), normalize(vec3f(-lid.turn * 0.8, 0.6)));
    colour = mix(colour, mix(rim, skin, outer), inner * (1.0 - lid.passes));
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
    let into_sun = dot(lash.along, face.toward_sun.xyz);
    let tilt = asin(clamp(into_sun, -1.0, 1.0)) + asin(clamp(lash.along.z, -1.0, 1.0)) - 0.105;
    let shine = face.sun.rgb * 0.0465 * 0.25 * exp(-0.5 * tilt * tilt / 0.0196) / 0.351;
    // source: a dark fibre sends back only its surface's mirror share, some 6 % of an even sky; a pale one a quarter of what crosses it, an ESTIMATE
    let hair = face.hair.rgb * 0.25 * (face.sun.rgb * sqrt(max(1.0 - into_sun * into_sun, 0.0)) / PI + face.sky.rgb) + 0.06 * face.sky.rgb;
    colour = mix(colour, hair + shine, cover);
    nearest = max(nearest, lash.at.z);
  }
  face_out[gid.y * face.size.x + gid.x] = vec4f(colour, nearest);
}
