import type { Frame } from '../../../../core/physics/frames/coordinates';
import { attemptAsync, succeeded, unhandled } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import { seconds, steps, written, YEAR_S, type Moment } from '../../../../universe/time/clock';
import type { Happenings, MissingLaw } from '../gives';
import type { Happening } from '../record';

const SCREEN = 0xffffffff;
const VIEW_ID = 'world-events/calendar';
const MARK_LEVEL = 'world-events/marks';
const YEAR_STEPS = steps(YEAR_S);
const MAX_LINES = 8;

type MarkShape = 0 | 1 | 2 | 3 | 4;

interface DrawOut {
  textWidth(text: string): number;
  text(frame: number, at: readonly [number, number, number], text: string, colour: number, x: number, y: number, dotPx: number): void;
  triangle(frame: number, a: readonly [number, number, number], b: readonly [number, number, number], c: readonly [number, number, number], colour: number): void;
  space(frame: Frame): number;
  mark(frame: number, x: number, y: number, z: number, colour: number, sizePx: number, leastPx?: number, shape?: MarkShape): void;
}

interface ViewRequest {
  readonly address: string;
  readonly time: Moment;
  readonly camera: { readonly width: number; readonly height: number };
  readonly debug: { readonly system?: string };
}

interface ViewHost {
  readonly take: Take;
  wake(): void;
}

interface SphereLike {
  readonly id: string;
  readonly position: readonly [number, number, number];
  readonly radiusM: number;
}

interface WorldAskLike {
  readonly request: ViewRequest;
  readonly bodies: { readonly frame: Frame; readonly spheres: readonly SphereLike[] } | null;
}

interface CalendarPanel {
  readonly lines: readonly string[];
  readonly active: readonly Happening[];
  readonly upcoming: readonly Happening[];
  readonly kinds: readonly string[];
  readonly missing: readonly MissingLaw[];
  readonly data: object;
}

interface Reading extends PlaceAsked {
  readonly view: string;
  answer?: Answer<CalendarPanel>;
  stop?: () => void;
}

function describeFault(fault: AnswerFault): string {
  if (fault.kind === 'not-in-yet') return `Waiting for ${fault.face} face`;
  if (fault.kind === 'part-not-in-yet') return `Unavailable: ${fault.what}`;
  if (fault.kind === 'nothing-there') return `Nothing found (${fault.what}) at ${fault.address}`;
  if (fault.kind === 'outside-law') return fault.says;
  if (fault.kind === 'off') return `${fault.giver} is switched off`;
  if (fault.kind === 'circle') return `Face cycle: ${fault.path.join(' -> ')}`;
  if (fault.kind === 'not-loaded') return `Load fault on ${fault.face}: ${fault.why}`;
  return unhandled(fault);
}

function formatWait(deltaS: number): string {
  const abs = Math.abs(deltaS);
  const sign = deltaS < 0 ? '-' : '+';
  if (abs < 120) return `${sign}${Math.round(abs)} s`;
  if (abs < 7200) return `${sign}${(abs / 60).toFixed(1)} min`;
  if (abs < 172800) return `${sign}${(abs / 3600).toFixed(1)} h`;
  if (abs < 2 * YEAR_S) return `${sign}${(abs / 86400).toFixed(1)} d`;
  return `${sign}${(abs / YEAR_S).toFixed(1)} yr`;
}

function colourForKind(kind: string): number {
  switch (kind) {
    case 'flare':
    case 'nova':
    case 'supernova':
    case 'kilonova':
    case 'torn-star':
      return 0xff40d0ff;
    case 'storm':
    case 'lightning':
    case 'high tide':
    case 'storm-surge':
    case 'river-flood':
      return 0xffffff40;
    case 'quake':
    case 'aftershock':
    case 'eruption':
      return 0xff4040ff;
    default:
      return 0xffffffff;
  }
}

function buildPanel(calendar: Happenings, asked: PlaceAsked): CalendarPanel {
  const nowRes = calendar.between({ from: asked.moment, to: asked.moment + 1n });
  const yearRes = calendar.between({ from: asked.moment, to: asked.moment + YEAR_STEPS });
  const active = nowRes.ok ? nowRes.value.happenings : [];
  const upcoming = yearRes.ok ? yearRes.value.happenings.filter(h => h.start > asked.moment) : [];

  const lines: string[] = [
    `Happenings: ${asked.address || 'Whole universe'}`,
    `Kinds: ${calendar.kinds.join(', ') || 'none'}`,
  ];
  if (active.length) {
    lines.push('Active now:');
    for (const h of active.slice(0, MAX_LINES)) {
      lines.push(`  [${h.kind}] ${h.label} (${Number(h.strength.toPrecision(3))} ${h.unit})`);
    }
  } else {
    lines.push('Active now: none');
  }

  if (upcoming.length) {
    lines.push('Next within 1 year:');
    for (const h of upcoming.slice(0, MAX_LINES)) {
      lines.push(`  ${formatWait(seconds(h.start - asked.moment))}  [${h.kind}] ${h.label}`);
    }
  } else {
    const next = calendar.next(asked.moment);
    if (next.ok) {
      lines.push(`Next: ${formatWait(seconds(next.value.start - asked.moment))} [${next.value.kind}] ${next.value.label}`);
    }
  }

  if (calendar.missing.length) {
    lines.push('Not in yet: ' + calendar.missing.map(m => m.kind).join(', '));
  }

  return {
    lines,
    active,
    upcoming,
    kinds: calendar.kinds,
    missing: calendar.missing,
    data: {
      address: asked.address,
      momentTicks: written(asked.moment),
      kinds: calendar.kinds,
      activeCount: active.length,
      upcomingYearCount: upcoming.length,
      missing: calendar.missing,
    },
  };
}

