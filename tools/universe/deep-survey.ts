import { writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { NOW, openCatalogue, placeOf } from '../../src/universe/catalogue';
import { HOME } from '../../src/universe/home';
import type { Cone, FarEntries, Vec3 } from '../../src/universe/interface';
import { FIELD_AXIS, FIELD_HALF_RAD, FIELD_SEARCH_R } from '../../src/universe/field-survey';
import { FAR_MPC } from '../../src/session/sky-search';

for (const seed of process.argv.length > 2 ? process.argv.slice(2).map(Number) : [1]) {
  const sky = openCatalogue({ seed, fieldRoom: 160e6, hostRoom: 96e6 });
  const origin = placeOf([160, 160, 160].map(v => v + (seed - 1) * 64) as Vec3);
  const host = seed === 1 ? HOME : await sky.pick({ logStars: [10.3, 11], satellite: false, kinds: ['spiral', 'barred spiral'] }, origin);
  const from = sky.recordNow(host, NOW.etaNow).place;
  const cone: Cone = { ...NOW, s: 1, origin: from, apex: from, axis: FIELD_AXIS, cosHalf: Math.cos(FIELD_HALF_RAD),
    chi: [0, FAR_MPC], cut: { magnitude: FIELD_SEARCH_R } };
  const answers: FarEntries[] = [];
  for (const e of sky.stream(cone)) if (e.count) answers.push(e);
  writeFileSync(`out/deep-survey${seed === 1 ? '' : '-' + seed}.bin`, serialize({ seed, host, cone, answers, complete: true }));
  console.log({ seed, host, count: answers.reduce((sum, e) => sum + e.count, 0), ...sky.cost() });
}
