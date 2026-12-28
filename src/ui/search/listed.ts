import accepted from '../universe/accepted.json';
import groundWaits from '../time/waits.json';
import { hasAnimals, type AlienId } from '../../makers/life/alien/site-catalogue/index';
import { LAND_VIEWS } from '../../kinds/land/planet/land/views';
import { oldWorld } from '../../makers/land/planet-sites/made/index';
import { SYSTEM_LIST } from '../../kinds/land/planet/living/systems';
import { LISTED, stageId } from '../../session/worlds/made-stage';
import { WORK_LIST, workId } from '../../session/worlds/works-stage';
import { PICTURES } from '../../makers/built/made/pictures';
import { ALL_SCENARIOS } from '../../makers/cosmos/galaxy/presets/index';
import { NEBULAE, REGIONS } from '../../engine/render/study/scenes';
import { GALAXY_TO_ATOM, SMALL_SCENES } from '../../kinds/life/microscopic/view/scene-list';
import { NAMED } from './by-name';
import { JETS, PLACES } from '../place/index';
import { sceneName } from '../scene-name';

export type Tab = 'Galaxies' | 'Planets' | 'Nebulae' | 'Life' | 'Places';
export interface Listed {
    id: string;
    name: string;
  tab: Tab;
    kind: string;
  accepted: boolean;
    slow?: true; groundS?: number;   unmeasured?: true;
}
const yes = accepted as Readonly<Record<string, string>>, big = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const waits = groundWaits as Readonly<Record<string, number>>;
const entry = (id: string, name: string, tab: Tab, kind: string): Listed => ({ id, name, tab, kind, accepted: id in yes, ...id in waits ? { slow: true as const, groundS: waits[id]! } : {} });

const FAMILY: Readonly<Record<string, string>> = { galaxies: 'Galaxy', mergers: 'Merger', lenses: 'Lens', layered: 'Scene', stars_artefacts: 'Detector', creative: 'Peculiar' };
const FROM: readonly (readonly [RegExp, string])[] = [[/-air$/, 'from the air'], [/-low$/, 'from low down'], [/-(ground|eye)$/, 'from the ground'], [/-orbit$/, 'from orbit'], [/-rim$/, 'from the rim'], [/-map$/, 'from above']];
const WORLD_M = 1e5;

const HOW: readonly (readonly [RegExp, string])[] = [[/-1m$/, ', close by'], [/-hill$/, ', from the hill'], [/-1km$/, ', from a kilometre up']];
const GROWS: readonly (readonly [RegExp, string])[] = [[/alpine|tundra|winter/, 'Cold land'], [/meadow|steppe|savanna|flowers|heath|hedgerow/, 'Meadow'], [/wood|forest|taiga|canopy|beech|oak|pine|edge/, 'Wood'], [/bog|mangrove|marsh|reeds|river|oasis|shore/, 'Wetland'], [/desert|scrub|volcanic|burnt/, 'Dry land'], [/fungi/, 'Forest floor'], [/redstar|alien|heavy|gale/, 'Imagined']];
const dwells = (name: string) => { const [, who, front] = /^At (.*?)( front)?$/.exec(name) ?? []; return who ? big(who) + (front ? ', from the front' : '') : name; };
const SKIES: Readonly<Record<string, string>> = { sun: 'in the sun', rain: 'in the rain', fog: 'in fog', after: 'after rain' }, OTHER: Readonly<Record<string, string>> = { redstar: 'Wood under a red star', alien: 'Wood of another world', heavy: 'Wood of a heavy world', gale: 'Wood in a steady gale', wood: 'Oak and birch wood', 'wood-autumn': 'Oak and birch wood in autumn', edge: 'Edge of a wood', 'edge-autumn': 'Edge of a wood in autumn', beech: 'Beeches', canopy: 'Over the rainforest', flowers: 'Flowers of a meadow', fungi: 'Fungi on dead wood', deadwood: 'Dead wood', reeds: 'Reeds' };
function living(id: string): { name: string; kind: string } {
  const bare = id.replace(/^place-/, '').replace(/^[pcsl]-/, ''), how = HOW.find(([r]) => r.test(bare)), core = how ? bare.replace(how[0], '') : bare, [, group, word = ''] = /^(year|day|sky)-(.*)$/.exec(core) ?? [];
  const said = group === 'year' ? `Oak wood in ${word}` : group === 'day' ? `Oak wood, ${word === 'moon' ? 'moonlight' : word}` : group === 'sky' ? `Meadow, ${SKIES[word] ?? word}` : OTHER[core] ?? big(core.replaceAll('-', ' '));
  return { name: said + (how?.[1] ?? ''), kind: group === 'sky' ? 'Meadow' : group ? 'Wood' : GROWS.find(([r]) => r.test(core))?.[1] ?? 'Land' };
}
const STONY: Readonly<Record<string, string>> = { mars: 'Mars, at your feet', moon: 'The Moon, at your feet', titan: 'Titan, at your feet', europa: 'Europa, at your feet', io: 'Io, at your feet', 'kinds-a': 'Kinds of rock, one', 'kinds-b': 'Kinds of rock, two', 'scree-middle': 'Scree slope', honeycomb: 'Honeycombed sandstone', columns: 'Basalt columns', valley: 'Glacial valley',
  'river-planet': 'River bank', 'river-planet-low': 'River, close to the water', 'river-planet-hand': 'River pebbles', 'river-planet-drone': 'River from the air', 'river-planet-plane': 'River from a plane', 'river-planet-high': 'River from 22 km up', 'river-planet-orbit': 'River from orbit' };
