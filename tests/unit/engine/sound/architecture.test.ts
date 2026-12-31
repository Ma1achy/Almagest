import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../tools/checks/rules.mjs';

const room = 'src/engine/sound/room';
const files = ['paths/bounces', 'cells', 'diffraction', 'paths/reflections', 'solve', 'paths/straight'].map(name => `${room}/${name}.ts`);
const sound = 'src/engine/sound/gives.ts', solid = 'src/engine/simulate/solid/gives.ts';
const solidVectors = 'src/engine/simulate/solid/geometry/vec.ts';
const systemPlaces = (sources: ReadonlyMap<string, string>) => places(sources).filter(place => String(place.rule) === 'system');
const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

it('uses core vector laws in sound paths without running the solid system', () => {
  const sources = new Map([...files, sound, solid, solidVectors].map(path => [path, read(path)]));
  expect(systemPlaces(sources).map(({ key }) => key)).toEqual([]);
  const planted = `${room}/paths/bounces.ts`;
  sources.set(planted, `import { dot } from '../../../simulate/solid/geometry/vec';\n${sources.get(planted)}`);
  expect(systemPlaces(sources)).toMatchObject([{ rule: 'system', file: planted, line: 1 }]);
});
