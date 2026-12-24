import { describe, expect, it } from 'vitest';
import { filmParameters } from '../../../src/photometric/film/parameters';
import { rig } from './rig';

describe('stars that drift', () => {
  it('are offered tracking on ground that turns, never in space', () => {
    const g = rig(720, 450), { m, engine } = g;
    m.attach(engine); engine.film.useFilm(engine.session, 'portra');
    const offered = () => engine.control('filmTracking')!.visibleWhen!();
    expect(offered()).toBe(false);
    engine.loadScene('two-suns'); engine.film.useFilm(engine.session, 'portra'); expect(offered()).toBe(false);
    engine.land(); g.run(20); expect(offered()).toBe(true);
  });
  it('stand still for a camera in space, metered as before', () => {
    const frame = { id: 'portra', seconds: 10, fNumber: 2, automatic: false, tracking: false, crop: 1, frame: 1, cdPerUnit: 1, skyCd: 0 } as unknown as Parameters<typeof filmParameters>[0];
    const shot = (more: object) => [...filmParameters({ ...frame, ...more }, 64, 48)];
    expect(shot({ still: true })).toEqual(shot({ tracking: true }));
    expect(shot({ still: true })).not.toEqual(shot({}));
  });
});
