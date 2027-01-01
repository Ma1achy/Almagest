import type { HostState, LayingNote } from '../../../engine/render/frame/hosts';
import type { Crossing, Followed, FollowReply, PageState, Step, StepName } from './told';

// source: OURS, a page and the coarser ones beneath it lie within a few hundredths of one way
const SAME_WAY = 0.05;
// source: OURS, a solid that lets so much of the light behind it through is not to be seen
const CLEAR = 0.98;

type Judged = Omit<Step, 'step'> | undefined;
const say = (is: Step['is'], says: string, next?: string): Judged => ({ is, says, ...next && { next } });
const metres = (value: number) => `${Number(value.toPrecision(4))} m`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const sound = (values: readonly number[]) => values.every(Number.isFinite);
const lightText = (values: readonly number[]) => `${values.map(v => Number(v.toPrecision(3))).join(' ')} W/m2/sr`;

function made({ made: is, late, work, setbacks, level, silent }: Followed): Judged {
  const [setback] = setbacks, [job] = work;
  if (is === 'ready') return say('holds', 'It is made');
  if (setback) return say('fails', `Its making was refused ${setback.tries} times (${setback.why}). It is tried again in ${seconds(setback.againMs)}`, 'why-late --all');
  if (job) return say('waits', `${job.maker} is ${job.state}, for ${seconds(job.waitedMs)} so far`, 'why-late --all');
  if (is === 'missing' && silent) return say('waits', `It is late. Which job holds it is not known: ${silent}`, 'why-late --all');
  if (is === 'missing') return say('fails', `It is late (${late[0] ?? level}) and no job works on it`, 'why-late --all');
  return say('not known', 'This level does not say whether it is made');
}

function laidBy(host: HostState | undefined, body: string | undefined, faults: readonly string[], what: string): Judged {
  if (!host) return say('not known', `Nothing on this page draws ${what}, or it does not say`);
  if (body && host.laid.includes(body)) return say('holds', `${what} of ${body} is laid for the light`);
  const why = [...host.refused, ...faults].find(text => !!body && text.includes(body)) ?? host.refused[0];
  if (why) return say('fails', `${what} of ${body ?? 'this place'} is refused as a whole: ${why}`, 'doctor --quick');
  const coming = Object.entries(host.shaders).filter(([, state]) => state === 'coming').map(([name]) => name);
  if (body && host.coming.includes(body) || coming.length) return say('waits', coming.length ? `Its shaders are compiling: ${coming.join(', ')}` : `The light, the materials or the deposits of ${body} are on their way`);
  return say('fails', `${what} of ${body ?? 'this place'} is not laid, and nobody says why`, 'doctor --quick');
}

function drawn(part: Followed, { lit, hosts, faults }: PageState): Judged {
  if (part.level !== 'ground') return say('not known', `The level ${part.level} does not say whether it is drawn`);
  return lit ? laidBy(hosts.surface, part.body, faults, 'The ground') : say('holds', 'It is drawn in the debug picture');
}

function met(part: Followed | undefined, { lit, light, met: hit }: PageState, others: readonly Followed[]): Judged {
  if (!lit) return;
  if (!light) return say('not known', 'The light of this pixel could not be read');
  const { solid, laid, waterTriangle } = light;
  if (!laid) return part ? say('fails', 'No solid is laid for the light at all', 'doctor --quick') : say('holds', 'No solid is laid, and none stands here');
  if (!solid) {
    if (waterTriangle !== null) return say('holds', `It met triangle ${waterTriangle} of the water`);
    return part?.level === 'ground' ? say('fails', `It stands at ${metres(part.depthM ?? 0)}, but the light met nothing here`, 'inspect ground') : say('holds', 'The light met no solid here');
  }
  const { distanceM } = solid, ways = others.flatMap(({ depthM }) => depthM === undefined ? [] : [depthM]), nearest = Math.min(...ways);
  if (hit?.thing) return say('holds', `It met ${hit.thing} at ${metres(distanceM)}`);
  if (part?.level === 'ground' && distanceM > nearest * (1 + 10 * SAME_WAY) && !ways.some(way => Math.abs(way - distanceM) < SAME_WAY * distanceM))
    return say('fails', `The light went past it and met a solid at ${metres(distanceM)}`, 'inspect ground');
  return say('holds', `It met a solid at ${metres(distanceM)}`);
}

