import { primordialCell } from '../../../makers/cosmos/holes/primordial';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import type { CameraState } from '../../../engine/render/camera/flight/state';
import type { Annulus } from './disc/profile';
import type { LobeRadio } from '../../../makers/cosmos/holes/radio';
import { atPlace } from '../../../engine/run/fields/addressed';
import { sayFault, type Answer, type AnswerFault, type Face, type PlaceAsked, type Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { HoleRecord, Holes } from './gives';

export type HoleVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
export interface HoleVisit {
  readonly tools?: { view(id: string): Promise<Result<unknown, HoleVerbFault>> };
  camera(): CameraState;
  look(camera: CameraState): void;
  go(address: string): Promise<Answer<void>>;
}
export interface HoleVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
  readonly visit?: HoleVisit;
}

async function inBlock(take: Take, records: Face<Holes>, asked: PlaceAsked, cell: number[]): Promise<Answer<Holes>> {
  const tree = await atPlace(take, 'star-tree', asked);
  if (!tree.ok) return tree;
  const branches = tree.value.branches;
  if (!branches) return failed({ kind: 'part-not-in-yet', what: 'the branches of the star tree' });
  const block = branches.block(cell[0]!, cell[1]!, cell[2]!, cell[3]!);
  if (!block.ok) return block;
  const holes: HoleRecord[] = [];
  for (const star of block.value.stars) {
    const answer = await records.of({ address: star.address, moment: asked.moment });
    if (!answer.ok) return answer;
    holes.push(...answer.value.holes);
  }
  return succeeded({ holes });
}

export async function holesAsked(ask: HoleVerbAsk): Promise<Result<Holes | { why: string; records: Holes; annuli?: Annulus[]; radio?: readonly LobeRadio[] }, HoleVerbFault>> {
  const { flags, args, address, moment, take } = ask;
  let place = args[0] ?? address;
  if (!place || args.length > 1) return failed({ kind: 'usage', say: 'Choose a galaxy, star system or black hole address.' });
  if ([flags.go, flags.why, flags.structure, flags.radio].some(value => value !== undefined && value !== 'yes')) {
    return failed({ kind: 'usage', say: 'Use yes with --go, --why, --radio or --structure.' });
  }
  let block: number[] | undefined;
  const coords = flags.block ?? flags.primordial;
  if (coords !== undefined) {
    const parts = placeParts(place);
    const cell = coords.split(',');
    if (!parts.ok || parts.value.star || flags.primordial !== undefined && flags.block !== undefined ||
        cell.length !== (flags.block === undefined ? 3 : 4) || !cell.every(x => /^-?\d+$/.test(x) && Number.isSafeInteger(Number(x)))) {
      return failed({ kind: 'usage', say: 'Give a galaxy and whole coordinates with --block level,x,y,z or --primordial x,y,z.' });
    }
    if (flags.block !== undefined) block = cell.map(Number);
    else place = placeKey({ galaxy: place, star: primordialCell([Number(cell[0]), Number(cell[1]), Number(cell[2])]) });
  }
  const holes = await take('hole-records');
  if (!holes.ok) return holes;
  const asked = { address: place, moment };
  const found = block ? await inBlock(take, holes.value, asked, block) : await holes.value.of(asked);
  if (!found.ok) return found;
  let radio: readonly LobeRadio[] | undefined;
  if (flags.radio) {
    const lobes = found.value.holes.find(h => h.kind === 'nucleus')?.lobes;
    if (!lobes?.energyJ) return failed({ kind: 'nothing-there', address: place, what: 'jet lobes' });
    const measured = await (await import('./disc/radio')).measureLobes(take, { address: place, moment }, lobes);
    if (!measured.ok) return measured;
    radio = measured.value;
  }
  if (flags.go) {
    const [hole, more] = found.value.holes;
    if (!hole) return failed({ kind: 'nothing-there', address: place, what: 'a black hole at this date' });
    if (more) return failed({ kind: 'usage', say: 'Choose one black hole by body address.' });
    const moved = await (await import('./visit')).visitHole(ask, hole);
    if (!moved.ok) return moved;
  }
  if (!flags.why && !flags.structure && !radio) return found;
  let annuli: Annulus[] | undefined;
  if (flags.structure) {
    const heart = found.value.holes.find(hole => hole.kind === 'nucleus');
    if (!heart?.disc) return failed({ kind: 'nothing-there', address: place, what: 'a galactic nucleus' });
    const profile = await (await import('./disc/profile')).profileOf(heart.disc, heart.gravityRadiusM);
    if (!profile.ok) return profile;
    annuli = profile.value;
    const tools = ask.visit?.tools;
    if (tools) {
      const shown = await attemptAsync(() => tools.view('black-holes/structure'),
        why => ({ kind: 'outside-law', law: 'Black hole structure', says: String(why) } as const));
      if (!shown.ok) return shown;
      if (!shown.value.ok) return shown.value;
    }
  }
  const why = found.value.population
    ? 'The chosen share of this cell’s dark mass sets the number of hypothetical primordial holes. Each has the chosen mass and a seeded position.'
    : found.value.holes.some(h => h.history)
    ? 'The galaxy supplies the mass and feeding history. Aligned infall spins up the hole. Starlight extinction estimates the dust cover. Jet energy accumulates in two lobes.'
    : 'The star system supplies the remnants, orbits and any gas transferred by a companion.';
  return succeeded({ why, records: found.value, ...radio && { radio }, ...annuli && { annuli } });
}

export async function holeDoctor(
  { address, moment }: { readonly address: string | null; readonly moment: Moment },
  take?: Take,
): Promise<{ readonly of: string; readonly state: 'healthy' | 'late' | 'fails'; readonly says: string; readonly next?: string } | undefined> {
  if (!address || !take) return;
  const face = await take('hole-records');
  const answer = face.ok ? await face.value.of({ address, moment }) : face;
  if (!answer.ok) {
    if (answer.error.kind === 'nothing-there') return;
    return { of: 'Black holes', state: 'fails', says: sayFault(answer.error) };
  }
  if (!answer.value.holes.length) return;
  const invalid = answer.value.holes.some(hole => !(hole.massKg > 0 && hole.gravityRadiusM > 0 && 'light' in hole &&
    Math.abs(hole.light.spin) < 1 && hole.light.eddington >= 0 && Number.isFinite(hole.light.jetPowerW)));
  return { of: 'Black holes', state: invalid ? 'fails' : 'healthy', next: 'holes ' + address + ' --why yes',
    says: invalid ? 'Check the mass, spin and feeding history.' : 'The mass, spin and feeding are within bounds.' };
}
