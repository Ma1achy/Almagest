import { describe, expect, it, vi } from 'vitest';
import { findPlace } from '../../../../../src/app/measure/routes/places.dev';
import { succeeded } from '../../../../../src/core/result';
import { happeningFields } from '../../../../../src/makers/shared/happenings/inspect/fields';
import { happeningsVerb } from '../../../../../src/makers/shared/happenings/inspect/verb';
import { happeningsView } from '../../../../../src/makers/shared/happenings/inspect/view';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { keyOf } from '../../../../../src/universe/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { read, type Moment } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const worldEventsPlug = plugs.find(p => p.id === 'world-events')!;

describe('100-year system proof and happenings tools', () => {
  const seaPlace = valueOf(findPlace('plants'));
  const galaxy = keyOf(seaPlace.where.galaxy);
  const starAddress = placeKey({ galaxy, star: seaPlace.where.star!.in });
  const seaAddress = placeKey({ galaxy, star: seaPlace.where.star!.in, body: seaPlace.where.body });
  const sharedTake = facesFor(plugs, { seed: seaPlace.seed, how: NONE })(worldEventsPlug);

  it('tells the next hundred years of one seeded system, visits one happening, and renders it in the overlay', async () => {
    const take = sharedTake;

    const century = await happeningsVerb({
      args: ['span', 'century'],
      flags: { address: starAddress },
      seed: seaPlace.seed,
      how: NONE,
      moment: 0n,
      address: starAddress,
      take,
    });
    expect(century.ok).toBe(true);
    if (!century.ok) return;
    const data = century.value as {
      many: number;
      happenings: readonly { id: string; kind: string; label: string; peak: string; unit: string }[];
    };
    expect(data.many).toBeGreaterThan(5);
    expect(data.happenings.length).toBeGreaterThan(0);

    let clockNow: Moment = 0n;
    let visitedAddress = '';
    const visitResult = await happeningsVerb({
      args: ['visit', 'flare'],
      flags: { address: starAddress },
      seed: seaPlace.seed,
      how: NONE,
      moment: 0n,
      address: starAddress,
      take,
      visit: {
        setMoment: moment => { clockNow = moment; },
        go: async address => { visitedAddress = address; return succeeded(undefined); },
      },
    });
    expect(visitResult.ok).toBe(true);
    if (!visitResult.ok) return;
    const visitData = visitResult.value as {
      visited: boolean;
      targetAddress: string;
      happening: { id: string; kind: string; peak: string };
      watch: { active: boolean; shareOfPeak: number };
    };
    expect(visitData.visited).toBe(true);
    expect(visitData.happening.kind).toBe('flare');
    expect(visitData.watch.active).toBe(true);
    expect(visitData.watch.shareOfPeak).toBeCloseTo(1, 5);
    const peakMoment = read(visitData.happening.peak);
    expect(peakMoment.ok && peakMoment.value).toBe(clockNow);
    expect(visitedAddress).toBe(starAddress);

    const wake = vi.fn();
    const view = happeningsView({ take, wake });
    const req = {
      address: starAddress,
      time: clockNow,
      camera: { width: 640, height: 480 },
      debug: { system: 'world-events/calendar' },
    };
    view.begin(req);
    await vi.waitFor(() => { expect(view.late).toEqual([]); });
    expect(view.faults).toEqual([]);
    const about = view.about(starAddress) as { kinds: string[]; activeCount: number } | undefined;
    expect(about).toBeDefined();
    expect(about!.kinds).toContain('flare');
    expect(about!.activeCount).toBeGreaterThan(0);

    const drawnText: string[] = [];
    const marks: number[] = [];
    const fakeOut = {
      textWidth: (text: string) => text.length * 8,
      text: (_f: number, _at: readonly [number, number, number], text: string) => { drawnText.push(text); },
      triangle: () => {},
      space: () => 0,
      mark: (_f: number, _x: number, _y: number, _z: number, colour: number) => { marks.push(colour); },
    };
    view.drawView(fakeOut, 'calendar', req);
    expect(drawnText.some(line => line.includes('Happenings:'))).toBe(true);
    expect(drawnText.some(line => line.includes('[flare]'))).toBe(true);

    const levels = view.levels({
      request: req,
      bodies: { frame: { id: 'sys' } as never, spheres: [{ id: 'A', position: [0, 0, 0], radiusM: 6.957e8 }] },
    });
    const markLevel = levels['world-events/marks'];
    expect(markLevel).toBeDefined();
    for (const cell of markLevel!.here()) {
      markLevel!.flat(cell, {}, fakeOut);
    }
    expect(marks.length).toBeGreaterThan(0);
  });

  it('answers fields, why, watch, and doctor checks', async () => {
    const take = sharedTake;

    const why = await happeningsVerb({
      args: ['why'],
      flags: { address: seaAddress },
      seed: seaPlace.seed,
      how: NONE,
      moment: 0n,
      address: seaAddress,
      take,
    });
    expect(why.ok).toBe(true);
    if (why.ok) {
      const payload = why.value as { laws: readonly { kind: string; source: string }[] };
      expect(payload.laws.some(l => l.kind === 'storm' && l.source.includes('weather face'))).toBe(true);
      expect(payload.laws.some(l => l.kind === 'flare' && l.source.includes('magnetism face'))).toBe(true);
    }

    const watch = await happeningsVerb({
      args: ['watch', 'flare'],
      flags: { address: starAddress },
      seed: seaPlace.seed,
      how: NONE,
      moment: 0n,
      address: starAddress,
      take,
    });
    expect(watch.ok).toBe(true);

    for (const field of happeningFields) {
      const sampler = await field.from({ address: seaAddress, moment: 0n }, take);
      expect(sampler.ok).toBe(true);
      if (sampler.ok) {
        const value = sampler.value();
        expect(value === null || typeof value === 'number').toBe(true);
      }
    }

    expect((await worldEventsPlug.doctor?.({ seed: seaPlace.seed, address: null, moment: 0n, how: NONE }))?.state).toBe('late');
    expect((await worldEventsPlug.doctor?.({ seed: seaPlace.seed, address: seaAddress, moment: 0n, how: NONE }))?.state).toBe('healthy');
  });
});
