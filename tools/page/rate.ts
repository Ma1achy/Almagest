import type { CpuStageTimingsMs, FrameTelemetry, GpuPassTimingsMs } from '../../src/engine/frame-telemetry';
import type { RendererSession } from '../../src/session/renderer-session';
import { Runner, type Driven } from '../../src/app/measure/runner';
import type { Raw } from '../../src/app/measure/block';
import { spread } from '../../src/app/measure/stats';
import { drawnResolution, fpsSummary } from '../../src/app/bench/places';
import { passBuckets } from '../../src/app/bench/stats';

function parts<T extends object>(rows: T[]) {
  return Object.fromEntries(Object.keys(rows[0] ?? {}).map(k => [k, spread(rows.map(row => Number(row[k as keyof T])))]));
}

export function rates(raw: Raw, cpu: CpuStageTimingsMs[], gpu: GpuPassTimingsMs[]) {
  const chip = gpu.map(t => t.gpuSpanMs);
  const measuredMs = raw.cost.reduce<number>((sum, x) => sum + (x ?? 0), 0);
  const count = raw.cost.filter(x => x !== null).length;
  return {
    drawn: raw.drawn, hidden: raw.hidden, rate: measuredMs > 0 ? 1000 * count / measuredMs : null,
    ...fpsSummary(raw.cost), gapMs: spread(raw.cost), pageMs: spread(raw.cpu), chipMs: spread(chip),
    pageParts: parts(cpu), passes: parts(gpu.map(passBuckets)),
  };
}

export async function uncapped(session: RendererSession, canvas: HTMLCanvasElement, draw: (now: number) => FrameTelemetry | null,
  signal: AbortSignal, report: (text: string) => void) {
  const { renderer, camera } = session, { device } = renderer;
  if (!device || session.scriptedRafActive) throw Error('A free WebGPU session is needed');
  const { width, height } = camera, continuous = session.continuousRender;
  const cpu: CpuStageTimingsMs[] = [], timings = new Set<Promise<GpuPassTimingsMs | undefined>>();
  const runner = new Runner<Driven>({
    device, pose() {},
    draw() {
      if (renderer.device !== device || !renderer.ready) throw Error('The device stopped');
      camera.width = 1512;
      camera.height = 945;
      const t = draw(performance.now());
      if (!t || t.held) return 'busy';
      if (t.cpuStages) cpu.push(t.cpuStages);
      if (renderer.submittedTimings) timings.add(renderer.submittedTimings);
      return 'drawn';
    },
  }, signal);
  session.scriptedRafActive = session.continuousRender = true;
  renderer.setProfiling('uncapped', true);
  const ms = (v?: number | null) => v == null ? 'unavailable' : v.toFixed(2) + ' ms';
  try {
    await device.queue.onSubmittedWorkDone();
    while (!signal.aborted && !document.hidden) {
      timings.clear();
      cpu.length = 0;
      const raw = await runner.block({ drive: 'free', move: 'rest', inFlight: 2, frames: 120 });
      if (signal.aborted) break;
      const stamps = (await Promise.all(timings)).filter((x): x is GpuPassTimingsMs => !!x);
      const r = rates(raw, cpu, stamps), size = drawnResolution(session, canvas);
      console.info('Uncapped', { ...r, size });
      report([`Full picture · ${size.width} × ${size.height} · U to stop`,
        `${r.rate?.toFixed(1) ?? '—'} fps · slowest 1% ${r.worstHundredth ?? '—'} fps · worst ${ms(r.gapMs?.worst)}`,
        `Page ${ms(r.pageMs?.p50)} · chip ${ms(r.chipMs?.p50)} · ${stamps.length}/${r.drawn} stamped`,
        ...Object.entries({ ...r.pageParts, ...r.passes }).map(([k, v]) => `${k}  ${ms(v?.p50)}`)].join('\n'));
    }
  } finally {
    renderer.setProfiling('uncapped', false);
    session.scriptedRafActive = false;
    session.continuousRender = continuous;
    Object.assign(camera, { width, height });
    session.markDirty();
  }
}
