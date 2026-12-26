/** How the old film saw a spectrum (cloud/early-universe film.py to_rgb): three overlapping bells, unmixed; a surface of 5800 K is white. */
const N = 400, WAVE = Float64Array.from({ length: N }, (_, i) => .38 + .37 * i / (N - 1));
const bell = (l: number, c: number, a: number, b: number) => Math.exp(-.5 * ((l - c) / (l < c ? a : b)) ** 2);
const BELLS = [WAVE.map(l => bell(l, .605, .033, .034) + .04 * bell(l, .445, .02, .025)), WAVE.map(l => bell(l, .55, .038, .038)), WAVE.map(l => bell(l, .452, .02, .026))];
const white = (l: number) => 1 / l ** 5 / Math.expm1(14387.8 / (l * 5800)), WHITE = BELLS.map(b => b.reduce((s, w, i) => s + w * white(WAVE[i]!) / white(.55), 0));
const UNMIX = [[1.75, -.70, -.05], [-.22, 1.32, -.10], [.02, -.17, 1.15]];
/** Linear light of a spectrum per frequency, `shift` its redshift; units of the input at .55 um. */
export function filmRgb(light: (um: number) => number, shift = 0): [number, number, number] {
  const f = WAVE.map(l => light(l / (1 + shift)) * (.55 / l) ** 2), c = BELLS.map((b, k) => b.reduce((s, w, i) => s + w * f[i]!, 0) / WHITE[k]!);
  return UNMIX.map(m => Math.max(0, m[0]! * c[0]! + m[1]! * c[1]! + m[2]! * c[2]!)) as [number, number, number];
}