interface MarkCell {
  readonly address: string;
}

interface MarkLevel {
  here(): Iterable<MarkCell>;
  size(): { readonly radiusM: number; readonly distanceM: number; readonly errorM: number };
  children(): readonly string[];
  flat(cell: MarkCell, eye: unknown, out: DrawOut): void;
}

export function happeningsView(host: ViewHost) {
  let shown: Reading | undefined;
  let changed = false;

  function clear() {
    shown?.stop?.();
    shown = undefined;
  }

  async function read(query: Reading): Promise<Answer<CalendarPanel>> {
    const face = await host.take('happenings');
    if (!face.ok) return face;
    if (shown === query) {
      query.stop = face.value.moved?.(moved => {
        if (shown === query && touches(moved, query.address)) {
          clear();
          changed = true;
          host.wake();
        }
      });
    }
    const opened = await face.value.of({ address: query.address, moment: query.moment });
    return opened.ok ? succeeded(buildPanel(opened.value, query)) : opened;
  }

  async function load(query: Reading) {
    const result = await attemptAsync(
      () => read(query),
      (why): AnswerFault => ({ kind: 'not-loaded', face: 'happenings', why: String(why) }),
    );
    if (shown !== query) return;
    query.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }

  return {
    roots: [] as readonly string[],
    levels(ask: WorldAskLike): Readonly<Record<string, MarkLevel>> {
      if (ask.request.debug.system !== VIEW_ID || !shown?.answer?.ok || !ask.bodies) return {};
      const surfaceEvents = shown.answer.value.active.filter(h => h.onGround);
      if (!surfaceEvents.length) return {};
      const spheres = ask.bodies.spheres;
      const frame = ask.bodies.frame;
      const targetSphere = spheres.find(s => ask.request.address.endsWith('>' + s.id)) ?? spheres[0];
      if (!targetSphere) return {};
      const byId = new Map(surfaceEvents.map(h => [h.id, h] as const));
      const level: MarkLevel = {
        here: () => surfaceEvents.map(h => ({ address: h.id })),
        size: () => ({ radiusM: targetSphere.radiusM, distanceM: targetSphere.radiusM * 2, errorM: 0 }),
        children: () => [],
        flat(cell: MarkCell, _eye: unknown, out: DrawOut) {
          const happening = byId.get(cell.address);
          const dir = happening?.onGround;
          if (!happening || !dir) return;
          const space = out.space(frame);
          const r = targetSphere.radiusM * 1.01;
          out.mark(
            space,
            targetSphere.position[0] + dir[0] * r,
            targetSphere.position[1] + dir[1] * r,
            targetSphere.position[2] + dir[2] * r,
            colourForKind(happening.kind),
            8,
            4,
            2,
          );
        },
      };
      return { [MARK_LEVEL]: level };
    },
    begin(request: ViewRequest) {
      if (shown && (request.debug.system !== VIEW_ID || request.address !== shown.address || request.time !== shown.moment)) {
        clear();
      }
      changed = false;
      if (!shown && request.debug.system === VIEW_ID) {
        shown = { view: 'calendar', address: request.address, moment: request.time };
        heard(load(shown), 'Happenings');
      }
    },
    news: () => changed,
    get late() { return shown && !shown.answer ? [VIEW_ID] : []; },
    get faults() { return shown?.answer && !shown.answer.ok ? [describeFault(shown.answer.error)] : []; },
    about(key: string) { return shown?.address === key && shown.answer?.ok ? shown.answer.value.data : undefined; },
    drawView(out: DrawOut, view: string, request: ViewRequest) {
      if (shown?.view !== view) return;
      const { answer } = shown;
      const lines = !answer ? ['Reading happenings'] : answer.ok ? answer.value.lines : [describeFault(answer.error)];
      const width = Math.max(1, ...lines.map(line => out.textWidth(line)));
      const dotPx = Math.min(2, (request.camera.width - 16) / width, (request.camera.height - 16) / (lines.length * 12));
      const boxW = width * dotPx + 16;
      const boxH = lines.length * 12 * dotPx + 16;
      out.triangle(SCREEN, [0, 0, 0], [boxW, 0, 0], [boxW, boxH, 0], 0xff000000);
      out.triangle(SCREEN, [0, 0, 0], [boxW, boxH, 0], [0, boxH, 0], 0xff000000);
      lines.forEach((line, i) => out.text(SCREEN, [0, 0, 0], line, 0xffffffff, 8, 8 + 12 * dotPx * i, dotPx));
    },
  };
}
