/**
 * The one list of everything that can be opened: made from the records, so that what is there is in it by itself. Find shows what is `accepted`; the rest opens by its id, for whoever judges its
 * picture. A yes is one line in accepted.json: the id, and what it rests on: the bench's picture beside the old one, with its commit, or that the live page has it. Nothing else says what a visitor finds.
 */
import accepted from '../universe/accepted.json';
import groundWaits from '../time/waits.json';
import { hasAnimals, type AlienId } from '../../makers/alien/places/index';
import { LAND_VIEWS } from '../../kinds/planet/land/views';
import { oldWorld } from '../../kinds/planet/land/made/index';
import { SYSTEM_LIST } from '../../kinds/planet/living/systems';
import { LISTED, stageId } from '../../makers/made/stage';
import { WORK_LIST, workId } from '../../makers/made/works/stage';
import { PICTURES } from '../../makers/made/pictures';
import { ALL_SCENARIOS } from '../../makers/galaxy/presets/index';
import { NEBULAE, REGIONS } from '../../engine/study/scenes';
import { GALAXY_TO_ATOM, SMALL_SCENES } from '../../kinds/small/view/scene-list';
import { NAMED } from './by-name';
import { JETS, PLACES } from '../place/index';
import { sceneName } from '../scene-name';

export type Tab = 'Galaxies' | 'Planets' | 'Nebulae' | 'Life' | 'Places';
export interface Listed {
  /** What `Engine.loadScene` opens. */ id: string;
  /** As a visitor reads it. */ name: string;
  tab: Tab;
  /** One or two words before the name. */ kind: string;
  accepted: boolean;
  /** Its first ground takes more than two seconds, and about how many: from the world being shown to land one can stand on. What grows and stands there comes after that. */ slow?: true; groundS?: number; /** Nobody has measured how long it takes: the made things and buildings, whose makers come first. */ unmeasured?: true;
}
const yes = accepted as Readonly<Record<string, string>>, big = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Measured in a headless browser on a full machine, 25 December (tools/page/open-place.mjs, `map` and `pages` together). */
const waits = groundWaits as Readonly<Record<string, number>>;
const entry = (id: string, name: string, tab: Tab, kind: string): Listed => ({ id, name, tab, kind, accepted: id in yes, ...id in waits ? { slow: true as const, groundS: waits[id]! } : {} });

const FAMILY: Readonly<Record<string, string>> = { galaxies: 'Galaxy', mergers: 'Merger', lenses: 'Lens', layered: 'Scene', stars_artefacts: 'Detector', creative: 'Peculiar' };
/** From where an old landform is seen, by the end of its id: said where the same one is there more than once. */
const FROM: readonly (readonly [RegExp, string])[] = [[/-air$/, 'from the air'], [/-low$/, 'from low down'], [/-(ground|eye)$/, 'from the ground'], [/-orbit$/, 'from orbit'], [/-rim$/, 'from the rim'], [/-map$/, 'from above']];
/** A height from which one sees a world and no place on it, m. */
const WORLD_M = 1e5;

/** Living places: the words of their records, and what stands behind the letters before them. */
const HOW: readonly (readonly [RegExp, string])[] = [[/-1m$/, ', close by'], [/-hill$/, ', from the hill'], [/-1km$/, ', from a kilometre up']];
const GROWS: readonly (readonly [RegExp, string])[] = [[/alpine|tundra|winter/, 'Cold land'], [/meadow|steppe|savanna|flowers|heath|hedgerow/, 'Meadow'], [/wood|forest|taiga|canopy|beech|oak|pine|edge/, 'Wood'], [/bog|mangrove|marsh|reeds|river|oasis|shore/, 'Wetland'], [/desert|scrub|volcanic|burnt/, 'Dry land'], [/fungi/, 'Forest floor'], [/redstar|alien|heavy|gale/, 'Imagined']];
/** Places of animals: those named after who lives there lose the word before it. */
const dwells = (name: string) => { const [, who, front] = /^At (.*?)( front)?$/.exec(name) ?? []; return who ? big(who) + (front ? ', from the front' : '') : name; };
const SKIES: Readonly<Record<string, string>> = { sun: 'in the sun', rain: 'in the rain', fog: 'in fog', after: 'after rain' }, OTHER: Readonly<Record<string, string>> = { redstar: 'Wood under a red star', alien: 'Wood of another world', heavy: 'Wood of a heavy world', gale: 'Wood in a steady gale', wood: 'Oak and birch wood', 'wood-autumn': 'Oak and birch wood in autumn', edge: 'Edge of a wood', 'edge-autumn': 'Edge of a wood in autumn', beech: 'Beeches', canopy: 'Over the rainforest', flowers: 'Flowers of a meadow', fungi: 'Fungi on dead wood', deadwood: 'Dead wood', reeds: 'Reeds' };
function living(id: string): { name: string; kind: string } {
  const bare = id.replace(/^place-/, '').replace(/^[pcsl]-/, ''), how = HOW.find(([r]) => r.test(bare)), core = how ? bare.replace(how[0], '') : bare, [, group, word = ''] = /^(year|day|sky)-(.*)$/.exec(core) ?? [];
  const said = group === 'year' ? `Oak wood in ${word}` : group === 'day' ? `Oak wood, ${word === 'moon' ? 'moonlight' : word}` : group === 'sky' ? `Meadow, ${SKIES[word] ?? word}` : OTHER[core] ?? big(core.replaceAll('-', ' '));
  return { name: said + (how?.[1] ?? ''), kind: group === 'sky' ? 'Meadow' : group ? 'Wood' : GROWS.find(([r]) => r.test(core))?.[1] ?? 'Land' };
}
const STONY: Readonly<Record<string, string>> = { mars: 'Mars, at your feet', moon: 'The Moon, at your feet', titan: 'Titan, at your feet', europa: 'Europa, at your feet', io: 'Io, at your feet', 'kinds-a': 'Kinds of rock, one', 'kinds-b': 'Kinds of rock, two', 'scree-middle': 'Scree slope', honeycomb: 'Honeycombed sandstone', columns: 'Basalt columns', valley: 'Glacial valley',
  'river-planet': 'River bank', 'river-planet-low': 'River, close to the water', 'river-planet-hand': 'River pebbles', 'river-planet-drone': 'River from the air', 'river-planet-plane': 'River from a plane', 'river-planet-high': 'River from 22 km up', 'river-planet-orbit': 'River from orbit' };