const AIRS: readonly (readonly [RegExp, string])[] = [[/-(pollen|fireflies|wood-mist)$/, 'Wood'], [/-(canyon-\w+|river-glint)$/, 'River'], [/-(halo|sparkle|pillar|night-cloud|cloudlets|moon-ring)$/, 'Sky'], [/-wet-tor$/, 'Ground'], [/-aurora/, 'Sky']];

const SOLVED: Readonly<Record<string, readonly [name: string, kind: string]>> = {
  pavement: ['Limestone pavement with plants in its cracks', 'Meadow'], rocks: ['Slope of four kinds of rock', 'Dry land'], pan: ['Salt pan and its rings of plants', 'Dry land'], seep: ['Seep under a rock wall', 'Wetland'], gorge: ['Shaded gorge', 'Wetland'], sink: ['Sinkhole', 'Landform'],
  fog: ['Coast that lives on fog', 'Dry land'], dome: ['Granite dome', 'Landform'], springs: ['Hot springs', 'Wetland'], cave: ['Cave mouth', 'Landform'], pasture: ['Grazed pasture', 'Meadow'], line: ['Tree line on a mountain', 'Cold land'], bog: ['Raised bog with pools', 'Wetland'],
  tufa: ['Tufa stream', 'Wetland'], boulders: ['Boulders in dry land', 'Dry land'], drifts: ['Snow drifts in the mountains', 'Cold land'], flows: ['Lava flows of many ages', 'Dry land'], clouds: ['Cloud forest', 'Wood'],
};
const FUNGI: Readonly<Record<string, string>> = {
  agaric: 'Fly agarics under birches', shelf: 'Brackets on a trunk', tuft: 'Honey fungus on a stump', found: 'Fungi of a forest floor', slime: 'Coats on dead wood', lichens: 'Lichens on rock', vaults: 'Vaults, a wood of giant caps', 'alien-caller': 'Caller, cups that glow by moonlight', 'alien-comber': 'Comber, a cap that creeps on its teeth',
  'alien-copper-weir': 'Copper weir, shelves that dam a spring', 'alien-drifter': 'Drifter, a cap that floats in thick air', 'alien-inn': 'Inn, with rooms for small animals',
};
const GREEN: Readonly<Record<string, string>> = { boulder: 'Moss and lichen on a boulder', pool: 'Weeds of a rock pool', band: 'Bands of life on a shore', desert: 'Living crust of a desert', snow: 'Algae on snow' };

const MAKES: Readonly<Record<string, string>> = { craft: 'Spacecraft', base: 'Station', instruments: 'Telescope', little: 'Little system', green: 'Little system' };