function lit({ light, lit: isLit }: PageState): Judged {
  const solid = light?.solid;
  if (!isLit || !solid) return;
  if (!sound([...solid.leavingWm2Sr, ...solid.normal])) return say('fails', `The light it sends is no number: ${solid.leavingWm2Sr.join(' ')}`, 'doctor --quick');
  if (Math.min(...solid.through) > CLEAR) return say('fails', `The solid at ${metres(solid.distanceM)} is known to depth but lets ${Math.round(100 * Math.min(...solid.through))}% of what is behind it through, so it is not to be seen`);
  if (solid.leavingWm2Sr.every(v => v === 0)) return say('fails', 'It sends no light at all: 0 W/m2/sr in every band');
  return say('holds', `It sends ${lightText(solid.leavingWm2Sr)}`);
}

function resolved({ light, lit: isLit, settled }: PageState): Judged {
  if (!isLit || !light) return;
  if (!sound(light.shownWm2Sr)) return say('fails', `The light in the picture is no number: ${light.shownWm2Sr.join(' ')}`, 'doctor --quick');
  return say(settled ? 'holds' : 'waits', `The picture holds ${lightText(light.shownWm2Sr)}${settled ? '' : ', and rays are still on their way'}`, settled ? undefined : 'light-picture status');
}

function shown({ screenRgb8, light, lit: isLit }: PageState): Judged {
  if (!screenRgb8) return say('not known', 'The screen could not be read');
  const black = screenRgb8.every(v => v === 0), bright = isLit && !!light && light.shownWm2Sr.some(v => v > 0);
  return say('holds', `The screen shows RGB ${screenRgb8.join(' ')}${black && bright ? ', black because the exposure is too low for this light' : ''}`);
}

function nothingHere({ late, lateSays }: FollowReply, { lit, light }: PageState): Judged {
  if (!late) return say('holds', 'No ground and no body stands here');
  const coming = `${late} late: ${lateSays ?? 'not told what'}`;
  if (light?.solid || light && light.waterTriangle !== null) return say('holds', `No ground page and no body is known here. ${coming}`);
  return lit && light?.laid ? say('not known', `Nothing stands here. Whether something is still to come is not known, ${coming}`) : say('waits', `Nothing stands here yet, ${coming}`, 'why-late --all');
}

export function stepsOf(reply: FollowReply, page: PageState, part: Followed | undefined = reply.parts[0]): Step[] {
  const { without, unopened, over } = reply, steps: Step[] = [];
  const put = (step: StepName, told: Judged) => { if (told) steps.push({ step, ...told }); };
  const left = without.length ? `${without.join(', ')} ${without.length > 1 ? 'are' : 'is'} left out of the picture` : '';
  if (!part && unopened) {
    put('asked', say('fails', [unopened.says, ...left ? [left] : []].join('. '), left ? 'without none' : 'what'));
    return steps;
  }
  put('asked', part ? say('holds', `${part.level} ${part.address}${part.depthM === undefined ? '' : ` stands here at ${metres(part.depthM)}`}`)
    : left ? say('fails', `Nothing stands here, and ${left}`, 'without none') : nothingHere(reply, page));
  if (part) {
    put('chosen', part.chosen ? say('holds', `${Number(part.chosen.radiusPx.toPrecision(3))} px in radius, off by ${Number(part.chosen.errorPx.toPrecision(3))} px`)
      : over ? say('fails', `It is not among the chosen: ${over} more were wanted than the budget holds`, 'lod') : say('not known', 'It is drawn but not among the chosen'));
    put('made', made(part));
    if (part.rows !== undefined) put('uploaded', part.rows > 0 ? say('holds', `${part.rows} rows`) : say(part.made === 'missing' ? 'waits' : 'fails', 'It has no row in the picture'));
    put('drawn', drawn(part, page));
  }
  put('met by the light', met(part, page, reply.parts));
  put('lit', lit(page));
  put('resolved', resolved(page));
  if (reply.parts.some(({ depthM }) => depthM !== undefined) || page.light || page.screenRgb8) put('shown', shown(page));
  return steps;
}

export interface Expected { readonly crossing: Crossing; readonly step: StepName; readonly is: Step['is']; readonly says: string }

export function hitsBehind(state: HostState | undefined): string | undefined {
  const { hits, counts } = state ?? {};
  if (!hits || !counts?.placed || hits.laid === hits.prepared) return;
  return hits.laid === undefined ? 'The pass that lays the things for the light has never drawn any'
    : `The pass that lays the things for the light has not run since they changed: it last ran in frame ${hits.laidFrame} of ${counts.frame}`;
}

const LACKS = { items: 'were sent to the page', rows: 'have no row on the chip yet', space: 'stand in a frame that the picture has no row for',
  'near space': 'stand in a frame whose rows all have a cell that is not nought', daylight: 'have no daylight for their frame yet' } as const;
export const lackingSays = (state: HostState | undefined) => (state?.lacking ?? []).map(row => ({ ...row,
  says: row.what === 'items' ? 'No things were sent to the page' : `${row.count} of ${row.of} things ${LACKS[row.what]}: ${row.frames.join(', ')}` }));

