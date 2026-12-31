struct StarComposeConfig {
  width: u32,
  height: u32,
  starCount: u32,
  flags: u32,
  focalPx: f32,
  wm2R: f32,
  wm2G: f32,
  wm2B: f32,
}

struct Ball {
  dir: vec3f,
  dist: f32,
  radius: f32,
  glow: vec3f,
  albedo: f32,
  id: u32,
  star: f32,
  at: vec2f,
  ahead: f32,
}

struct StarView {
  focal: f32,
  sun: u32,
  giant: u32,
  remnants: u32,
}

@group(0) @binding(0) var<uniform> sc_cfg: StarComposeConfig;
@group(0) @binding(1) var<storage, read> star_headers: array<vec4f>;
@group(0) @binding(2) var<storage, read> star_tables: array<vec4f>;
@group(0) @binding(3) var hole_seen: texture_2d<u32>;
@group(0) @binding(4) var t_study: texture_3d<f32>;
@group(0) @binding(5) var s_study: sampler;
@group(0) @binding(6) var<storage, read_write> star_hits: array<vec4f>;

var<private> view: StarView;
var<private> sc_base: array<u32, 6>;
var<private> sc_web_base: u32;
var<private> sc_has_threads: bool;
var<private> st_out: array<f32, 5>;

fn table_texel(slot: u32, i: u32) -> vec4f {
  return star_tables[sc_base[slot] + i];
}

fn st_own(i: u32) -> vec4f {
  return star_tables[sc_web_base + i];
}

fn st_steps() -> f32 {
  return max(star_tables[sc_web_base + 9u].z, 32.0);
}

const SC_FLAG_SUN: u32 = 1u;
const SC_FLAG_HALPHA: u32 = 2u;
const SC_FLAG_CORONA_EUV: u32 = 4u;
const SC_FLAG_CORONA_WHITE: u32 = 8u;
const SC_FLAG_GIANT: u32 = 16u;
const SC_FLAG_GAS: u32 = 32u;
const SC_FLAG_NEUTRON: u32 = 64u;
const SC_FLAG_FEEDING: u32 = 128u;
const SC_FLAG_NOVA_SHELL: u32 = 256u;
const SC_FLAG_PULSAR_WEB: u32 = 512u;
const SC_FLAG_STAR_LIFE: u32 = 1024u;
const SC_FLAG_SIMPLE_CORONA: u32 = 2048u;
const SC_FLAG_THREADS: u32 = 4096u;
const SC_STRIDE: u32 = 16u;

fn sc_apply_star_life(
  baseNmgy: vec3f,
  b: Ball,
  d: vec3f,
  normal: vec3f,
  mu: f32,
  flags: u32,
  ax0: vec3f,
  ax1: vec3f,
  ax2: vec3f,
  h8: vec4f,
  h9: vec4f,
  h10: vec4f,
  h11: vec4f,
  h12: vec4f,
) -> vec3f {
  let coverMean = h11.w;
  if (coverMean <= 0.0) { return baseNmgy; }
  let hasSun = (SC_LOOKS & SC_FLAG_SUN) != 0u && (flags & SC_FLAG_SUN) != 0u;
  if (hasSun) { sun_load(); }
  let localN = normalize(vec3f(dot(normal, ax0), dot(normal, ax1), dot(normal, ax2)));
  let away = b.dist / b.radius;
  let eyeCam = -b.dir * away;
  let rayO = vec3f(dot(eyeCam, ax0), dot(eyeCam, ax1), dot(eyeCam, ax2));
  let rayD = normalize(vec3f(dot(d, ax0), dot(d, ax1), dot(d, ax2)));
  let ray = b.dir * b.dist + normal * b.radius;
  let foot = length(ray) / (view.focal * b.radius);
  let matSeed = bitcast<u32>(h8.y);
  let cut = h8.z;
  let soft = h8.w;
  let days = h10.z;
  let rot = h10.w;
  let superSize = max(h12.x, 1e-3);
  let through = sl_mat_through(rayO, rayD, localN, mu, foot, matSeed, cut, soft, days, rot, superSize, hasSun);
  let cover = 1.0 - through;
  let taken = vec3f(h12.y, h12.z, h12.w);
  let warmth = vec3f(h9.w, h10.x, h10.y);
  let petrova = select(h9.xyz * cover, vec3f(0.0), (flags & SC_FLAG_THREADS) != 0u);
  return baseNmgy * (vec3f(1.0) - taken * cover) + warmth * (taken * cover) + petrova;
}

