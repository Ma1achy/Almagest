import type { LaidHome } from '../../makers/shared/laid/gives';
import bodies from './data/bodies.json';
import { parseBody, parseMix } from './record';
import { atlasSystem, missing } from './system';
import type { Bodies } from './world';

const worlds: readonly Bodies[] = bodies.map(raw => ({ ...raw, body: parseBody(raw.body), air: { p: raw.air.p, mix: parseMix(raw.air.mix) } }));

export default worlds.filter(w => !missing(w)).map((w): LaidHome => ({
  id: `atlas-${w.id}`,
  name: w.name,
  kind: 'Atlas world',
  source: 'src/makers/shared/atlas-worlds.json',
  author: 'owner',
  replaces: ['system-bodies'],
  leavesToSeed: ['ground-relief', 'weather', 'sky-background'],
  system: () => atlasSystem(w),
}));
