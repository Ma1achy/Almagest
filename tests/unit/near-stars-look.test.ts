import { afterEach, describe, expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { SCENARIO_BY_ID, withGenerator } from '../../src/photometric/presets';
import { NEAR_ROWS } from '../../src/photometric/stellar-volume';
import { keep, NearGroups, nearInput, NearStars, pictureLimit, wholeSky } from '../../src/photometric/subsystems/near-groups';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, Word, type ProceduralGalaxyParams } from '../../src/photometric/types';

afterEach(() => new Promise<void>(done => { setTimeout(done); }));
/** The flight through the disc: 756 x 472 pixels, 40 degrees high, towards the middle. */
const EYE = [.595, 0, .0216], WIDE = 756, HIGH = 472, FOCAL = .5 * HIGH / Math.tan(20 * Math.PI / 180);
const VIEW = { eye: EYE, ahead: [-1, 0, 0], half: Math.atan(.5 * Math.hypot(WIDE, HIGH) / FOCAL), limit: pictureLimit((206264.8 / FOCAL) ** 2, 1e-30) };
const made = (p: ProceduralGalaxyParams) => { const g = generateProceduralSplats(p); return { ctx: g.structureCtx, splats: g.splats, count: g.count }; };
/** Listed stars in that frame: over the eye's height and under it. */
function framed({ ctx, splats, count }: ReturnType<typeof made>, share?: number) {
  const input = nearInput(ctx, splats, count)!, near = new NearStars({ ...input, share: share ?? input.share }), { records: r, count: n } = near.list(VIEW), out = { above: 0, below: 0, older: near.older, bright: 0 };
  for (let o = 0; o < n * STRIDE; o += STRIDE) {
    const [x, y, z] = EYE.map((e, i) => r[o + i]! - e) as [number, number, number];
    if (x < 0 && Math.abs(y / x) * FOCAL <= WIDE / 2 && Math.abs(z / x) * FOCAL <= HIGH / 2) {
      out[z > 0 ? 'above' : 'below']++;
      // Over magnitude 4 in r, through the mean dust of the plane.
      const kpc = Math.hypot(x, y, z) * input.kpcPerUnit; if (4.65 - 2.5 * Math.log10(Math.log1p(Math.exp(r[o + Word.log_amp]!)) * 1e6) + 5 * Math.log10(kpc * 100) + 1.2 * kpc < 4) out.bright++;
    }
  }
  return out;
}