fn sc_simple_corona(b: Ball, d: vec3f, sinT: f32, cosT: f32, ax0: vec3f, ax1: vec3f, ax2: vec3f, seed: u32) -> vec3f {
  let p = b.dist * sinT / b.radius;
  if (p > 8.0) { return vec3f(0.0); }
  let away = b.dist / b.radius;
  let half = select(0.0, sqrt(max(1.0 - p * p, 0.0)), p < 1.0);
  let way = d * (away * cosT - half) - b.dir * away;
  let v = way / max(length(way), 1e-9);
  let u = vec3f(dot(v, ax0), dot(v, ax1), dot(v, ax2));
  let rays = exp(0.75 * sn_noise(u * 3.1, seed + 90u) + 0.55 * sn_noise(u * 9.0, seed + 91u) + 0.30 * sn_noise(u * 27.0, seed + 92u) - 0.48);
  let belt = 0.35 + 1.30 * exp(-sn_sq(u.z / 0.55));
  let q = max(p, 1.0);
  let q2 = 1.0 / (q * q);
  let seen = select(1.0, 0.5, p < 1.0);
  // source: Baumbach-Allen white-light K-corona radial brightness profile
  let white = 1e-6 * seen * (0.0532 * q2 / sqrt(q) + 1.425 * q2 * q2 * q2 / q + 2.565 * q2 * q2 * q2 * q2 * q2 * q2 * q2 * q2 / q);
  return b.glow * (white * rays * belt);
}

fn sc_ray_m(ray: vec3f, p: vec2f, b: Ball, ahead: bool) -> vec3f {
  if (ahead && b.ahead > 0.5) {
    let k = vec3f(b.at, -1.0);
    let q = p - b.at;
    return vec3f(-q.y, q.x, q.x * k.y - q.y * k.x) / (length(vec3f(p, -1.0)) * length(k));
  }
  return cross(ray, b.dir);
}

fn sc_photosphere(
  b: Ball,
  normal: vec3f,
  mu: f32,
  flags: u32,
  radiusPx: f32,
) -> vec3f {
  let analytic = b.glow * (1.0 - b.albedo * (1.0 - mu));
  if ((SC_LOOKS & SC_FLAG_SUN) != 0u && (flags & SC_FLAG_SUN) != 0u && radiusPx >= 1.5) {
    let resolved = sun_light(b, normal, mu);
    let blend = sn_smooth(1.5, 4.0, radiusPx);
    return mix(analytic, resolved, blend);
  }
  return analytic;
}

fn sc_halpha_with_over(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, pixelRad: f32, id: vec2u, useOver: bool) -> vec4f {
  if (!useOver) { return sun_in_line(b, d, m, sinT, cosT, pixelRad); }
  sun_load();
  let l = sun_row(SUN_LINE);
  sun_line = LineRow(l.x, l.y, l.z, l.w);
  let share = sun_row(SUN_LINE + 1u).rgb;
  let away = b.dist / b.radius;
  let way = sun_own(d);
  let offset = sun_own(cross(b.dir, m) * cosT - b.dir * sinT * sinT) * away;
  let back = min(away * cosT, 3.0);
  let half = sqrt(max(1.0 - sinT * sinT * away * away, 0.0));
  let seen = hydrogen_ray(offset - way * back, way, 0.5, pixelRad * (away * cosT - half) / max(back - half, 1e-6));
  let ov = bitcast<vec4f>(textureLoad(hole_seen, id, 0));
  let total = seen.x * ov.w + ov.x;
  var light = b.glow * (1.0 - b.albedo / 3.0) * sun_row(SUN_LINE + 2u).rgb * total * share;
  if (seen.y > 0.5 && any(share < vec3f(1.0))) {
    let p = sinT * away;
    let mu = sqrt(max(1.0 - p * p, 0.0));
    let normal = normalize(cross(b.dir, m) * (cosT * away) - b.dir * (sinT * sinT * away) - d * mu);
    light += (vec3f(1.0) - share) * sun_light(b, normal, mu);
  }
  return vec4f(light, seen.y);
}