/** What hangs in the air over an old place (src/makers/ground/effects): the kind of it. */
const AIRS: readonly (readonly [RegExp, string])[] = [[/-(pollen|fireflies|wood-mist)$/, 'Wood'], [/-(canyon-\w+|river-glint)$/, 'River'], [/-(halo|sparkle|pillar|night-cloud|cloudlets|moon-ring)$/, 'Sky'], [/-wet-tor$/, 'Ground'], [/-aurora/, 'Sky']];

/** Lands whose plants follow from their conditions (src/makers/ground/niches.ts), by its names for them. */
const SOLVED: Readonly<Record<string, readonly [name: string, kind: string]>> = {
  pavement: ['Limestone pavement with plants in its cracks', 'Meadow'], rocks: ['Slope of four kinds of rock', 'Dry land'], pan: ['Salt pan and its rings of plants', 'Dry land'], seep: ['Seep under a rock wall', 'Wetland'], gorge: ['Shaded gorge', 'Wetland'], sink: ['Sinkhole', 'Landform'],
  fog: ['Coast that lives on fog', 'Dry land'], dome: ['Granite dome', 'Landform'], springs: ['Hot springs', 'Wetland'], cave: ['Cave mouth', 'Landform'], pasture: ['Grazed pasture', 'Meadow'], line: ['Tree line on a mountain', 'Cold land'], bog: ['Raised bog with pools', 'Wetland'],
  tufa: ['Tufa stream', 'Wetland'], boulders: ['Boulders in dry land', 'Dry land'], drifts: ['Snow drifts in the mountains', 'Cold land'], flows: ['Lava flows of many ages', 'Dry land'], clouds: ['Cloud forest', 'Wood'],
};
/** Of src/makers/flora/fungi.ts, by the names of its scenes. Those that are imagined keep the names their maker gave them. */
const FUNGI: Readonly<Record<string, string>> = {
  agaric: 'Fly agarics under birches', shelf: 'Brackets on a trunk', tuft: 'Honey fungus on a stump', found: 'Fungi of a forest floor', slime: 'Coats on dead wood', lichens: 'Lichens on rock', vaults: 'Vaults, a wood of giant caps', 'alien-caller': 'Caller, cups that glow by moonlight', 'alien-comber': 'Comber, a cap that creeps on its teeth',
  'alien-copper-weir': 'Copper weir, shelves that dam a spring', 'alien-drifter': 'Drifter, a cap that floats in thick air', 'alien-inn': 'Inn, with rooms for small animals',
};
const GREEN: Readonly<Record<string, string>> = { boulder: 'Moss and lichen on a boulder', pool: 'Weeds of a rock pool', band: 'Bands of life on a shore', desert: 'Living crust of a desert', snow: 'Algae on snow' };

/** Of the makers of things: what the first word of a picture's line makes. */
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
    // The solved Earth takes minutes to make its land, and none of its pictures was judged yet.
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
  // Two things of one name in one tab are told apart by a number.
  const seen = new Map<string, number>();
  return out.map(x => { const k = `${x.tab}/${x.name}`, n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n > 1 ? { ...x, name: `${x.name} ${n}` } : x; });
}
export const LIST: readonly Listed[] = made();
const byId = new Map(LIST.map(x => [x.id, x]));
export const listed = (id: string): Listed | undefined => byId.get(id);
