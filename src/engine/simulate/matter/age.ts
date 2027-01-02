export const GROWS = 1;

export interface AgeWgslOptions {
  readonly moss?: boolean;
  readonly sediment?: boolean;
  readonly streaks?: boolean;
  readonly pattern?: boolean;
  readonly metal?: boolean;
}

// source: Beer-Lambert transmission averaged over bare ground and one film, traversed on the way in and out: a film over part of a pixel dims it as one so much thinner over the whole
// source: substance_row, the third row of a substance holds its loss and its scatter, the second its mirror and whether it is metal, and the first ends in its front
export const filmMeanWgsl = `fn filmMeanUm(r: MaterialRow, cover: f32) -> f32 {
  let film = bitcast<vec4f>(matter_table[matter_table[0].x + 4u * r.film + 2u]); let depth = 2e-6 * r.film_um * (film.w + film.y);
  if (depth <= 0.0 || cover >= 1.0) { return r.film_um * min(cover, 1.0); }
  return -r.film_um * log(mix(1.0, exp(-depth), cover)) / depth;
}`;
export const filmRoughWgsl = (metal: boolean): string => `
// source: OURS, the mirrored light of a place is spread as what mirrors it, each part by the light it sends; dull rust on a fifth of a bright metal dulls a fifth of the area and hardly any of its light
fn filmRough(r: MaterialRow, m: Matter, cover: f32, filmRoughness: f32) -> f32 {
  var part = min(cover, 1.0);
  ${metal ? `let first = matter_table[0].x;
  let under = bitcast<vec4f>(matter_table[first + 4u * m.sub.x + 1u]);
  // source: mean of Schlick's front over the half sphere, as gloss_again in light/pass.wgsl has it
  if (under.w > 0.5) { let seen = mix(vec2f(bitcast<f32>(matter_table[first + 4u * r.film].w), under.y), vec2f(1.0), 1.0 / 21.0) * vec2f(part, 1.0 - part); part = seen.x / max(seen.x + seen.y, 1e-6); }` : ''}
  return mix_rough(m.rough, max(m.rough, filmRoughness), part);
}`;