function made(): Listed[] {
  const out: Listed[] = [];
  for (const s of ALL_SCENARIOS) out.push(entry(s.id, sceneName(s), 'Galaxies', FAMILY[s.family] ?? 'Galaxy'));
  const land = new Set(LAND_VIEWS.map(v => v.id));
  for (const s of SYSTEM_LIST) if (!land.has(s.id)) out.push(entry(s.id, s.name, 'Planets', 'Star system'));
  for (const p of [...PLACES, JETS]) out.push(entry(p.id, p.name, 'Planets', p.kind));
  for (const n of [...NEBULAE, ...REGIONS]) out.push(entry(n.id, n.name, 'Nebulae', n.kind));
  for (const s of SMALL_SCENES) out.push(entry(s.id, s.name, 'Places', s.thing === 'leaf' ? 'Leaf' : s.thing === 'sand' ? 'Sand' : s.thing === 'kiln' || s.thing === 'smoke' ? 'Imagined life' : 'Water'));
  out.push(entry(GALAXY_TO_ATOM, 'Galaxy to atom', 'Places', 'Flight'));
  const often = new Map<string, number>(); for (const v of LAND_VIEWS) often.set(v.name, (often.get(v.name) ?? 0) + 1);
  for (const v of LAND_VIEWS) {
    const world = Math.hypot(...v.eye) - oldWorld(v.made).R > WORLD_M, from = often.get(v.name)! > 1 && !/, from /.test(v.name) ? FROM.find(([r]) => r.test(v.id))?.[1] : undefined;
    const e = entry(v.id, v.name + (from ? `, ${from}` : ''), world ? 'Planets' : 'Places', world ? 'World' : 'Landform');
    out.push(v.made === 'earth' ? { ...e, unmeasured: true } : e);
  }
  for (const [name, title] of LISTED) out.push({ ...entry(stageId(name), title, 'Places', MAKES[PICTURES.find(p => p[0] === name)![1].split(' ')[0]!]!), unmeasured: true });
  for (const [view, title] of WORK_LIST) out.push({ ...entry(workId(view), title, 'Places', view.startsWith('b-boat') ? 'Boat' : view.startsWith('a-') ? 'Street' : view.startsWith('t-') ? 'Town' : 'Building'), unmeasured: true });
  for (const n of NAMED) {
    if (n.id.startsWith('place-n-')) { const [name, kind] = SOLVED[n.id.slice(8)]!; out.push(entry(n.id, name, 'Places', kind)); }
    else if (n.id.startsWith('fungi-')) { const m = n.id.slice(6); out.push(entry(n.id, FUNGI[m] ?? `${big(m.replace('near-', '').replaceAll('-', ' '))}, close by`, 'Life', /^(alien-|vaults)/.test(m) ? 'Imagined' : 'Fungi')); }
    else if (n.id.startsWith('green-')) out.push(entry(n.id, GREEN[n.id.slice(6)]!, 'Life', 'Small green'));
    else if (n.id.startsWith('place-')) { const { name, kind } = living(n.id); out.push(entry(n.id, name, 'Places', kind)); }
    else if (n.id.startsWith('ground-')) out.push(entry(n.id, STONY[n.id.slice(7)] ?? n.name, 'Places', n.id === 'ground-beech-wood' ? 'Wood' : 'Ground'));
    else if (n.id.startsWith('effect-')) out.push(entry(n.id, n.name, 'Places', AIRS.find(([r]) => r.test(n.id))?.[1] ?? 'Weather'));
    else if (n.id === 'eclipse-wood') out.push(entry(n.id, n.name, 'Places', 'Wood'));
    else if (n.id.startsWith('age-')) out.push(entry(n.id, n.name, 'Life', 'Animals'));
    else if (n.id.startsWith('aurora-')) out.push(entry(n.id, n.name, 'Planets', 'World'));
    else if (n.id.startsWith('atlas-')) out.push(entry(n.id, n.name, 'Planets', 'Imagined'));
    else { const animals = hasAnimals(n.id.slice(6) as AlienId); out.push(entry(n.id, animals ? dwells(n.name) : n.name, animals ? 'Life' : 'Places', animals ? 'Animals' : 'Imagined')); }
  }
  const seen = new Map<string, number>();
  return out.map(x => { const k = `${x.tab}/${x.name}`, n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n > 1 ? { ...x, name: `${x.name} ${n}` } : x; });
}
export const LIST: readonly Listed[] = made();
const byId = new Map(LIST.map(x => [x.id, x]));
export const listed = (id: string): Listed | undefined => byId.get(id);
