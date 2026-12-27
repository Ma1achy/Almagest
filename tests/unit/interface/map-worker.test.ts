import { expect, it, vi } from 'vitest';
import { drawPortrait } from '../../../src/ui/map-icons';
import { makePortrait, type PortraitJob } from '../../../src/ui/map-portrait';
import { trackScene } from '../../../src/ui/map-pointer';
import { state } from '../../../src/ui/map-state';
import { SECOND } from '../../../src/universe/clock';
import { rig } from './rig';

it('draws a coloured disc until a single cloneable job returns, then reuses it across sizes and turns with the day', () => {
  const r = rig(), e = r.engine;
  r.m.attach(e);
  e.loadScene('system:10');
  r.run(2);
  r.m.map();
  const b = e.record!.bodies.find(b => b.id === 'A3')!, p = {id: b.id, name: b.name, distance: 0};
  const jobs: PortraitJob[] = [];
  let reply: (job: PortraitJob) => void;
  class Port {
    onmessage?: (e: {data: unknown}) => void;
    postMessage(job: PortraitJob) {
      jobs.push(structuredClone(job));
      reply = job => this.onmessage!({data: structuredClone({id: job.id, face: makePortrait(job)})});
    }
  }
  vi.stubGlobal('Worker', Port);
  try {
    const draw = (size: 15 | 64) => {
      r.dots.clear();
      drawPortrait(r.dots, e, p, 32, 32, size);
      return Array.from({length: 64}, (_, i) => [...r.dots.data.slice(720 * i, 720 * i + 64)]).flat();
    };
    const disc = draw(15);
    expect(new Set(disc.filter(Boolean)).size).toBe(1);
    draw(64);
    expect(jobs.length).toBe(1);
    reply!(jobs[0]!);
    const icon = draw(15), day = draw(64);
    expect(icon).not.toEqual(disc);
    expect(new Set(icon.filter(Boolean)).size).toBeGreaterThan(2);
    e.setMoment(r.session.clock.now + BigInt(Math.round(Math.abs(b.day) / 4)) * SECOND);
    expect(draw(64)).not.toEqual(day);
    expect(draw(15)).toEqual(icon);
    expect(jobs.length).toBe(1);
  } finally { vi.unstubAllGlobals(); }
});

it('tracks a mouse over the scene and clears the hover when it leaves, without intercepting drags', () => {
  const r = rig(), e = r.engine;
  r.m.attach(e);
  e.loadScene('system:10');
  r.run(2);
  r.m.map();
  e.toStep(1);
  const target = e.targets().find(t => t.id === 'A3')!;
  const canvas = new EventTarget() as HTMLCanvasElement;
  const send = (type: string, buttons = 0) => canvas.dispatchEvent(Object.assign(new Event(type), {buttons, pointerType: 'mouse'}));
  trackScene(canvas, r.m, () => target.at!, () => {});
  send('pointermove', 1);
  expect(state(r.m).hover).toBeNull();
  send('pointermove');
  expect(state(r.m).hover?.id).toBe(target.id);
  send('pointerleave');
  expect(state(r.m).hover).toBeNull();
});
