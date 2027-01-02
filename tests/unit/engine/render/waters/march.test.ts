import { expect, it } from 'vitest';
import { seaCore } from '../../../../../src/makers/land/sea/core';
import { able } from '../../../helpers/native';
import { offBy } from './picture-off';
import { openShore, type ShoreView } from './shore-view';

// source: OURS, what makes the march slow and sure: steps of 6 mm, or eight ten-thousandths of the way, the swell asked at each of them, and as many looks as that takes
const SURE: readonly (readonly [string, string])[] = [
  ['clearM = max(mix(0.3, 1.0, smoothstep(12.0, 90.0, flatM + atM)) * leastM, ', 'clearM = max(0.006, 0.0008 * (flatM + atM)); let unasked = max(leastM, '],
  ['max(atM, openM + evenM)', 'max(atM, openM + 0.01)'], ['12.0 * sqrt(shoreFootM * shoreHighM)', '0.006'],
  ['const SURF_STEPS = 16u;', 'const SURF_STEPS = 128u;'], ['const SURF_STRIDE = 4.0;', 'const SURF_STRIDE = 1.0;'], ['SURF_WAVES / max(perM, 1e-6)', '1e-9'],
  ['const SURF_MEETS = 4u;', 'const SURF_MEETS = 10u;'], ['const SURF_LEANS = 0.6;', 'const SURF_LEANS = 0.0;'], ['const SURF_LATE = 20.0;', 'const SURF_LATE = 0.0;'],
  ['const SURF_LOOKS = 256u;', 'const SURF_LOOKS = 9000u;'], ['stretchLooks = find.stretch;', 'stretchLooks = 9999u;'],
];
// source: after find.wgsl at 63b74650f, rebuilt in the march of today by taking its mends out and not that commit itself: it took a front as the same all along its crest, heeded no water but the front, and gave a ray fewer looks the further it came
const BEFORE: readonly (readonly [string, string])[] = [
  ['const SURF_LEANS = 0.6;', 'const SURF_LEANS = 0.0;'], ['const SURF_LATE = 20.0;', 'const SURF_LATE = 0.0;'], ['if (overM > 0.0) {', 'if (false) {'],
  ['let off = select(1.0, -1.0, surf.under) * min(abs(shoreRayM - surf.heightM), select(1e9, abs(surf.awayM), surf.front > 0.0 && surf.awayM < 1e8));', 'let off = select(shoreRayM - surf.heightM, surf.awayM, surf.front > 0.0 && surf.awayM < 1e8);'],
  ['looks >= SURF_LOOKS) {', 'looks >= u32(mix(96.0, 32.0, smoothstep(12.0, 90.0, flatM + atM)))) {'], ['stretchLooks = find.stretch;', 'stretchLooks = 9999u;'],
];
const edited = (edits: readonly (readonly [string, string])[]) => (code: string) => edits.reduce((text, [from, to]) => {
  if (text.split(from).length !== 2) throw new Error('The march no longer says ' + from);
  return text.replace(from, to);
}, code);

// source: OURS, four of the 41 among 539 views drawn by lot in which a march that does not heed the crest lands metres elsewhere; since the waves pass from square to square at one time it does so in the first of these alone, and the others stay as views
const LONG_SEA = { heightM: 3.6, periodS: 14, focalPx: 1000, width: 6, height: 350 } as const;
const VIEWS: Record<string, ShoreView & { readonly hard?: boolean }> = {
  'a beach seen from the sand': { slope: 0.03, heightM: 1.1, periodS: 8, atS: 1000, eyeM: [-112, 0, 2.3], aimDeg: [12, 6], focalPx: 1000, width: 6, height: 420 },
  'a flat shore, along its crests': { ...LONG_SEA, hard: true, slope: 0.05, atS: 1288, eyeM: [-42.0, 0, 1.3], aimDeg: [100, 1] },
  'a shore of one in fourteen, half out to sea': { ...LONG_SEA, slope: 0.07, atS: 1057, eyeM: [-58.9, 0, 2.5], aimDeg: [130, 1] },
  'a steep shore, half out to sea': { ...LONG_SEA, slope: 0.1, atS: 1185, eyeM: [-84.7, 0, 2.5], aimDeg: [45, 1] },
  'a shore of one in fourteen, along its crests': { ...LONG_SEA, slope: 0.07, atS: 1146, eyeM: [-84.5, 0, 2.5], aimDeg: [58, 1] },
};

it.runIf(able).each(Object.entries(VIEWS))('meets the water where a march of tiny steps does, %s', async (name, asked) => {
  await seaCore.soon();
  const shore = await openShore(asked), sure = shore.find(edited(SURE)), quick = shore.find(code => code), then = shore.find(edited(BEFORE));
  const now = offBy(sure, quick, shore.rise, asked.width), before = offBy(sure, then, shore.rise, asked.width);
  console.log(name, 'as it is', JSON.stringify(now), 'before', JSON.stringify(before));
  expect(now.wet).toBeGreaterThan(0.4 * sure.length);
  expect(now.farOff / now.wet).toBeLessThan(0.01);
  if (asked.hard) expect(before.farOff / before.wet).toBeGreaterThan(0.01);
}, 600_000);
