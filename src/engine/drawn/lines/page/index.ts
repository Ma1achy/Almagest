/**
 * What the first engine's page is asked for a scene of ours. Its own presets are the drawings as they were: a scene that is opened as a drawing gets its preset whole, with our seed, and what the
 * visitor has changed since then laid over it. A galaxy that is no scene of its list is told from our settings alone.
 */
import type { CameraState } from '../../../../core/camera/state';
import { ensureParamDefaults, makeDefaultObs } from '../../../../session/defaults';
import { SCENARIO_BY_ID } from '../../../../makers/galaxy/presets/index';
import { isDynamicalMergerEnabled } from '../../../../makers/galaxy/sim/merger/sim';
import type { ObsState, ProceduralGalaxyParams } from '../../../../makers/galaxy/types';
import { linesOf } from '../../marks/ribbon';
import { MODES } from '../../marks/paper';
import type { DrawnSettings } from '../../paint/stage';
import { UNIT_SCALE } from '../camera';
import { lensAsk } from '../sky/lens-ask';
import { withDefaults, type Params } from '../params';
import { pageOverrides } from '../../sheets/page-overrides';
import { PRESETS } from '../../sheets/presets';

export interface PageAsk { P: Params; /** Our units in one of its own: with a lens the page keeps its own ring. */ k: number; /** The eye the scene opens with: things beside a galaxy are placed for it. */ home?: { incl: number; az: number; pa: number }; /** Each group of stars in its own ink, on paper or on a board. */ inks?: 'light' | 'dark' }
/** Scenes of ours that have another name than on its page. */
const NAMES: Readonly<Record<string, string>> = { merger_parallel_tails: 'Merger: the Mice', layered_star_beside: 'Layered: spiral beside a bright star', layered_edge_star: 'Layered: edge-on, star on top' };
export function presetOf(id: string | undefined): string | undefined { const s = id === undefined ? undefined : SCENARIO_BY_ID.get(id), n = s && !s.camera.pose ? NAMES[s.id] ?? s.originName : undefined; return n !== undefined && PRESETS[n] ? n : undefined; }
/** A drawing in which a scene has just been opened: by the first engine, unless the visitor holds to this engine's own galaxy. */
export function openedAs(s: DrawnSettings, id: string | undefined): DrawnSettings { const { scene: _, dots, ...rest } = s, known = presetOf(id) !== undefined; return { ...rest, ...(known && { scene: id }), ...(dots === 'light' ? { dots } : known ? { dots: 'first' as const } : {}) }; }
/** Its settings with those that belong to the opened scene. */
export function settled(s: DrawnSettings): DrawnSettings { const n = presetOf(s.scene), p: Partial<Params> = n === undefined ? {} : PRESETS[n]!; return { ...s, slip: s.slip ?? p.plates === 'slip', colour: s.colour ?? (p.plates === 'colour' || undefined), sketch: s.sketch ?? (p.armStyle === 'drawn' ? 'arms' : undefined) }; }

