import { each } from '../../../core/math/geometry/components';
import { bend, ease, mixRough, mul, patchesOf, sat, seen, wave3 } from './laws';
import { NONE, type Cause, type Matter, type MaterialRow, type Vector3 } from '../../../core/physics/matter/types';

export const GROWS = 1;

export const ageWgsl = /* wgsl */`
var<private> surfaceWeather: vec2f;
fn mat_aged(r: MaterialRow, young: Matter, pointM: vec3f, fp: f32, cause: Cause) -> Matter {
  let c = wornCause(r, cause, pointM, fp);
  let stains = repeatLayer(r, 3u);
  let stainM = select(0.05, stains.spacingM, stains.spacingM > 0.0);
  var m = young;
  let observed = surfaceWeather.y > 0.0;
  if (observed) {
    m.wet = surfaceWeather.x;
    m.kelvin = surfaceWeather.y;
  }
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
    if (stains.pattern > 0.0 && stains.regularity > 0.0) {
      spots += min(spots, 1.0 - spots) * layerSignal(stains, pointM, fp, r.seed + 31u);
    } else if ((r.flags & 1u) == 1u) {
      let grown = patches_of(p, stainM, spots, 0.03, fp, r.seed + 31u);
      spots = grown.w;
      g = grown.xyz * 0.8;
    }
    else if (spots > 0.0) {
      let f = shows(stainM, fp) * (1.0 - abs(up));
      if (f > 0.0) { spots *= 1.0 + f * (0.2 * wave3(vec3f(p.xy * 16.0, p.z * 0.9), r.seed + 31u).w + 0.5 * wave3(vec3f(p.xy * 3.1, p.z * 0.6), r.seed + 32u).w); }
    }
    // Hollows keep more.
    let even = 1.0 - (1.0 - dust) * (1.0 - years);
    var cover = (1.0 - (1.0 - spots) * (1.0 - even)) * (1.0 - touch) * clamp(1.5 - 0.5 * young.open, 0.0, 1.5);
    if (r.layers > 0u && (r.flags & SEDIMENT) != 0u) {
      let settled = patches_of(p, stainM, cover, 0.03, fp, r.seed + 31u);
      cover = settled.w;
      m.n = bend(m.n, settled.xyz * min(1.0, r.film_um * 1e-6 / (0.03 * stainM)));
      // source: Beer-Lambert transmission averaged over exposed bed and one deposit, traversed on the way in and out
      let depth = 2e-6 * r.film_um * substance_row(r.film).scatter;
      m.film_um = r.film_um * cover;
      if (depth > 0.0 && cover < 1.0) {
        m.film_um = -r.film_um * log(mix(1.0, exp(-depth), cover)) / depth;
      }
    } else {
      m.film_um = r.film_um * -log(1.0 - 0.9502 * min(cover, 1.0)) / 3.0;
    }
    if ((r.flags & 1u) == 1u && cover > 0.01) {
      // What grows is uneven: older here, thinner there.
      let f = shows(0.012, fp);
      if (f > 0.0) {
        let a = wave3(p * 80.0, r.seed + 33u);
        let b = wave3(p * 270.0, r.seed + 34u) * shows(0.0037, fp);
        m.shade *= 1.0 + f * min(cover, 1.0) * (0.25 * a.w + 0.2 * b.w);
        g += (a.xyz * 0.22 + b.xyz * 0.25) * (f * min(cover, 1.0));
      }
      m.n = bend(m.n, g * (1.0 - touch));
    }
    if (r.layers > 0u && m.film_um > 0.0) {
      let grainM = rockFabric(r).filmGrainM;
      if (grainM > 0.0 && water > 0.0) {
        // source: design prior, runoff collects into rivulets between the particle and stain scales, with vertical correlation over the stain
        let widthM = sqrt(grainM * stainM);
        let sizeM = vec3f(widthM, widthM, stainM);
        let stream = wave3(p / sizeM, r.seed + 36u);
        let amount = water * shows(widthM, fp);
        m.n = bend(m.n, stream.xyz * (amount * m.film_um * 1e-6) / sizeM);
        m.film_um *= 1.0 + stream.w * amount;
      }
      // source: grains embedded in a film stand proud by at most the deposited thickness.
      let slope = min(1.0, m.film_um * 1e-6 / max(grainM, 1e-9));
      m.n = bend(m.n, grainSlope(flat_of(p, young.n), grainM, slope, fp, r.seed + 35u));
    }
    heightM += m.film_um * 1e-6;
    m.rough = mix_rough(m.rough, max(m.rough, 0.75), min(cover, 1.0));
  }
  let pitted = r.ages.z * age;
  m.shade *= (1.0 + 0.18 * touch) * (1.0 - 0.15 * pitted);
  m.rough = lose(m.rough * (1.0 - 0.5 * touch), 0.12 * pitted * pitted);
  return m;
}
`;

export function aged(r: MaterialRow, young: Matter, p: Vector3, fp: number, c: Cause): Matter {
  const a = r.answers, age = sat(c.age), touch = a.touch * sat(c.edge) * age, up = Math.min(Math.max(c.up, -1), 1), own = 0.5 + sat(c.own), pitted = a.radiation * age;
  let { rough, filmUm, shade, n } = young, g: Vector3 = [0, 0, 0];
  if (r.film !== NONE && a.life + a.water + a.wind + a.time > 0) {
    const life = sat(a.life * Math.sqrt(age) * (0.3 + 0.7 * ease(-0.6, 0.8, up)) * own),
      water = sat(a.water * age * (1 - 0.4 * up) * own),
      dust = sat(a.wind * age * ease(0.1, 0.9, up)),
      years = sat(a.time * Math.sqrt(age));
    let spots = 1 - (1 - life) * (1 - water);
    if (r.flags & GROWS) { const grown = patchesOf(p, 0.05, spots, 0.03, fp, r.seed + 31); spots = grown[3]; g = [grown[0] * 0.8, grown[1] * 0.8, grown[2] * 0.8]; }
    else if (spots > 0) {
      const f = seen(0.05, fp) * (1 - Math.abs(up));
      if (f > 0) spots *= 1 + f * (0.2 * wave3([p[0] * 16, p[1] * 16, p[2] * 0.9], r.seed + 31)[3] + 0.5 * wave3([p[0] * 3.1, p[1] * 3.1, p[2] * 0.6], r.seed + 32)[3]);
    }
    const even = 1 - (1 - dust) * (1 - years), cover = Math.min((1 - (1 - spots) * (1 - even)) * (1 - touch) * (1.5 - 0.5 * young.open), 1);
    filmUm = r.filmUm * -Math.log(1 - 0.9502 * cover) / 3;
    if (r.flags & GROWS && cover > 0.01) {
      const f = seen(0.012, fp);
      if (f > 0) {
        const a = wave3(mul(p, 80), r.seed + 33), b = wave3(mul(p, 270), r.seed + 34).map(x => x * seen(0.0037, fp));
        shade *= 1 + f * cover * (0.25 * a[3] + 0.2 * b[3]!);
        g = each(i => g[i]! + (a[i]! * 0.22 + b[i]! * 0.25) * f * cover);
      }
      n = bend(n, mul(g, 1 - touch));
    }
    rough = mixRough(rough, Math.max(rough, 0.75), cover);
  }
  return { ...young, n, filmUm, shade: shade * (1 + 0.18 * touch) * (1 - 0.15 * pitted), rough: Math.min(Math.sqrt((rough * (1 - 0.5 * touch)) ** 2 + 0.12 * pitted * pitted), 1) };
}
