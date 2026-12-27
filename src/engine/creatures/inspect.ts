import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { Moment } from '../../universe/time/clock';
import {
  bodyLevelsOf,
  bodyOf,
  builderShapeOf,
  getBaseBodyDesign,
  listBaseBodyDesigns,
  playerVisibleSpecies,
  kinOf,
  moverOfBody,
  designOf,
  type BaseBodyDesign,
  type NoBody,
  resolveWorldLimits,
  speciesForHome,
  unpickedBodySheet,
  type BodyBuildFault,
  type GrownBody,
  type HomeKind,
  type SheetKind,
  type WorldLimitsInput,
} from '../../makers/creatures';
import { designs } from '../../makers/records/design/designs';
import type { RecordFault } from '../../makers/records/faults';
import { written } from '../../makers/records/design/recipe';
import { FlatScene } from '../debug-picture/scene';
import { drawBodyDebugIntoFlatScene } from './draw';

const ACTIONS = ['grow', 'limits', 'kin', 'life', 'sheet', 'homes', 'builders', 'bases'] as const;
type BodiesAction = (typeof ACTIONS)[number];
export const isBodiesAction = (word: string | undefined): word is BodiesAction => ACTIONS.some(a => a === word);

export interface BodiesVerbRequest {
  readonly action: BodiesAction;
  readonly target?: string;
  readonly seed?: number;
  readonly count?: number;
  readonly moment?: Moment;
  readonly ageShare?: number;
  readonly massKg?: number;
  readonly heightM?: number;
  readonly world?: Partial<WorldLimitsInput>;
  readonly imaginedLife?: boolean;
  readonly depthM?: number;
  readonly windSpeedMS?: number;
}

export interface BodySummaryData {
  readonly id: string;
  readonly speciesId: string;
  readonly baseId: string;
  readonly kind: GrownBody['kind'];
  readonly living: GrownBody['living'];
  readonly ageShare: number;
  readonly speciesMassKg: number;
  readonly totalMassKg: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly jointCount: number;
  readonly boneCount: number;
  readonly fleshCount: number;
  readonly chainRoles: readonly string[];
  readonly coat: GrownBody['coat'];
  readonly senseKinds: readonly string[];
  readonly voice: GrownBody['voice'];
  readonly mouth: GrownBody['mouth'];
  readonly footCount: number;
  readonly lawNotes: GrownBody['lawNotes'];
  readonly causes: readonly string[];
  readonly debugLineCount: number;
  readonly debugBallCount: number;
  readonly lodErrorsM: readonly [number, number, number, number];
}

function summarizeBody(body: GrownBody): BodySummaryData {
  const scene = new FlatScene();
  const drawn = drawBodyDebugIntoFlatScene(scene, body);
  const lod = bodyLevelsOf(body);
  return {
    id: body.id,
    speciesId: body.speciesId,
    baseId: body.baseId,
    kind: body.kind,
    living: body.living,
    ageShare: body.ageShare,
    speciesMassKg: body.speciesMassKg,
    totalMassKg: body.totalMassKg,
    heightM: body.heightM,
    lengthM: body.lengthM,
    jointCount: body.joints.length,
    boneCount: body.bones.length,
    fleshCount: body.flesh.length,
    chainRoles: body.chains.map(c => c.role),
    coat: body.coat,
    senseKinds: body.senses.map(s => s.kind),
    voice: body.voice,
    mouth: body.mouth,
    footCount: body.feet.length,
    lawNotes: body.lawNotes,
    causes: body.causes,
    debugLineCount: drawn.boneLines.length,
    debugBallCount: drawn.massBalls.length,
    lodErrorsM: [lod.mark.errorM, lod.axes.errorM, lod.coarse.errorM, lod.fine.errorM],
  };
}