export function heldBack(state: HostState | undefined): string | undefined {
  if (!state?.counts.frame || state.counts.prepared || state.lacking?.some(({ what }) => what === 'items')) return;
  return `The things were not prepared for the picture: ${state.refused[0] ?? (state.lacking?.length ? lackingSays(state).map(({ says }) => says).join('. ') : 'no reason was told')}`;
}

const countsSay = ({ counts }: LayingNote) => counts ? ` The chooser left ${counts.drawnInstances} of ${counts.sentInstances} copies in the picture of that very laying` : ' The counts of the chooser for that very laying did not come back';
export function layingSays(state: HostState | undefined, nowMs: number): { readonly says: string; readonly empty: boolean; readonly times: number } | undefined {
  const all = state?.layings ?? [], last = all.filter(({ again }) => !again).at(-1);
  if (!last) return;
  const { note } = last, none = all.filter(one => !one.note.laid || one.note.counts?.drawnInstances === 0), latest = none.at(-1), ago = (atMs: number) => `${Number(((nowMs - atMs) / 1000).toPrecision(3))} s ago`;
  const often = `${none.length} of the last ${all.length} layings had no things`;
  if (none.includes(last)) return { empty: true, times: none.length, says: `The light was last laid ${ago(last.atMs)} without things: ${note.says}${note.laid ? `.${countsSay(note)}` : ''}. ${often}` };
  return latest ? { empty: false, times: none.length, says: `${often}, the latest ${ago(latest.atMs)}: ${latest.note.says}. The last one has them: ${note.says}` } : { empty: false, times: 0, says: `The light was last laid ${ago(last.atMs)} with ${note.says}.${countsSay(note)}` };
}

// source: OURS, the ball round a thing is wider than the thing, so a ray through it need not meet it
const BALL = 'the ray goes through its ball. Whether it meets the thing itself is not known';

export function expectedThings(crossing: readonly Crossing[], state: HostState | undefined, { light, met: hit }: Pick<PageState, 'light' | 'met'>): Expected[] {
  const behind = hitsBehind(state), casts = (program: string) => state?.shaders[`${program} shade`] === 'ready' && !!state.counts.shade ? ' It casts shade all the same' : '';
  return crossing.map((one): Expected => {
    const told = (step: StepName, is: Step['is'], says: string): Expected => ({ crossing: one, step, is, says: `${one.key} at ${metres(one.distanceM)}: ${says}` });
    if (hit?.thing === one.key) return told('met by the light', 'holds', 'the light met it');
    if (!one.levels.length) return told('made', 'waits', 'no level of its form is made yet');
    if (!state) return told('drawn', 'not known', 'the pass of the things does not say how it stands');
    for (const [stage, name] of [['hit', 'light'], ['depth', 'depth']] as const) {
      const shader = state.shaders[`${one.program} ${stage}`];
      if (typeof shader === 'object') return told('drawn', 'fails', `not drawn, its shader for ${name} was refused, ${shader.why}.${casts(one.program)}`);
      if (shader !== 'ready') return told('drawn', 'waits', `not drawn yet, its shader for ${name} is ${shader ?? 'not asked for'}.${casts(one.program)}`);
    }
    if (one.resident === false) return told('uploaded', 'waits', `none of its levels ${one.levels.join(', ')} is on the chip yet`);
    const held = heldBack(state), lacks = lackingSays(state).find(({ frames }) => one.frame !== undefined && frames.includes(one.frame));
    if (held) return told('uploaded', 'fails', `${held}.`);
    if (lacks && lacks.what !== 'rows') return told('drawn', lacks.what === 'daylight' ? 'waits' : 'fails', `held back, ${lacks.says}`);
    if (lacks && lacks.count === lacks.of) return told('uploaded', 'waits', lacks.says);
    if (behind) return told('met by the light', 'fails', `${behind}.${casts(one.program)}`);
    if (light?.solid && light.solid.distanceM < one.distanceM - one.radiusM) return told('met by the light', 'holds', 'hidden by what the light met before it');
    return told('met by the light', 'not known', BALL);
  });
}

export function sentenceOf(who: string, steps: readonly Step[]): string {
  const stop = steps.find(({ is }) => is === 'fails' || is === 'waits');
  if (stop) return `${who} ${stop.is === 'fails' ? 'stops' : 'waits'} at "${stop.step}". ${stop.says}.`;
  const open = steps.filter(({ is }) => is === 'not known').map(({ step }) => step);
  return `${who} goes through every step that can be read.${open.length ? ` Not known: ${open.join(', ')}.` : ''} ${steps.at(-1)?.says ?? ''}`.trim();
}
