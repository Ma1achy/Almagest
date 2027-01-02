import { describe, expect, it } from 'vitest';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { Follow } from '../../../../../src/engine/render/camera/meter/follow';
import { fresh, H, histogram, step, W } from './meter/planet';
import { newTone, screenOf } from './world-film';
import { nightOver, seenAt, STONES, stonesIn, worldCases } from './world-cases';
// source: e0d9805e3, its look_output and its meter run over the same light
import before from '../../../../fixtures/looks/world-tones.json';

const cases = worldCases(1, 0, true), tone = newTone();
// source: OURS, the level of a world has a law of its own now, meter/careful.test.ts: the old film is compared at the level the old meter gave
cases.forEach(({ state }, i) => { state[148] = before[i]!.level[4]!; state[154] = 1; });
const shown = cases.map(({ look, state, pixels }) => screenOf(tone, 'look_encoded', look, state, pixels));

const nightOn = (ground: number) => {
  const { look, state, pixels } = nightOver(ground);
  return { state, screen: screenOf(tone, 'look_encoded', look, state, stonesIn(pixels[0]!.light)) };
};

describe('the film of worlds', () => {
  it('reads the light round a world as the old meter did: white, stretch and share', () => {
    cases.forEach(({ name, state }, i) => {
      expect(before[i]!.name).toBe(name);
      [5, 6, 7, 146].forEach((word, k) => { expect(Math.abs(state[word]! - before[i]!.level[k]!), name + word).toBeLessThanOrEqual(1e-5 * Math.abs(before[i]!.level[k]!)); });
    });
  });

  it('gives the strongest colour of every card the light the old shader gave it, in sunlight, at dusk, at night and with half a world in the view', () => {
    cases.forEach(({ name }, i) => { shown[i]!.forEach((row, k) => {
      const old = before[i]!.screen[k]!, top = Math.max(...old);
      row.forEach((x, c) => { if (old[c] === top && (name !== 'half a world' || top < .5)) expect(Math.abs(x - old[c]!), `${name} ${k}`).toBeLessThan(1e-4); });
    }); });
  });

  // source: MEASURED on photographs with the sun 5.3, 4 and 9.4 degrees up, the sky beside it at .75 to .97 of white stays gold; three curves side by side turned a light of hue 74 to 97 and took two thirds of its colour
  it('leaves the gold round a low sun its colour, and lets what is far over white burn to white', () => {
    const { look, state, pixels } = cases[0]!, white = pixels[0]!.light, linear = (x: number) => ((x + .055) / 1.055) ** 2.4;
    // source: light of linear sRGB 1, .62, .47, the white of the scene and the ochre of world-cases.ts STONES together
    const gold = (over: number) => screenOf(tone, 'look_encoded', look, state, [{ light: white.map((v, c) => v * (.45 + .91 * STONES.ochre[c]!) * over), at: [240, 135] }])[0]!.map(linear) as [number, number, number];
    for (const over of [.5, .8, 1.2, 1.7]) {
      const [r, g, b] = gold(over);
      expect(Math.abs(g / r - .62), `green at ${over}`).toBeLessThan(.08);
      expect(Math.abs(b / r - .47), `blue at ${over}`).toBeLessThan(.12);
    }
    const [r, , b] = gold(300);
    expect(b / r).toBeGreaterThan(.93);
  });

  it('keeps a weak colour weak in the dark', () => {
    const { look, state, pixels } = cases[0]!, white = pixels[0]!.light, linear = (x: number) => x > .04045 ? ((x + .055) / 1.055) ** 2.4 : x / 12.92;
    // source: the same light of linear sRGB 1, .62, .47 as round the low sun
    for (const over of [.01, .03, .08, .15, .3]) {
      const [r, g, b] = screenOf(tone, 'look_encoded', look, state, [{ light: white.map((v, c) => v * (.45 + .91 * STONES.ochre[c]!) * over), at: [240, 135] }])[0]!.map(linear) as [number, number, number];
      expect(Math.abs(g / r - .62), `green at ${over}`).toBeLessThan(.03);
      expect(Math.abs(b / r - .47), `blue at ${over}`).toBeLessThan(.03);
    }
  });

  it('keeps a white card white, and ochre ochre', () => {
    const { look, state, pixels } = cases[0]!, linear = (x: number) => ((x + .055) / 1.055) ** 2.4;
    const white = shown[0]![0]!, [r, g, b] = screenOf(tone, 'look_encoded', look, state, stonesIn(pixels[0]!.light))[1]!.map(linear) as [number, number, number];
    expect(Math.max(...white) - Math.min(...white)).toBeLessThan(.004);
    // source: the stone itself has .305 of its red in green and .026 in blue
    expect(Math.abs(g / r - .305)).toBeLessThan(.04);
    expect(b / r).toBeLessThan(.08);
  });

  it('goes from the look of a galaxy to the film of a world without a step', () => {
    const { state, pixels } = cases[0]!, look = lookNumbers('signature', 270, seenAt(1)), runs = Array.from({ length: 51 }, (_, k) => { const at = state.slice(); at[146] = k / 50; return screenOf(tone, 'look_encoded', look, at, pixels).flat(); });
    const whole = Math.max(...runs[0]!.map((x, c) => Math.abs(x - runs[50]![c]!)));
    for (let k = 1; k < runs.length; k++) runs[k]!.forEach((x, c) => { expect(Math.abs(x - runs[k - 1]![c]!)).toBeLessThan(whole / 50 + 1e-4); });
  });
});

