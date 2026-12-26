/**
 * What years do to any material. One law for every family, after the family has said how its pieces lie. Four causes put the film of the row
 * (lichen, rust, dirt, dust, patina) on; hands and feet take it off at the edges, and make them paler and smoother in the same place.
 * A film is made to be opaque where it is whole: give it a thickness of three free paths of light in the visible. Then the mean of
 * a patchy film is a thickness too: -ln(1 - share covered (1 - e^-3)) / 3 of the whole.
 * Rust, lichen and moss spread from places where they began, with borders (flag GROWS of the row). Dirt and tarnish have no borders: they lie
 * thin, and where water runs down a steep face (z is up) they lie in runs.
 * New (age 0) is clean. A material that answers to nothing keeps its film as it is: a varnish.
 */
import { bend, ease, mixRough, mul, patchesOf, sat, seen, wave3 } from './laws';
import { NONE, type Cause, type Matter, type MaterialRow, type V3 } from '../../core/matter-types';

/** Flag of a row: its film grows from spots. */
export const GROWS = 1;

export const ageWgsl = /* wgsl */`
fn mat_aged(r: MaterialRow, young: Matter, p: vec3f, fp: f32, c: Cause) -> Matter {
  var m = young;
  let age = clamp(c.age, 0.0, 1.0);
  let touch = r.ages.x * clamp(c.edge, 0.0, 1.0) * age;
  let up = clamp(c.up, -1.0, 1.0);
  let own = 0.5 + clamp(c.own, 0.0, 1.0);
  let life = clamp(r.answers.w * sqrt(age) * (0.3 + 0.7 * smoothstep(-0.6, 0.8, up)) * own, 0.0, 1.0);
  let water = clamp(r.answers.y * age * (1.0 - 0.4 * up) * own, 0.0, 1.0);
  let dust = clamp(r.answers.z * age * smoothstep(0.1, 0.9, up), 0.0, 1.0);
  let years = clamp(r.ages.y * sqrt(age), 0.0, 1.0);
  var g = vec3f(0.0);
  if (r.film != NO_ROW && r.answers.w + r.answers.y + r.answers.z + r.ages.y > 0.0) {
    var spots = 1.0 - (1.0 - life) * (1.0 - water);
    if ((r.flags & 1u) == 1u) {
      let grown = patches_of(p, 0.05, spots, 0.03, fp, r.seed + 31u);
      spots = grown.w;
      g = grown.xyz * 0.8;
    }
    else if (spots > 0.0) {
      let f = shows(0.05, fp) * (1.0 - abs(up));
      if (f > 0.0) { spots *= 1.0 + f * (0.2 * wave3(vec3f(p.xy * 16.0, p.z * 0.9), r.seed + 31u).w + 0.5 * wave3(vec3f(p.xy * 3.1, p.z * 0.6), r.seed + 32u).w); }
    }
    // Hollows keep more.
    let even = 1.0 - (1.0 - dust) * (1.0 - years);
    let cover = (1.0 - (1.0 - spots) * (1.0 - even)) * (1.0 - touch) * clamp(1.5 - 0.5 * young.open, 0.0, 1.5);
    m.film_um = r.film_um * -log(1.0 - 0.9502 * min(cover, 1.0)) / 3.0;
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
    m.rough = mix_rough(m.rough, max(m.rough, 0.75), min(cover, 1.0));
  }
  let pitted = r.ages.z * age;
  m.shade *= (1.0 + 0.18 * touch) * (1.0 - 0.15 * pitted);
  m.rough = lose(m.rough * (1.0 - 0.5 * touch), 0.12 * pitted * pitted);
  return m;
}
`;

export function aged(r: MaterialRow, young: Matter, p: V3, fp: number, c: Cause): Matter {
  const a = r.answers, age = sat(c.age), touch = a.touch * sat(c.edge) * age, up = Math.min(Math.max(c.up, -1), 1), own = 0.5 + sat(c.own), pitted = a.radiation * age;
  let { rough, filmUm, shade, n } = young, g: V3 = [0, 0, 0];
  if (r.film !== NONE && a.life + a.water + a.wind + a.time > 0) {
    const life = sat(a.life * Math.sqrt(age) * (0.3 + 0.7 * ease(-0.6, 0.8, up)) * own), water = sat(a.water * age * (1 - 0.4 * up) * own), dust = sat(a.wind * age * ease(0.1, 0.9, up)), years = sat(a.time * Math.sqrt(age));
    let spots = 1 - (1 - life) * (1 - water);
    if (r.flags & GROWS) { const grown = patchesOf(p, 0.05, spots, 0.03, fp, r.seed + 31); spots = grown[3]; g = [grown[0] * 0.8, grown[1] * 0.8, grown[2] * 0.8]; }
    else if (spots > 0) { const f = seen(0.05, fp) * (1 - Math.abs(up)); if (f > 0) spots *= 1 + f * (0.2 * wave3([p[0] * 16, p[1] * 16, p[2] * 0.9], r.seed + 31)[3] + 0.5 * wave3([p[0] * 3.1, p[1] * 3.1, p[2] * 0.6], r.seed + 32)[3]); }
    const even = 1 - (1 - dust) * (1 - years), cover = Math.min((1 - (1 - spots) * (1 - even)) * (1 - touch) * (1.5 - 0.5 * young.open), 1);
    filmUm = r.filmUm * -Math.log(1 - 0.9502 * cover) / 3; if (r.flags & GROWS && cover > 0.01) { const f = seen(0.012, fp); if (f > 0) { const a = wave3(mul(p, 80), r.seed + 33), b = wave3(mul(p, 270), r.seed + 34).map(x => x * seen(0.0037, fp)); shade *= 1 + f * cover * (0.25 * a[3] + 0.2 * b[3]!); g = [0, 1, 2].map(i => g[i]! + (a[i]! * 0.22 + b[i]! * 0.25) * f * cover) as unknown as V3; } n = bend(n, mul(g, 1 - touch)); }
    rough = mixRough(rough, Math.max(rough, 0.75), cover);
  }
  return { ...young, n, filmUm, shade: shade * (1 + 0.18 * touch) * (1 - 0.15 * pitted), rough: Math.min(Math.sqrt((rough * (1 - 0.5 * touch)) ** 2 + 0.12 * pitted * pitted), 1) };
}
