import { describe, expect, it } from 'vitest';
import { regular, scattered, type EventStream } from '../../../../../src/makers/shared/sound/events';
import { SECOND } from '../../../../../src/universe/time/clock';

const meanRatio = (stream: EventStream) => { const all = stream.eventsIn(0n, 400n * SECOND); return all.reduce((sum, e) => sum + e.energyOverMean, 0) / all.length; };

describe('the energy of an event', () => {
  it('is a ratio to the mean of its kind, not joules', () => {
    expect(Math.abs(meanRatio(regular('step', { periodS: 0.1, phase: 0, jitterShare: 0 }, 7, 48000)) - 1)).toBeLessThan(0.01);
    expect(Math.abs(meanRatio(scattered('strike', 12, 7, 48000)) - 1)).toBeLessThan(0.02);
  });
});
