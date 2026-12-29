import { expect, it } from 'vitest';
import { positionAt } from '../../../../src/core/physics/frames/coordinates';
import { OpenGalaxies } from '../../../../src/session/galaxy/galaxies';
import { observerPlace } from '../../../../src/session/web/visit-clock';
import { openAddress } from '../../../../src/session/workers/address';
import { HOME } from '../../../../src/universe/address/home';
import { keyOf } from '../../../../src/universe/catalogue';
import { steps } from '../../../../src/universe/time/clock';
import { valueOf } from '../../names/value';

it('uses the eye for galaxy light delay and keeps the stopped eye across a clock change', async () => {
  const destination = { seed: 1, at: keyOf(HOME) };
  const { root, sky, now, opened } = valueOf(await openAddress(destination));
  const today = valueOf(sky.recordNow(HOME, now.eta));
  const eye = observerPlace(positionAt(root, today.place.offset, [today.place.cell[0] + 40, today.place.cell[1], today.place.cell[2]]), root);
  const delayed = valueOf(sky.recordNow(HOME, now.eta, false, eye));
  expect(delayed.eta).toBeLessThan(today.eta);

  const view = new OpenGalaxies(sky, root);
  expect(valueOf(view.prepare(opened.address)).epoch).toBe(today.eta);
  view.useEpoch(now, eye);
  expect(valueOf(view.prepare(opened.address)).epoch).toBe(delayed.eta);
  view.useEpoch(now, today.place);
  expect(valueOf(view.prepare(opened.address)).epoch).toBe(today.eta);

  expect(await openAddress({ ...destination, mode: 'light-stopped' })).toMatchObject({ ok: false, error: { kind: 'stopped-eye' } });
  const stopped = { ...destination, mode: 'light-stopped' as const, stoppedAt: { place: eye, moment: 0n } };
  const first = valueOf(await openAddress(stopped));
  const later = valueOf(await openAddress({ ...stopped, time: steps(1e17) }));
  expect(first.emissionEtaMpc).toBe(delayed.eta);
  expect(later.emissionEtaMpc).toBe(first.emissionEtaMpc);
  expect(later.opened.frames).toEqual(first.opened.frames);
}, 60000);
