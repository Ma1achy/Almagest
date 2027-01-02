import { afterEach, describe, expect, it } from 'vitest';
import { makeGalaxyPopulation } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { SCENARIO_BY_ID, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { NEAR_ROWS } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { NearGroups } from '../../../../../../src/engine/render/points/stellar/groups.gpu';
import { keep, nearInput, NearStars, pictureLimit, wholeSky } from '../../../../../../src/makers/cosmos/galaxy/subsystems/near/stars';
import { STELLAR_POINT_FLOATS as STRIDE, Word, type ProceduralGalaxyParams } from '../../../../../../src/makers/cosmos/galaxy/types';

afterEach(() => new Promise<void>(done => { setTimeout(done); }));
const EYE = [.595, 0, .0216], WIDE = 756, HIGH = 472, FOCAL = .5 * HIGH / Math.tan(20 * Math.PI / 180);
const VIEW = { eye: EYE, ahead: [-1, 0, 0], half: Math.atan(.5 * Math.hypot(WIDE, HIGH) / FOCAL), limit: pictureLimit((206264.8 / FOCAL) ** 2, 1e-30) };
const made = (p: ProceduralGalaxyParams) => { const g = makeGalaxyPopulation(p); return { ctx: g.structureCtx }; };
function framed({ ctx }: ReturnType<typeof made>) {
  const near = new NearStars(nearInput(ctx, true)!), { records: r, count: n } = near.list(VIEW), out = { above: 0, below: 0, older: near.older };
  for (let o = 0; o < n * STRIDE; o += STRIDE) {
    const [x, y, z] = EYE.map((e, i) => r[o + i]! - e) as [number, number, number];
    if (x < 0 && Math.abs(y / x) * FOCAL <= WIDE / 2 && Math.abs(z / x) * FOCAL <= HIGH / 2) out[z > 0 ? 'above' : 'below']++;
  }
  return out;
}

describe('single stars near the eye in the accepted look', () => {
  it('leave the sky of the flight through the Milky Way calm where the groups are placed', () => {
    const g = made({ ...SCENARIO_BY_ID.get('milky_way')!.params, starGroups: 'placed', regionMaker: 'showcase' }), n = framed(g);
    console.log('Milky Way, groups placed', n);
    expect(n.older).toBe(0);
    expect(n.above + n.below).toBeGreaterThan(50);
    expect(n.above + n.below).toBeLessThanOrEqual(400);
    expect(n.above).toBeLessThanOrEqual(30);
    let points = 0, taken = 0, all = 0, left = 0;
    for (let e = 0; e < 8; e++) {
      const a = e * Math.PI / 4,
        eye = [1.1 * Math.cos(a), 1.1 * Math.sin(a), .01],
        input = nearInput(g.ctx, true)!,
        near = new NearStars({ ...input, real: false }),
        list = near.list(wholeSky(eye, VIEW.limit)),
        k = keep(list.deep);
      left += near.left;
      for (let o = 0; o < list.count * STRIDE; o += STRIDE) points += Math.log1p(Math.exp(list.records[o + Word.log_amp]!));
      for (const c of near.near) {
        const x = Math.sqrt(Math.hypot(c.x - eye[0]!, c.y - eye[1]!, c.z - eye[2]!) / input.reach) * (NEAR_ROWS - 1), i = Math.floor(x), p = c.logAge < 7 ? 1 : 2;
        if (x >= NEAR_ROWS - 1) continue;
        all += c.light; taken += c.light * (1 - (k[4 * i + p]! + (x - i) * (k[4 * i + 4 + p]! - k[4 * i + p]!)));
      }
    }
    console.log(`light of the groups in reach ${all.toPrecision(3)}, taken from the glow ${taken.toPrecision(3)}, in points ${points.toPrecision(3)}, left out ${left.toPrecision(3)}, 1e6 Lsun`);
    expect(Math.abs((points + left) / taken - 1)).toBeLessThan(.15);
    const input = nearInput(g.ctx, true)!, wide = pictureLimit((206264.8 / 324) ** 2, 1e-30), glow = (eye: number[], limit: number, box: number[], turn = 0) => {
      const cos = Math.cos(turn), sin = Math.sin(turn), k = keep(limit); let all = 0, kept = 0;
      for (let i = 0; i < input.rows.length / 5; i++) {
        const X = input.rows[5 * i]!, Y = input.rows[5 * i + 1]!, x = X * cos + Y * sin - eye[0]!, y = Y * cos - X * sin - eye[1]!, z = input.stars[2 * i + 1]! - eye[2]!, d2 = x * x + y * y + z * z;
        if (x > 0 || y / -x < box[0]! || y / -x > box[1]! || z / -x < box[2]! || z / -x > box[3]!) continue;
        const l = (input.rows[5 * i + 3]! * input.light[0] + input.rows[5 * i + 4]! * input.light[1]) / d2,
          q = Math.min(NEAR_ROWS - 1.001, Math.sqrt(Math.sqrt(d2) / input.reach) * (NEAR_ROWS - 1)),
          j = Math.floor(q),
          c = input.stars[2 * i]! < 7 ? 1 : 2;
        if (d2 > input.reach ** 2) continue;
        all += l; kept += l * (k[4 * j + c]! + (q - j) * (k[4 * j + 4 + c]! - k[4 * j + c]!));
      }
      return kept / Math.max(all, 1e-30);
    };
    const home = [1.7346153846153847, 0, .0044], list = new NearStars(input).list({ ...VIEW, eye: home, limit: wide });
    expect(list.deep).toBe(wide); expect(list.limit).toBeCloseTo(wide - 3, 6);
    for (const [name, eye, limit, box] of [
      ['the Sun, whole frame', home, wide, [-1.17, 1.17, -.73, .73]],
      ['the Sun, above the plane', home, wide, [-1.17, 1.17, .1, .73]],
      ['flight, whole frame', EYE, VIEW.limit, [-.58, .58, -.36, .36]]
    ] as [string, number[], number, number[]][])
      console.log(`${name}: share of the near groups' light that is glow`, glow(eye, limit, box).toFixed(3), 'and by the short list', glow(eye, limit - 3, box).toFixed(3));
    // source: measured for this Milky Way under nine seeds, 8 to 16 of the 48 places lie over .65, 12.7 +- 2.6, so at most 20; one place alone tells where its nearest groups stand;
    // before 1cae19c1d 5.3 lay over it, when all groups shone alike; its nests differ in wealth, as real ones do, and the light comes more often from a bright one farther off
    const frame = [-1.17, 1.17, -.73, .73], round = Array.from({ length: 48 }, (_, i) => i * Math.PI / 24),
      ratios = round.map(turn => glow(home, wide, frame, turn) / glow(home, wide - 3, frame, turn)).sort((a, b) => a - b);
    console.log('glow of the long list over the short one, 48 places round the Sun\'s circle', ratios.map(r => r.toFixed(2)).join(' '));
    expect((ratios[23]! + ratios[24]!) / 2).toBeLessThan(.65);
    expect(ratios.filter(r => r >= .65).length).toBeLessThanOrEqual(20);
    const flight = new NearStars(input); flight.list(VIEW);
    console.log('light left out in the flight', flight.left.toPrecision(3), '1e6 Lsun of', flight.near.reduce((t, q) => t + q.light, 0).toPrecision(3), 'in reach');
    expect(flight.left).toBeGreaterThan(0);
    const groups = new NearGroups(g.ctx, true);
    groups.update(VIEW, true);
    const atSun = new NearGroups(g.ctx, true); atSun.update({ ...VIEW, eye: home, limit: wide }, true);
    expect(atSun.inverseReach).toBeCloseTo(1 / input.reach, 9);
    const rows = groups.drawn([new Float32Array(1), new Float32Array(1)], [1, 1, 1], 'any');
    expect(rows.map(r => [r.length, r.every(v => v === 0)])).toEqual([[8 * NEAR_ROWS, true], [8 * NEAR_ROWS, true]]);
  });

  it('leave it calm in the barred spiral, and are all there by the later laws', () => {
    const p = SCENARIO_BY_ID.get('barred')!.params, now = framed(made(p)), later = framed(made(withGenerator(p, 'measured')));
    console.log('barred spiral, accepted', now, 'later laws', later);
    expect(now.older).toBe(0);
    expect(now.above + now.below).toBeLessThanOrEqual(400);
    expect(later.older).toBeGreaterThan(1000);
  });
});
