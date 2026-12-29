import type {HalationOptions,Spectrum} from './halation';
import {cineSeconds} from '../../../data/devices/imax';
import {analyticalHD, configureReader, scanGrey} from './reader';
import ageing from '../../../data/parts/ageing.json';
import handling from '../../../data/parts/defects.json';
import { layerFailure, effectiveSeconds, layerBasis, filmStop, filmDevice, sample, viewExtentMm, type FilmId, type Medium, type Presentation } from './device';

// One exposure, layer-equivalent linear radiances on a centred crop of the
// film gate. Kept independent of detector pixel units and display transforms.
export interface FilmFrame {
  id: FilmId;
  focalMm?: number;
  /** The opening's blades where they are not to be the lens's own (observe/focus.ts); its spikes go by them. */
  irisBlades?: number; irisCurve?: number; irisTurnDeg?: number;
  unlockOptics?: boolean;
  // When supplied, scene RGB contains amplitudes of these spectra.
  spectra?: Spectrum[];
  halation?: HalationOptions;
  lineNm?: number;
  p3?: boolean;
  perPixelFlux?: boolean;
  cdPerUnit: number;
  skyCd: number;
  seconds: number;
  fNumber: number;
  automatic: boolean;
  program?: 'Av'|'Tv'|'P'|'Auto';
  index?: number;
  metering?: 'matrix'|'centre'|'spot'|'highlight';
  tracking: boolean;
  /** The body's own shutter is all there is. Otherwise it stands on a tripod: B where it is dark, a grey filter where it is too bright. */ handHeld?: boolean;
  /** In space nothing turns: the stars stay where they are, tracked or not. */ still?: boolean;
  stackCount?: number;
  crop: number;
  frame: number;
  temperatureC?: number;
  developmentMin?: number;
  /** Light-leak strength multiplier on the body's data; 0 = sealed. */
  leak?: number;
  /** Leak geometry family override (film/instant.ts leakFamilies). */
  leakStyle?: string;
  /** Years past expiry of a pack or roll. */
  ageYears?: number;
  /** Mean storage temperature since manufacture (°C); heat ages faster. */
  storageC?: number;
  /** Pod-spread artefact strength multiplier; 0 = perfect spread. */
  spread?: number;
  /** Per-defect multipliers on the stock and body defaults (1 = typical). */
  defects?: Partial<Record<Defect, number>>;
  /** Peel-apart pull speed relative to a steady pull (1); uneven pulls streak and skip. */
  pullSpeed?: number;
  /** Ejection shielding: 0 ejected into the scene light, 1 frog tongue or dark slide. */
  shield?: number;
  /** Developed in a pocket against the body (about 30 °C) whatever the ambient. */
  pocket?: boolean;
  /** Show the gate only, the whole print with its border, or the print on a table. */
  presentation?: Presentation;
  /** Frame edition (a key of the stock's print.frames, e.g. 'white', 'black'). */
  frameEdition?: string;
  /** Roll-film background radiation dose in mR/year. */
  doseMRPerYear?: number;
  // Handling defects, 0-1 each, seeded per exposure (defects.json).
  dust?: number;
  hair?: number;
  scratches?: number;
  lightPiping?: number;
  backingFog?: number;
  pressureMarks?: number;
  // Position on the roll (1 = first frame after the leader); frames 1-3
  // carry daylight-loading fog.
  frameNumber?: number;
  // Sequence index. Every exposure of a time-lapse or cine run lands on
  // new emulsion with independent grain; 0 or unset leaves a still fixed.
  exposure?: number;
}

