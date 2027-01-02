import { heard } from '../core/workers/spawn';
import { existingWork } from '../engine/run/jobs/index';
import { jobTimes } from '../engine/run/profile/job-times';
import { anyVectorOverlayActive } from '../engine/run/config/debug-overlay';
import type { BareRequest, GalaxyTime, Inquiry } from '../engine/render/frame/choice';
import type { DarkTime } from '../universe/time/limit-words';
import type { BareSelection } from './selection';

const APART: ReadonlySet<Inquiry['of']> = new Set(['galaxy-address', 'galaxy-near', 'nebula', 'galaxy', 'asks']);
let told = 0;

export async function answerHeld(selection: BareSelection, question: Inquiry): Promise<unknown> {
  const { previous } = selection, { askedAlone } = await import('./inquiry');
  return previous ? await askedAlone(selection, question)?.(previous) ?? null : null;
}

export async function answerFrame(selection: BareSelection, request: BareRequest, wake: () => void, timeFault?: DarkTime, galaxyTime?: GalaxyTime, tell?: (id: number, value: unknown) => void) {
  if (request.profile && !jobTimes.log) await import('../engine/run/profile/span-log.dev');
  if (!timeFault && !selection.overlay && (anyVectorOverlayActive(request.debug) || request.debug.markView?.axes || request.debug.overlays?.some(({ marks }) => marks.axes || marks.channel))) {
    selection.overlay = (await import('../engine/render/views/debug/overlay.dev')).debugGeometry;
  }
  if (!timeFault && request.debug.fields && !selection.views) selection.views = (await import('./field/crew')).fieldViews(() => { wake(); });
  if (request.nowS !== undefined) existingWork()?.stamp(request.nowS * 1000);
  const inquiry = !timeFault && request.inquire && (await import('./inquiry')).inquiry(selection, request, request.inquire);
  if (request.look && !inquiry) selection.out.beside = [];
  const { result, transfer } = selection.answer(request, false, timeFault);
  result.galaxyTime = galaxyTime;
  if (galaxyTime && !galaxyTime.ok) result.reading = { ...result.reading, faults: [...result.reading.faults, galaxyTime.error.message] };
  if (request.look && selection.out.beside) {
    result.catalogue = new Map(selection.out.beside.map(({ slot, level, address }) => [slot, { level, address }]));
    if (!inquiry) selection.out.beside = undefined;
  }
  const id = request.inquiryId;
  if (inquiry && tell && id !== undefined && APART.has(request.inquire!.of)) {
    heard(inquiry(result).then(value => tell(id, value)), 'Could not answer the galaxy inquiry');
  } else if (inquiry || request.inquire && timeFault) {
    result.inquiryId = id;
    result.told = inquiry ? await inquiry(result) : null;
  }
  result.groundLevels = selection.ground?.levels;
  const work = existingWork();
  if (work) {
    result.jobs = { ...work.counts(), memoryBytes: work.memory?.bytes };
    if (request.look) result.queue = work.status();
  }
  if (request.debug.items) result.asked = work?.list();
  if (request.measure) {
    const { workerBytes } = await import('./workers/bytes.dev');
    result.memory = { ...selection.memory(existingWork()), ...await workerBytes(existingWork()) };
  }
  if (jobTimes.log && jobTimes.log.count !== told) {
    const done = jobTimes.log.since(told);
    told = done.seen;
    result.spans = done.spans;
  }
  return { result, transfer };
}
