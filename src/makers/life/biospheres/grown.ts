import { draw } from '../../../core/random/chain';
import { LAWS } from '../alien/genomes/genome';
import { DRIVES } from '../alien/genomes/sea';
import { leafFor } from '../../land/terrain/patterns/biomes';
import { clamp } from '../../land/terrain/noise';
import { inRealm, livesIn, shares, skillOf, usedMedia, type MediaUse, type Medium, type Shares } from './habitat/media';
import type { PlaceConditions } from './habitat/conditions';
import { GUTS, quantity, tolerance, type LifeStage, type PartRecord, type Role, type SpeciesOrigin, type SpeciesRecord } from './record';
import type { LifeWorld } from './habitat/world';

interface BranchAsk {
  readonly id: string;
  readonly name: string;
  readonly cladeId: string;
  readonly parentId: string;
  readonly role: Role;
  readonly media: MediaUse;
  readonly origin: SpeciesOrigin;
  readonly minEra: LifeStage;
  readonly divergedGyr: number;
  readonly regionHome: number;
  readonly home: PlaceConditions;
  readonly warmerC: number;
  readonly sizeClass: number;
}

export function mediaDrawn(seed: number, home: PlaceConditions, byTheSea: boolean): MediaUse {
  const u = (use: string) => draw(seed, `media.${use}`), air = home.pressurePa / 101325 * 9.81 / Math.max(home.gravityMS2, 0.5);
  // source: PRIOR, how open each medium stands: air by its lift for a weight, trees by rain, soil by its depth
  const open: Record<Medium, number> = {
    land: 1, water: byTheSea ? 1 : 0.35 * home.wetness, climb: clamp(home.rainMmYr / 1200, 0, 1), air: clamp(air, 0, 1.5), burrow: clamp(home.soilShare, 0, 1),
  };
  const pull = (Object.keys(open) as Medium[]).map(m => [m, open[m] * u(m) ** 2] as const).sort((a, b) => b[1] - a[1]);
  const kept = pull.slice(0, 3).filter(([, x]) => x > 0.25 * pull[0]![1]), feeds = shares(Object.fromEntries(kept));
  const still: Partial<Record<Medium, number>> = { ...feeds, air: 0 }, rests = shares(Object.values(still).some(x => x > 0) ? still : { land: 1 });
  const breathesWater = feeds.water > 0.95, drier: Shares = rests.water < 1 ? shares({ ...rests, water: 0 }) : shares({ land: 1 });
  const wetYoung = feeds.water > 0 && u('young') < 0.4;
  return { feeds, rests, breeds: breathesWater ? feeds : wetYoung ? shares({ water: 1 }) : drier, young: breathesWater ? feeds : wetYoung ? shares({ water: 1 }) : rests };
}

// source: heaviest living fliers some 15 kg, extinct ones some 70 (Chatterjee & Templin 2007), more in thick air and under a weak pull
const FLYING_KG = 15;
// source: ESTIMATE, a made walker stands on four legs, the number its legs' thickness is reckoned with
const LEGS = 4;
const LIMBS: Readonly<Record<Medium, readonly [name: string, tag: string]>> = { land: ['legs', 'walking'], water: ['paddles', 'swimming'], climb: ['grasping toes', 'climbing'], air: ['wings', 'flying'], burrow: ['digging claws', 'digging'] };

