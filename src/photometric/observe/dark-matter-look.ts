// How the dark matter view looks: one ramp whose lightness always rises,
// fixed ranges, the mix with visible light, and the legend.
export type DarkRange = 'galaxy' | 'sky' | 'web';
export interface DarkObs {
  /** Show dark matter over the visible frame. Unset or false leaves every picture as it was. */
  darkMatter?: boolean;
  /** 0 only light, 0.5 light in full over dimmed dark matter, 1 only dark matter. */
  darkMatterMix?: number;
  /** Fixed range of the column scale. */
  darkMatterRange?: DarkRange;
  /** Column of mass; the density squared, which picks out clumps and is not mass; or the change from the smooth halo. */
  darkMatterQuantity?: 'column' | 'squared' | 'contrast';
  /** Clumps too small to hold galaxies, and the companion's trail. */
  darkMatterClumps?: boolean;
  /** Hot gas of a recent merger, in amber. */
  darkMatterGas?: boolean;
  /** Surroundings of the scene's galaxy. */
  darkMatterPlace?: DarkPlace;
  darkMatterLegend?: boolean;
  /** Set the shutter from the eye's distance, so the galaxy is neither burnt out from inside nor lost from afar. */
  darkMatterExposure?: boolean;
}
export type DarkPlace = 'field' | 'cluster' | 'collision';

/** Solar masses per square parsec. One range holds for every view until the user picks another. */
export const DARK_RANGES: Record<DarkRange, readonly [number, number]> = { galaxy: [.3, 3000], sky: [10, 3000], web: [.03, 300] };
/** Squared density along the ray, in 1e14 solar masses^2 per kpc^5. */
const SQUARED_RANGE = [1e-3, 1e4] as const;

export function darkSettings(o: DarkObs) {
  const mix = Math.min(1, Math.max(0, o.darkMatterMix ?? .5)), quantity = o.darkMatterQuantity ?? 'column', squared = quantity === 'squared';
  const [low, high] = squared ? SQUARED_RANGE : DARK_RANGES[o.darkMatterRange ?? 'galaxy'];
  return { mix, quantity, squared, web: o.darkMatterRange === 'web' && quantity === 'column', low, high, light: Math.min(1, 2*(1-mix)), // Dark matter steps back a little while light is in full, and the legend's bar with it.
    dark: mix*(1+.88*(1-mix)), gas: o.darkMatterGas === false ? 0 : 1,
    legend: o.darkMatterLegend !== false && mix > 0 };
}
/** Shutter time (s) of the Ideal camera at a distance (kpc) from the galaxy, judged by eye at 9, 100 and 500 kpc. */
export const darkShutter = (kpc: number) => Math.round(Math.min(40000, Math.max(900, 40000*(kpc/300)**.9)));
export const darkOnly = (o: DarkObs) => !!o.darkMatter && (o.darkMatterMix ?? .5) >= 1;

// ---------------------------------------------------------------- ramps

export const RAMP_SIZE = 1024;
export type RGB = [number, number, number];
const encode = (x: number) => x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055;
function oklch(L: number, C: number, h: number): RGB {
  const a = C*Math.cos(h*Math.PI/180), b = C*Math.sin(h*Math.PI/180);
  const l = (L+.3963377774*a+.2158037573*b)**3, m = (L-.1055613458*a-.0638541728*b)**3, s = (L-.0894841775*a-1.291485548*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.707614701*s];
}
/** Lower the chroma until the colour is inside sRGB, then encode for the display. */
export function shown(L: number, C: number, h: number): RGB {
  let lo = 0, hi = C;
  const inside = (c: number) => oklch(L, c, h).every(x => x >= -1e-6 && x <= 1+1e-6);
  if (!inside(C)) for (let i = 0; i < 24; i++) { const c = (lo+hi)/2; if (inside(c)) lo = c; else hi = c; } else lo = C;
  return oklch(L, lo, h).map(x => Math.min(1, Math.max(0, encode(Math.min(1, Math.max(0, x)))))) as RGB;
}
export const oklabLightness = ([r, g, b]: RGB) => {
  const [x, y, z] = [r, g, b].map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4) as RGB;
  return .2104542553*Math.cbrt(.4122214708*x+.5363325363*y+.0514459929*z)+.793617785*Math.cbrt(.2119034982*x+.6806995451*y+.1073969566*z)
    -.0040720468*Math.cbrt(.0883024619*x+.2817188376*y+.6299787005*z);
};

/** Black through deep violet and orchid to white. Lightness always rises. The chroma follows a smooth arch inside sRGB,
 * so no false edge appears where a channel would clip, and the hue stays in the violets, where no star is. */