export type BodiesVerbAnswer =
  | { readonly action: 'bases'; readonly count: number; readonly ids: readonly string[] }
  | { readonly action: 'grow'; readonly summary: BodySummaryData; readonly way: ReturnType<typeof moverOfBody> }
  | { readonly action: 'limits'; readonly world: WorldLimitsInput; readonly summary: BodySummaryData }
  | { readonly action: 'kin'; readonly founder: string; readonly members: readonly { readonly id: string; readonly relation: string; readonly howFar: number; readonly partsFrom: readonly string[]; readonly recipe: string }[] }
  | { readonly action: 'life'; readonly stages: readonly { readonly ageShare: number; readonly massKg: number; readonly heightM: number }[]; readonly maxStepJumpShare: number }
  | { readonly action: 'sheet'; readonly kind: SheetKind; readonly count: number; readonly refusedCount: number; readonly cells: readonly { readonly seed: number; readonly label: string; readonly massKg: number; readonly heightM: number; readonly readability: number }[] }
  | { readonly action: 'homes'; readonly home: HomeKind; readonly enabled: boolean; readonly reasonIfEmpty?: string; readonly speciesIds: readonly string[] }
  | { readonly action: 'builders'; readonly builderKind: string; readonly outerRadiusM: number; readonly peakHeightDeltaM: number; readonly solidCount: number; readonly shelter: { readonly windShieldShare: number; readonly sunShadeShare: number } };

export type BodiesVerbFault =
  | BodyBuildFault
  | RecordFault
  | NoBody;

function designAsked(name: string): Result<BaseBodyDesign, BodiesVerbFault> {
  if (!name.includes(':')) return getBaseBodyDesign(name);
  const record = designs().original(name);
  return record.ok ? designOf(record.value) : record;
}

