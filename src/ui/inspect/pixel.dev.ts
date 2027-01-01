import { drawsNothing } from '../../engine/render/gpu/processor';
import { cameraFocalPx } from '../../engine/render/camera/flight/state';
import { attemptAsync, succeeded } from '../../core/result';
import { SCREEN } from '../../engine/render/debug-picture/scene';
import { kinds } from '../../engine/render/debug-picture/draws';
import { inquired, unusable, type Answer } from '../../session/agent-tools/answer';
import { lawsOf } from '../../session/inquiry/laws';
import type { pixelCandidates } from '../../session/inquiry/pick';
import type { BareSession } from '../../session/index';
import type { Waits } from '../agent/settled';
import { resume, stop } from '../agent/frames/data.gpu';
import { turnOf } from '../agent/settled';
import { fragmentSum } from './fragment-sum.dev';
import { fragments } from './fragments.gpu';

type Candidates = ReturnType<typeof pixelCandidates>;
const camera = { colour: 'Debug RGB8', exposure: 'not in yet', grain: 'not in yet', spectralBands: 'not in yet' };

interface Paced { costs?(): readonly (readonly [string, number, { readonly chip?: { readonly says?: string } }?])[] }
const piecesOf = (names: RegExp) => (globalThis as { paced?: Paced }).paced?.costs?.().filter(([name]) => names.test(name)).map(([name, ms, how]) => ({ name, ms, chip: how?.chip?.says }));

export async function inspectPixel(session: BareSession, waits: Waits, args: readonly string[], flags: Readonly<Record<string, string>>): Answer {
  const [x = NaN, y = NaN] = args.map(Number), { width, height } = session.camera, flat = session.flat;
  if (args.length !== 2 || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= width || y >= height)
    return unusable('Give a pixel from 0 0 to ' + (width - 1) + ' ' + (height - 1));
  if (!flat?.answer) return unusable('Wait for the first picture');
  const wasHeld = session.held, twin = drawsNothing(session.gpu.adapter?.info);
  const at = [x + .5, y + .5] as const;
  const question = { of: 'pixel', at } as const;
  const why = !!flags?.why;
  if (twin && !wasHeld) {
    const answer = await inquired<Candidates>({ inquire: ask => flat.inquire(ask), failure: () => flat.numbers.error,
      turn: () => { session.markDirty(); return turnOf(waits); } }, question);
    if (!answer.ok) return answer;
    const candidates = await Promise.all(answer.value.map(async ({ address, depthM, level, drawnAs, row, offPx, slot, words }) =>
      ({ address, level, depthM, offPx, drawnAs, row, ...why && { law: await lawsOf(level), record: { slot, row, words } } })));
    const lines = ['The twin draws nothing. Projected geometry only.', ...candidates.map(c => c.level + ' ' + c.address + ' at depth ' + c.depthM + ' m')];
    return succeeded({ x, y, candidates, lines, camera, summary: { projected: candidates.length } });
  }
  if (twin) return unusable('Use run first for a geometry query. The twin has no pixels');
  const read = await attemptAsync(async () => {
    let candidates: Candidates = [];
    if (!wasHeld) {
      let reply: ReturnType<typeof flat.inquire> | undefined;
      const frame = await stop(session, waits, 0, () => { reply = flat.inquire(question); });
      if (frame.notIn) return unusable(frame.notIn);
      const told = await reply!;
      if (!told.ok) return unusable(told.error.say);
      if (told.value !== flat.answer?.told) return unusable('The picture moved before inspection. Hold it with stop first');
      candidates = told.value as Candidates;
    }
    const reading = flat.answer!.reading;
    const pixels = await fragments(session, x, y);
    if (!pixels.ok) return pixels;
    const { screenRgb8, rows } = pixels.value;
    // source: pinhole projection, ray length divided by its depth along the optical axis.
    const scale = Math.hypot(1, Math.hypot(at[0] - width / 2, at[1] - height / 2) / cameraFocalPx(session.camera));
    const parts = await Promise.all(rows.map(async ({ group, catalogue, source, high, depthM, ...fragment }) => {
      const { row } = fragment, data = flat.scene.groups[group]!;
      const match = source && candidates.find(c => c.slot === source.slot && c.row === source.row);
      const entry = catalogue ? match ?? (source && flat.answer?.catalogue?.get(source.slot)) :
        reading.made?.find(m => m.ends[group]! > row);
      const address = entry?.address, level = entry?.level ?? (catalogue ? 'web' : 'overlay');
      const screen = !catalogue && data.words[row * data.stride + 7] === SCREEN;
      const buffer = catalogue ? 'Catalogue marks' : kinds[group]![0];
      const record = catalogue ? { ...source, high, words: match?.words } : { words: Array.from(data.words.subarray(row * data.stride, (row + 1) * data.stride)) };
      return { ...fragment, level, address, buffer, source, ...!screen && { depthM, distanceM: depthM * scale },
        ...why && { why: { law: await lawsOf(level), record, shader: kinds[group]![2] } } };
    }));
    const lit = await flat.host.lightAt(x, y);
    if (lit && !lit.ok) return unusable('Could not read the light of this pixel. ' + String(lit.error.cause));
    const water = flags.triangle === undefined ? undefined : await flat.host.probeWater(x, y, Number(flags.triangle)), traced = flags.steps || flags.triangle !== undefined;
    const steps = traced ? { steps: await flat.host.traceHits(x, y), pieces: piecesOf(/Water|Solid|Things|Nearest|mist/) } : {};
    const light = lit?.value, result = fragmentSum(parts, screenRgb8);
    const lines = result.parts.map(p => p.buffer + ' ' + p.level + ' ' + (p.address ?? '') + '  ' + (p.distanceM === undefined ? 'overlay' : p.distanceM + ' m') +
      '  RGB sent ' + p.sent.map(v => v.toFixed(2)).join(' ') + '  held back ' + p.heldBack.map(v => v.toFixed(2)).join(' '));
    if (light) lines.push(light.solid ? 'Light met a solid at ' + light.solid.distanceM + ' m, which sends ' + light.solid.leavingWm2Sr.join(' ') + ' W/m2/sr'
      : light.laid ? 'Light met no solid here' : 'No solid is laid for the light at all');
    lines.push('Screen RGB ' + screenRgb8.join(' ') + '  difference ' + result.differenceRgb8.join(' '),
      'Debug colour only. Physical bands, exposure and grain not in yet.');
    return succeeded({ x, y, ...result, ...light && { light }, ...water && { water }, ...steps, camera, lines, summary: { fragments: parts.length, maxDifferenceRgb8: Math.max(...result.differenceRgb8.map(Math.abs)) } });
  }, why => ({ kind: 'usage', say: 'Could not inspect this frame. ' + String(why) } as const));
  if (!wasHeld) resume(session);
  return read.ok ? read.value : read;
}
