import { TWELVE_BANDS } from '../../../../core/physics/light/spectrum/bands';
import { attemptAsync, succeeded, unhandled } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { touches } from '../../../../universe/address/place-key';
import { readSources } from '../../../../makers/shared/light/inspect/sources';
import type { LightOf } from '../../../../makers/shared/light/gives';
import { flatGround } from '../../debug-picture/cells';
import { SCREEN } from '../../debug-picture/scene';
import type { OpenWorld, WorldHost } from '../../level/open-world';

function faultLine(fault: AnswerFault): string {
  switch (fault.kind) {
    case 'not-in-yet': return 'Not in yet - ' + fault.face;
    case 'part-not-in-yet': return 'Not in yet - ' + fault.what;
    case 'nothing-there': return 'No ' + fault.what + ' at ' + fault.address;
    case 'outside-law': return fault.says;
    case 'off': return fault.giver + ' is off';
    case 'circle': return 'Loop in ' + fault.path.join(' / ');
    case 'not-loaded': return fault.face + ' failed to load - ' + fault.why;
    default: return unhandled(fault);
  }
}

interface Panel {
  readonly lines: string[];
  readonly data: object;
}
interface Reading extends PlaceAsked {
  readonly view: string;
  answer?: Answer<Panel>;
  stop?: () => void;
}

async function panel(light: LightOf, { view, address, moment }: Reading): Promise<Answer<Panel>> {
  const lines = [address || 'Sky per square metre'];
  if (view === 'sources') {
    const result = readSources(light, TWELVE_BANDS);
    if (!result.ok) return result;
    const sources = result.value;
    lines.push('Arriving power per square metre    Strongest source');
    for (const reading of sources) {
      const { band } = reading;
      if ('error' in reading) {
        lines.push(band.label + '   ' + faultLine(reading.error));
        continue;
      }
      lines.push(band.label + '   ' + reading.totalIrradianceWm2.toExponential(3) + ' W/m2   ' + (reading.strong[0]?.address ?? ''));
    }
    return succeeded({ lines, data: { address, momentTicks: String(moment), sources } });
  }
  const { dominantPart, readSpectrum } = await import('../../../../makers/shared/light/inspect/pointer');
  const report = readSpectrum(address, moment, TWELVE_BANDS, light);
  if (!report.ok) return report;
  lines.push('Emitted power    Strongest contribution');
  for (const band of report.value.bands) {
    lines.push(band.label + '   ' + band.totalWatts.toExponential(3) + ' W   ' + dominantPart(band));
  }
  return succeeded({ lines, data: report.value });
}

export function spectrumView(host: WorldHost, source: 'light' | 'air' = 'light', systemId: string = source): OpenWorld {
  let shown: Reading | undefined;
  let changed = false;
  function clear() {
    shown?.stop?.();
    shown = undefined;
  }
  async function read(query: Reading): Promise<Answer<Panel>> {
    const face = await host.take(source);
    if (!face.ok) return face;
    if (shown === query) query.stop = face.value.moved?.(moved => {
      if (shown === query && touches(moved, query.address)) {
        clear();
        changed = true;
        host.wake();
      }
    });
    const opened = await face.value.of({ address: query.address, moment: query.moment });
    if (!opened.ok) return opened;
    if ('sources' in opened.value) return panel(opened.value, query);
    return (await import('./column')).columnPanel(opened.value, query.address);
  }
  async function load(query: Reading) {
    const result = await attemptAsync(() => read(query), (why): AnswerFault => ({ kind: 'not-loaded', face: source, why: String(why) }));
    if (shown !== query) return;
    query.answer = result.ok ? result.value : result;
    changed = true;
    host.wake();
  }
  return {
    roots: [], levels: () => ({}),
    begin(request) {
      if (shown && (request.debug.system !== systemId + '/' + shown.view || request.address !== shown.address || request.time !== shown.moment)) clear();
      changed = false;
      const view = request.debug.system?.split('/');
      if (!shown && view?.[0] === systemId && view[1]) {
        shown = { view: view[1], address: request.address, moment: request.time };
        heard(load(shown), 'Spectrum');
      }
    },
    news: () => changed,
    get late() { return shown && !shown.answer ? [systemId + '/' + shown.view] : []; },
    get faults() { return shown?.answer && !shown.answer.ok ? [faultLine(shown.answer.error)] : []; },
    about(key) { return shown?.address === key && shown.answer?.ok ? shown.answer.value.data : undefined; },
    drawView(out, view, request) {
      if (shown?.view !== view) return;
      const { answer } = shown;
      const lines = !answer ? ['Reading ' + source] : answer.ok ? answer.value.lines : [faultLine(answer.error)];
      const width = Math.max(...lines.map(line => out.textWidth(line)));
      const dotPx = Math.min(2, (request.camera.width - 16) / width, (request.camera.height - 16) / (lines.length * 12));
      flatGround(out, width * dotPx + 16, lines.length * 12 * dotPx + 16);
      lines.forEach((line, i) => out.text(SCREEN, [0, 0, 0], line, 0xffffffff, 8, 8 + 12 * dotPx * i, dotPx));
    },
  };
}