const share = (v: number | undefined) => Math.min(1, Math.max(0, v ?? 0)), armless = (p: ProceduralGalaxyParams) => p.armStrength < .05 || !!p.irregularMode;
/** Which of our settings say what on its page. */
const TOLD: readonly [readonly (keyof ProceduralGalaxyParams)[], (p: ProceduralGalaxyParams) => Partial<Params>][] = [
  [['arms', 'armStrength', 'irregularMode'], p => ({ arms: armless(p) ? 0 : Math.round(p.arms), irr: p.irregularMode ? 1 : 0, ...(!armless(p) && { armStrength: Math.min(1, p.armStrength) }) })],
  [['pitchDeg'], p => ({ pitch: p.pitchDeg })], [['armWidth'], p => ({ armWidth: p.armWidth })], [['flocc'], p => ({ flocc: share(p.flocc) })], [['bar'], p => ({ bar: p.bar > .05 ? share(p.bar) : 0 })], [['barLen'], p => ({ barLen: p.barLen })],
  [['ring'], p => ({ ring: share(p.ring) })], [['ringR'], p => ({ ringR: p.ringR })], [['bulgeSize'], p => ({ bulgeSize: p.bulgeSize })], [['bulgeFlat'], p => ({ bulgeFlat: p.bulgeFlat })], [['thick'], p => ({ thick: p.thick })],
  [['bulge', 'sersicN'], p => p.bulge >= .95 ? { bulge: 1, sersicN: p.sersicN, re: .6, arms: 0, lines: 0, knots: 0, sparkle: 0 } : { bulge: p.bulge, sersicN: 0 }],
  [['dust'], p => ({ dust: share(p.dust) })], [['knots'], p => p.bulge >= .95 ? {} : { knots: share(p.knots) }], [['halo'], p => ({ halo: share(p.halo) })], [['winding'], p => ({ winding: p.winding ?? 1 })],
  [['jetStrength'], p => ({ jet: share(p.jetStrength) })], [['streamStrength'], p => ({ streams: share(p.streamStrength) })], [['outerTail'], p => ({ tail: share(p.outerTail) })], [['companions'], p => ({ companions: share(p.companions) })],
  [['tidalShells'], p => ({ shellsOn: (p.tidalShells ?? 0) > .05 ? 1 : 0 })], [['shellTime'], p => ({ shellTime: p.shellTime ?? 70 })], [['shellAxisDeg'], p => ({ shellAxis: p.shellAxisDeg ?? 30 })],
  [['mergerActive'], p => ({ merger: isDynamicalMergerEnabled(p) ? 1 : 0 })], [['mergerMassRatio'], p => ({ mRatio: p.mergerMassRatio ?? .6 })], [['mPeri'], p => ({ mPeri: p.mPeri ?? 1.4 })], [['mStage'], p => ({ mStage: p.mStage ?? 1.2 })],
  [['mSpin1'], p => ({ mSpin1: p.mSpin1 ?? 25 })], [['mSpin2'], p => ({ mSpin2: p.mSpin2 ?? 40 })], [['mTilt'], p => ({ mTilt: p.mTilt ?? 0 })], [['mEcc'], p => ({ mEcc: p.mEcc ?? 1 })], [['mFriction'], p => ({ mFriction: p.mFriction ?? 0 })],
  [['mType1'], p => ({ mType1: p.mType1 ?? 'spiral' })], [['mType2'], p => ({ mType2: p.mType2 ?? 'spiral' })],
  [['subjectMode'], p => ({ subject: p.subjectMode === 'star' || p.subjectMode === 'artefact' ? p.subjectMode : 'galaxy' })], [['starSubjectBright'], p => ({ starBright: share(p.starSubjectBright ?? .7) })],
];
const LENS = ['enableLensing', 'lensMode', 'einsteinRadius', 'lensAxisRatioQ', 'lensPaDeg', 'lensCoreRadius', 'shearGamma', 'shearPhiDeg', 'sourceOffsetX', 'sourceOffsetY', 'sourceScale', 'lensedDrawing'] as const satisfies readonly (keyof ObsState)[];
const PLAIN: Partial<ObsState> = { lensedDrawing: false, ...makeDefaultObs() }, asOpened = new Map<string, ProceduralGalaxyParams>();
const opened = (id: string) => { let p = asOpened.get(id); if (!p) asOpened.set(id, p = ensureParamDefaults(structuredClone(SCENARIO_BY_ID.get(id)!.params))); return p; };

