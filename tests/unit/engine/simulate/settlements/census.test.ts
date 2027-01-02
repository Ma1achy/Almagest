import { expect, it } from 'vitest';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { firstGalaxy } from '../../../../../src/session/galaxy/start';
import { keyOf, openCatalogue } from '../../../../../src/universe/catalogue';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { TODAY } from '../../../../../src/universe/time/now';
import { valueOf } from '../../../names/value';
import { settlementReaders } from './catalogue';

it.runIf(process.env.TOWN_CENSUS)('counts dated native peoples on successive seeded stellar samples', async () => {
  const settings = [0.01, 0.3, 1];
  const results = [];
  for (let seed = 11; seed <= 20; seed++) {
    const sky = openCatalogue({ seed });
    const galaxy = keyOf(valueOf(await firstGalaxy('spiral', TODAY, wish => sky.pick(wish), () => false)));
    const readers = settings.map(share => settlementReaders(seed, share));
    const take = readers[2]!;
    const moment = 0n;
    const tree = valueOf(await atPlace(take, 'star-tree', { address: galaxy, moment }));
    const stars = tree.near([0, 0, 0], 1000, 64);
    const counts = settings.map(() => 0);
    let oceans = 0, missing = 0;
    for (const star of stars) {
      const aged = valueOf(await atPlace(take, 'ages', { address: star.address, moment }));
      const system = aged.system!.system;
      for (const body of system.bodies.filter(body => body.make === 'sea')) {
        oceans++;
        const address = placeKey({ galaxy, star: star.place, body: body.id });
        const answers = [];
        for (const reader of readers) {
          const answer = await atPlace(reader, 'native-peoples', { address, moment });
          if (!answer.ok && answer.error.kind !== 'nothing-there') {
            missing++;
            console.log(seed, address, answer.error);
          }
          answers.push(answer);
        }
        for (const [i, answer] of answers.entries()) {
          if (!answer.ok) continue;
          expect(answer.value.lineage?.since).toBe(answer.value.originMoment);
          expect(answers.slice(i).every(later => later.ok && later.value.originMoment === answer.value.originMoment)).toBe(true);
          counts[i]!++;
        }
        const native = answers[2]!;
        if (!native.ok) continue;
        const record = native.value;
        console.log('origin', seed, address, String(record.originMoment), record.causes, record.fall,
          record.milestones.map(m => [m.id, m.elapsedYears]));
      }
    }
    const row = { seed, galaxy, stars: stars.length, oceans, missing, counts };
    results.push(row);
    console.log(JSON.stringify(row));
  }
  expect(results).toHaveLength(10);
  expect(results.every(row => row.missing === 0)).toBe(true);
  expect(results.some(r => r.counts[2]! > 0)).toBe(true);
}, 1800000);