// Pod-spread and print defects with their own user multipliers.
export const defects = ['roller','gaps','pressure','blob','streak','bubbles','crystals','mottle'] as const;
export type Defect = typeof defects[number];
// Aging is a chemical rate: storage heat accelerates it with an estimated
// Q10 of 2 (Ea ≈ 52 kJ/mol), as for dye and reagent decay near room
// temperature. Returns years-equivalent at 21 °C.
export function effectiveAge(frame: Pick<FilmFrame,'ageYears'|'storageC'>, chemistry = filmDevice('instant').stock.instant) {
  if (!chemistry) return 0;
  const t = frame.storageC ?? ageing.defaultStorageC;
  return Math.max(0,frame.ageYears ?? 0)*arrhenius(chemistry.storageEa,t);
}

// Temperature the print develops at: the ambient, or body heat in a pocket.
export const developC = (frame: Pick<FilmFrame,'temperatureC'|'pocket'>) =>
  frame.pocket ? Math.max(frame.temperatureC ?? 21, 30) : frame.temperatureC ?? 21;

// Diffusion-transfer kinetics (CHEMISTRY.md §4), one closed form for
// every instant type; the types differ only in data. Dye diffusion runs at
// rate k_d(T) and the timing layer at k_a(T) (Arrhenius about 21 °C). The
// pH clock stops transfer: effective time θ = a·atan(t/a), a = a0·h^β/k_a,
// which tends to a·π/2 (self-termination). Each dye arrives after a delay
// with its own time constant (τ ∝ h) and is normalised so a print fully
// developed at 21 °C on nominal reagent (h = 1) has the fitted H&D curve.
// Peel-apart stops at the pull and is normalised at the nominal pull time.
// When hot, k_d·a shrinks if E_a > E_d, cutting the slowest dye short.
// The opacifier veil is a reflection density per channel clearing as a
// sigmoid in time, with half-times that scale like the clock.
export const clockExponent = 1.15;
// σ (µm) of the Gaussian with the MTF50 of [1+(2πfb)²]^-0.77.
export const transferSigma = (b: number) => Math.sqrt(Math.LN2/2)*2*b/Math.sqrt(2**(1/.77)-1);
export interface Development {
  tau: number[]; t: number; kd: number; a: number; delay: number;
  norm: number[]; yieldT: number[]; veil: number[]; veilK: number; halfS: number[]; fast: number; fastS: number;
}
const arrhenius = (ea: number, temperatureC: number) => Math.exp(ea/8.314*(1/294.15-1/(temperatureC+273.15)));
export function development(temperatureC: number, minutes: number | undefined, id: FilmId = 'instant'): Development {
  const k = filmDevice(id).stock.instant;
  if (!k) throw Error('Not an instant medium');
  const kd = arrhenius(k.dyeEa, temperatureC), ka = arrhenius(k.timingEa, temperatureC);
  // Unset time: fully developed (integral) or pulled on time (peel-apart).
  const t = minutes === undefined ? k.pullS ?? Infinity : Math.max(0, minutes*60);
  const reference = k.pullS === undefined ? k.clockS*Math.PI/2 : k.clockS*Math.atan(k.pullS/k.clockS);
  const norm = k.tauS.map(tau => -Math.expm1(-Math.max(1e-6, reference-k.delayS)/tau));
  const v = k.clearing;
  return {tau: k.tauS, t, kd, a: k.clockS/ka, delay: k.delayS, norm,
    yieldT: k.tempYield.map(y => 1+y*(temperatureC-21)),
    veil: v?.od ?? [0,0,0], veilK: v?.k ?? 2.4, halfS: (v?.halfS ?? [1,1,1]).map(h => h/ka),
    fast: v?.fast ?? 0, fastS: (v?.fastS ?? 5)/ka};
}
// Transfer fraction per dye and veil density per channel for reagent
// thickness h (the shader evaluates the same per pixel).
export function developAt(d: Development, h = 1) {
  const a = d.a*h**clockExponent;
  const theta = Number.isFinite(d.t) ? a*Math.atan(d.t/a) : a*Math.PI/2;
  const u = Math.max(0, d.kd*theta-d.delay);
  const fraction = d.tau.map((tau,c) => -Math.expm1(-u/(tau*h))/d.norm[c]!*d.yieldT[c]!);
  const sigmoid = (half: number) => Number.isFinite(d.t) ? 1/(1+(d.t/(half*h**clockExponent))**d.veilK) : 0;
  const veil = d.veil.map((v,c) => v*(d.fast*sigmoid(d.fastS)+(1-d.fast)*sigmoid(d.halfS[c]!)));
  return {fraction, veil};
}
// Fully developed: [c, m, y transfer fractions, mean veil density].
export function transfer(temperatureC: number, minutes: number | undefined, id: FilmId = 'instant') {
  const {fraction, veil} = developAt(development(temperatureC, minutes, id));
  return [...fraction, (veil[0]!+veil[1]!+veil[2]!)/3];
}