export function ageWgslFor(options: AgeWgslOptions = {}): string {
  const { moss = true, sediment = true, streaks = true, pattern = true, metal = true } = options;
  const sedimentCover = sediment
    ? `if (r.layers > 0u && (r.flags & SEDIMENT) != 0u) {
      let settled = patches_of(p, stainM, cover, 0.03, fp, r.seed + 31u);
      cover = settled.w;
      m.n = bend(m.n, settled.xyz * min(1.0, r.film_um * 1e-6 / (0.03 * stainM)));
    }
    m.film_um = filmMeanUm(r, cover);`
    : `m.film_um = filmMeanUm(r, cover);`;
  const mossBlock = moss
    ? `if (r.layers > 0u && !heightOnly && (r.flags & SHOOTS) != 0u && cover > 0.0) {
        // source: individual radiating upright moss gametophyte shoots (~2.2 mm rosettes) with sunlit tips and shaded bases
        let shootM = 0.0022;
        let shootSeen = shows(shootM, fp);
        if (shootSeen > 0.0) {
          let mf = flat_of(p, young.n);
          let sc = cells2(mf.q / shootM, r.seed + 37u);
          let ang = atan2(sc.to.y, sc.to.x) + 6.2831853 * mr(sc.id, 0);
          let leaves = 0.78 + 0.22 * cos(5.0 * ang);
          let tip = clamp(1.0 - length(sc.to.xy) / (0.52 * leaves), 0.0, 1.0);
          let strength = shootSeen * min(cover, 1.0) * (1.0 - touch);
          g += (mf.u * sc.to.x + mf.v * sc.to.y) * (2.2 * strength * (0.4 + 0.6 * leaves));
          m.shade *= mix(1.0, 0.78 + 0.78 * tip * (0.85 + 0.3 * mr(sc.id, 1)), strength);
          m.open = mix(m.open, clamp(m.open * (0.82 + 0.48 * tip), 0.0, 1.0), strength);
        }
      }`
    : '';
  const streakBlock = streaks
    ? `if ((r.flags & 1u) == 0u && (r.flags & SEDIMENT) == 0u && water > 0.0) {
        // source: vertical rainwater runoff concentrates patina and oxide films into subtle streaking bands
        let bf = shows(0.16, fp);
        if (bf > 0.0) {
          let streak = wave3(vec3f(p.xy / 0.16, p.z / 0.88), r.seed + 39u).w;
          let amp = 0.72 * (water + 0.25 * years);
          m.film_um *= mix(1.0, clamp(exp(amp * streak) * (1.0 - 0.12 * amp * amp), 0.45, 2.0), bf);
        }
      }`
    : '';
  const sedimentGlint = sediment
    ? `let filmSub = substance_row(r.film);
      if ((r.flags & SEDIMENT) != 0u && filmSub.scatter > 1500.0 && filmSub.scatter < 5000.0 && cover > 0.1) {
        let sparkle = grainVisible(grainM, fp) * min(cover, 1.0);
        if (sparkle > 0.0 && filmGrain.w > 0.65) {
          surfaceOptics.glint = max(surfaceOptics.glint, 0.75 * sparkle);
          surfaceOptics.glintRough = 0.05;
          surfaceOptics.glintN = normalize(m.n + filmGrain.xyz * 2.0);
        }
      }`
    : '';
  return /* wgsl */`${filmMeanWgsl}${filmRoughWgsl(metal)}
var<private> surfaceWeather: vec2f;
fn mat_aged(r: MaterialRow, young: Matter, pointM: vec3f, fp: f32, cause: Cause) -> Matter {
  let hasAging = r.film != NO_ROW || r.ages.x > 0.0 || r.ages.z > 0.0;
  var c = cause;
  if (hasAging) { c = wornCause(r, cause, pointM, fp); }
  let stains = repeatLayer(r, 3u);
  let stainM = select(0.05, stains.spacingM, stains.spacingM > 0.0);
  var m = young;
  let observed = surfaceWeather.y > 0.0;
  if (observed && r.family != LOOSE_BED) { m.wet = surfaceWeather.x; }
  m.kelvin = select(m.kelvin, surfaceWeather.y, observed);
  let age = clamp(c.age, 0.0, 1.0);
  let touch = r.ages.x * clamp(c.edge, 0.0, 1.0) * age;
  let up = clamp(c.up, -1.0, 1.0);
  let own = 0.5 + clamp(c.own, 0.0, 1.0);
  let grownShare = clamp(r.answers.w * sqrt(age) * (0.3 + 0.7 * smoothstep(-0.6, 0.8, up)) * own, 0.0, 1.0);
  let water = clamp(r.answers.y * age * (1.0 - 0.4 * up) * own, 0.0, 1.0);
  let dust = clamp(r.answers.z * age * smoothstep(0.1, 0.9, up), 0.0, 1.0);
  let life = select(grownShare, r.answers.w, observed);
  let years = select(clamp(r.ages.y * sqrt(age), 0.0, 1.0), r.ages.y, observed);
  var g = vec3f(0.0);
  if (r.film != NO_ROW && r.answers.w + r.answers.y + r.answers.z + r.ages.y > 0.0) {
    let p = piecePosition(stains, pointM, fp, r.seed + 46u);
    var spots = 1.0 - (1.0 - life) * (1.0 - water);
    ${pattern ? 'if (stains.pattern > 0.0 && stains.regularity > 0.0) {\n      spots += min(spots, 1.0 - spots) * layerSignal(stains, pointM, fp, r.seed + 31u);\n    } else ' : ''}if ((r.flags & 1u) == 1u) {
      let living = r.layers > 0u && life > 0.0;
      let shelter = clamp(1.0 - young.open, 0.0, 1.0);
      // source: colonisation by a second front from sheltered edges, conditional on unoccupied area
      spots += select(0.0, (1.0 - spots) * life * shelter, living);
      if (living && (r.flags & SHOOTS) == 0u) {
        // source: land-kinds/matter.ts lichen three-scale ragged crustose rosettes (17 cm, 7 cm, 2.6 cm)
        let patchMod = clamp(0.55 + 0.75 * wave3(p / 0.85, r.seed + 29u).w, 0.15, 1.35);
        let colonyShare = clamp(spots * patchMod, 0.0, 0.95);
        var rosette = 0.0;
        var nearest = 0.0;
        var rosetteGrad = vec3f(0.0);
        var rimTone = 0.0;
        let lf = flat_of(p, young.n);
        let sizes = vec3f(0.17, 0.07, 0.026);
        for (var q = 0u; q < 3u; q++) {
          let L = sizes[q];
          let fq = shows(L, fp);
          let occupy = select(0.85, 1.25, q > 0u) * colonyShare;
          // source: OURS, the mean cover of the colony drawn below when one grows in every cell, over 400,000 places at each of the three sizes
          var cov = 0.115 * min(occupy, 1.0);
          if (fq > 0.0) {
            var drawn = 0.0;
            let wob = 0.11 * wave3(p * (3.0 / L), r.seed + 30u + q).w + 0.055 * wave3(p * (8.0 / L), r.seed + 35u + q).w * shows(0.25 * L, fp);
            let rc = cells2(lf.q / L, r.seed + 41u + q);
            let rad = 0.11 + 0.34 * pow(mr(rc.id, 1), 1.5);
            let dist = length(rc.to.xy) + wob;
            if (mr(rc.id, 0) < occupy && dist < rad) {
              let rim = 1.0 - smoothstep(rad - 0.075, rad, dist);
              let crumb = 0.55 + 0.45 * smoothstep(-0.7, 0.8, wave3(p * (11.0 / L), r.seed + 45u + q).w);
              drawn = clamp(0.88 * rim * crumb, 0.0, 1.0);
              if (drawn * fq > nearest) {
                nearest = drawn * fq;
                let edgeDir = (lf.u * rc.to.x + lf.v * rc.to.y) / max(length(rc.to.xy), 1e-4);
                rosetteGrad = edgeDir * (0.45 * rim * (1.0 - rim) * fq);
                rimTone = (smoothstep(0.55 * rad, rad, dist) * 0.16 - 0.10 * (1.0 - smoothstep(0.0, 0.6 * rad, dist))) * fq;
              }
            }
            cov = mix(cov, drawn, fq);
          }
          // source: colonies of the three sizes settle each for itself, so the area they leave free is a product, and its mean the product of the means
          rosette = 1.0 - (1.0 - rosette) * (1.0 - cov);
        }
        spots = rosette;
        g = rosetteGrad;
        m.shade *= 1.0 + rimTone;
      } else {
        let grown = patches_of(p, stainM, spots, select(0.03, max(0.03, stains.shapeSpread), living), fp, r.seed + 31u);
        spots = grown.w;
        g = grown.xyz * 0.8;
      }
    } else if (spots > 0.0) {
      let f = shows(stainM, fp) * (1.0 - abs(up));
      if (f > 0.0) { spots *= 1.0 + f * (0.2 * wave3(vec3f(p.xy * 16.0, p.z * 0.9), r.seed + 31u).w + 0.5 * wave3(vec3f(p.xy * 3.1, p.z * 0.6), r.seed + 32u).w); }
    }
    let even = 1.0 - (1.0 - dust) * (1.0 - years);
    var cover = (1.0 - (1.0 - spots) * (1.0 - even)) * (1.0 - touch) * clamp(1.5 - 0.5 * young.open, 0.0, 1.5);
    ${sedimentCover}
    var filmVar = 0.0;
    if ((r.flags & 1u) == 1u && cover > 0.01) {
      let f = shows(0.012, fp);
      if (f > 0.0) {
        let fb = shows(0.0037, fp);
        let a = wave3(p * 80.0, r.seed + 33u);
        let b = wave3(p * 270.0, r.seed + 34u) * fb;
        if (r.layers > 0u && life > 0.0) { m.film_um *= 1.0 + stains.sizeSpread * f * (a.w + b.w); }
        let filmShare = min(cover, 1.0);
        m.shade *= 1.0 + f * filmShare * (0.25 * a.w + 0.2 * b.w);
        g += (a.xyz * 0.22 + b.xyz * 0.25) * (f * filmShare);
        // source: laws.ts bumps, tangent-plane slope variance of wave3 is 1.18 per unit amplitude squared
        let bumpScale = f * filmShare * (1.0 - touch);
        filmVar = 1.18 * (0.22 * 0.22 + 0.25 * 0.25 * fb * fb) * bumpScale * bumpScale;
      }
      ${mossBlock}
      m.n = bend(m.n, g * (1.0 - touch));
    }
    if (r.layers > 0u && m.film_um > 0.0 && !heightOnly) {
      let grainM = rockFabric(r).filmGrainM;
      if (grainM > 0.0 && water > 0.0) {
        let widthM = sqrt(grainM * stainM);
        let sizeM = vec3f(widthM, widthM, stainM);
        let stream = wave3(p / sizeM, r.seed + 36u);
        let amount = water * shows(widthM, fp);
        m.n = bend(m.n, stream.xyz * (amount * m.film_um * 1e-6) / sizeM);
        m.film_um *= 1.0 + stream.w * amount;
      }
      ${streakBlock}
      let slope = min(1.0, m.film_um * 1e-6 / max(grainM, 1e-9));
      let filmGrain = grainSlope(flat_of(p, young.n), grainM, slope, fp, r.seed + 35u, 0.0);
      m.n = bend(m.n, filmGrain.xyz);
      ${sedimentGlint}
    }
    heightM += m.film_um * 1e-6;
    m.rough = filmRough(r, m, cover, sqrt(max(0.75 * 0.75 - filmVar, 0.0)));
  }
  let pitted = r.ages.z * age;
  m.shade *= (1.0 + 0.18 * touch) * (1.0 - 0.15 * pitted);
  m.rough = lose(m.rough * (1.0 - 0.5 * touch), 0.12 * pitted * pitted);
  return m;
}
`;
}
