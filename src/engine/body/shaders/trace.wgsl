// #import ../../volume/shaders/packed-light.wgsl
// #import ./light.wgsl
// #import ./air.wgsl
// #import ./mist.wgsl
// #import ../../../kinds/planet/land/shaders/land.wgsl
// #import ../../../kinds/planet/land/shaders/land-about.wgsl

// The spheres of a star system, suns included, as one layer in front of the galaxy: its light, the share of what is
// behind that passes, and its distance (docs/planet-architecture.md 2.11).

struct View {
  size: vec2f, focal: f32, omega: f32,   // pixels; steradians of the middle pixel
  balls: u32, sources: u32, sun: u32, giant: u32,   // sun, giant: layers of the shared tables where the rows of kinds/star/shaders/sun.wgsl and kinds/star/shaders/giant.wgsl begin
  towns: u32, birth: u32, things: u32, aurora: u32,   // layers among the tables: of the lamps of towns, of a disc in which planets form, of the sun view of things (engine/light/things.wgsl); 0 without any; where the aurora's words begin in the air's store, from 1
  remnants: u32, pad0: u32, pad1: u32, pad2: u32,   // layers of neutron stars, feeding pairs, stars of gas and coronae, eight bits each; 0 without any
}
@group(0) @binding(0) var<uniform> view: View;
@group(1) @binding(0) var<uniform> strip: vec4u;   // y: the first row of this part of the picture
@group(0) @binding(5) var layer_light: texture_storage_2d<r32uint, write>;      // packed, nMgy a pixel
@group(0) @binding(6) var layer_through: texture_storage_2d<rgba8unorm, write>; // rgb = share passing, a: see `part`
@group(0) @binding(7) var layer_dist: texture_storage_2d<r32float, write>;      // km along the ray, 0 = none

const EDGE_PX = 2.5;
const EDGE_STEPS = 8u;
const POINT_PX = 0.6;   // a smaller disc is drawn as a point with its light
const LAND_PX = 6.0;    // and one with a smaller radius as a plain sphere of its mean

fn spline(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail * tail * tail, 4.0 - x * x * (6.0 - 3.0 * x), x < 1.0) / 6.0;
}

// source: integral of sqrt(r²-x²) over a rectangle in a quadrant of the projected disc.
fn disc_quadrant(p: vec2f, r: f32) -> f32 {
  let q = min(abs(p),vec2f(r));
  var area = q.x*q.y;
  if (dot(q,q)>r*r) {
    let angle = asin(q/r);
    let edge = sqrt(max(vec2f(r*r)-q*q,vec2f(0)));
    area = 0.5*(dot(q,edge)+r*r*(angle.x+angle.y-1.570796327));
  }
  return sign(p.x)*sign(p.y)*area;
}
fn limb_ramp(r: f32, inside: f32) -> f32 {
  return clamp(0.5 + inside - 1.0 / (24.0 * max(r, 0.5)), 0.0, 1.0);
}
fn face_coverage(o: vec2f, r: f32, inside: f32) -> f32 {
  let ramp = limb_ramp(r,inside);
  if (r>=LAND_PX) { return ramp; }
  let point = 3.14159265*r*r*spline(o.x)*spline(o.y);
  if (r<=0.5*POINT_PX) { return point; }
  var area = 0.0;
  if (length(abs(o)+0.5)<=r) { area = 1.0; }
  else if (length(max(abs(o)-0.5,vec2f(0)))<r) {
    let half = vec2f(0.5,-0.5);
    area = clamp(disc_quadrant(o+0.5,r)+disc_quadrant(o-0.5,r)
               - disc_quadrant(o+half,r)-disc_quadrant(o-half,r),0.0,1.0);
  }
  let covered = mix(point,area,smoothstep(0.5*POINT_PX,POINT_PX,r));
  return mix(covered,ramp,smoothstep(EDGE_PX,LAND_PX,r));
}