/** The page for this galaxy as the instrument has it now, or nothing when the first engine is not asked: it draws when its dots are chosen, and wherever there is a lens. */
export function pageAsk(p: ProceduralGalaxyParams, obs: ObsState): PageAsk | undefined {
  if (!obs.drawn || linesOf(obs.drawn.mode, obs.drawn.lines) !== 'scans') return; const s = settled(obs.drawn), lens = lensAsk(obs, s.sketch === 'whole'); if (s.dots !== 'first' && !lens) return;
  const name = presetOf(s.scene), scene = name === undefined ? undefined : SCENARIO_BY_ID.get(s.scene!)!, was = scene && opened(scene.id), P = withDefaults({ ...(name !== undefined && PRESETS[name]), ...pageOverrides(name ?? ''), seed: p.seed >>> 0 });
  for (const [keys, tell] of TOLD) if (!was || keys.some(k => p[k] !== was[k])) Object.assign(P, tell(p));
  const patch = scene?.obsPatch ?? {}, same = (k: keyof ObsState) => !!scene && (obs[k] ?? PLAIN[k]) === (patch[k] ?? PLAIN[k]);
  if (!same('enableDeepField')) P.field = obs.enableDeepField === false ? 0 : .3;
  if (!same('artefactMode')) { const a = obs.artefactMode ?? 'none'; if (P.subject === 'artefact' && a !== 'none') P.artefact = a; else P.ovArtefact = a; }
  if (s.sketch) Object.assign(P, s.sketch === 'arms' ? { armStyle: 'drawn' } : s.sketch === 'whole' ? { whole: 1 } : { envelope: 1 });
  if (!lens) P.lensOn = 0;
  // The page's own lens for its own scene; one that was changed, or stands elsewhere, from our settings, the ring kept as large as the page has it.
  else if (!P.lensOn || !LENS.every(k => same(k))) Object.assign(P, lensTold(P, lens)); if (lens && s.sketch === 'whole') P.lensSource = 'drawing';
  P.mTime = P.merger || lens?.source === 'quasar' ? (p.mTime ?? 10) / 10 : 1; const c = scene?.camera; if (c) { P.incl = c.inclDeg; P.az = c.azDeg; P.pa = c.paDeg; }
  return { P, k: lens ? lens.radius / P.lensR : 1, ...(c && { home: { incl: c.inclDeg, az: c.azDeg, pa: c.paDeg } }), ...(s.colour && { inks: MODES[s.mode].light ? 'dark' as const : 'light' as const }) };
}
/**
 * A lens of ours in its words. Its page drew the galaxy that bends the light small and thin and a source in the middle small, or a ring is lost behind the dots (lens-ring.ts); only a source
 * well beside the lens keeps its size, for it is that which makes an arc.
 */
function lensTold(P: Params, a: NonNullable<ReturnType<typeof lensAsk>>): Partial<Params> {
  const drawn = a.source === 'drawing', beside = Math.hypot(a.x, a.y) > .15, plain = !a.cluster && !drawn && !P.merger, lensR = P.merger ? 1.2 : a.cluster ? 1.15 : drawn ? 1.45 : 1.3;
  return { ...(!P.merger && { arms: 0, bulge: 1, sersicN: P.sersicN || 4, lines: 0, knots: 0, sparkle: 0, stars: plain ? 900 : 9500, re: a.cluster ? .95 : drawn ? .6 : 1 }), lensOn: 1, lensR, lensQ: a.q, lensAngle: a.angle, lensCore: a.core / a.radius, lensShear: a.shear, lensShearA: a.shearAngle, lensSrc: Math.hypot(a.x, a.y) / a.radius, lensSrcA: Math.atan2(a.y, a.x) * 180 / Math.PI,
    lensSize: plain && !beside ? a.size < .08 ? .03 : .05 : a.size, lensSource: a.source, lensCluster: Number(a.cluster), lensDouble: Number(a.double), lensStars: a.cluster ? 10000 : drawn ? 4200 : plain && !beside ? 2500 : 6000 };
}
/** A scene that is opened as a drawing stands as far off as on the first engine's page: 84 px a unit on a plate of 800. Only for a camera that has not been bound to its instrument yet; the photograph keeps its own. */
export function pageFraming(camera: CameraState, obs: ObsState, params: ProceduralGalaxyParams) { const a = obs.drawn && pageAsk(params, obs); if (a) camera.zoom = 256 * UNIT_SCALE / 800 / a.k / camera.baseScale256; }
