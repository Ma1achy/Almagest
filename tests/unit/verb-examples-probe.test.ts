import { it } from 'vitest';
import { askBare } from '../../src/ui/agent/serve.dev';
import { defaultCamera } from '../../src/engine/render/camera/flight/state';
import { sessionFor } from './engine/render/frame/session';
import minds from '../../src/engine/simulate/minds/plug';
import { wordsOf } from '../../src/ui/verbs.mjs';
import { atPlace } from '../../src/engine/run/fields/addressed';
import groundPlug from '../../src/kinds/land/planet/plug';
import { scale, unit } from '../../src/core/math/vec';

const address = '10/35/-9/-16/0>9/0/1/1/69>A1';
const direction = unit([-0.215997254, -0.140378502, 0.966250000]);

it('measures the real replies at the woodland fixture', async () => {
  const session = sessionFor(1, defaultCamera());
  const faces = await session.faces();
  const ask = async (words: string[]) => {
    const result = await askBare(session, words);
    console.log(words.slice(0, 3), JSON.stringify(result)?.slice(0, 3100));
    return result;
  };
  const ground = await atPlace(faces.take(groundPlug), 'ground', { address, moment: 0n });
  if (ground.ok) {
    const spot = { direction, cellM: 1 };
    const height = ground.value.at(spot);
    if (height.ok) {
      const origin = scale(direction, ground.value.radiusM + height.value.heightM + 10);
      await ask(['sense', 'laser', address, ...origin.map(String), ...scale(direction, -1).map(String), '100', '1', '10']);
    } else console.log('height', height);
  } else console.log('ground', ground);
  await ask(['landforms', address, ...direction.map(String), '8']);
  await ask(['landforms', address, ...direction.map(String), '5000']);
  for (const radius of [8, 4, 2, 1]) {
    const listed = await ask(['things', address, ...direction.map(String), String(radius), '0.1', '8']);
    if (listed.ok && Array.isArray(listed.value) && listed.value.length) break;
  }
  const census = await ask(wordsOf(minds.verbs[0]!.example));
  if (!census.ok) return;
  const ids = (census.value as {populations: {speciesId?: string; id?: string; species?: string}[]}).populations.map(p => p.speciesId ?? p.id ?? p.species);
  for (const species of [...new Set(['base:earth:fauna:steppe-horse', ...ids])].filter((id): id is string => Boolean(id)).slice(0, 10)) {
    const pose = await ask(['poses', 'stand', species, '1', '0.55', ...direction.map(String), '1', '--address', address]);
    if (pose.ok) break;
  }
}, 120_000);
