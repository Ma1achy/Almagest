let state = 5; const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const square = (n: number, wide: number, fp: number) => Array.from({ length: n }, () => [random() * wide, random() * wide, 0, fp]).flat();

export const soils = [.2, .1, .3, .25, .1, .05, 0, 0];
const colours = [[soils, 0, .001], [soils, .15, .02], [soils, 0, .1], [soils, .15, .5], [[0, 0, 0, 1, 0, 0, 0, 0], 0, .002], [[1, 0, 0, 0, 0, 0, 0, 0], .1, .002]] satisfies [number[], number, number][];
export const points = colours.map(([mix, pebbles, fp]) => [mix, pebbles, fp, square(700, 90, fp)] as const);
export const near = square(250, 20, .002), far = square(250, 20, 60);
export const stones = square(900, 30, .002);
export const sandPoints = square(700, 90, .002), barePoints = square(20, 9, .002), grassPoints = square(60, 90, 60);
export const leaves = square(1200, 2000, .001);
export const living = [.001, .005, .02, .1, .4, 1, 3, 10, 60].map(fp => [fp, square(1800, 2000, fp)] as const);
