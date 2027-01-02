import { add, scale } from '../../core/math/vec';
import type { Frame } from '../../core/physics/frames/coordinates';
import { attemptAsync, failed, succeeded } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import { flatGround } from '../../engine/render/debug-picture/cells';
import { SCREEN, Shape, type FlatScene } from '../../engine/render/debug-picture/scene';
import type { BareRequest } from '../../engine/render/frame/choice';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { Answer, AnswerFault, PlaceAsked } from '../../universe/address/faces';
import { placeKey, placeParts, touches, type PlaceKey } from '../../universe/address/place-key';
import { viewFaultWords } from './faults';
import type { ViewMark } from './gives';

interface OfferPanel {
  readonly worldAddress: PlaceKey;
  readonly radiusM: number;
  readonly marks: readonly ViewMark[];
  readonly lines: readonly string[];
}

interface ActiveRead extends PlaceAsked {
  answer?: Answer<OfferPanel>;
  stop?: () => void;
}

const PIN_COLOUR = 0xff38c8ff;
const RARE_COLOUR = 0xff40f0b0;
const AIM_COLOUR = 0xc068d8ff;

function findBodyFrame(request: BareRequest, worldAddress: PlaceKey): Frame | undefined {
  const fromSolid = request.frames.solid?.find(entry => entry.ground.id === worldAddress || entry.frame.id === worldAddress);
  if (fromSolid) return fromSolid.ground;
  return request.frames.known.find(frame => frame.id === worldAddress);
}

function formatLines(worldAddress: PlaceKey, marks: readonly ViewMark[]): readonly string[] {
  const lines: string[] = [`Good views: ${worldAddress} (${marks.length} marks)`];
  if (marks.length === 0) {
    lines.push('No dry stand marks found here');
    return lines;
  }
  marks.slice(0, 10).forEach((mark, index) => {
    const scoreText = mark.score.total.toFixed(2);
    const hourText = mark.hour.solarElevationDeg === null
      ? 'light n/a'
      : `${mark.hour.dayPart} ${mark.hour.solarElevationDeg.toFixed(0)}d`;
    const lensText = `${Math.round(mark.lens.focalLengthMm)}mm`;
    const tag = mark.events[0] ? ` [${mark.events[0].label}]` : '';
    lines.push(`${index + 1}. ${scoreText} ${mark.stand.kind} ${lensText} ${hourText}${tag}`);
  });
  return lines;
}

export function goodViewsWorld(host: WorldHost): OpenWorld {
  let shown: ActiveRead | undefined;
  let changed = false;

  function clear() {
    shown?.stop?.();
    shown = undefined;
  }

  async function readOffers(query: ActiveRead): Promise<Answer<OfferPanel>> {
    const parsed = placeParts(query.address);
    if (!parsed.ok || !parsed.value.body) {
      return failed({ kind: 'nothing-there', address: query.address, what: 'a world with views' });
    }
    const worldAddress = placeKey({ galaxy: parsed.value.galaxy, star: parsed.value.star, body: parsed.value.body });
    const face = await host.take('good-views');
    if (!face.ok) return face;
    if (shown === query) {
      query.stop = face.value.moved?.(moved => {
        if (shown === query && touches(moved, worldAddress)) {
          clear();
          changed = true;
          host.wake();
        }
      });
    }
    const opened = await face.value.of({ address: query.address, moment: query.moment });
    if (!opened.ok) return opened;
    const offers = await opened.value.offers({ most: 10 });
    if (!offers.ok) return offers;
    return succeeded({
      worldAddress,
      radiusM: opened.value.radiusM,
      marks: offers.value,
      lines: formatLines(worldAddress, offers.value),
    });
  }

  async function load(query: ActiveRead) {
    const result = await attemptAsync(
      () => readOffers(query),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'good-views', why: String(why) }),
    );
    if (shown !== query) return;
    query.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }

  return {
    roots: [],
    levels: () => ({}),
    begin(request) {
      const wantsMarks = request.debug.system === 'good-views/marks';
      if (shown && (!wantsMarks || request.address !== shown.address || request.time !== shown.moment)) clear();
      changed = false;
      if (!shown && wantsMarks) {
        shown = { address: request.address, moment: request.time };
        heard(load(shown), 'Good views');
      }
    },
    news: () => changed,
    get late() {
      return shown && !shown.answer ? ['good-views/marks'] : [];
    },
    get faults() {
      return shown?.answer && !shown.answer.ok ? [viewFaultWords(shown.answer.error)] : [];
    },
    about(key) {
      if (!shown?.answer?.ok) return undefined;
      if (shown.address === key || shown.answer.value.worldAddress === key) return shown.answer.value;
      return shown.answer.value.marks.find(mark => mark.address === key || mark.id === key);
    },
    drawView(out: FlatScene, view: string, request: BareRequest) {
      if (view !== 'marks' || !shown) return;
      const { answer } = shown;
      if (answer?.ok) {
        const frame = findBodyFrame(request, answer.value.worldAddress);
        if (frame) {
          const space = out.space(frame);
          const aimScaleM = Math.max(400, answer.value.radiusM * 0.004);
          for (const mark of answer.value.marks) {
            const hasRare = mark.events.length > 0;
            const colour = hasRare ? RARE_COLOUR : PIN_COLOUR;
            const shape = hasRare ? Shape.diamond : Shape.pin;
            const [x, y, z] = mark.stand.eyeM;
            out.mark(space, x, y, z, colour, mark.score.liked ? 10 : 7, 4, shape);
            const aim = add(mark.stand.eyeM, scale(mark.stand.forward, aimScaleM));
            out.line(space, [x, y, z], [aim[0], aim[1], aim[2]], AIM_COLOUR);
          }
        }
      }
      const lines = !answer ? ['Scoring good views'] : answer.ok ? answer.value.lines : [viewFaultWords(answer.error)];
      const maxWidth = Math.max(1, ...lines.map(line => out.textWidth(line)));
      const dotPx = Math.min(2, (request.camera.width - 16) / maxWidth, (request.camera.height - 16) / (lines.length * 12));
      flatGround(out, maxWidth * dotPx + 16, lines.length * 12 * dotPx + 16);
      lines.forEach((line, i) => out.text(SCREEN, [0, 0, 0], line, 0xffffffff, 8, 8 + 12 * dotPx * i, dotPx));
    },
  };
}