describe('standing on a world at night', () => {
  it('keeps the film of the world whole, and dark', () => {
    const { state, screen } = nightOn(1);
    expect(state[146]).toBe(1);
    const linear = (x: number) => ((x + .055) / 1.055) ** 2.4, [white, ochre, cream] = screen as [number[], number[], number[]];
    expect(Math.max(...white) - Math.min(...white)).toBeLessThan(.02);
    expect(white[0]!).toBeLessThan(.7);
    // source: the stone itself has .295 of its red in green
    expect(linear(ochre[1]!) / linear(ochre[0]!)).toBeGreaterThan(.28);
    expect(cream[1]! / cream[0]!).toBeGreaterThan(.93);
  });
  it('gives way to the look of the sky from space', () => { expect(nightOn(0).state[146]).toBeLessThan(.01); });
});

describe('following the light', () => {
  const frame = 1 / 60;
  // source: the meter as the page runs it, from the ground by day to the night sky and back
  const fly = (scene: readonly { readonly white: number; readonly seconds: number }[]) => {
    const follow = new Follow(), state = fresh(), seen = seenAt(1, undefined, 1), rows: { atS: number; white: number }[] = [];
    let atS = 5;
    for (const { white, seconds } of scene) {
      const counts = histogram([[.1, white * .02], [.2, white * .1], [.3, white * .2], [.25, white * .3], [.05, white * .7], [.1, white * 1e-3]], meterNumbers(lookedAt(undefined, 'signature').obs, W, H, { seen }));
      const endS = atS + seconds;
      do {
        follow.at(atS += frame, 'eye');
        const share = follow.share(String(white));
        step(meterNumbers(lookedAt(undefined, 'signature').obs, W, H, { seen, share }), counts, state);
        rows.push({ atS, white: state[148]! });
        follow.told(follow.run, state);
        follow.runsAgain();
      } while (follow.following && atS < endS);
    }
    return { rows, state, follow };
  };
  const day = seenAt(1).meter[0];

  it('takes the first light at once, then passes from day to dusk step by step, and ends where the meter aims', () => {
    const { rows, state, follow } = fly([{ white: day, seconds: 1 }, { white: day / 4096, seconds: 30 }]), first = rows[0]!.white;
    expect(rows.filter(({ white }) => white === first).length).toBeGreaterThan(0);
    const way = rows.map(({ white }) => Math.log2(white)), steps = way.slice(1).map((stops, k) => Math.abs(stops - way[k]!));
    expect(Math.max(...steps)).toBeLessThan(.25);
    expect(rows.at(-1)!.atS - rows[0]!.atS).toBeGreaterThan(1);
    expect(follow.following).toBe(false);
    expect(Math.abs(state[148]! / state[149]! - 1)).toBeLessThan(.005);
  }, 120_000);

  it('goes on where it was after a sleep, does not call a flight late, and begins again when the light refines', () => {
    const follow = new Follow(), there = new Float32Array(156);
    follow.at(0, 'a');
    expect(follow.share('one')).toBe(1);
    follow.told(follow.run, there);
    expect(follow.following).toBe(false);
    follow.at(60, 'b');
    expect(follow.share('two')).toBeCloseTo(1 - Math.exp(-.25 / .45), 9);
    expect([follow.following, follow.lags]).toEqual([true, false]);
    follow.told(follow.run - 1, there);
    expect(follow.following).toBe(true);
    follow.told(follow.run, there);
    expect(follow.following).toBe(false);
    follow.share('two');
    expect(follow.following).toBe(true);
  });

  it('follows the whole time a processor takes for a frame', () => {
    const follow = new Follow(Infinity);
    follow.at(0, 'a');
    follow.share('one');
    follow.at(5, 'a');
    expect(follow.share('two')).toBeGreaterThan(.9999);
  });

  it('lets the picture before go in about half a second, without a jump', () => {
    const follow = new Follow(), left: number[] = [];
    follow.at(0, 'eye');
    follow.share('one');
    follow.changePicture();
    for (let k = 1; left.at(-1) !== 0; k++) { left.push(follow.pictureBefore); follow.at(k * frame, 'eye'); follow.share('one'); }
    expect(left[0]).toBe(1);
    expect(left.length * frame).toBeGreaterThan(.5);
    expect(left.length * frame).toBeLessThan(.7);
    left.slice(1).forEach((x, k) => { expect(left[k]! - x).toBeLessThan(.05); });
  });
});
