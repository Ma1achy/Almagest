import { attempt, failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { read } from '../../../universe/time/clock';
import type { Machine, MachineHand, MachineJob, MachinePlace } from './gives';

type Visit = Pick<PlaceAsked, 'moment'> & { readonly address: string | null };
interface MachineAsk extends Visit {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
}

const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const invalid = { kind: 'outside-law', law: 'machine brief', says: 'Give a complete machine brief with a build date, hand, materials and work.' } as const;

function handOf(value: unknown): value is MachineHand {
  return object(value) && numeric(value.breadthM) && numeric(value.gripM) && numeric(value.forceN) && numeric(value.reachM)
    && numeric(value.heightM) && numeric(value.massKg) && numeric(value.digits) && numeric(value.arms);
}

function brief(text: string): Answer<MachineJob> {
  const parsed = attempt((): unknown => JSON.parse(text), () => invalid);
  if (!parsed.ok) return parsed;
  const record = parsed.value;
  if (!object(record)) return failed(invalid);
  const { need, design, hand, gravityMS2, densityKgM3, flowMS, craftLevel, materials, built, abandoned, state, condition, inputW, usefulW } = record;
  if (typeof need !== 'string' || (design !== undefined && typeof design !== 'string') || !handOf(hand)
    || !numeric(gravityMS2) || !numeric(densityKgM3) || !numeric(flowMS) || !numeric(condition) || !numeric(inputW) || !numeric(usefulW)
    || (craftLevel !== 1 && craftLevel !== 2 && craftLevel !== 3) || !object(materials)
    || typeof built !== 'string' || (abandoned !== undefined && typeof abandoned !== 'string') || (state !== 'new' && state !== 'used' && state !== 'broken' && state !== 'mended' && state !== 'left')) {
    return failed(invalid);
  }
  const date = read(built);
  if (!date.ok) return failed({ kind: 'outside-law', law: 'machine date', says: date.error.message });
  const left = abandoned === undefined ? succeeded(undefined) : read(abandoned);
  if (!left.ok) return failed({ kind: 'outside-law', law: 'machine date', says: left.error.message });
  const stuff: Record<string, string> = Object.create(null);
  for (const [part, name] of Object.entries(materials)) {
    if (typeof name !== 'string') return failed(invalid);
    stuff[part] = name;
  }
  return succeeded({ need, design, hand, gravityMS2, densityKgM3, flowMS, craftLevel, materials: stuff,
    built: date.value, abandoned: left.value, state, condition, inputW, usefulW });
}

export async function machineAsked(ask: MachineAsk): Promise<Answer<(Omit<Machine, 'at'> & { cellM?: number; triangles?: number }) | (Omit<MachinePlace, 'built'> & { built: string })>> {
  const address = ask.args[0] ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'machine', says: 'Give a machine address on a world.' });
  if (ask.flags.site !== undefined) {
    const face = await ask.take('machine-sites');
    if (!face.ok) return face;
    const sites = await face.value.of({ address, moment: ask.moment });
    if (!sites.ok) return sites;
    const place = sites.value.locate?.(address);
    if (!place) return failed({ kind: 'part-not-in-yet', what: 'the machine’s ground placement' });
    return place.ok ? succeeded({ ...place.value, built: String(place.value.built) }) : place;
  }
  const text = ask.flags.brief;
  const face = await ask.take('machines');
  if (!face.ok) return face;
  const machines = await face.value.of({ address, moment: ask.moment });
  if (!machines.ok) return machines;
  const job = text === undefined ? succeeded(undefined) : brief(text);
  if (!job.ok) return job;
  const machine = job.value === undefined ? machines.value.one(address) : machines.value.commission(job.value);
  if (!machine.ok) return machine;
  const { at, ...reading } = machine.value;
  if (ask.flags.cell === undefined) return succeeded(reading);
  const cellM = Number(ask.flags.cell);
  const detail = at({ direction: [0, 0, 1], cellM });
  if (!detail.ok) return detail;
  return succeeded({ ...reading, cellM, triangles: detail.value.meshes.reduce((sum, mesh) => sum + mesh.triangles, 0) });
}

export async function machinesDoctor(ask: Visit, take?: Take) {
  const of = 'machines';
  const next = 'machine ADDRESS';
  if (!take || !ask.address) return { of, state: 'late' as const, says: 'Choose a machine address.', next };
  const face = await take('machines');
  if (!face.ok) return { of, state: 'late' as const, says: face.error.kind, next };
  const machines = await face.value.of({ address: ask.address, moment: ask.moment });
  if (!machines.ok) return { of, state: 'late' as const, says: machines.error.kind, next };
  const reading = machines.value.one(ask.address);
  return reading.ok ? { of, state: 'healthy' as const, says: 'Dated machine is ready.', next }
    : { of, state: 'late' as const, says: reading.error.kind === 'part-not-in-yet'
      ? 'Not in yet. ' + reading.error.what : reading.error.kind, next };
}

export async function machineSitesAsked(ask: MachineAsk): Promise<Answer<readonly (Omit<MachinePlace, 'built'> & { built: string })[]>> {
  const address = ask.flags.address ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'machine sites', says: 'Choose a world address.' });
  const [x, y, z, cellM, reachM, most] = ask.args.map(Number);
  if ([x, y, z, cellM, reachM, most].some(value => value === undefined))
    return failed({ kind: 'outside-law', law: 'machine sites', says: 'Give a direction, cell size, range and count.' });
  const face = await ask.take('machine-sites');
  if (!face.ok) return face;
  const sites = await face.value.of({ address, moment: ask.moment });
  if (!sites.ok) return sites;
  const found = sites.value.nearby?.({ direction: [x!, y!, z!], cellM: cellM! }, reachM!, most!);
  if (!found) return failed({ kind: 'part-not-in-yet', what: 'machine sites near the requested direction' });
  return found.ok ? succeeded(found.value.map(site => ({ ...site, built: String(site.built) }))) : found;
}