export function darkRamp(t: number): RGB {
  const L = .985*t**1.18;
  return shown(L, .74*L*(1-L)**1.12, 288+24*t);
}
/** Hot gas: black through ember to pale amber. */
export function gasRamp(t: number): RGB {
  return shown(.8*t, .16*Math.sin(Math.PI*Math.min(1, .1+.8*t)), 40+38*t);
}

// ---------------------------------------------------------------- legend

export const LEGEND_SIZE = [372, 104] as const;
/** Change from the smooth halo: teal below, near black for none, violet to white above. */
export function contrastRamp(t: number): RGB {
  const u = 2*t-1, a = Math.abs(u);
  return u < 0 ? shown(.13+.5*a, .1*a**.7, 200) : shown(.13+.82*a, .74*(.13+.82*a)*(1-(.13+.82*a))**1.12*Math.min(1, 4*a), 288+24*a);
}
const nice = (x: number) => { const p = 10**Math.floor(Math.log10(x)); return (x/p >= 5 ? 5 : x/p >= 2 ? 2 : 1)*p; };
const short = (x: number) => x >= 1 ? String(Math.round(x)) : String(Number(x.toPrecision(1)));

export function drawLegend(size: readonly [number, number], k: number, s: ReturnType<typeof darkSettings>, kpcPerPx: number,
  scene: { label: string; gas: { size: number } }) {
  const canvas = new OffscreenCanvas(size[0], size[1]), g = canvas.getContext('2d')!;
  g.scale(k, k);
  const font = (px: number, weight = 400) => { g.font = `${weight} ${px}px system-ui, "Helvetica Neue", Arial, sans-serif`; };
  g.shadowColor = 'rgba(0,0,0,.9)';
  g.shadowBlur = 5*k;
  g.fillStyle = 'rgba(255,255,255,.94)';
  font(15, 600);
  g.fillText(s.squared ? 'Dark matter density squared' : s.quantity === 'contrast' ? 'Dark matter: change from the smooth halo' : 'Dark matter', 4, 18);
  font(13);
  g.fillStyle = 'rgba(255,255,255,.78)';
  g.fillText(s.squared ? 'shows clumps, not mass · inferred, not observed' : s.web ? 'inferred, not observed · 20 Mpc deep' : 'inferred, not observed', 4, 36);
  const x0 = 4, y0 = 46, width = 240, height = 12;
  g.shadowBlur = 0;
  for (let i = 0; i < width*2; i++) {
    const t = i/(width*2-1), c = (s.quantity === 'contrast' ? contrastRamp(t).map(v => v*s.dark) : darkRamp(t*s.dark)).map(v => Math.round(255*v));
    g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    g.fillRect(x0+i/2, y0, .75, height);
  }
  g.strokeStyle = 'rgba(255,255,255,.4)';
  g.lineWidth = .75;
  g.strokeRect(x0, y0, width, height);
  g.shadowBlur = 5*k;
  g.fillStyle = 'rgba(255,255,255,.78)';
  font(12);
  const at = (v: number) => x0+width*Math.log1p(v/s.low)/Math.log1p(s.high/s.low);
  if (s.squared) { g.fillText('low', x0, 74); g.textAlign = 'right'; g.fillText('high', x0+width, 74); g.textAlign = 'left'; }
  else if (s.quantity === 'contrast') {
    g.fillText('half', x0, 74);
    g.textAlign = 'center'; g.fillText('no change', x0+width/2, 74);
    g.textAlign = 'right'; g.fillText('1.5 times', x0+width, 74); g.textAlign = 'left';
  } else {
    g.textAlign = 'center';
    for (let e = -2; e <= 3; e++) {
      const v = 10**e;
      if (v < s.low*.9 || v > s.high) continue;
      g.fillRect(at(v)-.4, y0+height, .8, 4);
      g.fillText(short(v), at(v), 74);
    }
    g.textAlign = 'left';
    g.fillText('suns per pc²', x0+width+10, y0+11);
  }
  // Length at the galaxy's distance, a round number near 90 px.
  const kpc = nice(95*k*kpcPerPx), px = kpc/kpcPerPx/k;
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillRect(x0, 90, px, 1.5);
  g.fillText(kpc >= 1000 ? `${short(kpc/1000)} Mpc` : kpc >= 1 ? `${short(kpc)} kpc` : `${short(kpc*1000)} pc`, x0+px+8, 95);
  if (scene.gas.size && s.gas) { g.fillStyle = 'rgb(240,170,90)'; g.fillText('hot gas', x0+px+80, 95); }
  return canvas;
}
