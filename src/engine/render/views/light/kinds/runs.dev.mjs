export const KINDS = ['sky', 'ground', 'water, or a thing by it', 'thing', 'thin edge or mist', 'ground in the sun'];
export const SKY = 0, GROUND = 1, WATER = 2, THING = 3, THIN = 4, SUNLIT = 5;
export const kindNumbers = Object.entries({ SKY, GROUND, WATER, THING, THIN, SUNLIT }).map(([name, number]) => `const ${name} = ${number}u;\n`).join('');

export function runsOf(kinds) {
  const runs = [];
  for (let n = 0, from = 0; n <= kinds.length; n++) if (n && (n === kinds.length || kinds[n] !== kinds[from])) { runs.push(kinds[from], n - from); from = n; }
  return runs;
}
export function kindsOf(runs, pixels) {
  const kinds = new Uint8Array(pixels);
  let at = 0;
  for (let k = 0; k < runs.length; k += 2) { kinds.fill(runs[k], at, at + runs[k + 1]); at += runs[k + 1]; }
  return at === pixels ? kinds : undefined;
}