describe('single stars near the eye in the accepted look', () => {
  it('leave the sky of the flight through the Milky Way calm where the groups are placed', () => {
    const g = made({ ...SCENARIO_BY_ID.get('milky_way')!.params, starGroups: 'placed', regionMaker: 'showcase' }), n = framed(g);
    console.log('Milky Way, groups placed', n);
    expect(n.older).toBe(0);
    expect(n.above + n.below).toBeGreaterThan(50);
    expect(n.above + n.below).toBeLessThanOrEqual(400);   // beside the catalogue's 500: about 900
    expect(n.above).toBeLessThanOrEqual(30);
    // Any of the members, not the brightest: a tenth of the bright ones too.
    const whole = framed(g, 1); console.log('all members', whole);
    expect(n.bright).toBeLessThan(25); expect(Math.abs(n.bright / whole.bright - .1)).toBeLessThan(.06);
    expect(Math.abs((n.above + n.below) / (whole.above + whole.below) - .1)).toBeLessThan(.02);
    // The glow gives up what the points bring and what is left out, and nothing of the older stars.
    let points = 0, taken = 0, all = 0, left = 0;
    for (let e = 0; e < 8; e++) {
      const a = e * Math.PI / 4, eye = [1.1 * Math.cos(a), 1.1 * Math.sin(a), .01], input = nearInput(g.ctx, g.splats, g.count)!, near = new NearStars({ ...input, real: false }), list = near.list(wholeSky(eye, VIEW.limit)), k = keep(list.limit); left += near.left;
      for (let o = 0; o < list.count * STRIDE; o += STRIDE) points += Math.log1p(Math.exp(list.records[o + Word.log_amp]!));
      for (const c of near.near) {
        const x = Math.sqrt(Math.hypot(c.x - eye[0]!, c.y - eye[1]!, c.z - eye[2]!) / input.reach) * (NEAR_ROWS - 1), i = Math.floor(x), p = c.logAge < 7 ? 1 : 2;
        if (x >= NEAR_ROWS - 1) continue;
        all += c.light; taken += c.light * (1 - (k[4 * i + p]! + (x - i) * (k[4 * i + 4 + p]! - k[4 * i + p]!)));
      }
    }
    console.log(`light of the groups in reach ${all.toPrecision(3)}, taken from the glow ${taken.toPrecision(3)}, in points ${points.toPrecision(3)}, left out ${left.toPrecision(3)}, 1e6 Lsun`);
    expect(Math.abs((points + left) / taken - 1)).toBeLessThan(.15);
    // Near the eye a group is stars and no glow: seen from the Sun the soft light of the near groups is that of the whole list, not of the short one.
    const input = nearInput(g.ctx, g.splats, g.count)!, wide = pictureLimit((206264.8 / 324) ** 2, 1e-30), glow = (eye: number[], limit: number, box: number[]) => {
      // Light from every group in a part of the frame (tangents left, right, low, high), over distance squared, and what the glow keeps of it.
      const k = keep(limit); let all = 0, kept = 0;
      for (let i = 0; i < input.rows.length / 5; i++) {
        const [x, y, z] = [input.rows[5 * i]! - eye[0]!, input.rows[5 * i + 1]! - eye[1]!, input.stars[2 * i + 1]! - eye[2]!] as [number, number, number], d2 = x * x + y * y + z * z;
        if (x > 0 || y / -x < box[0]! || y / -x > box[1]! || z / -x < box[2]! || z / -x > box[3]!) continue;
        const l = (input.rows[5 * i + 3]! * input.light[0] + input.rows[5 * i + 4]! * input.light[1]) / d2, q = Math.min(NEAR_ROWS - 1.001, Math.sqrt(Math.sqrt(d2) / input.reach) * (NEAR_ROWS - 1)), j = Math.floor(q), c = input.stars[2 * i]! < 7 ? 1 : 2;
        if (d2 > input.reach ** 2) continue;
        all += l; kept += l * (k[4 * j + c]! + (q - j) * (k[4 * j + 4 + c]! - k[4 * j + c]!));
      }
      return kept / Math.max(all, 1e-30);
    };
    const home = [1.7346153846153847, 0, .0044], list = new NearStars(input).list({ ...VIEW, eye: home, limit: wide });
    expect(list.limit).toBe(wide);
    for (const [name, eye, limit, box] of [['the Sun, whole frame', home, wide, [-1.17, 1.17, -.73, .73]], ['the Sun, above the plane', home, wide, [-1.17, 1.17, .1, .73]], ['flight, whole frame', EYE, VIEW.limit, [-.58, .58, -.36, .36]]] as [string, number[], number, number[]][])
      console.log(`${name}: share of the near groups' light that is glow`, glow(eye, limit, box).toFixed(3), 'and by the short list', glow(eye, limit - 3, box).toFixed(3));
    expect(glow(home, wide, [-1.17, 1.17, -.73, .73])).toBeLessThan(.65 * glow(home, wide - 3, [-1.17, 1.17, -.73, .73]));
    const flight = new NearStars(input); flight.list(VIEW);
    console.log('light left out in the flight', flight.left.toPrecision(3), '1e6 Lsun of', flight.near.reduce((t, q) => t + q.light, 0).toPrecision(3), 'in reach');
    expect(flight.left).toBeGreaterThan(0);
    const groups = new NearGroups(g.ctx, g.splats, g.count);
    groups.update(VIEW, true);
    // From the Sun this list is empty, and the glow is held back all the same.
    const atSun = new NearGroups(g.ctx, g.splats, g.count); atSun.update({ ...VIEW, eye: home, limit: wide }, true);
    expect(atSun.inverseReach).toBeCloseTo(1 / input.reach, 9);
    const rows = groups.drawn([new Float32Array(1), new Float32Array(1)], [1, 1, 1], 'any');
    expect(rows.map(r => [r.length, r.every(v => v === 0)])).toEqual([[8 * NEAR_ROWS, true], [8 * NEAR_ROWS, true]]);
  }, 120000);

  it('leave it calm in the barred spiral, and are all there by the later laws', () => {
    const p = SCENARIO_BY_ID.get('barred')!.params, now = framed(made(p)), later = framed(made(withGenerator(p, 'measured')));
    console.log('barred spiral, accepted', now, 'later laws', later);
    expect(now.older).toBe(0);
    expect(now.above + now.below).toBeLessThanOrEqual(400);
    expect(later.older).toBeGreaterThan(1000);
  }, 120000);
});