// Fit to a windowed 35 mm 400T scan (freefilmgrain.org/grain/35mm-400t,
// frame zero, assumed 24.9 mm width). Difference of Gaussians models
// the combined cloud + reader response, including low frequency rejection.
// Silver: two-scale fit to the cross spectrum of disjoint green sites
// on pinga’s HexaMono 400 negative (Pixls.us, Analog Scanning Exercise
// BW, CC BY-SA 4.0). Effective reader + silver, not grain radii. Use
// the unobstructed right flat and a nominal 24 mm image width. Normalise the
// convolved white field through the same circular aperture as Kodak RMS.
export function grainKernel(pitch: number, silver: boolean, scale=1) {
  const radius = Math.min(14, Math.floor((silver ? 42 : 49)/pitch));
  const kernel = new Float32Array(radius*radius+1);
  const gaussian = (r2:number, sigma:number) => Math.exp(-.5*r2*pitch*pitch/sigma**2)/sigma**2;
  for (let i=0;i<kernel.length;i++) {
    kernel[i] = silver
      ? .69981*gaussian(i,5.2568)+.30019*gaussian(i,13.3181)
      : gaussian(i,11.56*scale)-.9105*gaussian(i,14.15*scale);
  }
  // Discretise the 48 µm aperture using fractional area at its boundary.
  const n = Math.ceil(24/pitch);
  const width = 2*(radius+n)+1;
  const response = new Float64Array(width*width);
  let area = 0;
  for (let y=-n;y<=n;y++) for (let x=-n;x<=n;x++) {
    const a = Math.min(1,Math.max(0,24/pitch+.5-Math.hypot(x,y)));
    if (!a) continue;
    area += a;
    for (let j=-radius;j<=radius;j++) for (let i=-radius;i<=radius;i++) {
      const k = i*i+j*j;
      if (k<kernel.length) response[(y+j+n+radius)*width+x+i+n+radius]! += a*kernel[k]!;
    }
  }
  const norm = area/Math.sqrt(response.reduce((s,v)=>s+v*v,0));
  return {radius, weights:kernel.map(v=>v*norm*Math.min(1,42.5389/pitch))};
}

