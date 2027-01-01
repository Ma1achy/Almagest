import { addressed } from '../../names';
import { usage } from '../verbs.mjs';
import { attemptAsync } from '../../core/result';
import { seconds } from '../../universe/time/clock';
import { USUAL_UNIVERSE } from '../../core/random/universe';
import { commonIn, type Common } from '../../universe/common';
import type { BareSession } from '../../session/index';
import { profileMs } from '../../core/tape/profile';
import { plugs, type DoctorLine, type ToolPlug } from '../../session/plug/cards';
import { addressOfVisit } from '../../session/inquiry/visit-address';
import { isOn, listPlugs, plugFaults } from '../../session/plug/register';
import { bodyFaults } from '../inspect/body-faults.dev';
import { poseOf } from '../flight/moves.dev';
import { lateness, sayRefusal, type Waits } from './settled';
import { liveChecks } from './checks/gather.dev';
import { worstFirst } from './checks/live.dev';
import { knownIn } from '../../session/inquiry/known';
import { faultsOf } from './subjects/status.dev';
import { firstLightWaiting } from '../../engine/render/frame/light-readiness';

type Line = DoctorLine;
type State = Line['state'];

const line = (of: string, state: State, says: string, next?: string): Line => ({ of, state, says, ...next && { next } });
const some = (list: readonly string[], most = 3) => list.slice(0, most).join('; ') + (list.length > most ? ` and ${list.length - most} more` : '');
const MB = 1 << 20;

export function lightCoverage(session: BareSession): Line[] {
  const opening = firstLightWaiting(session);
  const boot = opening ? [line('light picture', 'late', opening, 'frame')] : [];
  const { flat } = session;
  const reading = flat?.answer?.reading;
  if (!flat?.host.lightMode || !reading) return boot;
  const missing = new Set(reading.faults.filter(text => /part-not-in-yet|not in yet|reconcile the point and line power/i.test(text)));
  return [...boot, ...[...missing].map(text => line('light picture', 'late', text, 'frame'))];
}
// source: OURS, a frame longer than 30 a second allow is told
const SLOW_MS = 1000 / 30;

function notFinite(value: unknown, path: string): string[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [path];
  return typeof value === 'object' && value ? Object.entries(value).flatMap(([k, v]) => notFinite(v, path ? `${path}.${k}` : k)) : [];
}

function graphics(s: BareSession): Line {
  const { phase, adapter, faults: { refusal } } = s.gpu;
  if (phase === 'ready' && refusal) return line('graphics', 'fails', sayRefusal(refusal), 'why-late');
  return phase === 'ready' ? line('graphics', 'healthy', `${adapter?.info.vendor ?? 'unnamed'} ${adapter?.info.architecture ?? ''}, ${s.camera.width} by ${s.camera.height} px`) : line('graphics', 'fails', `the device is ${phase}`, 'frame');
}
function frames({ flat }: BareSession): Line {
  if (!flat?.answer) return line('frames', 'late', 'no picture yet', 'frame');
  const { framesPerSecond, worstMs } = flat.numbers;
  return line('frames', (worstMs ?? 0) > SLOW_MS ? 'late' : 'healthy', `${Math.round(framesPerSecond ?? 0)} a second, the longest ${(worstMs ?? 0).toFixed(1)} ms, ${flat.host.stats.frame} drawn`, 'frame');
}
function waiting(s: BareSession): Line {
  const { late } = lateness(s);
  return late.length ? line('what is wanted', 'late', `${late.length} late: ${some(late)}`, 'lod') : line('what is wanted', 'healthy', 'all of it is here');
}
function faults({ flat }: BareSession): Line {
  const { standing, past } = faultsOf(flat);
  const pastNote = past.length ? ` (${past.length} past: ${some(past)})` : '';
  if (standing.length) return line('errors', 'fails', `${standing.length}: ${some(standing)}${pastNote}`, 'frame');
  if (past.length) return line('errors', 'healthy', `none standing${pastNote}`);
  return line('errors', 'healthy', 'none in the page or its workers');
}
function choices({ flat }: BareSession): Line {
  const reading = flat?.answer?.reading;
  return reading?.over ? line('levels', 'late', `${reading.over} more wanted than the budget holds, so they stay coarse`, 'lod') : line('levels', 'healthy', Object.entries(reading?.chosen ?? {}).map(([k, n]) => `${n} ${k}`).join(', ') || 'none chosen');
}
function things({ flat }: BareSession): Line {
  const left = flat?.answer?.reading.leftOut ?? 0;
  return left ? line('things', 'fails', `${left} in the picture are left out: there are more than it can hold`, 'why-late') : line('things', 'healthy', 'none is left out');
}
function eye(s: BareSession): Line {
  const bad = notFinite(poseOf(s), '');
  return bad.length ? line('the eye', 'fails', `no number in ${some(bad)}`, 'where') : line('the eye', 'healthy', `${s.flat?.answer?.reading.eye.address ?? 'no address yet'}, ${poseOf(s).mode}`);
}
function clock(s: BareSession): Line {
  const now = typeof s.clock.now === 'bigint' ? seconds(s.clock.now) : NaN;
  return Number.isFinite(now) ? line('the clock', 'healthy', `${now} s${s.held ? ', a frame is held: run lets it go on' : ''}`) : line('the clock', 'fails', 'the clock holds no time', 'time');
}
function bodies(s: BareSession): Line {
  const system = s.travel?.stars.system;
  if (!system) return line('the system', 'healthy', 'no star is visited: go star looks at one');
  const wrong = bodyFaults(system.bodies);
  return wrong.length ? line('the system', 'fails', `${wrong.length} wrong numbers: ${some(wrong.map(f => f.text))}`, 'dump bodies') : line('the system', 'healthy', `${system.bodies.length} bodies with sound numbers`);
}
function memory({ flat }: BareSession): Line {
  const bytes = flat?.host.bytes ?? 0, rows = flat?.answer?.reading.allocatedRowBytes ?? 0;
  if (!(bytes >= 0 && rows >= 0)) return line('memory', 'fails', 'the bytes held are no number', 'frame');
  return line('memory', 'healthy', `${(bytes / MB).toFixed(1)} MB on the graphics side, ${(rows / MB).toFixed(1)} MB of rows made for the last frame`);
}
function systems(how: Common, plugs: readonly ToolPlug[]): Line {
  const wrong = plugFaults(plugs), listed = listPlugs(how), off = plugs.filter(p => !isOn(p, how)).map(p => p.name);
  const waits = listed.flatMap(p => p.reads.filter(r => r.from === 'not in yet').map(r => `${p.name} waits for ${r.face}`));
  if (wrong.length) return line('systems', 'fails', some(wrong), 'plugs');
  return line('systems', waits.length ? 'late' : 'healthy', [`${plugs.length} on the plug`, ...off.length ? [`off here: ${off.join(', ')}`] : [], ...waits].join('; '), waits.length ? 'plugs' : undefined);
}