export function branchGrown(world: LifeWorld, seed: number, ask: BranchAsk): SpeciesRecord {
  const { role, media, home, sizeClass } = ask, u = (use: string) => draw(seed, `synth.${use}`);
  const pull = Math.max(0.15, world.gravityMS2 / 9.81), airBar = Math.max(0.05, world.pressurePa / 101325), leaf = leafFor(world.starTempK);
  const still = role === 'producer' || role === 'decomposer', wetShare = livesIn(media, 'water'), swims = wetShare > 0.95, flies = media.feeds.air > 0;
  const free = role === 'producer' ? Math.max(0.05, 0.8 * 10 ** (3.2 * sizeClass) * pull ** -0.8) : role === 'decomposer' ? 0.04 + 0.6 * sizeClass
    : Math.max(0.004, 0.015 * 10 ** (4.1 * sizeClass) * (swims ? 1.4 : pull ** -0.55));
  const massKg = flies ? Math.min(free, FLYING_KG * airBar / pull) : free;
  const lengthM = role === 'producer' ? clamp(0.45 * massKg ** 0.34 * pull ** -0.35, 0.12, 85) : clamp(0.24 * massKg ** 0.34, 0.03, 28);
  const heightM = role === 'producer' ? lengthM : swims ? lengthM * (0.22 + 0.25 * u('deep')) : lengthM * (0.45 + 0.4 * u('tall')) * pull ** -0.2;
  const canopyM = role === 'producer' ? Math.max(0.1, heightM * (0.22 + 0.28 * u('crown'))) : lengthM * 0.5;
  const skill = skillOf(media), hunts = role === 'hunter';
  const pace: Record<Medium, number> = {
    land: LAWS.walk(Math.max(0.02, heightM * 0.65), pull, hunts ? 0.78 : 0.42).v, water: Math.min(16, 1.4 * lengthM ** 0.5 * (hunts ? 1.45 : 1)),
    climb: 0.4 * lengthM ** 0.3, air: LAWS.glide(massKg, pull, airBar), burrow: 0.05,
  };
  const used = still ? [] : usedMedia(media), speedMS = still ? 0 : skill * Math.max(...used.map(m => pace[m]));
  const cold = home.meanWarmthC + ask.warmerC, ectotherm = still || swims || massKg < 0.05 || u('ecto') < 0.35, furred = cold < 8 && !ectotherm;
  const group = still ? 1 : hunts ? u('pack') < 0.35 ? 3 + Math.floor(5 * u('packn')) : 1 : swims ? Math.round(6 + 90 * u('school') ** 1.6) : Math.round(2 + 24 * u('herd') ** 1.4);
  const drive = still ? 'sessile' : used.map(m => m === 'water' ? DRIVES[Math.floor(u('drive') * DRIVES.length)]! : LIMBS[m][1]).join(' and ');
  const coatKind = role === 'producer' ? 'leaf-bark' : role === 'decomposer' ? 'chitin-cap' : swims ? 'scales' : furred ? 'dense-fur' : u('coat') < 0.45 ? 'hide' : 'plates';
  const tint = (low: number, more: number, use: string) => low + more * u(use), leafy = (own: number, k: number, use: string) => own * leaf[k]! * (0.8 + 0.4 * u(use));
  const colour = role === 'producer' ? [leafy(0.11, 0, 'r'), leafy(0.25, 1, 'g'), leafy(0.08, 2, 'b')]
    : role === 'decomposer' ? [tint(0.35, 0.25, 'r'), tint(0.24, 0.2, 'g'), tint(0.14, 0.12, 'b')] : [tint(0.2, 0.35, 'r'), tint(0.18, 0.28, 'g'), tint(0.14, 0.22, 'b')];
  const coat: PartRecord = {
    name: `${coatKind} coat`, kind: coatKind, tags: [role, ectotherm ? 'ectotherm' : 'endotherm'],
    quantities: { thicknessMm: quantity(furred ? 14 + 12 * u('thick') : 1.5 + 5 * u('thick'), 'mm', 0.1, 80), reflectR: quantity(colour[0]!, 'share', 0.01, 0.95), reflectG: quantity(colour[1]!, 'share', 0.01, 0.95), reflectB: quantity(colour[2]!, 'share', 0.01, 0.95) },
  };
  const limb = (m: Medium): PartRecord => ({
    name: LIMBS[m][0], kind: 'locomotion', tags: [LIMBS[m][1]],
    quantities: {
      share: quantity(livesIn(media, m), 'share', 0, 1), speedMS: quantity(skill * pace[m], 'm/s', 0, 45),
      spanM: quantity(m === 'air' ? Math.sqrt(LAWS.wing(massKg, pull, airBar, Math.max(2, pace.air)) / skill) : heightM * 0.6, 'm', 0.005, 25), radiusM: quantity(LAWS.leg(massKg, pull, Math.max(0.05, heightM * 0.6), LEGS), 'm', 0.001, 1.2), ...m === 'land' && { count: quantity(LEGS, 'legs', 0, 12) },
    },
  });
  const parts: PartRecord[] = role === 'producer' ? [
    { name: 'stem', kind: 'support', quantities: { heightM: quantity(heightM, 'm', 0.02, 120), widthM: quantity(Math.max(0.01, heightM * 0.04 * pull ** 0.3), 'm', 0.005, 8) }, tags: ['structural'] },
    { name: 'collector', kind: 'foliage', quantities: { radiusM: quantity(canopyM, 'm', 0.02, 35) }, tags: ['photosynthetic'] },
  ] : role === 'decomposer' ? [{ name: 'mycelium', kind: 'network', quantities: { reachM: quantity(0.5 + 2 * sizeClass, 'm', 0.05, 15) }, tags: ['saprotroph'] }]
    : [...used.map(limb), { name: hunts ? 'jaws' : 'crop', kind: 'feeding', quantities: { gapeM: quantity(Math.max(0.005, lengthM * (hunts ? 0.18 : 0.09)), 'm', 0.001, 2.5) }, tags: hunts ? [role, 'grasping'] : [role] }];

  const span = 10 + 7 * u('tspan'), rain = home.rainMmYr, drier = rain * (0.35 + 0.25 * u('rlo')), wetter = Math.max(drier + 400, rain * (1.6 + 0.8 * u('rhi')));
  const shade = role === 'producer' ? Math.max(0.015, 0.36 * (1 - u('shade'))) : 0, dry = swims ? 0 : 1, depth = swims ? home.depthM : 300;
  const from = (part: Shares) => inRealm(part, 'dry') > 0;
  return {
    id: ask.id, seed, name: ask.name, origin: ask.origin, baseDesign: { source: 'generated', originalName: ask.cladeId, diverged: true },
    role, trophicLevel: role === 'producer' ? 1 : role === 'decomposer' ? 1.5 : role === 'eater' ? 2 : 3, media, gut: GUTS[role],
    cladeId: ask.cladeId, parentId: ask.parentId, divergedGyr: ask.divergedGyr, extinctGyr: null, minEra: ask.minEra, regionHome: ask.regionHome,
    dispersal: {
      seaCross: swims ? 0.65 + 0.3 * u('sea') : flies ? 0.35 + 0.35 * u('sea') : wetShare > 0 ? 0.2 + 0.3 * u('sea') : 0.02 + 0.06 * u('sea'),
      mountainCross: swims ? 0 : flies ? 0.85 : 0.18 + 0.42 * u('mtn'), rangeKm: swims ? 6000 : flies ? 2600 : 750,
    },
    needs: {
      warmthC: tolerance(cold - 1.45 * span, cold - 0.55 * span, cold + 0.55 * span, cold + 1.45 * span, 'C'),
      coldestMonthC: tolerance(home.coldestMonthC - 1.8 * span, home.coldestMonthC - 0.7 * span, cold + span, cold + 1.7 * span + 10, 'C'),
      warmestMonthC: tolerance(cold - 0.7 * span, Math.min(cold + 2, home.warmestMonthC), home.warmestMonthC + 0.7 * span, home.warmestMonthC + 1.8 * span, 'C'),
      rainMmYr: tolerance(dry * drier * 0.5, dry * drier, swims ? 12000 : wetter, swims ? 12000 : wetter * 1.45, 'mm/yr'),
      lightShare: tolerance(shade, Math.min(0.7, shade + 0.18), 1.5, 2, 'share'), soilShare: from(media.rests) && still ? tolerance(0.02, 0.12, 1, 1, 'share') : tolerance(0, 0, 1, 1, 'share'),
      saltPpt: swims ? tolerance(home.saltPpt * 0.4, home.saltPpt * 0.7, home.saltPpt * 1.3 + 1, home.saltPpt * 1.7 + 2, 'g/kg') : tolerance(0, 0, wetShare > 0 ? 60 : 4, wetShare > 0 ? 80 : 10, 'g/kg'),
      depthM: tolerance(swims ? -1.6 * depth - 60 : wetShare > 0 ? -depth : 0, swims ? -depth - 30 : wetShare > 0 ? -5 : 0, swims ? -2 : home.elevationM + 1500, swims ? 0 : home.elevationM + 3000, 'm'),
      gravityMS2: tolerance(world.gravityMS2 * 0.45, world.gravityMS2 * 0.75, world.gravityMS2 * 1.35, world.gravityMS2 * 2.1, 'm/s2'),
      pressurePa: tolerance(world.pressurePa * 0.25, world.pressurePa * 0.6, world.pressurePa * 2.2, world.pressurePa * 5, 'Pa'),
      oxygenShare: ask.minEra === 'slime' || still ? tolerance(0, 0, 0.45, 0.6, 'share') : tolerance(0.01, 0.06, 0.4, 0.55, 'share'),
    },
    body: {
      massKg: quantity(massKg, 'kg', 1e-6, 2e5), heightM: quantity(heightM, 'm', 0.002, 140), lengthM: quantity(lengthM, 'm', 0.002, 140), canopyRadiusM: quantity(canopyM, 'm', 0.005, 45),
      metabolicW: quantity((ectotherm ? 0.35 : 3.4) * massKg ** 0.75, 'W', 1e-6, 5e4), speedMS: quantity(speedMS, 'm/s', 0, 45), groupSize: quantity(group, 'individuals', 1, 2000),
      homeRangeM2: quantity(still ? Math.PI * canopyM ** 2 : 450 * massKg ** 1.05, 'm2', 0.01, 1e9), lai: quantity(role === 'producer' ? 1.5 + 5.5 * sizeClass : 0, 'm2/m2', 0, 12), generationYr: quantity(1.5 * massKg ** 0.25, 'yr', 0.01, 500),
    },
    coat, parts,
    ways: {
      locomotion: drive, diet: role === 'producer' ? 'starlight' : role === 'decomposer' ? 'dead matter' : role === 'eater' ? 'plants' : 'flesh',
      activity: still ? 'day' : u('hours') < 0.3 ? 'night' : hunts ? 'twilight' : 'day', social: group > 15 ? swims ? 'school' : 'herd' : group > 2 ? 'group' : 'solitary',
      shelter: swims ? 'open water' : 'local cover', seasonal: role === 'producer' ? cold < 10 ? 'evergreen' : 'deciduous' : ectotherm ? 'dormant' : u('moves') < 0.4 ? 'migratory' : 'active',
    },
    causes: [`Grown for a place of ${cold.toFixed(0)} C and ${rain.toFixed(0)} mm of rain under ${world.gravityMS2.toFixed(1)} m/s2`, `Lives in ${still ? [swims ? 'water' : 'land'] : used.join(', ')}, at ${(100 * skill).toFixed(0)} % of the skill of a kind made for one medium`],
  };
}
