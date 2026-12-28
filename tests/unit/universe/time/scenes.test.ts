import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { mpcOf, openCatalogue } from '../../../../src/universe/catalogue';
import type { Address, Place } from '../../../../src/universe/interface';
import scenes from '../../../../src/universe/scenes.json';
import { valueOf } from '../../names/value';

it('keeps each saved view at the clock and place of its original target', () => {
  const sky = openCatalogue(), law = defaultCosmology();
  for (const view of scenes) {
    expect(view.clock.etaNow, view.name).toBe(law.etaNowMpc);
    const eye = mpcOf(view.camera.place as Place), origin = mpcOf(view.clock.origin as Place);
    const distanceMpc = Math.hypot(...eye.map((x, i) => x - origin[i]!));
    if (!view.at) {
      expect(distanceMpc, view.name).toBeCloseTo(law.comovingMpc(view.numbers.z!), 8);
    } else if ('keys' in view) {
      const home = valueOf(sky.recordNow(view.at as Address, law.etaNowMpc));
      expect(view.clock.origin).toEqual(home.place);
    } else {
      const etaMpc = law.etaNowMpc - view.clock.s * distanceMpc;
      const record = valueOf(sky.recordNow(view.at as Address, etaMpc));
      expect(view.homePlace, view.name).toEqual(record.place);
    }
  }
}, 60000);