// cfg slot map, 980-1023 (vec4 index; update here when a branch lands):
//   980-984  grain kernel weights (788 + r^2, r <= 14)
//   985      handling defects: dust, hair, scratches, seed        (film-audit2)
//   986      stray light: piping, leader, backing paper, pressure (film-audit2)
//   987      frame half-size um x,y, dust D, scratch D            (film-audit2)
//   988      stray-light flash per layer, lux s                   (film-audit2)
//   989      discrete iris count and up to three f-numbers
//   990      iris: turned by, rad; how round the blades are
//   991-999  free
//   1000-1002 interimage rows; 1003 signed mid gamma              (film-stocks)
//   1004     scanner film term; 1005 scanner black point          (film-stocks)
//   1006     speed layers, scanner flare, line amplitude flag, grain in density
//   1007-1019 free
//   1020     instant dye/white/veil blur                          (film-instant)
//   1021-1023 flat-field transport response
// Raw-stock ageing (data/parts/ageing.json): radiation and thermal fog as
// an equivalent uniform flash on each layer's own curve, toe speed loss
// and contrast loss about the fogged base. Identity when fresh.
export function aged(stock: Medium, hd: number[][], frame: Pick<FilmFrame,'ageYears'|'storageC'|'doseMRPerYear'>, mono: boolean) {
  const curve = (c: number) => (x: number) => sample(hd,x,mono ? 1 : c+1);
  const years = frame.ageYears ?? 0;
  const rates = (ageing as Record<string,unknown>)[stock.impl] as {kJPerMol:number;fog:number[];speedStops:number[];gamma:number[]} | undefined;
  if (!(years > 0) || stock.instant || !rates) return (x: number) => [0,1,2].map(c => curve(c)(x));
  const thermal = years*Math.exp((stock.ageing?.kJPerMol ?? rates.kJPerMol)*1000/8.314*(1/(ageing.referenceC+273.15)-1/((frame.storageC ?? ageing.defaultStorageC)+273.15)));
  const speed = .8/stock.params.iso, r = ageing.radiation;
  const radiation = r.flash*(stock.params.iso/400)**r.isoPower*((frame.doseMRPerYear ?? r.doseMRPerYear)/r.doseMRPerYear)*years*speed;
  const layers = [0,1,2].map(c => {
    const d = curve(mono ? 0 : c), unexposed = d(-9);
    // Flash that gives this layer's thermal fog on its own curve.
    const target = rates.fog[c]!*thermal;
    let lo = -12, hi = 3;
    for (let i=0;i<40;i++) { const mid=(lo+hi)/2; if (Math.abs(d(mid)-unexposed)<target) lo=mid; else hi=mid; }
    const flash = radiation+(target>0 ? 10**lo : 0);
    const shift = rates.speedStops[c]!*thermal*Math.LOG10E*Math.LN2, gamma = rates.gamma[c]!**thermal;
    // Contrast falls about the fogged base, so fog itself is kept.
    const base = d(Math.log10(flash || 1e-30));
    return (x: number) => base+gamma*(d(Math.log10(10**(x-shift)+flash))-base);
  });
  return (x: number) => layers.map(f => f(x));
}

// Signed mid-scale gamma of each layer about the box-speed grey card.
export function midGamma(stock: Medium, hd = stock.hd) {
  const x = Math.log10(8.125/stock.params.iso);
  return [1,2,3].map(c=>{
    const g = (sample(hd,x+.3,c)-sample(hd,x-.3,c))/.6;
    return Math.abs(g)<.05 ? Math.sign(g || 1)*.05 : g;
  });
}