export function runBodiesVerb(req: BodiesVerbRequest): Result<BodiesVerbAnswer, BodiesVerbFault> {
  const seed = req.seed ?? 1;
  const moment: Moment = req.moment ?? 0n;

  switch (req.action) {
    case 'bases': {
      const bases = listBaseBodyDesigns({
        includeImagined: req.imaginedLife ?? true,
        includeInternalHidden: false,
      });
      return succeeded({
        action: 'bases',
        count: bases.length,
        ids: bases.map(b => b.id),
      });
    }

    case 'grow':
    case 'limits': {
      const targetId = req.target ?? 'wolf', baseRes = designAsked(targetId);
      if (!baseRes.ok) return baseRes;
      const design = baseRes.value;
      if (!design.playerVisible) return failed({ kind: 'unknown-base', baseId: targetId });
      const grown = bodyOf({
        id: targetId, seed, design, kind: design.kind, trophic: design.trophic, massKg: req.massKg ?? design.referenceMassKg, heightM: req.heightM ?? design.referenceHeightM, lengthM: design.referenceLengthM, ...req.world && { world: req.world },
      }, { seed, ageShare: req.ageShare ?? 0.55 }, moment);
      if (!grown.ok) return grown;
      const world = resolveWorldLimits(req.world ?? design.home);
      const summary = summarizeBody(grown.value);
      if (req.action === 'limits') {
        return succeeded({
          action: 'limits',
          world,
          summary,
        });
      }
      return succeeded({ action: 'grow', summary, way: moverOfBody(grown.value, world) });
    }

    case 'kin': {
      const founder = req.target ?? 'creature:wolf', kin = kinOf({ founderId: founder, seed }, designs());
      if (!kin.ok) return kin;
      return succeeded({ action: 'kin', founder, members: kin.value.map(({ relation, howFar, record, lent }) => ({ id: record.id, relation, howFar, partsFrom: lent, recipe: written(record) })) });
    }

    case 'life': {
      const targetId = req.target ?? 'wolf';
      const baseRes = getBaseBodyDesign(targetId);
      if (!baseRes.ok) return failed(baseRes.error);
      if (!baseRes.value.playerVisible) {
        return failed({ kind: 'unknown-base', baseId: targetId });
      }
      const samples = Math.max(5, Math.min(64, req.count ?? 11));
      const stages: { readonly ageShare: number; readonly massKg: number; readonly heightM: number }[] = [];
      let maxStepJumpShare = 0;
      for (let i = 0; i < samples; i++) {
        const ageShare = i / (samples - 1);
        const grown = bodyOf(
          {
            id: targetId,
            seed,
            baseId: targetId,
            kind: baseRes.value.kind,
            massKg: baseRes.value.referenceMassKg,
            heightM: baseRes.value.referenceHeightM,
            world: req.world,
          },
          { seed, ageShare },
          moment,
        );
        if (!grown.ok) return failed(grown.error);
        if (stages.length > 0) {
          const prev = stages[stages.length - 1]!;
          const relJump = Math.abs(grown.value.heightM - prev.heightM) / Math.max(0.01, baseRes.value.referenceHeightM);
          if (relJump > maxStepJumpShare) maxStepJumpShare = relJump;
        }
        stages.push({
          ageShare,
          massKg: grown.value.totalMassKg,
          heightM: grown.value.heightM,
        });
      }
      return succeeded({
        action: 'life',
        stages,
        maxStepJumpShare,
      });
    }

    case 'sheet': {
      const sheetKind: SheetKind = (req.target === 'individuals' || req.target === 'world-species' || req.target === 'six-worlds' || req.target === 'world-64')
        ? req.target
        : 'world-species';
      const sheetRes = unpickedBodySheet({
        kind: sheetKind,
        startSeed: seed,
        ...(req.count !== undefined ? { count: req.count } : {}),
        ...(req.world ? { world: req.world } : {}),
        moment,
      });
      if (!sheetRes.ok) return failed(sheetRes.error);
      return succeeded({
        action: 'sheet',
        kind: sheetKind,
        count: sheetRes.value.count,
        refusedCount: sheetRes.value.refusedCount,
        cells: sheetRes.value.cells.map(c => ({
          seed: c.seed,
          label: c.label,
          massKg: c.body.totalMassKg,
          heightM: c.body.heightM,
          readability: c.limbReadabilityShare,
        })),
      });
    }

    case 'homes': {
      const home = (req.target ?? 'reef') as HomeKind;
      const imaginedLife = req.imaginedLife ?? false;
      const report = home === 'giants-air'
        ? speciesForHome({ home: 'giants-air', seed, imaginedLife })
        : home === 'rock-world'
          ? speciesForHome({ home: 'rock-world', imaginedLife })
          : home === 'other-chemistry'
            ? speciesForHome({ home: 'other-chemistry', seed, imaginedLife })
            : home === 'wild-seas'
              ? speciesForHome({ home: 'wild-seas', imaginedLife })
              : home === 'wind-fed'
                ? speciesForHome({
                    home: 'wind-fed',
                    wind: {
                      seed,
                      windSpeedMS: req.windSpeedMS ?? 18,
                      airDensityKgM3: req.world?.airDensityKgM3 ?? 1.8,
                      starLightFluxWM2: req.world?.lightFluxWM2 ?? 12,
                      imaginedLife,
                    },
                  })
                : speciesForHome({
                    home: 'reef',
                    reef: { seed, depthM: req.depthM ?? 6 },
                  });
      const visible = playerVisibleSpecies(report.species);
      return succeeded({
        action: 'homes',
        home: report.home,
        enabled: report.enabled,
        ...(report.reasonIfEmpty && home !== 'rock-world' ? { reasonIfEmpty: report.reasonIfEmpty } : {}),
        speciesIds: visible.map(s => s.id),
      });
    }

    case 'builders': {
      const targetId = req.target ?? 'reef-table';
      const baseRes = getBaseBodyDesign(targetId);
      if (!baseRes.ok) return failed(baseRes.error);
      const grown = bodyOf(
        {
          id: targetId,
          seed,
          baseId: targetId,
          kind: baseRes.value.kind,
          massKg: baseRes.value.referenceMassKg,
          heightM: baseRes.value.referenceHeightM,
          ...(baseRes.value.builderKind ? { builderKind: baseRes.value.builderKind } : {}),
        },
        { seed, ageShare: 0.65 },
        moment,
      );
      if (!grown.ok) return failed(grown.error);
      const built = builderShapeOf(grown.value);
      if (!built.ok) return failed(built.error);
      return succeeded({
        action: 'builders',
        builderKind: built.value.builderKind,
        outerRadiusM: built.value.landform.outerRadiusM,
        peakHeightDeltaM: built.value.landform.peakHeightDeltaM,
        solidCount: built.value.contactSolids.length,
        shelter: {
          windShieldShare: built.value.landform.shelter.windShieldShare,
          sunShadeShare: built.value.landform.shelter.sunShadeShare,
        },
      });
    }

    default:
      return unhandled(req.action);
  }
}