export const CORE_CHECKS = [graphics, frames, waiting, faults, choices, things, eye, clock, bodies, memory];

export async function doctor(s: BareSession, where?: string, quick = false, waits: Waits = {}) {
  const progress = waits.doctorProgress;
  const obs = s.travel?.obs ?? s.obs, how = commonIn(obs);
  const place = where === undefined ? undefined : addressed(where);
  if (place && !place.ok) usage(place.error.say);
  const asked = { seed: obs?.universeSeed ?? USUAL_UNIVERSE, how, moment: s.clock.now, address: place?.value ?? addressOfVisit(s) };
  const lines = [...CORE_CHECKS.map(look => look(s)), ...lightCoverage(s), systems(how, plugs), ...await liveChecks(s)];
  const timings: { id: string; ms: number }[] = [];
  if (!quick) {
    const { cards, take } = await s.faces();
    const own = cards.filter(plug => isOn(plug, how) && plug.doctor);
    for (const plug of own) {
      const step = { id: plug.id, index: timings.length + 1, total: own.length };
      progress?.(step);
      const start = profileMs();
      const told = await attemptAsync(async () => plug.doctor!(asked, take(plug)), why => ({ kind: 'threw', why: String(why) } as const));
      const check = told.ok ? told.value : line(plug.name, 'fails', `Its check broke: ${told.error.why}`, 'plugs');
      const ms = profileMs() - start;
      timings.push({ id: plug.id, ms });
      progress?.({ ...step, ms });
      if (check) lines.push(check);
    }
  }
  const sorted = worstFirst(lines), of = (state: State) => sorted.filter(l => l.state === state).map(l => l.of), fails = of('fails');
  const known = sorted.flatMap(({ of: name, state, says }) => state === 'healthy' ? [] : knownIn(says).map(fault => ({ finding: name, ...fault })));
  return {
    ...known.length && { known }, lines: sorted.map(l => `${l.state.padEnd(7)} ${l.of}: ${l.says}${l.next && l.state !== 'healthy' ? `  [${l.next}]` : ''}`), checks: sorted, timings,
    findings: sorted.filter(l => l.state !== 'healthy').map(({ of: name, state, says, next = 'frame', address, value = 1, limit }) => ({ severity: state === 'fails' ? 'error' : 'warning', text: `${name}: ${says}`, value, next, ...address !== undefined && { address }, ...limit !== undefined && { limit } })),
    summary: { run: quick ? 'quick' : 'full', healthy: of('healthy').length, late: of('late').join(', ') || 'nothing', fails: fails.join(', ') || 'nothing' },
    ...fails.length && { failed: true, error: `${fails.length} checks fail, ${of('late').length} are late. All of them are in lines.\n` + sorted.filter(l => l.state !== 'healthy').map(l => `${l.state} ${l.of}: ${l.says.slice(0, 240)}`).join('\n') },
  };
}