// Grain key in the shader is a float, exact only below 2^24. Mix the
// sequence index so consecutive exposures draw unrelated grain fields.
export function grainSeed(frame: number, exposure: number) {
  if (!exposure) return frame;
  let h = (Math.imul(exposure|0, 0x9e3779b1) ^ (frame >>> 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) & 0xffffff;
}

// Relative intensity of a single quarter-wave MgF2 film at normal incidence.
// Use the device's specified mean per-surface reflectance for absolute scale.
function coating(n: number) {
  const layer = 1.38;
  const a = (1-layer)/(1+layer), b = (layer-n)/(layer+n);
  const reflectance = [640,550,460].map(nm=>{
    const cross = 2*a*b*Math.cos(Math.PI*550/nm);
    return (a*a+b*b+cross)/(1+(a*b)**2+cross);
  });
  const mean = reflectance.reduce((sum,r)=>sum+r,0)/3;
  return reflectance.map(r=>r/mean);
}

const rear = coating(1.658);
const ghostColour = coating(1.699).map((r,i)=>r*rear[i]!);

function borrowedGrain(data: Float32Array, stock: Medium, reversal: boolean) {
  const p = stock.params;
  const put = (i: number, ...values: number[]) => data.set(values, 4*i);
  // Borrow the measured 5219 envelope shape about net D=1.
  const reference = filmDevice('vision3_500t_remjet').stock.grain!;
  data[14*4+3] = 1;
  for (let i=0;i<=256;i++) put(530+i,...reference.map((rows,c)=>{
    const start = rows[0]![0]!;
    const net = i/64-(reversal ? 0 : data[44+c]!);
    return .001*p.rms[c]!*sample(rows,start+net)/sample(rows,start+1);
  }));
}

// These rows depend only on the emulsion and reader. Keep an immutable
// template per combination so thumbnails and later exposures can share it.
const tables = new WeakMap<Medium,Map<string,Float32Array<ArrayBuffer>>>();
function stockTables(id: FilmId) {
  const {stock,mono,reflection,print,reader} = filmDevice(id);
  const key = print ? 'print' : reader?.printHalf ? 'lab' : 'plain';
  let variants = tables.get(stock);
  if (!variants) tables.set(stock,variants = new Map());
  const cached = variants.get(key);
  if (cached) return cached;
  const data = new Float32Array(4*1024);
  const put = (i: number, ...values: number[]) => data.set(values, 4*i);
  const silver = mono && !stock.chromogenic;
  const reversal = stock.impl === 'photochemical_reversal';
  const hd = mono || reflection ? stock.hd : analyticalHD(stock);
  const density = aged(stock,hd,{},mono);
  // Subtract the orange mask separately in each Status M channel.
  put(11,...density(-5));
  data[14*4+3] = Number(!!stock.grain?.length);
  const grain = stock.grain;
  if (!silver && !reflection && !grain?.length) borrowedGrain(data,stock,reversal);
  if (grain?.length) {
    for (let i=0;i<=256;i++) put(530+i,...grain.map(rows=>sample(rows,i/64)));
  }
  if (!reflection && !mono) configureReader(data,stock,print);
  // Per-emulsion scanner balance (film term) on plain negative scans.
  // Lab readers carry their own fitted printer points; the ECP print
  // path uses printer lights. Redscale-type looks may opt out in data.
  if (!reflection && !mono && !print && !reader?.printHalf && stock.scan?.balance !== false) {
    const grey = scanGrey(stock,hd);
    if (grey && reversal) {
      // Diagonal gain about the geometric mean: the card keeps its level.
      const mean = Math.cbrt(grey[0]!*grey[1]!*grey[2]!);
      put(1004,...grey.map(g=>mean/g),2);
    } else if (grey) {
      const mean = (grey[0]!+grey[1]!+grey[2]!)/3;
      put(1004,...grey.map(g=>g-mean+.59),1);
    }
  }
  // Scanner black point on the film base (negative scans; 0 = off).
  if (!reflection && !mono && !print && !reader?.printHalf) put(1005,stock.scan?.black ?? 0,0,0,0);
  // Interimage matrix rows, applied only on colour records.
  const k = stock.interimage?.k;
  if (k && !mono && !reflection) {
    for (let i=0;i<3;i++) put(1000+i,...[0,1,2].map(j=>i===j ? 0 : k[i]![j]!),i ? 0 : 1);
    put(1003,...midGamma(stock,hd));
  }
  for (let i=0;i<=256;i++) put(16+i,...density(i/32-5));
  variants.set(key,data);
  return data;
}

// Schedule only the rig under the pointer or keyboard focus. If a click
// wins the race, the synchronous encoder populates the same cache.
export function prepareFilmStock(id: FilmId) {
  const prepare = () => { stockTables(id); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prepare,{timeout: 80});
  else setTimeout(prepare,0);
}

/** Stops from the meter's grey to where this film is within a tenth of its brightest: a slide or an instant print burns out soon, a negative late. */
export function highlightRoom(stock: Medium, mono: boolean) {
  const c = mono ? 1 : 2, key = Math.log10(9.8/stock.params.iso), grey = sample(stock.hd,key,c), last = stock.hd.at(-1)!;
  const bright = last[c]!, whole = Math.abs(bright-grey);
  for (let stops=1;stops<6.5;stops+=.25) if (Math.abs(sample(stock.hd,key+stops*Math.LOG10E*Math.LN2,c)-bright)<=.1*whole) return Math.max(1.5,stops);
  return 6.5;
}

/** The film's contrast: density a tenfold of light adds where its curve is steepest. */
export function contrast(stock: Medium, mono: boolean): number {
  const c = mono ? 1 : 2; let most = 0;
  for (let i=1;i<stock.hd.length;i++) most = Math.max(most, Math.abs((stock.hd[i]![c]!-stock.hd[i-1]![c]!)/(stock.hd[i]![0]!-stock.hd[i-1]![0]!)));
  return most;
}
/** A slide or an astronomer's plate: contrast 2.2 and more in our data, where every other film stays under 1.7. */
export const steep = (stock: Medium, mono: boolean) => contrast(stock,mono)>=2;
/**
 * Stops under middle grey at which the brightest tenth of a galaxy stands in the accepted prints of 12 December, by the light of today's
 * galaxy: ten negatives .05 to 1.05, three slides 1.4 to 1.8, as a slide is exposed for what is bright in it. No plate was printed then.
 */
const PRINT_AIM = .6, SLIDE_AIM = 1.6;

export function filmParameters(frame: FilmFrame, width: number, height: number) {
  const {lens,body,stock,reflection,mono,reader,cine,print} = filmDevice(frame.id);
  const {params:p} = stock;
  // Inscribe the viewport in the film gate. Overscan would extend
  // the SX-70 fluid-trap gradient beyond the physical edge of the print.
  const view = viewExtentMm(stock, body.formatMm!, frame.presentation);
  // A print presentation fits the whole sheet inside the viewport instead.
  const fit = view === body.formatMm ? Math.min : Math.max;
  const pitch = fit(view[0]! / width, view[1]! / height)*1000/frame.crop;
  const diagonal = Math.hypot(...body.formatMm!)*500;
  const lo = frame.unlockOptics ? Math.min(frame.fNumber,lens.fRange![0]!) : lens.fRange![0]!;
  const hi = frame.unlockOptics ? Math.max(frame.fNumber,lens.fRange![1]!) : lens.fRange![1]!;
  const seconds = Math.max(body.shutterS![0]!, frame.seconds);
  const f = frame.unlockOptics ? frame.fNumber : cine ? Math.max(lo,Math.min(hi,frame.fNumber)) : lo === hi ? lo : filmStop(lens, frame.fNumber);
  if (![pitch, seconds, f, frame.cdPerUnit].every(v => v > 0 && Number.isFinite(v)) ||
      f < lo || f > hi || frame.skyCd < 0) throw Error('Invalid film exposure');
  const data = stockTables(frame.id).slice();
  const put = (i: number, ...values: number[]) => data.set(values, 4*i);
  const silver = mono && !stock.chromogenic;
  // Estimated cloud variance proportional to speed, plus fixed reader
  // variance (assume equal shares on the measured 400T reference).
  const scale = reflection || silver ? 1 : Math.sqrt((1+p.iso/400)/2);
  const {radius,weights} = grainKernel(Math.max(pitch,2),silver,scale);
  // Scanner opponent (chroma) response: a stock override, else the
  // reader's (lab readers and the plain scan), else unity. The ECP print
  // path is an optical print: no scanner response.
  put(787,radius,reader?.printExponent ?? 0,stock.scan?.opponent ?? (print ? 1 : reader?.opponent ?? 1),
    +!!stock.scan?.cineon);
  if (reader?.printHalf) put(466,...reader.printHalf);
  for (let i=0;i<weights.length;i++) put(788+i,weights[i]!);
  put(0,width,height,pitch,diagonal);
  put(1,frame.cdPerUnit,frame.skyCd,(frame.focalMm ?? lens.focalMm!)*1000,lens.transmission!);
  const bulb = body.bulb && seconds > body.shutterS![1]!;
  const program = frame.program;
  const priority = program === 'Av' ? 2 : program === 'P' ? 3 : program === 'Auto' ? 4 : 1;
  put(2,f,seconds,frame.automatic && (!bulb || priority > 1) ? priority : 0,+(frame.tracking || !!frame.still));
  // The GPU determines t after these uniforms are uploaded. Tabulate
  // reciprocity in log time so Auto never uses a stale manual duration.
  // Diffusion-transfer temperature: each layer's curve moves along log H
  // (cold is slower, so denser in the positive), as on the 600 sheet.
  const chem = stock.instant;
  const warm = developC(frame)-21;
  // Expired packs lose speed per layer (aging.speed, log H per year).
  const age = chem ? effectiveAge(frame,chem) : 0;
  const tempGain = [0,1,2].map(c => (chem?.tempShift ? 10**(-chem.tempShift[c]!*warm) : 1)*
    10**(-(chem?.aging?.speed?.[c] ?? 0)*age));
  const failure = (t: number) => layerFailure(stock,t).map((g,c)=>g*tempGain[c]!);
  if (frame.automatic) for (let i=0;i<=58;i++) {
    const t=2**(i/2-10);
    put(471+i,...failure(t),Math.log2(effectiveSeconds(stock,t)));
  }
  put(470,frame.metering==='matrix' ? 1 : frame.metering==='spot' ? 2 : frame.metering==='highlight' ? 3 : 0,
    1, cine ? cineSeconds : 0, Number(cine && stock.times?.at(-1)?.[0]===20));
  if (!frame.unlockOptics && lens.stops) put(989,lens.stops.length,...lens.stops);
  put(3,lo,hi,frame.irisBlades ?? lens.blades!,lens.mechanicalEv!);
  put(990,(frame.irisTurnDeg ?? 0)*Math.PI/180,Math.min(1,Math.max(0,frame.irisCurve ?? (lens as {bladeCurve?: number}).bladeCurve ?? 0)));
  put(4,frame.index ?? p.iso,p.criticalS,p.p,body.k!);
  put(5,...body.shutterS!,...(body.meterEv ?? [0,0]));
  put(6,...lens.focusShiftUm!,lens.lateralUm!);
  put(7,...p.mtf50,lens.aberrationUm!);
  const base = stock.base;
  // Support travel (µm), index, bare pressure plate and FD field model.
  put(467,2000*(base?.mm ?? 0),base?.index ?? 1.48,+(base?.backing==='none'),+(!cine && lens.focalMm===50));
  // Double-Gauss 8 -> 4 intercept and pupil radius in µm at f/1.8.
  put(468,-1.19545,904.6);
  put(469,...(!cine && lens.focalMm===50 ? ghostColour : [.65,1,.8]),stock.impl === 'photochemical_reversal' ? SLIDE_AIM : PRINT_AIM);
  // Roll transport and handling do not apply to instant packs, including recovered negatives.
  if (!chem) {
    const seed = grainSeed(frame.frame,frame.exposure ?? 0), n = frame.frameNumber ?? 0;
    const leader = n>=1 && n<=handling.leader.length ? handling.leader[n-1]! : 0;
    put(985,frame.dust ?? 0,frame.hair ?? 0,frame.scratches ?? 0,seed);
    put(986,frame.lightPiping ?? 0,leader,frame.backingFog ?? 0,frame.pressureMarks ?? 0);
    put(988,...handling.throughBase.map(w=>w*handling.flash*.8/p.iso),0);
    put(987,width*pitch/2,height*pitch/2,handling.dustDensity,handling.scratchDensity);
  }
  put(10,+reflection,+mono,lens.reflectance!**2,Number(frame.p3 ?? false));
  // Subtract the orange mask separately in each Status M channel. Anchor
  // the scanner to a fixed grey card, never to the image being scanned.
  // Develop to analytical dye amounts (colour), so the scanned stack
  // reads back the datasheet's integral Status densities.
  const hd = mono || reflection ? stock.hd : analyticalHD(stock);
  const density = aged(stock,hd,frame,mono);
  // Aged film: grain coarsens with fog (ageing.json grain.perFogD).
  const fog = [0,1,2].map(c=>Math.abs(density(-9)[c]!-sample(hd,-9,mono ? 1 : c+1)));
  put(9,...p.rms.map((r,c)=>r*(1+ageing.grain.perFogD*fog[c]!)),grainSeed(frame.frame,frame.exposure ?? 0));
  put(11,...density(-5));
  put(12,...failure(seconds),1/Math.sqrt(frame.stackCount ?? 1));
  const reversal = stock.impl === 'photochemical_reversal';
  // Manual exposures use the same log-seconds convention as the Auto table.
  put(14,+reversal,Math.log2(effectiveSeconds(stock,seconds)),Number(frame.perPixelFlux ?? false));
  // Attenuate the reference sky through the same filter as the scene.
  put(15,...[0,1,2].map(c=>stock.transmission?.length ? layerBasis(stock,c,[.2,1],0).transmission : 1));
  // ISO speed describes the toe, not the midtone of a steep plate.
  // Place tracked Auto's metered grey at the scanner's net .70 D for
  // silver, or 18% green transmission on a slide. Keep EI compensation.
  let correction = 1;
  if (!cine && !reflection && (mono || reversal) && frame.automatic && frame.tracking && program==='Auto') {
    const grey = reversal ? -Math.log10(.18) : density(-5)[0]!+.70;
    let low = -5, high = 3;
    for (let i=0;i<20;i++) {
      const mid = (low+high)/2;
      if ((sample(stock.hd,mid,mono ? 1 : 2)<grey)!==reversal) low=mid;
      else high=mid;
    }
    correction = 10**high*p.iso/(Math.PI/4*body.k!);
  }
  // Longest time the shutter stays open: the end of the table above, six days.
  put(465,2**19,correction,highlightRoom(stock,mono),Number(!!frame.handHeld));
  if (reflection) {
    // Dye transfer blur: a Gaussian with the same MTF50 as the long-tailed
    // [1+(2πfb)²]^-0.77 (σ = 0.974 b). The tail and its scaling with
    // reagent thickness are not modelled (a per-pixel σ is not separable).
    // Bloom widens as the receiver ages (aging.bloom per year past expiry).
    const k = stock.instant!;
    put(1020,transferSigma(k.transferUm ?? 0)*(1+(k.aging?.bloom ?? 0)*age),k.whiteUm ?? 55,k.veil ?? 0,k.veilUm ?? 2000);
  }
  // Transfer and veil are per pixel in instant.wgsl (they follow the reagent).
  if (reflection) put(13,1,1,1,0);
  // Ageing moves the base density and the grain envelope relative to it.
  if ((frame.ageYears ?? 0) > 0) {
    for (let i=0;i<=256;i++) put(16+i,...density(i/32-5));
    if (!silver && !reflection && !stock.grain?.length) borrowedGrain(data,stock,reversal);
  }
  // Reject subnormal divisors and log arguments too. GPUs can flush
  // them to zero even when JS considers the original double positive.
  const positive = [pitch,diagonal,frame.cdPerUnit,lens.focalMm!,lens.transmission!,
    f,seconds,lo,frame.index ?? p.iso,body.k!,...body.shutterS!,...p.mtf50,correction];
  if (!data.every(Number.isFinite) || frame.skyCd > 1e30 ||
      positive.some(value=>Math.fround(value)<2**-126) || (base && base.index<=1)) {
    throw Error('Invalid film calibration or exposure');
  }
  return data;
}
