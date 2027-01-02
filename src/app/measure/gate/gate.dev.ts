import { attempt, attemptAsync, succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import { existingWork } from '../../../engine/run/jobs/index';
import { ShownWatch } from '../../../engine/render/picture/shown/watch.gpu';
import { BLOCK_WORDS, blocksOf, sampleOf } from '../../../engine/render/picture/shown/record.dev';
import { unusable, type Answer } from '../../../session/agent-tools/answer';
import type { Waiting } from '../../../session/inquiry/aside';
import { lateKinds } from '../../../session/inquiry/survey/kinds';
import { base64Of } from '../../../ui/picture/png.dev';
import { goToPlace } from '../../../ui/flight/moves.dev';
import { settled, turnOf } from '../../../ui/agent/settled';
import { eyeOf, visitEye } from '../../flight/eye';
import { round } from '../frame/stats.dev';
import type { MeasureAsk } from '../visit.dev';
import { saysWork, tasksOf, workOfPage, type Entry, type PageStage, type PageWork } from './page-tasks.dev';
import { frameRing } from '../../../engine/run/profile/frame-ring.dev';
import { differing, jumpsOf, thrownOf, wholeAt, WHOLE_SHARE } from './judge.dev';

const WITHIN_S = 120, LAST_TURNS = 120, LINES = 12;
interface Reference { readonly place: string; readonly widthPx: number; readonly heightPx: number; readonly build?: string; readonly costMs: number; readonly words: string }
type Fault = { readonly kind: 'usage'; readonly say: string };

function referenceOf(text: string | undefined, place: string, widthPx: number, heightPx: number): Result<{ kept?: Reference; words?: Uint32Array }, Fault> {
  if (text === undefined) return succeeded({});
  const read = attempt(() => {
    const kept = (JSON.parse(text) as { reference: Reference }).reference, bytes = Uint8Array.from(atob(kept.words), c => c.charCodeAt(0));
    return { kept, words: new Uint32Array(bytes.buffer) };
  }, () => ({ kind: 'usage', say: 'Give --reference a file that gate made with --keep' } as const));
  if (!read.ok) return read;
  const { kept, words } = read.value;
  if (kept.place !== place || kept.widthPx !== widthPx || kept.heightPx !== heightPx || words.length !== BLOCK_WORDS * blocksOf(widthPx, heightPx)) return unusable(`This reference is of ${kept.place} at ${kept.widthPx}x${kept.heightPx}`);
  return read;
}

async function arrival({ session, waits, request: { flags, args, live }, steer }: MeasureAsk, mostMs: number, reference: Uint32Array | undefined) {
  const { flat, gpu: { lease }, camera } = session, { host } = flat!, began = profileMs(), clockMs = () => profileMs() - began;
  const opened = await ShownWatch.open(lease!.device, clockMs, camera.width, camera.height);
  if (!opened.ok) return unusable(opened.error.message);
  const entries: Entry[] = [], types = typeof PerformanceObserver === 'function' ? ['longtask', 'long-animation-frame'].filter(type => PerformanceObserver.supportedEntryTypes.includes(type)) : [];
  const observers = types.map(type => { const one = new PerformanceObserver(list => { entries.push(...list.getEntries()); }); one.observe({ type }); return one; }), stages: PageStage[] = [];
  let row = frameRing.frames;
  const watch = opened.value, late: { atMs: number; names: readonly string[] }[] = [];
  const turn = async () => {
    await turnOf(waits);
    for (; row < frameRing.frames - 1; row++) stages.push({ atMs: frameRing.get(row, 'atMs') - began, pageMs: frameRing.get(row, 'pageMs'), receiveMs: frameRing.get(row, 'receiveMs') });
    const names = flat!.answer?.reading.late ?? [];
    if (names !== late.at(-1)?.names) late.push({ atMs: clockMs(), names });
  };
  const during = { ...waits, turn };
  const went = await attemptAsync(async (): Answer => {
    const asked = await flat!.askAside({ of: 'late', restart: true });
    if (!asked.ok) return unusable(asked.error.say);
    existingWork()?.restartTimeline();
    const before = { sent: flat!.numbers.lightRaysSent ?? 0, thrown: flat!.numbers.lightRaysThrown ?? 0 }, askedMs = clockMs(), moment = session.clock.now;
    host.watchShown(watch);
    await goToPlace(session, await steer(), during, [...args], mostMs / 1000, !!flags.fly, flags);
    const arrivedAt = session.clock.now, stood = await settled(session, during, Math.max(1, mostMs - (clockMs() - askedMs))), settledMs = clockMs() - askedMs;
    watch.last();
    for (let i = 0; i < LAST_TURNS && !watch.ended; i++) { host.redraw(); await turn(); }
    for (const one of observers) entries.push(...one.takeRecords());
    const page = workOfPage(types.includes('longtask'), tasksOf(entries, began + askedMs), stages);
    const shown = await watch.read(), told = await flat!.askAside({ of: 'late' });
    if (!shown.ok) return unusable(shown.error.message);
    if (!told.ok) return unusable(told.error.say);
    if (live?.failure()) return unusable(live.failure());
    const record = shown.value, samples = record.turns.filter(({ sample }) => sample !== undefined), own = sampleOf(record, samples.length - 1), whole = wholeAt(record, reference ?? own);
    const lateAt = (atMs: number) => lateKinds(late.filter(row => row.atMs <= atMs).at(-1)?.names ?? []).slice(0, 3).map(({ kind, count }) => `${count} ${kind}`).join(', ') || 'nothing late';
    const stoodMs = record.turns.filter(({ stands, cut }) => !stands || cut).at(-1)?.atMs ?? 0, sound = stood.ok || !!reference;
    const rows = [...(told.value as Waiting).arrival?.rows ?? [], ...existingWork()?.arrival().rows ?? []];
    const thrown = thrownOf(rows, (flat!.numbers.lightRaysSent ?? 0) - before.sent, (flat!.numbers.lightRaysThrown ?? 0) - before.thrown), jumps = jumpsOf(record, atMs => lateAt(atMs));
    return succeeded({ own, page, stoodMs: stoodMs - askedMs, settledMs, isSettled: stood.ok, lateAtEnd: stood.ok ? [] : stood.error.late.slice(0, LINES), clockMoved: arrivedAt !== session.clock.now, momentChanged: moment !== arrivedAt,
      whole: { byMs: sound && whole.byMs !== undefined ? whole.byMs - askedMs : null, notYetMs: whole.notYetMs === undefined ? null : whole.notYetMs - askedMs, leftAgainMs: whole.leftAgainMs === undefined ? null : whole.leftAgainMs - askedMs, lateThen: whole.byMs === undefined ? null : lateAt(whole.byMs),
        lastToCome: whole.curve.filter(({ share }) => share > WHOLE_SHARE).at(-1)?.worst ?? null, curve: whole.curve.map(row => ({ ...row, atMs: row.atMs - askedMs })) },
      jumps: jumps.map(row => ({ ...row, atMs: row.atMs - askedMs })), thrown, frames: record.turns.length, framesLost: record.lost, ...reference && { apartFromReference: differing(record, own, reference).share } });
  }, cause => ({ kind: 'usage', say: 'The arrival broke off. ' + (cause instanceof Error ? cause.message : String(cause)) } as const));
  host.watchShown();
  for (const one of observers) one.disconnect();
  watch.destroy();
  return went.ok ? went.value : went;
}
type Arrived = { own: Uint32Array; page: PageWork; stoodMs: number; settledMs: number; isSettled: boolean; lateAtEnd: string[]; whole: { byMs: number | null; notYetMs: number | null; leftAgainMs: number | null; lateThen: string | null; lastToCome: { at: readonly [number, number]; of: string } | null; curve: { atMs: number; share: number; form: number; light: number }[] };
  jumps: { atMs: number; size: number; pixel: readonly [number, number]; place: string; level: string; jumped: number }[]; thrown: ReturnType<typeof thrownOf>; frames: number; apartFromReference?: number };

const percent = (share: number | null) => share === null ? 'not known' : `${round(100 * share)}%`;
function said(name: string, { whole, jumps, thrown, page, stoodMs, settledMs, isSettled, lateAtEnd, frames, apartFromReference }: Arrived): string[] {
  const { byMs, notYetMs, leftAgainMs, lateThen, lastToCome } = whole, [jump] = jumps;
  return [
    `${name}: first whole picture ${byMs === null ? isSettled ? 'never seen' : 'not known, the view did not settle' : `after ${Math.round(byMs)} ms${notYetMs === null ? '' : `, not yet after ${Math.round(notYetMs)}`}, with ${lateThen} late then`}${leftAgainMs === null ? '' : `. It was lost again at ${Math.round(leftAgainMs)} ms`}`,
    ...lastToCome ? [`${name}: last to come was the ${lastToCome.of === 'form' ? 'form' : 'light'} round pixel ${lastToCome.at.join(' ')}`] : [],
    `${name}: largest change of a pixel in one frame that no motion explains ${jump ? `${percent(jump.size)} of the screen, pixel ${jump.pixel.join(' ')}, after ${Math.round(jump.atMs)} ms, ${jump.place}, ${jump.jumped} pixels by a tenth or more, with ${jump.level}` : 'none'}`,
    `${name}: thrown away ${percent(thrown.raysShare)} of ${Math.round(thrown.raysSent)} rays, ${percent(thrown.workShare)} of ${Math.round(thrown.workMs)} ms of work whose use is told${thrown.untoldMs ? `; ${Math.round(thrown.untoldMs)} ms more do not say whether they were drawn` : ''}`,
    `${name}: ${saysWork(page)}`,
    `${name}: the eye stood after ${Math.round(stoodMs)} ms, ${isSettled ? `the view was settled after ${Math.round(settledMs)} ms` : `not settled after ${Math.round(settledMs)} ms: ${lateAtEnd.join('; ')}`}, ${frames} frames`,
    ...apartFromReference === undefined ? [] : [`${name}: ${percent(apartFromReference)} of its last picture differs from the reference`],
  ];
}

export async function gate(ask: MeasureAsk): Answer {
  const { session, request: { args, flags, live }, waits } = ask, { flat, gpu: { lease }, camera } = session;
  if (!live || !flat?.answer || !lease || session.held || !session.ready) return unusable('Start the picture with run before the gate');
  if (!flat.host.lightMode) return unusable('The gate judges the light picture. Use view light first');
  if (!args.length) return unusable('Give the place to arrive at');
  const { width, height } = camera, place = args.join(' '), mostMs = Number(flags.within ?? WITHIN_S) * 1000, given = referenceOf(flags.reference, place, width, height);
  if (!given.ok) return given;
  const away = eyeOf(session), first = await arrival(ask, mostMs, given.value.words);
  if (!first.ok) return first;
  const one = first.value as Arrived, visits: { name: string; found: Arrived }[] = [{ name: 'first', found: one }];
  if (!flags.once) {
    const back = await visitEye(session, away);
    if (!back.ok) return unusable('The eye could not go back. ' + back.error.message);
    const left = await settled(session, waits, mostMs), again = await arrival(ask, mostMs, given.value.words);
    if (!again.ok) return again;
    visits.push({ name: left.ok ? 'again' : 'again, before the place between had settled', found: again.value as Arrived });
  }
  const queue = existingWork()?.status(), { kept, words } = given.value;
  const reference: Reference | undefined = one.isSettled ? { place, widthPx: width, heightPx: height, build: live.build, costMs: one.settledMs, words: base64Of(new Uint8Array(one.own.slice().buffer)) } : undefined;
  const between = visits[1] && differing({ widthPx: width, heightPx: height }, visits[1].found.own, one.own).share;
  return succeeded({ place, widthPx: width, heightPx: height, build: live.build, by: flags.fly ? 'flight' : 'cut',
    lines: [...visits.flatMap(({ name, found }) => said(name, found)), kept ? `Judged by a reference of ${kept.build === live.build ? 'this build' : 'another build, ' + kept.build}, made in ${Math.round(kept.costMs)} ms` : `Judged by its own last picture. ${reference ? `Such a reference costs ${Math.round(reference.costMs)} ms and ${Math.round(reference.words.length / 1024)} KB, kept with --keep` : 'It did not settle, so there is no reference to keep'}`,
      ...between === undefined ? [] : [`The two settled pictures differ in ${percent(between)} of their blocks`]],
    arrivals: visits.map(({ name, found: { own: _, ...found } }) => ({ name, ...found })), between, pageQueue: queue && { kept: queue.ahead.kept }, ...flags.keep && { reference }, judgedBy: words ? 'reference' : 'own last picture',
    note: 'First means the first time in this page; a browser that has been here before may hold pieces from then. The rays thrown away are those of a standing eye that were asked for again. Form is what is solid and how far it is; light is colour, sun, exposure and air. Limits are in judge.ts.',
    units: { byMs: 'ms since the place was asked for', size: 'share of the span of the screen', share: 'share of blocks of 8 by 8 pixels', costMs: 'ms' } });
}
