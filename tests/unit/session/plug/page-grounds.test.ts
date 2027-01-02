import { expect, it } from 'vitest';
import { plugs } from '../../../../src/session/plug/cards';
import { facesFor } from '../../../../src/session/plug/faces';
import { designNamed } from '../../../../src/session/worlds/design';
import { groundDesignNames } from '../../../../src/session/worlds/design/ground';
import { placeKey } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';

const take = facesFor(plugs, { seed: 1, how: NONE })({ id: 'page-worlds', name: 'Page worlds', ticket: 'test', reads: ['clouds', 'particles'] });
const SLOW_MS = 3000;

it.each(groundDesignNames)('gives %s its clouds and what falls there, or says that there is none, as the page lets pass and nothing else', async name => {
  const { scene } = designNamed(name)!, refused: string[] = [];
  for (const { id, land } of scene.spheres) if (land) for (const face of ['clouds', 'particles'] as const) {
    const startMs = performance.now(), opened = await take(face), told = opened.ok ? await opened.value.of({ address: placeKey({ galaxy: name, star: scene.of, body: id }), moment: 0n }) : opened, ms = performance.now() - startMs;
    if (ms > SLOW_MS) console.log('slow ground', name, id, face, Math.round(ms), 'ms', told.ok ? 'made' : told.error.kind);
    // source: kinds/land/weather/clouds.ts, the page tells every refusal but this one as a fault of its picture
    if (!told.ok && told.error.kind !== 'nothing-there') refused.push(`${id} ${face}: ${JSON.stringify(told.error)}`);
  }
  expect(refused).toEqual([]);
}, 120_000);
