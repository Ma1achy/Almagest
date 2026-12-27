import type { PageInstruments } from '../ui/page-instruments';
import { droppedLine } from '../engine/contents';
/** What the engine can say about itself while it runs: the lines of the overlay, a report to send, a minute written down. */
import { FrameNumbers } from './measure/frame-numbers';
import { ENGINE_EVENT, type EngineNews } from '../engine/gpu/context';
import { shaders } from '../engine/gpu/pipelines';
import type { RendererSession } from '../session/renderer-session';
import type { Engine } from '../ui/engine';
import { downloadBlob } from '../ui/download';
import type { Numbers, Told } from '../ui/overlay';
import { grouped, value } from '../ui/say';
import { lossLines } from '../engine/gpu/losses';
import { plain, record } from './record';

const dash = (n: number | null | undefined, unit = '', digits = 1) => n === null || n === undefined || !Number.isFinite(n) ? '-' : n.toFixed(digits) + unit;
const STAGES = { grid: 'Gas grid', march: 'Dust march', cullSortRaster: 'Stars', scene: 'Scene', telescope: 'Telescope', detector: 'Detector', film: 'Film', display: 'Display' } as const;

export class Instruments implements PageInstruments {
  readonly numbers: FrameNumbers;
  /** What went wrong on this page, first to last, in ms from its opening. */ readonly wrong: { at: number; text: string }[] = [];
  recording = 0;
  constructor(private session: RendererSession, private engine: Engine, private build: string) {
    this.numbers = new FrameNumbers(session);
    const note = (text: string) => { if (text && this.wrong.at(-1)?.text !== text) { this.wrong.push({ at: Math.round(performance.now()), text: plain(text) }); if (this.wrong.length > 40) this.wrong.shift(); } };
    addEventListener('error', e => note((e as ErrorEvent).message));
    addEventListener('unhandledrejection', e => { const { reason } = e as PromiseRejectionEvent; note(reason instanceof Error ? reason.message : String(reason)); });
    addEventListener(ENGINE_EVENT, e => { const { state, text, progress } = (e as CustomEvent<EngineNews>).detail; if (!progress && (state === 'stopped' || state === 'recovering')) note(text); });
  }
  private loading(): string {
    const t = this.session.lastTelemetry, on = [shaders.made < shaders.asked && `shaders ${shaders.made} of ${shaders.asked}`, t?.held && 'the next picture', t?.opticsPending && 'optics', t?.dustAccumulating && 'dust'].filter(Boolean);
    return on.length ? on.join(', ') : 'nothing';
  }
  /** `stages`: also the time each part takes on the chip. */
  read(stages: boolean, graph: boolean): Numbers {
    const r = this.numbers.read(), { session: s, engine: e } = this, { gpu } = s.renderer, c = s.camera, at = e.whereabouts(), lines: Told[] = [
      { text: `${dash(r.rate, '', 0)} pictures a second, ${dash(r.gap, ' ms')}` },
      { text: `Slowest 1 % ${dash(r.worst1, ' ms')}, longest ${dash(r.longest, ' ms')}` },
      { text: `Uneven by ${dash(r.jitter, ' ms')}, spikes ${r.spikes}` },
      { text: `Work ${dash(r.work, ' ms')}, processor ${dash(r.processor, ' ms')}, chip ${dash(r.chip, ' ms')}` },
      { text: `Memory ${dash(r.memoryMB, ' MB', 0)}, most ${dash(r.peakMB, ' MB', 0)}` },
      { text: `Drawn ${c.width} × ${c.height}, screen ${dash(r.screen, ' a second', 0)}`, tone: 'quiet' },
      { text: at.place, tone: 'quiet' }, { text: `Frame ${at.frame}`, tone: 'quiet' },
      { text: `Seed ${s.params.seed}, clock ${value(at.seconds)} s`, tone: 'quiet' },
      { text: `Loading ${this.loading()}`, tone: 'quiet' },
      { text: `Build ${this.build}`, tone: 'quiet' },
      { text: `Card lost ${Math.max(0, gpu.devices - 1)}, made again ${gpu.rebuilds}`, tone: 'quiet' },
    ];
    const left = droppedLine(s.lastTelemetry?.contents); if (left) lines.push({ text: left });
    if (stages) lines.push(...(r.stages ? (Object.keys(STAGES) as (keyof typeof STAGES)[]).map((k): Told => ({ text: `${STAGES[k]} ${dash(r.stages![k], ' ms', 2)}` })) : [{ text: r.hasClock ? 'Parts: not timed yet' : 'Parts: no clock in this browser' }]));
    if (this.recording) lines.push({ text: `Recording, ${Math.max(0, Math.ceil((this.recording - performance.now()) / 1000))} s` });
    return { lines, ...(graph ? { times: this.numbers } : {}), beat: r.screen ? 1000 / r.screen : null };
  }
  /** Plain text to send: the lines above, the machine, and all that went wrong. Nothing of the person or of the address. */
  report(): string {
    const { gpu } = this.session.renderer, i = gpu.adapter?.info, f = gpu.faults;
    return ['Almagest report', ...(this.numbers.isOpen ? [] : ['The numbers were not on: times are missing.']), ...this.read(true, false).lines.filter(l => l.tone !== 'bad').map(l => l.text), '',
      'Browser: ' + navigator.userAgent, 'Graphics: ' + ([i?.vendor, i?.architecture, i?.device, i?.description].filter(Boolean).join(', ') || 'not told'), `Window: ${innerWidth} × ${innerHeight} at ${devicePixelRatio}`, `Limits: ${gpu.lease ? 'tier ' + gpu.lease.tier : 'no device'}, largest picture ${gpu.safeArea ? grouped(gpu.safeArea) + ' pixels' : 'not limited'}`,
      `Refused ${f.refused}, frames given up ${f.dropped}, passes left out: ${f.passesOut.join(', ') || 'none'}`, `Last loss: ${gpu.lastLoss ? plain(gpu.lastLoss) : 'none'}`, `Left out after losses: ${gpu.leftOut.parts.join(', ') || 'nothing'}`, '',
      'Losses kept on this device:', ...(gpu.losses.all().length ? lossLines(gpu.losses.all()) : ['none']), '',
      'What went wrong:', ...(this.wrong.length ? this.wrong.map(w => `${(w.at / 1000).toFixed(1)} s  ${w.text}`) : ['nothing']), ...f.log.slice(-20).map(plain)].join('\n');
  }
  async copy(): Promise<boolean> { try { await navigator.clipboard.writeText(this.report()); return true; } catch { return false; } }
  /** Writes down what happens for so long and hands it over as a file. */
  record(seconds: number, done: () => void) {
    if (this.recording) return;
    this.recording = performance.now() + seconds * 1000;
    record(this.session.renderer, seconds, (text, name) => { this.recording = 0; downloadBlob(text, name, 'application/json'); done(); });
  }
}
