import { expect, it, vi } from 'vitest';
import { workerCrew, type CrewCall, type CrewReply, type CrewStep } from '../../../../../src/engine/run/jobs/crew';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { cellsRound, fieldSources, Placer, placing, settingsOf, type NearGround, type Placed } from '../../../../../src/engine/run/things/place';
import { slices } from '../../../../../src/engine/run/memory/slices';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { tree } from '../../../../../src/kinds/life/tree';
import { filmGround } from '../../../engine/simulate/life/film-ground';

const later = () => new Promise(r => setImmediate(r));

it('shows the far wood of a cell part by part, what has come and what is still told making the tally', async () => {
  const { ground } = filmGround(), kinds = [tree, farWood];
  for (const layer of [0, 2]) {
    const only = { ...farWood, place: { ...farWood.place!, layers: farWood.place!.layers.map((l, i) => i === layer ? { ...l, reachM: 3 } : { ...l, applies: () => false }) } };
    const source = placing([tree, only]), run = slices([source]), waiting: (() => Promise<void>)[] = [];
    const crew = workerCrew(() => {
      const worker: Worker = Object.assign(new EventTarget(), {
        onmessage: null as Worker['onmessage'],
        onerror: null as Worker['onerror'],
        onmessageerror: null as Worker['onmessageerror'],
        terminate() {},
        postMessage(call: CrewCall | CrewStep) {
          if ('topic' in call) return;
          waiting.push(async () => {
            const out = await run(call);
            if (out) worker.onmessage?.call(worker, new MessageEvent('message', { data: structuredClone(out.reply) as CrewReply }));
          });
        },
      });
      queueMicrotask(() => worker.onmessage?.call(worker, new MessageEvent('message', { data: { id: 0, ready: true } })));
      return worker;
    }, 1);
    const jobs = new Jobs(crew), index = new ItemIndex(), placer = new Placer(index), l = farWood.place!.layers[layer]!;
    placer.tallies = true;
    const near: NearGround = { ...ground, eyeM: ground.eyeM };
    const under = cellsRound(near, l.cellM, 3)[0]!;
    const update = () => placer.update([only], [near], () => ({}), () => jobs, source, 7);
    const counted = () => [...index.all()].reduce((n, e) => n + (e.cell.at.join() === under.at.join() ? farWood.place!.counts!(e.item) : 0), 0);
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock += 1000);
    update();
    let told = 0;
    const steps: { shown: number; standing: number }[] = [];
    for (let i = 0; i < 40000 && !placer.filled(only, layer, near.frame).some(c => c.at.join() === under.at.join()); i++) {
      await waiting.shift()?.();
      await later();
      update();
      const stand = placer.standIns().find(s => s.cell.at.join() === under.at.join());
      told ||= stand?.tally.count ?? 0;
      const step = { shown: counted(), standing: stand?.tally.count ?? 0 };
      if (told && !placer.filled(only, layer, near.frame).some(c => c.at.join() === under.at.join())) steps.push(step);
    }
    vi.restoreAllMocks();
    const kinds_ = [...new Set(steps.map(s => s.shown))];
    console.log({ layer, told: Math.round(told), sharesSeen: kinds_.length, last: kinds_.at(-1), final: counted() });
    expect(kinds_.length, `layer ${layer}`).toBeGreaterThan(2);
    for (const { shown, standing } of steps) if (shown < told) expect(shown + standing).toBeCloseTo(told, 6);
    expect(counted()).toBeGreaterThan(0);
    const ask = { whole: true, kind: farWood.id, cell: { ...under, layer }, ground: { ...near, eyeM: [0, 0, 0], highM: undefined } as NearGround, settings: settingsOf(farWood), on: fieldSources(farWood, kinds) };
    const whole = (source.jobs!.cell!.run(ask) as Placed).items;
    const stood = [...index.all()].filter(e => e.cell.at.join() === under.at.join()).map(e => e.item);
    expect(stood.length).toBe(whole.length);
    expect(JSON.stringify(stood)).toBe(JSON.stringify([...whole].sort((a, b) => a.n - b.n)));
    jobs.stop();
  }
}, 180000);
