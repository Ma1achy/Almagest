import { sourceOfKind } from '../../kinds/shared/registry/world';

const read = (load: () => Promise<{ default: string }>) => async () => (await load()).default;
const system = read(() => import('../../engine/render/level/system.ts?raw'));
const things = read(() => import('../things/index.ts?raw'));

type Law = readonly [decides: string, file: string, text: () => Promise<string>, at: string];
export const LAWS: Readonly<Record<string, readonly Law[]>> = {
  orbits: [['paths and positions', 'src/session/map/system.ts', read(() => import('../map/system.ts?raw')), 'export function systemMap('],
    ['marks and size', 'src/session/map/charts.ts', read(() => import('../map/charts.ts?raw')), 'const share = smoothstep01(']],
  systems: [['colour', 'src/engine/render/level/system.ts', system, 'const sun = sphere.albedo === undefined'], ['place and size', 'src/engine/render/level/system.ts', system, 'flat({ sphere']],
  ground: [['colour, place and size', 'src/session/things/ground.ts', read(() => import('../things/ground.ts?raw')), 'flat(out: FlatScene']],
  stars: [['colour, place and size', 'src/engine/render/star-life/level.ts', read(() => import('../../engine/render/star-life/level.ts?raw')), 'flat(item, _, out) {']],
  sea: [['light, place and size', 'src/engine/render/web/sea.ts', read(() => import('../../engine/render/web/sea.ts?raw')), 'block(tile: SeaTile, octant: number, space: number)']],
  web: [['colour, place and size', 'src/engine/render/level/web.ts', read(() => import('../../engine/render/level/web.ts?raw')), 'flat(item: WebCell']],
  things: [['pin colour', 'src/session/things/index.ts', things, 'colour: levelColour('], ['place and size', 'src/session/things/index.ts', things, 'function markAt('],
    ['grown lines', 'src/session/skeletons.ts', read(() => import('../skeletons.ts?raw')), 'private one(out']],
};

export async function lawsOf(level: string, kind?: string) {
  const found = await Promise.all((LAWS[level.split('/')[0]!] ?? []).map(async ([decides, file, text, at]) =>
    ({ decides, at: `${file}:${(await text()).split('\n').findIndex(line => line.includes(at)) + 1}` })));
  const at = kind && sourceOfKind(kind);
  return at ? [...found, { decides: 'record, size and growth', at }] : found;
}
