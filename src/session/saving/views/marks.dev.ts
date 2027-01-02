import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { flatPanel, hexToAbgr, type PanelLine } from '../../../engine/render/debug-picture/cells';
import { Shape } from '../../../engine/render/debug-picture/scene';
import type { ChangeMark } from '../../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../../engine/render/level/open-world';
import { sayFault, type Answer, type AnswerFault } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { changesOverlay, SCOPE_COLOUR } from '../overlay';

const SCOPE_ABGR: Record<ChangeMark['scope'], number> = {
  galaxy: hexToAbgr(SCOPE_COLOUR.galaxy),
  star: hexToAbgr(SCOPE_COLOUR.star),
  body: hexToAbgr(SCOPE_COLOUR.body),
  ground: hexToAbgr(SCOPE_COLOUR.ground),
  thing: hexToAbgr(SCOPE_COLOUR.thing),
};

interface OverlaySummary {
  readonly address: string;
  readonly scope: string;
  readonly counts: {
    readonly total: number;
    readonly records: number;
    readonly routes: number;
    readonly designs: number;
    readonly groundTiles: number;
    readonly hasCustomSight: boolean;
  };
  readonly sight: { readonly words: string };
}

interface Reading {
  readonly address: string;
  readonly moment: Moment;
  answer?: Answer<OverlaySummary>;
}

export function savingMarksView(host: WorldHost): OpenWorld {
  let shown: Reading | undefined;
  let marks: readonly ChangeMark[] = [];
  let changed = false;

  async function load(query: Reading) {
    const read = await attemptAsync(
      () => changesOverlay(host.take, { address: query.address, moment: query.moment }),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'changes', why: String(why) }),
    );
    if (shown !== query) return;
    query.answer = read.ok ? (read.value as Answer<OverlaySummary>) : read;
    changed = true;
    host.wake();
  }

  return {
    roots: [],
    levels: () => ({}),
    begin(request) {
      if (request.changeMarks !== undefined) marks = request.changeMarks;
      changed = false;
      const active = request.debug.system === 'saving/marks';
      if (!active) { shown = undefined; return; }
      if (!shown || shown.address !== request.address || shown.moment !== request.time) {
        shown = { address: request.address, moment: request.time };
        heard(load(shown), 'Saved changes view');
      }
    },
    news: () => changed,
    get late() { return shown && !shown.answer ? ['saving/marks'] : []; },
    get faults() { return shown?.answer && !shown.answer.ok ? [sayFault(shown.answer.error)] : []; },
    about: () => shown?.answer?.ok ? shown.answer.value : undefined,
    drawView(out, view, request) {
      if (view !== 'marks') return;
      for (const mark of marks) {
        const frame = request.frames.known.find(known => known.id === mark.frame);
        if (frame) {
          out.mark(out.space(frame), mark.position[0], mark.position[1], mark.position[2],
            SCOPE_ABGR[mark.scope], 9, 3, mark.scope === 'ground' || mark.scope === 'thing' ? Shape.pin : Shape.cross);
        }
      }
      const lines: PanelLine[] = [];
      if (!shown?.answer) {
        lines.push({ text: 'Saved changes: reading...', colour: 0xff66d1ff });
      } else if (!shown.answer.ok) {
        lines.push({ text: 'Saved changes: ' + sayFault(shown.answer.error), colour: 0xff4040ff });
      } else {
        const { address, scope, counts, sight } = shown.answer.value;
        lines.push({ text: `Saved changes   ${address} (${scope})`, colour: 0xff66d1ff });
        lines.push({ text: `Total ${counts.total}   Records ${counts.records}   Routes ${counts.routes}   Designs ${counts.designs}   Ground tiles ${counts.groundTiles}` });
        lines.push({ text: `Active marks in view: ${marks.length}   Sight: ${sight.words}` });
      }
      flatPanel(out, request.camera.width, request.camera.height, lines);
    },
  };
}
