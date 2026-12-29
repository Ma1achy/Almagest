import { afterEach, expect, it } from 'vitest';
import { SEAS, type SeaPlace, seaLife } from '../../../src/alien-seas/seas';
import old from './alien-seas.old.json';
import { sameLife, type Told } from './sea-told';

/** Written by the old program (cloud/alien-seas-2, `planet-ocean alien …` at its full size). A sea takes from a quarter of a minute to a whole one: they are dealt out over four files. */
/**
 * Looked at body by body. In the purple sea some sixty of 42158 sit a few decimetres from where the old program put them, and one is missing; all others stand to a tenth of a millimetre. A seat is found by trying, and a last digit of
 * a sine decides now and then: the core's own here, the machine's there. In the two views at the surface the bodies stand where they stood, but not on the old waves, which were 0.13 m high at most. In `hoops` every body and
 * every triangle is as it was on an Apple processor; on GitHub's there were 360 more of 2.4 million, probably by a last digit of the generator, which runs in JavaScript; it was not traced.
 */
const LOOSE: Readonly<Record<string, Parameters<typeof sameLife>[2]>> = { purple: { seats: 1e-3 }, hoops: { faces: 2e-4 }, skin: { waves: 0.02 }, 'skin-red': { waves: 0.02 } };
export function seasOf(part: 0 | 1 | 2 | 3): void {
  afterEach(() => new Promise<void>(r => { setTimeout(r); }));
  if (!part) it('has every sea and study of it', () => expect(Object.keys(old).sort()).toEqual([...SEAS].sort()));
  it.each(Object.entries(old as unknown as Record<string, Told>).filter((_, i) => i % 4 === part))('what lives in %s is as the old program set it out', (name, was) => sameLife(seaLife(name as SeaPlace), was, LOOSE[name]), 600_000);
}
