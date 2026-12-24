/**
 * What years do to any material. One law for every family, after the family has said how its pieces lie. Four causes put the film of the row
 * (lichen, rust, dirt, dust, patina) on; hands and feet take it off at the edges, and make them paler and smoother in the same place.
 * A film is made to be opaque where it is whole: give it a thickness of three free paths of light in the visible. Then the mean of
 * a patchy film is a thickness too: -ln(1 - share covered (1 - e^-3)) / 3 of the whole.
 * New (age 0) is clean. A material that answers to nothing keeps its film as it is: a varnish.
 */
import { ease, mixRough, patches, sat } from './laws';
import { NONE, type Cause, type Matter, type MaterialRow, type V3 } from './types';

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
  if (r.film != NO_ROW && r.answers.w + r.answers.y + r.answers.z + r.ages.y > 0.0) {
    // Life and rust spread from places where they began; dust and tarnish lie evenly. Hollows keep more.
    let some = 1.0 - (1.0 - life) * (1.0 - water);
    let spots = patches(p, 0.05, some, fp, r.seed + 31u);
    let even = 1.0 - (1.0 - dust) * (1.0 - years);
    let cover = (1.0 - (1.0 - spots) * (1.0 - even)) * (1.0 - touch) * clamp(1.2 - 0.2 * young.open, 0.0, 1.0);
    m.film_um = r.film_um * -log(1.0 - 0.9502 * min(cover, 1.0)) / 3.0;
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
  let { rough, filmUm } = young;
  if (r.film !== NONE && a.life + a.water + a.wind + a.time > 0) {
    const life = sat(a.life * Math.sqrt(age) * (0.3 + 0.7 * ease(-0.6, 0.8, up)) * own), water = sat(a.water * age * (1 - 0.4 * up) * own), dust = sat(a.wind * age * ease(0.1, 0.9, up)), years = sat(a.time * Math.sqrt(age));
    const spots = patches(p, 0.05, 1 - (1 - life) * (1 - water), fp, r.seed + 31), even = 1 - (1 - dust) * (1 - years), cover = Math.min((1 - (1 - spots) * (1 - even)) * (1 - touch) * sat(1.2 - 0.2 * young.open), 1);
    filmUm = r.filmUm * -Math.log(1 - 0.9502 * cover) / 3; rough = mixRough(rough, Math.max(rough, 0.75), cover);
  }
  return { ...young, filmUm, shade: young.shade * (1 + 0.18 * touch) * (1 - 0.15 * pitted), rough: Math.min(Math.sqrt((rough * (1 - 0.5 * touch)) ** 2 + 0.12 * pitted * pitted), 1) };
}