@group(0) @binding(16) var ball_warm: texture_2d_array<f32>;   // radiance by heat, 73 longitudes from noon by 37 latitudes from pole to pole: warm.ts
fn warm(b: Ball, normal: vec3f) -> vec3f {
  let y = clamp((asin(clamp(dot(normal, b.pole), -1.0, 1.0)) / 3.14159265 + 0.5) * 36.0, 0.0, 35.999);
  let x = clamp(fract(atan2(dot(normal, b.side), dot(normal, b.noon)) / 6.2831853) * 72.0, 0.0, 71.999);
  let o = vec2i(vec2f(x, y));
  let f = fract(vec2f(x, y));
  let k = i32(b.warm);
  let low = mix(textureLoad(ball_warm, o, k, 0).rgb, textureLoad(ball_warm, o + vec2i(1, 0), k, 0).rgb, f.x);
  return mix(low, mix(textureLoad(ball_warm, o + vec2i(0, 1), k, 0).rgb, textureLoad(ball_warm, o + vec2i(1, 1), k, 0).rgb, f.x), f.y);
}

// Radiance leaving the sphere at this normal, seen at cosine mu.
fn leaving(b: Ball, normal: vec3f, mu: f32) -> vec3f {
  // #place leaving
  if (b.star > 0.5) { return b.glow * (1.0 - b.albedo * (1.0 - mu)); }
  return lit_face(b, normal);
}
// The same of a ball that is no star, for who knows that: without every star's surface.
fn lit_face(b: Ball, normal: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var k = 0u; k < view.sources; k++) {
    var l = light_at(BodyPoint(b.id, normal, 0.0, 0.0), k);
    // #place ball_sun
    let up = max(dot(normal, l.dir), 0.0);
    if (has_air(b.id)) { sum += l.light * air_beam(0.0, up, b.radius) * up + l.soft * air_sky(0.0, dot(normal, l.dir)); }
    else { sum += l.light * up; }
  }
  // #place ball_more
  return warm(b, normal) + b.albedo * sum / 3.14159265;
}

// Light of a sphere's face, where it is asked: at one point (`normal`, seen at `mu`), or as a mean, or both. All of it from one call of `leaving`: a driver compiles that
// function, with every star's surface in it, again at each place that calls it.
// FACE_WHOLE: the mean over the face of a sphere too small to have a shape.
// FACE_EDGE: the mean over the covered part of a pixel at the edge, where the normal turns within the pixel: a lit rim thinner than a pixel keeps its light. In steps of mu, whose
// square grows evenly inward from the edge. side: across the ray, away from the middle; inside: pixels from the edge.
const FACE_POINT = 1u;
const FACE_EDGE = 2u;
const FACE_WHOLE = 4u;
const WHOLE_STEPS = 32u;
struct Face { point: vec3f, mean: vec3f }
fn face_light(b: Ball, asked: u32, normal: vec3f, mu: f32, side: vec3f, d: vec3f, inside: f32, pixel: f32) -> Face {
  let radius = asin(b.sin_a) / pixel;
  let all = (asked & FACE_WHOLE) != 0u;
  let resolving = asked == FACE_EDGE && radius < EDGE_PX;
  if (all && b.star > 0.5) { return Face(vec3f(0.0), b.glow * (1.0 - b.albedo / 3.0)); }
  let e1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(b.dir.z) < 0.9), b.dir));
  let e2 = cross(b.dir, e1);
  let y = clamp(vec2f(inside - 0.5, inside + 0.5), vec2f(0.0), vec2f(radius)) * pixel;
  let q = y * b.cos_a / b.sin_a;
  let ends = sqrt(clamp(2.0 * q + y * y - q * q, vec2f(0.0), vec2f(1.0)));
  let whole = select(0u, WHOLE_STEPS, all || (resolving && b.star <= 0.5));
  let many = whole + select(0u, EDGE_STEPS, (asked & FACE_EDGE) != 0u);
  var disc = vec3f(0);
  var o = Face(vec3f(0.0), vec3f(0.0));
  var sum = vec4f(0.0);
  for (var i = 0u; i < many + (asked & FACE_POINT); i++) {
    var n = normal;
    var m = mu;
    if (i < many) {
      if (i < whole) {
        let r2 = (f32(i) + 0.5) / f32(WHOLE_STEPS);
        let a = 2.39996323 * f32(i);
        n = sqrt(r2) * (cos(a) * e1 + sin(a) * e2) - sqrt(1.0 - r2) * b.dir;
        m = 1.0;
      } else {
        m = mix(ends.x, ends.y, (f32(i-whole) + 0.5) / f32(EDGE_STEPS));
        n = side * sqrt(max(1.0 - m * m, 0.0)) - d * m;
      }
    }
    let one = leaving(b, n, m);
    if (i < whole) { disc += one / f32(WHOLE_STEPS); }
    else if (i < many) {
      let weight = select(m, 1.0, ends.x == ends.y);
      sum += weight * vec4f(one, 1.0);
    } else { o.point = one; }
  }
  o.mean = sum.rgb / max(sum.w, 1e-30);
  if (all || resolving) {
    if (b.star > 0.5) { disc = b.glow * (1.0 - b.albedo / 3.0); }
    o.mean = mix(disc, o.mean, smoothstep(POINT_PX, EDGE_PX, radius));
  }
  return o;
}

