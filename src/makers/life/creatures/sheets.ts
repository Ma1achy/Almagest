import { childOf, draw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { pow } from '../../../core/math/det';
import { bodyOf } from './face';
import { mediaDrawn } from './growth/grown-base';
import { MEDIA } from './media';
import { resolveWorldLimits } from './growth/limits';
import type {
  AnySpeciesInput,
  BodyBuildFault,
  GrownBody,
  Vec3,
  WorldLimitsInput,
} from './growth/types';

export type SheetKind = 'individuals' | 'world-species' | 'six-worlds' | 'world-64';

export interface SheetCell {
  readonly index: number;
  readonly seed: number;
  readonly row: number;
  readonly col: number;
  readonly offsetM: Vec3;
  readonly label: string;
  readonly body: GrownBody;
  readonly silhouetteAspect: number;
  readonly limbReadabilityShare: number;
}

export interface UnpickedBodySheet {
  readonly kind: SheetKind;
  readonly startSeed: number;
  readonly count: number;
  readonly columns: number;
  readonly cellSpacingM: number;
  readonly cells: readonly SheetCell[];
  readonly refusedCount: number;
}

export interface SheetRequest {
  readonly kind: SheetKind;
  readonly startSeed?: number;
  readonly count?: number;
  readonly species?: AnySpeciesInput;
  readonly world?: Partial<WorldLimitsInput>;
  readonly moment?: Moment;
}

const SIX_CONTRASTING_WORLDS: readonly { readonly label: string; readonly world: Partial<WorldLimitsInput> }[] = [
  { label: 'earth-plain', world: { gravityMS2: 9.81, airDensityKgM3: 1.225, starTempK: 5772, lightFluxWM2: 680 } },
  { label: 'low-pull-moon', world: { gravityMS2: 3.6, airDensityKgM3: 1.9, starTempK: 5200, lightFluxWM2: 420 } },
  { label: 'heavy-super-earth', world: { gravityMS2: 21.5, airDensityKgM3: 2.6, pressurePa: 220000, starTempK: 5600, lightFluxWM2: 610 } },
  { label: 'red-dwarf-dusk', world: { gravityMS2: 7.4, airDensityKgM3: 1.6, starTempK: 3150, lightFluxWM2: 38 } },
  { label: 'thin-highland', world: { gravityMS2: 8.8, airDensityKgM3: 0.55, pressurePa: 46000, oxygenShare: 0.16, starTempK: 6100, lightFluxWM2: 820 } },
  { label: 'dim-abyss-sea', world: { gravityMS2: 9.81, airDensityKgM3: 1025, medium: 'water', lightFluxWM2: 0.002, starTempK: 5772 } },
];

function measureSilhouette(body: GrownBody): { readonly aspect: number; readonly readability: number } {
  const aspect = body.heightM / Math.max(0.02, body.lengthM);
  const distinctLimbEnds = body.feet.length + body.chains.filter(c => c.role === 'wing' || c.role === 'fin' || c.role === 'swing').length;
  const readability = Math.min(1, 0.35 + 0.11 * distinctLimbEnds);
  return { aspect, readability };
}

export function unpickedBodySheet(req: SheetRequest): Result<UnpickedBodySheet, BodyBuildFault> {
  const startSeed = req.startSeed ?? 1;
  const moment = req.moment ?? 0n;
  const defaultCount = req.kind === 'world-64' ? 64 : req.kind === 'six-worlds' ? 6 : 12;
  const count = Math.max(1, Math.min(128, req.count ?? defaultCount));
  const columns = req.kind === 'world-64' ? 8 : req.kind === 'six-worlds' ? 3 : 4;

  const builtEntries: { readonly seed: number; readonly label: string; readonly body: GrownBody }[] = [];
  let refusedCount = 0;

  if (req.kind === 'individuals') {
    const baseSpecies: AnySpeciesInput = req.species ?? {
      id: 'wolf',
      seed: startSeed,
      baseId: 'wolf',
      massKg: 42,
      heightM: 0.82,
      world: req.world,
    };
    for (let i = 0; i < count; i++) {
      const seed = startSeed + i;
      const indSeed = childOf(seed, 'individual', i);
      const ageShare = 0.08 + (0.88 * i) / Math.max(1, count - 1);
      const grown = bodyOf(
        baseSpecies,
        {
          id: `ind-${seed}`,
          seed: indSeed,
          ageShare,
          foodShare: 0.78 + 0.44 * draw(indSeed, 'sheet.food'),
          seasonPhase: draw(indSeed, 'sheet.season'),
        },
        moment,
      );
      if (!grown.ok) return failed(grown.error);
      if (!grown.value.playerVisible) {
        refusedCount++;
        continue;
      }
      builtEntries.push({
        seed,
        label: `#${seed} age=${ageShare.toFixed(2)}`,
        body: grown.value,
      });
    }
  } else if (req.kind === 'six-worlds') {
    for (let i = 0; i < SIX_CONTRASTING_WORLDS.length; i++) {
      const entry = SIX_CONTRASTING_WORLDS[i]!;
      const seed = startSeed + i;
      const isSea = entry.world.medium === 'water';
      const baseSpecies: AnySpeciesInput = req.species
        ? {
            ...(typeof req.species === 'object' && 'needs' in req.species
              ? {
                  id: `${req.species.id}-${entry.label}`,
                  seed,
                  baseId: req.species.base,
                  massKg: req.species.body.massKg.value,
                  heightM: req.species.body.heightM.value,
                  world: entry.world,
                }
              : { ...req.species, id: `${req.species.id}-${entry.label}`, world: entry.world }),
          }
        : {
            id: `envoy-${entry.label}`,
            seed,
            media: isSea ? { water: 1 } : { land: 1 },
            massKg: 36,
            heightM: 0.9,
            world: entry.world,
          };
      const grown = bodyOf(baseSpecies, { id: `place-${i}`, seed, ageShare: 0.55 }, moment);
      if (!grown.ok) return failed(grown.error);
      if (grown.value.playerVisible) {
        builtEntries.push({ seed, label: entry.label, body: grown.value });
      }
    }
  } else {
    const world = resolveWorldLimits(req.world);
    for (let i = 0; i < count; i++) {
      const seed = startSeed + i;
      const spSeed = childOf(seed, 'species', i);
      const uKind = draw(spSeed, 'sheet.kind');
      const isPlant = uKind < 0.22 && world.lightFluxWM2 >= 0.1 && world.medium !== 'water';
      const media = isPlant ? { land: 1 } : world.medium === 'water' ? { water: 1 } : mediaDrawn(spSeed);
      const rawMass = isPlant
        ? 8 + 420 * pow(draw(spSeed, 'sheet.mass'), 2)
        : 'air' in media
          ? 0.4 + 12 * pow(draw(spSeed, 'sheet.mass'), 2)
          : 0.8 + 380 * pow(draw(spSeed, 'sheet.mass'), 2.2);
      const rawHeight = isPlant
        ? 0.8 + 14 * draw(spSeed, 'sheet.h')
        : Math.max(0.18, 0.42 * pow(rawMass, 1 / 3));

      const grown = bodyOf(
        {
          id: `unpicked-${seed}`,
          seed: spSeed,
          kind: isPlant ? 'plant' : 'animal',
          media,
          trophic: isPlant ? 'autotroph' : draw(spSeed, 'sheet.diet') < 0.68 ? 'herbivore' : 'carnivore',
          massKg: rawMass,
          heightM: rawHeight,
          world,
        },
        { id: `ind-${seed}`, seed: childOf(spSeed, 'individual', 0), ageShare: 0.55 },
        moment,
      );
      if (!grown.ok) {
        refusedCount++;
        continue;
      }
      if (!grown.value.playerVisible) {
        refusedCount++;
        continue;
      }
      builtEntries.push({
        seed,
        label: `seed-${seed} (${MEDIA.filter(m => grown.value.living.ways[m].share > 0).join(', ')})`,
        body: grown.value,
      });
    }
  }

  const maxSpanM = builtEntries.reduce((m, e) => Math.max(m, e.body.boundingRadiusM * 2), 1.0);
  const cellSpacingM = Math.max(1.2, maxSpanM * 1.45);

  const cells: SheetCell[] = builtEntries.map((entry, idx) => {
    const row = Math.floor(idx / columns);
    const col = idx % columns;
    const metrics = measureSilhouette(entry.body);
    return {
      index: idx,
      seed: entry.seed,
      row,
      col,
      offsetM: [col * cellSpacingM, row * cellSpacingM, 0],
      label: entry.label,
      body: entry.body,
      silhouetteAspect: metrics.aspect,
      limbReadabilityShare: metrics.readability,
    };
  });

  return succeeded({
    kind: req.kind,
    startSeed,
    count: cells.length,
    columns,
    cellSpacingM,
    cells,
    refusedCount,
  });
}
