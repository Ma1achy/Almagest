import { expect, it } from 'vitest';
import { evaluatePupilSample } from '../../src/photometric/camera-optics';
import { PHYSICAL_CAMERA_PRESETS as cameras, REGISTERED_BANDS } from '../../src/photometric/generated/config';

it('projects six one-sided WFI struts and resolves the wide F146 response', () => {
  const cam = cameras.roman_wfi;
  const axes = new Set<number>();
  for (const { angleDeg, offsetFrac = 0 } of cam.spiderVanes) {
    axes.add(angleDeg % 180);
    const t = angleDeg * Math.PI / 180;
    const amp = (s: number) => evaluatePupilSample(cam,
      1.2 * (s * Math.cos(t) - offsetFrac * Math.sin(t)),
      1.2 * (s * Math.sin(t) + offsetFrac * Math.cos(t)), .0001).amp;
    expect(amp(.7)).toBe(0);
    expect(amp(-.7)).toBe(1);
  }
  expect(axes.size).toBe(6);
  const bands = REGISTERED_BANDS.filter(b => b.instrument === cam.instrument);
  expect(bands).toHaveLength(8);
  for (const b of bands) expect(b.psfWavelengthsUm).toHaveLength(17);
  const wide = bands.find(b => b.id === 'roman.wfi.f146')!.psfWavelengthsUm!;
  expect(wide[16]! - wide[0]!).toBeGreaterThan(.8);
});