@compute @workgroup_size(8, 8)
fn body_trace(@builtin(global_invocation_id) place: vec3u) {
  let id = place + vec3u(0u, strip.y, 0u);
  if (any(vec2f(id.xy) >= view.size)) { return; }
  var p = (vec2f(id.xy) + 0.5 - 0.5 * view.size) / view.focal;
  let q = vec3f(p, -1.0);
  var len = length(q);
  var d = q / len;
  var pixel = 1.0 / (view.focal * len * sqrt(len));   // root of the pixel's solid angle
  let shot = view.omega / (len * len * len);
  var ahead = true;   // the ray meets the plane of the picture: small balls are told by their place on it
  // #place way
  var light = vec3f(0.0);
  var through = vec3f(1.0);
  var dist = 0.0;
  // #place begin
  for (var i = 0u; i < view.balls && any(through > vec3f(0.0)); i++) {
    let b = balls[i];
    // #place ball
    // The angle from the centre comes from the offset on the image plane, which holds in the narrowest field.
    var m = cross(d, b.dir);
    if (ahead && b.ahead > 0.5) {
      let k = vec3f(b.at, -1.0);
      let o = p - b.at;
      m = vec3f(-o.y, o.x, o.x * k.y - o.y * k.x) / (len * length(k));
    }
    let sin_t = length(m);
    let cos_t = dot(d, b.dir);
    let r_px = asin(b.sin_a) / pixel;
    let tiny = r_px < POINT_PX;
    let narrow = b.sin_a < 0.7;
    // Angle inside the edge, in pixels.
    let inside = select((cos_t - b.cos_a) / b.sin_a, (b.sin_a - sin_t) / b.cos_a, narrow) / pixel;
    let half2 = select((cos_t - b.cos_a) * (cos_t + b.cos_a), (b.sin_a - sin_t) * (b.sin_a + sin_t), narrow);
    var c = 1.0;          // the share of the pixel that the face covers
    var seen = vec3f(0.0);
    var far = b.dist;
    var asked = FACE_WHOLE;
    var normal = vec3f(0.0);
    var side = vec3f(0.0);
    var mu = 1.0;
    var hazed = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0));   // the air before the ground
    var on_land = false;
    if (tiny) {
      let o = (p - b.at) * view.focal;
      if (!ahead || b.ahead < 0.5 || any(abs(o) >= vec2f(2.0))) { continue; }
      c = face_coverage(o, r_px, inside);
      if (c <= 0.0) { continue; }
    } else {
      if (narrow && cos_t <= 0.0) { continue; }
      // Air lies in front of the ground it covers, and about it.
      let airy = has_air(b.id) && r_px > LAND_PX;
      let eye = -b.dir * b.dist;
      // #place surface
      on_land = b.land > 0.5 && r_px > LAND_PX;
      var hit = LandHit();
      land_gloss = vec4f(0.0);
      if (on_land) {
        ground = u32(b.land) - 1u;
        hit = land_hit(d * (b.dist * cos_t) - b.dir * b.dist, d, b.dist * cos_t, b.power, half2 * b.dist * b.dist, 1.0 / (24.0 * r_px));
        if (hit.cover > 0.0) { seen = land_light(hit, b.id, d); }
      }
      if (airy) {
        // The air on up to three ways, from one call. 0: all of it past the ground, or, before a ball without ground of its own, to the plain sphere behind it;
        // 1: what smooth lava mirrors; 2: to the ground.
        let hits = half2 > 0.0 && cos_t > 0.0;
        for (var k = 0u; k < 3u; k++) {
          var from_ = eye;
          var way = d;
          var end = 1e30;
          if (k == 0u) {
            if (on_land) { if (hit.cover >= 1.0) { continue; } }
            else { end = select(1e30, b.dist * (cos_t - sqrt(max(half2, 0.0))), hits); }
          } else {
            if (!on_land || hit.cover <= 0.0) { break; }
            if (k == 2u) { end = hit.far; }
            else if (land_gloss.w > 1e-4) { from_ = hit.at * (b.radius + hit.h); way = normalize(land_gloss.xyz + hit.at * max(0.03 - dot(land_gloss.xyz, hit.at), 0.0)); }
            else { continue; }
          }
          let haze = air_on(b, from_, way, 0.0, end);
          if (k == 2u) { hazed = haze; }
          else if (k == 1u) { seen += land_gloss.w * haze.light; }
          else if (on_land) {
            // The part of the pixel past the ground looks through all of the air.
            light += through * (1.0 - hit.cover) * haze.light;
            if (hit.cover <= 0.0) { through *= haze.sharp; }
          } else {
            light += through * haze.light;
            through *= select(haze.sharp, haze.soft, hits);
          }
        }
      }
      if (on_land) {
        if (hit.cover <= 0.0) { continue; }
        c = hit.cover;
        far = hit.far;
        // #place ground_seen
        asked = 0u;
        if (inside < EDGE_PX && lands.bodies[ground].top < b.dist * pixel) {
          // Seen from far off, where the hills are under a pixel: the mean over the pixel at the edge, as a plain sphere has it.
          mu = sqrt(clamp(half2, 0.0, 1.0)) * b.dist / b.radius;
          side = normalize(cross(b.dir, m) / max(sin_t, 1e-30) * cos_t - b.dir * sin_t);
          normal = hit.at;
          asked = FACE_EDGE | FACE_POINT;
        }
      } else {
        // #place over
        // The ramp's own width adds pi / 12 to a disc's area: take it off small ones.
        if (ahead && b.ahead > 0.5) { c = face_coverage((p - b.at) * view.focal, r_px, inside); }
        else { c = limb_ramp(r_px, inside); }
        if (c <= 0.0) { continue; }
        let half = b.dist * sqrt(max(half2, 0.0));
        mu = min(half / b.radius, 1.0);
        let away = cross(b.dir, m) / max(sin_t, 1e-30);   // across the ray, away from the centre
        side = normalize(select(away * cos_t - b.dir * sin_t, vec3f(1.0, 0.0, 0.0), sin_t == 0.0));
        normal = normalize(side * sqrt(max(1.0 - mu * mu, 0.0)) - d * mu);
        asked = select(FACE_POINT, FACE_EDGE, inside < EDGE_PX);
        far = b.power / (b.dist * max(cos_t, b.cos_a) + half);
      }
    }
    if (asked != 0u) {
      let face = face_light(b, asked, normal, mu, side, d, inside, pixel);
      if (on_land) { seen *= clamp(face.mean / max(face.point, vec3f(1e-30)), vec3f(0.0), vec3f(4.0)); }
      else { seen = select(face.mean, face.point, asked == FACE_POINT); }
    }
    if (on_land) { seen = seen * hazed.soft + hazed.light; }
    light += through * c * seen;
    if (dist == 0.0) { dist = far; }
    through *= 1.0 - c;
  }
  // #place end
  if (dist == 0.0 && any(through < vec3f(1.0))) { dist = balls[0].dist; }   // air alone
  textureStore(layer_light, id.xy, vec4u(pack_light(light * shot), 0u, 0u, 0u));
  var part = 1.0 - dot(through, vec3f(1.0 / 3.0));   // the share hidden; or, of the light that is the first sun's straight on what is seen, second band; 1: not said
  // #place sun_part
  textureStore(layer_through, id.xy, vec4f(through, part));
  textureStore(layer_dist, id.xy, vec4f(dist, 0.0, 0.0, 0.0));
}