fn sc_pulsar_web(d: vec3f, b: Ball, h13: vec4f, h14: vec4f, h15: vec4f, id: vec2u) -> vec4f {
  let radiusM = h13.w;
  let reach = h14.w;
  if (radiusM <= 0.0 || reach <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let ax0 = h13.xyz;
  let ax1 = h14.xyz;
  let ax2 = h15.xyz;
  let eyeCam = -b.dir * (b.dist / radiusM);
  let o = vec3f(dot(eyeCam, ax0), dot(eyeCam, ax1), dot(eyeCam, ax2));
  let way = normalize(vec3f(dot(d, ax0), dot(d, ax1), dot(d, ax2)));
  let proj = dot(o, way);
  let perp = o - way * proj;
  let h2 = reach * reach - dot(perp, perp);
  if (h2 <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let span = sqrt(h2);
  let t0 = max(-proj - span, 0.0);
  let t1 = -proj + span;
  if (t1 <= t0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  for (var c = 0u; c < 5u; c++) { st_out[c] = 0.0; }
  let jit = sn_01(sn_hash(i32(id.x), i32(id.y), 7, 419u));
  let pix = 1.0 / sc_cfg.focalPx;
  st_look(o, way, t0, t1, pix, jit);
  var light = vec3f(0.0);
  for (var c = 0u; c < 5u; c++) {
    light += star_tables[sc_web_base + 4u + c].rgb * st_out[c];
  }
  return vec4f(light, t0 * radiusM);
}

@compute @workgroup_size(8, 8, 1)
fn composeStars(@builtin(global_invocation_id) gid: vec3u) {
  let px = gid.x;
  let py = gid.y;
  if (px >= sc_cfg.width || py >= sc_cfg.height) { return; }

  let w = f32(sc_cfg.width);
  let h = f32(sc_cfg.height);
  let focal = sc_cfg.focalPx;
  let pixelIdx = py * sc_cfg.width + px;
  let sx = f32(px) + 0.5 - 0.5 * w;
  let sy = f32(py) + 0.5 - 0.5 * h;
  let pScreen = vec2f(sx / focal, -sy / focal);
  let d = normalize(vec3f(pScreen, -1.0));
  let pixelRad = 1.0 / focal;
  let fallbackWm2 = vec3f(sc_cfg.wm2R, sc_cfg.wm2G, sc_cfg.wm2B);

  view = StarView(focal, 0u, 2u, (1u << 24u) | (3u << 16u) | (5u << 8u) | 4u);

  var accLight = vec3f(0.0);
  var accTrans = vec3f(1.0);
  var firstDist = 0.0;
  var firstEmitter: u32 = 0u;

  for (var sIdx = 0u; sIdx < sc_cfg.starCount; sIdx++) {
    if (!any(accTrans > vec3f(0.001))) { break; }
    let hb = sIdx * SC_STRIDE;
    let h0 = star_headers[hb + 0u];
    let h1 = star_headers[hb + 1u];
    let h2 = star_headers[hb + 2u];
    let h3 = star_headers[hb + 3u];
    let h4 = star_headers[hb + 4u];
    let h5 = star_headers[hb + 5u];
    let h6 = star_headers[hb + 6u];
    let h7 = star_headers[hb + 7u];
    let h8 = star_headers[hb + 8u];
    let h9 = star_headers[hb + 9u];
    let h10 = star_headers[hb + 10u];
    let h11 = star_headers[hb + 11u];
    let h12 = star_headers[hb + 12u];
    let h13 = star_headers[hb + 13u];
    let h14 = star_headers[hb + 14u];
    let h15 = star_headers[hb + 15u];

    let flags = bitcast<u32>(h2.w);
    let emitterId = bitcast<u32>(h1.w);
    let radiusPx = h4.w;
    let b = Ball(h0.xyz, h0.w, h1.x, h2.xyz, h1.z, sIdx, 1.0, vec2f(h5.w, h6.x), h6.y);
    let away = b.dist / b.radius;
    let m = sc_ray_m(d, pScreen, b, true);
    let sinT = length(m);
    let cosT = dot(d, b.dir);
    let impactR = away * sinT;
    let reachMargin = h1.y + 2.5 / max(radiusPx, 0.5);
    if (impactR > reachMargin && (flags & (SC_FLAG_PULSAR_WEB | SC_FLAG_NOVA_SHELL | SC_FLAG_STAR_LIFE)) == 0u) { continue; }

    sc_base[0] = bitcast<u32>(h6.z);
    sc_base[1] = bitcast<u32>(h6.w);
    sc_base[2] = bitcast<u32>(h7.x);
    sc_base[3] = bitcast<u32>(h7.y);
    sc_base[4] = bitcast<u32>(h7.z);
    sc_base[5] = bitcast<u32>(h7.w);
    sc_web_base = bitcast<u32>(h8.x);
    sc_has_threads = (flags & SC_FLAG_THREADS) != 0u;
    let starWm2 = select(fallbackWm2, h11.xyz, any(h11.xyz > vec3f(0.0)));

    var starLight = vec3f(0.0);
    var starTrans = vec3f(1.0);
    var starDist = 0.0;
    var showsDisc = false;

    if ((SC_LOOKS & SC_FLAG_FEEDING) != 0u && (flags & SC_FLAG_FEEDING) != 0u) {
      let seen = fd_look(pScreen, d, true, gid.xy);
      starLight += seen.light;
      starTrans *= vec3f(seen.through);
      if (seen.through < 0.999 || any(seen.light > vec3f(0.0))) {
        starDist = select(max(b.dist - b.radius, 1.0), seen.dist * 1000.0, seen.dist > 0.0);
      }
    } else if ((SC_LOOKS & SC_FLAG_NEUTRON) != 0u && (flags & SC_FLAG_NEUTRON) != 0u) {
      let seen = ns_look(b, pScreen, d, true, gid.xy);
      starLight += seen.light;
      starTrans *= vec3f(seen.through);
      if (seen.through < 0.999 || any(seen.light > vec3f(0.0))) {
        starDist = select(max(b.dist - b.radius, 1.0), seen.dist, seen.dist > 0.0);
      }
      let wind = pw_look(d, gid.xy);
      if (any(wind > vec3f(0.0))) {
        starLight += starTrans * wind;
        if (starDist == 0.0) { starDist = max(b.dist - b.radius, 1.0); }
      }
    } else if ((SC_LOOKS & SC_FLAG_GAS) != 0u && (flags & SC_FLAG_GAS) != 0u) {
      let seen = gs_look(b, pScreen, d, true, gid.xy);
      starLight += seen.light;
      starTrans *= seen.through;
      if (seen.hit > 0.5 || any(seen.through < vec3f(0.999)) || any(seen.light > vec3f(0.0))) {
        starDist = max(b.dist - b.radius, 1.0);
      }
    } else if ((SC_LOOKS & SC_FLAG_GIANT) != 0u && (flags & SC_FLAG_GIANT) != 0u && radiusPx >= SC_DISC_PX) {
      let seen = giant_seen(b, d, m, sinT, cosT, pixelRad);
      showsDisc = seen.hit > 0.5;
      starLight += seen.light;
      starTrans *= seen.through;
      if (seen.hit > 0.5 || any(seen.through < vec3f(0.999)) || any(seen.light > vec3f(0.0))) {
        starDist = max(b.dist - b.radius, 1.0);
      }
    } else if ((SC_LOOKS & SC_FLAG_CORONA_EUV) != 0u && (flags & SC_FLAG_CORONA_EUV) != 0u) {
      let seen = co_look(b, d, m, sinT, cosT, pixelRad, gid.xy);
      if (any(seen.rgb > vec3f(0.0)) || seen.w > 0.5) {
        starLight += seen.rgb;
        if (seen.w > 0.5) { starTrans = vec3f(0.0); }
        starDist = max(b.dist - b.radius, 1.0);
      }
    } else if ((SC_LOOKS & SC_FLAG_HALPHA) != 0u && (flags & SC_FLAG_HALPHA) != 0u && (SC_LOOKS & SC_FLAG_SUN) != 0u && (flags & SC_FLAG_SUN) != 0u) {
      let seen = sc_halpha_with_over(b, d, m, sinT, cosT, pixelRad, gid.xy, sc_has_threads);
      if (any(seen.rgb > vec3f(0.0)) || seen.w > 0.5) {
        starLight += seen.rgb;
        if (seen.w > 0.5) { starTrans = vec3f(0.0); }
        starDist = max(b.dist - b.radius, 1.0);
      }
    } else {
      var whiteOccluded = false;
      if ((SC_LOOKS & SC_FLAG_CORONA_WHITE) != 0u && (flags & SC_FLAG_CORONA_WHITE) != 0u) {
        let coW = co_white(b, d, m, sinT, cosT, gid.xy);
        if (coW.w >= 0.0) {
          starLight += coW.rgb;
          if (any(coW.rgb > vec3f(0.0))) { starDist = max(b.dist - b.radius, 1.0); }
          if (coW.w > 0.5) {
            whiteOccluded = true;
            starTrans = vec3f(0.0);
            starDist = max(b.dist - b.radius, 1.0);
          }
        }
      }
      if (!whiteOccluded && cosT > 0.0 && radiusPx >= SC_DISC_PX) {
        let edgeBand = 1.6 / max(radiusPx, 0.5);
        var discCov = 0.0;
        var discLight = vec3f(0.0);
        var hitNormal = -b.dir;
        var hitMu = 1.0;
        var hitDist = 0.0;
        if (impactR < 1.0 - edgeBand && radiusPx >= 4.0) {
          hitMu = sqrt(max(1.0 - impactR * impactR, 0.0));
          hitNormal = normalize((cross(b.dir, m) * cosT - b.dir * (sinT * sinT)) * away - d * hitMu);
          discLight = sc_photosphere(b, hitNormal, hitMu, flags, radiusPx);
          discCov = 1.0;
          hitDist = max(b.dist - b.radius * hitMu, 1.0);
        } else if (impactR <= 1.0 + edgeBand) {
          var sumLight = vec3f(0.0);
          var hits = 0.0;
          var minMu = 1.0;
          var sumNormal = vec3f(0.0);
          for (var syIdx = 0u; syIdx < 4u; syIdx++) {
            for (var sxIdx = 0u; sxIdx < 4u; sxIdx++) {
              let subP = vec2f(
                (f32(px) + (f32(sxIdx) + 0.5) * 0.25 - 0.5 * w) / focal,
                -(f32(py) + (f32(syIdx) + 0.5) * 0.25 - 0.5 * h) / focal,
              );
              let subD = normalize(vec3f(subP, -1.0));
              let subM = sc_ray_m(subD, subP, b, true);
              let subSin = length(subM);
              let subCos = dot(subD, b.dir);
              let subR = away * subSin;
              if (subR < 1.0 && subCos > 0.0) {
                let mu = sqrt(max(1.0 - subR * subR, 0.0));
                let normal = normalize((cross(b.dir, subM) * subCos - b.dir * (subSin * subSin)) * away - subD * mu);
                sumLight += sc_photosphere(b, normal, mu, flags, radiusPx);
                sumNormal += normal;
                hits += 1.0;
                minMu = min(minMu, mu);
              }
            }
          }
          if (hits > 0.0) {
            discCov = hits * 0.0625;
            discLight = sumLight / hits;
            hitNormal = normalize(sumNormal);
            hitMu = minMu;
            hitDist = max(b.dist - b.radius * minMu, 1.0);
          }
        }
        if (discCov > 0.0) {
          showsDisc = true;
          if ((SC_LOOKS & SC_FLAG_STAR_LIFE) != 0u && (flags & SC_FLAG_STAR_LIFE) != 0u) {
            discLight = sc_apply_star_life(discLight, b, d, hitNormal, hitMu, flags, h3.xyz, h4.xyz, h5.xyz, h8, h9, h10, h11, h12);
          }
          starLight += starTrans * (discLight * discCov);
          starTrans *= vec3f(1.0 - discCov);
          starDist = hitDist;
        }
      }
      if ((SC_LOOKS & SC_FLAG_SIMPLE_CORONA) != 0u && (flags & SC_FLAG_SIMPLE_CORONA) != 0u && any(starTrans > vec3f(0.001))) {
        let glow = sc_simple_corona(b, d, sinT, cosT, h3.xyz, h4.xyz, h5.xyz, sIdx * 97u + 13u);
        if (any(glow > vec3f(0.0))) {
          starLight += starTrans * glow;
          if (starDist == 0.0) { starDist = max(b.dist - b.radius, 1.0); }
        }
      }
    }

    if ((SC_LOOKS & SC_FLAG_STAR_LIFE) != 0u && (flags & SC_FLAG_STAR_LIFE) != 0u && sc_has_threads) {
      let arc = bitcast<vec4f>(textureLoad(hole_seen, gid.xy, 0));
      let arcShadow = exp(-min(max(arc.w, 0.0), 40.0) * vec3f(h12.y, h12.z, h12.w));
      starLight = starLight * arcShadow + arc.rgb;
      starTrans *= arcShadow;
      if (starDist == 0.0 && (any(arc.rgb > vec3f(0.0)) || arc.w > 1e-4)) {
        starDist = max(b.dist - b.radius, 1.0);
      }
    }

    if ((SC_LOOKS & SC_FLAG_NOVA_SHELL) != 0u && (flags & SC_FLAG_NOVA_SHELL) != 0u && sc_has_threads) {
      let g = bitcast<vec4f>(textureLoad(hole_seen, gid.xy, 0));
      if (g.w > 0.5) {
        let shellLight = g.rgb * exp2(g.w);
        if (any(shellLight > vec3f(0.0))) {
          starLight += starTrans * shellLight;
          if (starDist == 0.0) { starDist = max(b.dist - b.radius, 1.0); }
        }
      }
    }

    if ((SC_LOOKS & SC_FLAG_PULSAR_WEB) != 0u && (flags & SC_FLAG_PULSAR_WEB) != 0u) {
      let web = sc_pulsar_web(d, b, h13, h14, h15, gid.xy);
      var webLight = web.rgb;
      if (sc_has_threads) {
        let g = bitcast<vec4f>(textureLoad(hole_seen, gid.xy, 0));
        if (g.w > 0.5) {
          webLight += g.rgb * exp2(g.w);
        }
      }
      if (any(webLight > vec3f(0.0))) {
        starLight += starTrans * webLight;
        if (starDist == 0.0 || (web.w > 0.0 && web.w < starDist)) {
          starDist = max(web.w, 1.0);
        }
      }
    }

    if (starDist > 0.0) {
      let blocksCore = showsDisc || any(starTrans < vec3f(0.5));
      if (firstDist == 0.0 || starDist < firstDist) {
        firstDist = starDist;
        if (blocksCore) {
          firstEmitter = emitterId;
        }
      } else if (blocksCore && firstEmitter == 0u) {
        firstEmitter = emitterId;
      }
      accLight += accTrans * (starLight * starWm2);
      accTrans *= starTrans;
    }
  }

  let outBase = 4u * pixelIdx;
  if (firstDist > 0.0) {
    star_hits[outBase + 0u] = vec4f(firstDist, 0.0, 0.0, bitcast<f32>(firstEmitter));
    star_hits[outBase + 1u] = vec4f(accLight, bitcast<f32>(0u));
    star_hits[outBase + 2u] = vec4f(0.0, 0.0, 0.0, 0.0);
    star_hits[outBase + 3u] = vec4f(accTrans, 0.0);
  } else {
    star_hits[outBase + 0u] = vec4f(0.0, 0.0, 0.0, 0.0);
    star_hits[outBase + 1u] = vec4f(0.0, 0.0, 0.0, 0.0);
    star_hits[outBase + 2u] = vec4f(0.0, 0.0, 0.0, 0.0);
    star_hits[outBase + 3u] = vec4f(1.0, 1.0, 1.0, 0.0);
  }
}
