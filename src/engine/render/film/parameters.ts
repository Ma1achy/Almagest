import { gasConstantJMolK } from '../../../core/physics/constants';
import { broken } from '../../../core/result';
import type {HalationOptions,Spectrum} from './halation';
import {cineSeconds} from '../../../../data/devices/imax';
import { FILM_CFG_ROWS, FILM_SLOT, isReversalMedium, slotOffset, writeSlot } from './layout';
import {analyticalHD, configureReader, scanGrey} from './reader';
import ageing from '../../../../data/parts/ageing.json';
import handling from '../../../../data/parts/defects.json';
import { layerFailure, effectiveSeconds, layerBasis, filmStop, filmDevice, sample, viewExtentMm, type FilmId, type Medium, type Presentation } from '../../../makers/cosmos/galaxy/spectrum/film-device';

export interface GhostOpticsOverride {
  readonly doubleGaussPupil: boolean;
  readonly ghostTint: readonly [number, number, number];
  readonly raySlope?: number;
  readonly rayInterceptUm?: number;
}

export interface FilmFrame {
  id: FilmId;
  focalMm?: number;
  unlockOptics?: boolean;
  ghostOptics?: GhostOpticsOverride;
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
    handHeld?: boolean;
    still?: boolean;
  stackCount?: number;
  crop: number;
  frame: number;
  temperatureC?: number;
  developmentMin?: number;
  leak?: number;
  leakStyle?: string;
  ageYears?: number;
  storageC?: number;
  spread?: number;
  defects?: Partial<Record<Defect, number>>;
  pullSpeed?: number;
  shield?: number;
  pocket?: boolean;
  presentation?: Presentation;
  frameEdition?: string;
  doseMRPerYear?: number;
  dust?: number;
  hair?: number;
  scratches?: number;
  lightPiping?: number;
  backingFog?: number;
  pressureMarks?: number;
  frameNumber?: number;
  exposure?: number;
}

export const defects = ['roller','gaps','pressure','blob','streak','bubbles','crystals','mottle'] as const;
export type Defect = typeof defects[number];
// source: ESTIMATE, Q10 = 2 (Ea ~ 52 kJ/mol); years-equiv at 21 °C
export function effectiveAge(frame: Pick<FilmFrame,'ageYears'|'storageC'>, chemistry = filmDevice('instant').stock.instant) {
  if (!chemistry) return 0;
  const t = frame.storageC ?? ageing.defaultStorageC;
  return Math.max(0,frame.ageYears ?? 0)*arrhenius(chemistry.storageEa,t);
}

export const developC = (frame: Pick<FilmFrame,'temperatureC'|'pocket'>) =>
  frame.pocket ? Math.max(frame.temperatureC ?? 21, 30) : frame.temperatureC ?? 21;

export const clockExponent = 1.15;
// source: Gaussian with the MTF50 of [1 + (2πfb)²]^-0.77
export const transferSigma = (b: number) => Math.sqrt(Math.LN2/2)*2*b/Math.sqrt(2**(1/.77)-1);
export interface Development {
  tau: number[]; t: number; kd: number; a: number; delay: number;
  norm: number[]; yieldT: number[]; veil: number[]; veilK: number; halfS: number[]; fast: number; fastS: number;
}
const arrhenius = (ea: number, temperatureC: number) => Math.exp(ea/gasConstantJMolK*(1/294.15-1/(temperatureC+273.15)));
export function development(temperatureC: number, minutes: number | undefined, id: FilmId = 'instant'): Development {
  const k = filmDevice(id).stock.instant;
  if (!k) broken('Not an instant medium');
  const kd = arrhenius(k.dyeEa, temperatureC), ka = arrhenius(k.timingEa, temperatureC);
  const t = minutes === undefined ? k.pullS ?? Infinity : Math.max(0, minutes*60);
  const reference = k.pullS === undefined ? k.clockS*Math.PI/2 : k.clockS*Math.atan(k.pullS/k.clockS);
  const norm = k.tauS.map(tau => -Math.expm1(-Math.max(1e-6, reference-k.delayS)/tau));
  const v = k.clearing;
  return {tau: k.tauS, t, kd, a: k.clockS/ka, delay: k.delayS, norm,
    yieldT: k.tempYield.map(y => 1+y*(temperatureC-21)),
    veil: v?.od ?? [0,0,0], veilK: v?.k ?? 2.4, halfS: (v?.halfS ?? [1,1,1]).map(h => h/ka),
    fast: v?.fast ?? 0, fastS: (v?.fastS ?? 5)/ka};
}
export function developAt(d: Development, h = 1) {
  const a = d.a*h**clockExponent;
  const theta = Number.isFinite(d.t) ? a*Math.atan(d.t/a) : a*Math.PI/2;
  const u = Math.max(0, d.kd*theta-d.delay);
  const fraction = d.tau.map((tau,c) => -Math.expm1(-u/(tau*h))/d.norm[c]!*d.yieldT[c]!);
  const sigmoid = (half: number) => Number.isFinite(d.t) ? 1/(1+(d.t/(half*h**clockExponent))**d.veilK) : 0;
  const veil = d.veil.map((v,c) => v*(d.fast*sigmoid(d.fastS)+(1-d.fast)*sigmoid(d.halfS[c]!)));
  return {fraction, veil};
}
export function transfer(temperatureC: number, minutes: number | undefined, id: FilmId = 'instant') {
  const {fraction, veil} = developAt(development(temperatureC, minutes, id));
  return [...fraction, (veil[0]!+veil[1]!+veil[2]!)/3];
}

// source: fit to freefilmgrain.org/grain/35mm-400t (frame 0, 24.9 mm)
const DYE_CLOUDS = [[1, 11.56], [-.9105, 14.15]] as const;
// source: fit to pinga's HexaMono 400 (Pixls.us, CC BY-SA 4.0)
const SILVER_GRAINS = [[.69981, 5.2568], [.30019, 13.3181]] as const;
// source: ISO 10505, root mean square granularity through a round aperture of 48 um
const APERTURE_UM = 48;
const DYE_REACH_UM = 49, SILVER_REACH_UM = 42, MOST_TAPS = 14;

function grainCorrelation(silver: boolean, scale: number) {
  const parts = silver ? SILVER_GRAINS : DYE_CLOUDS;
  return parts.flatMap(([a,x])=>parts.map(([b,y])=>({share: a*b, um: Math.hypot(x,y)*scale})));
}

function betweenPixels(awayUm: number, pitch: number, sigma: number) {
  // source: Simpson's rule on each slope of the triangle that two pixels make
  const steps = 2*Math.max(4,Math.ceil(2*pitch/sigma));
  let sum = 0;
  for (let i=1-steps;i<steps;i++) sum += (i%2 ? 4 : 2)*(1-Math.abs(i)/steps)*Math.exp(-.5*((awayUm+i*pitch/steps)/sigma)**2);
  return sum/(3*steps*sigma*Math.sqrt(2*Math.PI));
}

function apertureVariance(parts: ReturnType<typeof grainCorrelation>) {
  const steps = 256;
  let sum = 0;
  for (let i=0;i<steps;i++) {
    const r = (i+.5)/steps, overlap = Math.acos(r)-r*Math.sqrt(1-r*r);
    for (const {share,um} of parts) sum += share*Math.exp(-.5*(r*APERTURE_UM/um)**2)/(um*um)*r*overlap;
  }
  return sum*8/(steps*Math.PI**2);
}

// source: the grain of the film averaged over square pixels, 1 through the aperture of its rating: the filter whose square is the power of that average, by the theorem of Wiener and Khinchin
export function grainKernel(pitch: number, silver: boolean, scale=1) {
  const parts = grainCorrelation(silver,scale), widest = Math.max(...parts.map(part=>part.um));
  const radius = Math.min(MOST_TAPS,Math.ceil((silver ? SILVER_REACH_UM : DYE_REACH_UM)*scale/pitch));
  const reach = Math.ceil(1+6*widest/pitch), half = Math.max(16,reach+radius);
  const wave = Array.from({length: 2*half},(_,i)=>Math.cos(Math.PI*i/half));
  const wrapped = (u: number, n: number) => wave[u*n%(2*half)]!;
  const spectra = parts.map(({um})=>{
    const rows = Array.from({length: reach+1},(_,n)=>(n ? 2 : 1)*betweenPixels(n*pitch,pitch,um));
    return Array.from({length: half+1},(_,u)=>rows.reduce((sum,v,n)=>sum+v*wrapped(u,n),0));
  });
  const norm = 1/Math.sqrt(apertureVariance(parts)), share = (u: number) => (u && u<half ? 1 : .5)/half;
  const along = Array.from({length: half+1},(_,u)=>{
    const amplitude = Array.from({length: half+1},(_,v)=>
      share(v)*Math.sqrt(Math.max(0,parts.reduce((sum,part,i)=>sum+part.share*spectra[i]![u]!*spectra[i]![v]!,0))));
    return Array.from({length: radius+1},(_,y)=>amplitude.reduce((sum,v,i)=>sum+v*wrapped(i,y),0));
  });
  const weights = new Float32Array(radius*radius+1), met = new Uint8Array(weights.length);
  for (let y=0;y<=radius;y++) for (let x=0;x<=y;x++) {
    const r2 = x*x+y*y;
    if (r2>=weights.length) continue;
    const weight = norm*along.reduce((sum,row,u)=>sum+share(u)*wrapped(u,x)*row[y]!,0);
    weights[r2]! += (weight-weights[r2]!)/++met[r2]!;
  }
  return {radius, weights};
}

// source: data/parts/ageing.json, radiation and thermal fog, toe speed and contrast loss
export function aged(stock: Medium, hd: number[][], frame: Pick<FilmFrame,'ageYears'|'storageC'|'doseMRPerYear'>, mono: boolean) {
  const curve = (c: number) => (x: number) => sample(hd,x,mono ? 1 : c+1);
  const years = frame.ageYears ?? 0;
  const rates = (ageing as Record<string,unknown>)[stock.impl] as {kJPerMol:number;fog:number[];speedStops:number[];gamma:number[]} | undefined;
  if (!(years > 0) || stock.instant || !rates) return (x: number) => [0,1,2].map(c => curve(c)(x));
  const thermal = years*Math.exp((stock.ageing?.kJPerMol ?? rates.kJPerMol)*1000/gasConstantJMolK*(1/(ageing.referenceC+273.15)-1/((frame.storageC ?? ageing.defaultStorageC)+273.15)));
  const speed = .8/stock.params.iso, r = ageing.radiation;
  const radiation = r.flash*(stock.params.iso/400)**r.isoPower*((frame.doseMRPerYear ?? r.doseMRPerYear)/r.doseMRPerYear)*years*speed;
  const layers = [0,1,2].map(c => {
    const d = curve(mono ? 0 : c), unexposed = d(-9);
    const target = rates.fog[c]!*thermal;
    let lo = -12, hi = 3;
    for (let i=0;i<40;i++) { const mid=(lo+hi)/2; if (Math.abs(d(mid)-unexposed)<target) lo=mid; else hi=mid; }
    const flash = radiation+(target>0 ? 10**lo : 0);
    const shift = rates.speedStops[c]!*thermal*Math.LOG10E*Math.LN2, gamma = rates.gamma[c]!**thermal;
    const base = d(Math.log10(flash || 1e-30));
    return (x: number) => base+gamma*(d(Math.log10(10**(x-shift)+flash))-base);
  });
  return (x: number) => layers.map(f => f(x));
}

export function midGamma(stock: Medium, hd = stock.hd) {
  const x = Math.log10(8.125/stock.params.iso);
  return [1,2,3].map(c=>{
    const g = (sample(hd,x+.3,c)-sample(hd,x-.3,c))/.6;
    return Math.abs(g)<.05 ? Math.sign(g || 1)*.05 : g;
  });
}

export function grainSeed(frame: number, exposure: number) {
  if (!exposure) return frame;
  let h = (Math.imul(exposure|0, 0x9e3779b1) ^ (frame >>> 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) & 0xffffff;
}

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
const doubleGaussGhostTint = coating(1.699).map((r,i)=>r*rear[i]!) as [number, number, number];
// source: ESTIMATE, generic multi-coated non-Double-Gauss ghost balance
const genericGhostTint: readonly [number, number, number] = [.65, 1, .8];

function lensGhostProfile(
  lens: { fRange?: number[]; blades?: number },
  cine: boolean,
  override?: GhostOpticsOverride,
): GhostOpticsOverride {
  if (override) return override;
  const doubleGaussPupil = !cine && (lens.fRange?.[0] ?? 99) <= 2 && (lens.blades ?? 0) >= 5;
  return {
    doubleGaussPupil,
    ghostTint: doubleGaussPupil ? doubleGaussGhostTint : genericGhostTint,
    raySlope: -1.19545,
    rayInterceptUm: 904.6,
  };
}

function borrowedGrain(data: Float32Array, stock: Medium, reversal: boolean) {
  const p = stock.params;
  // source: measured 5219 grain envelope about net D=1
  const reference = filmDevice('vision3_500t_remjet').stock.grain!;
  data[slotOffset(FILM_SLOT.reversalAndStops, 3)] = 1;
  const baseOffset = slotOffset(FILM_SLOT.baseDensity);
  for (let i=0;i<=256;i++) writeSlot(data, FILM_SLOT.grainTableStart + i, ...reference.map((rows,c)=>{
    const start = rows[0]![0]!;
    const net = i/64-(reversal ? 0 : data[baseOffset + c]!);
    return .001*p.rms[c]!*sample(rows,start+net)/sample(rows,start+1);
  }));
}

const tables = new WeakMap<Medium,Map<string,Float32Array<ArrayBuffer>>>();
function stockTables(id: FilmId) {
  const {stock,mono,reflection,print,reader} = filmDevice(id);
  const key = print ? 'print' : reader?.printHalf ? 'lab' : 'plain';
  let variants = tables.get(stock);
  if (!variants) tables.set(stock,variants = new Map());
  const cached = variants.get(key);
  if (cached) return cached;
  const data = new Float32Array(4 * FILM_CFG_ROWS);
  const silver = mono && !stock.chromogenic;
  const reversal = isReversalMedium(stock);
  const hd = mono || reflection ? stock.hd : analyticalHD(stock);
  const density = aged(stock,hd,{},mono);
  writeSlot(data, FILM_SLOT.baseDensity, ...density(-5));
  data[slotOffset(FILM_SLOT.reversalAndStops, 3)] = Number(!!stock.grain?.length);
  const grain = stock.grain;
  if (!silver && !reflection && !grain?.length) borrowedGrain(data,stock,reversal);
  if (grain?.length) {
    for (let i=0;i<=256;i++) writeSlot(data, FILM_SLOT.grainTableStart + i, ...grain.map(rows=>sample(rows,i/64)));
  }
  if (!reflection && !mono) configureReader(data,stock,print);
  if (!reflection && !mono && !print && !reader?.printHalf && stock.scan?.balance !== false) {
    const grey = scanGrey(stock,hd);
    if (grey && reversal) {
      const mean = Math.cbrt(grey[0]!*grey[1]!*grey[2]!);
      writeSlot(data, FILM_SLOT.scanBalance, ...grey.map(g=>mean/g), 2);
    } else if (grey) {
      const mean = (grey[0]!+grey[1]!+grey[2]!)/3;
      writeSlot(data, FILM_SLOT.scanBalance, ...grey.map(g=>g-mean+.59), 1);
    }
  }
  if (!reflection && !mono && !print && !reader?.printHalf) writeSlot(data, FILM_SLOT.scanBlack, stock.scan?.black ?? 0, 0, 0, 0);
  const k = stock.interimage?.k;
  if (k && !mono && !reflection) {
    for (let i=0;i<3;i++) writeSlot(data, FILM_SLOT.interimageStart + i, ...[0,1,2].map(j=>i===j ? 0 : k[i]![j]!), i ? 0 : 1);
    writeSlot(data, FILM_SLOT.interimageGamma, ...midGamma(stock,hd));
  }
  for (let i=0;i<=256;i++) writeSlot(data, FILM_SLOT.hdCurveStart + i, ...density(i/32-5));
  variants.set(key,data);
  return data;
}

export function prepareFilmStock(id: FilmId) {
  const prepare = () => { stockTables(id); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prepare,{timeout: 80});
  else prepare();
}

export function highlightRoom(stock: Medium, mono: boolean) {
  const c = mono ? 1 : 2, key = Math.log10(9.8/stock.params.iso), grey = sample(stock.hd,key,c), last = stock.hd.at(-1)!;
  const bright = last[c]!, whole = Math.abs(bright-grey);
  for (let stops=1;stops<6.5;stops+=.25) if (Math.abs(sample(stock.hd,key+stops*Math.LOG10E*Math.LN2,c)-bright)<=.1*whole) return Math.max(1.5,stops);
  return 6.5;
}

export function contrast(stock: Medium, mono: boolean): number {
  const c = mono ? 1 : 2; let most = 0;
  for (let i=1;i<stock.hd.length;i++) most = Math.max(most, Math.abs((stock.hd[i]![c]!-stock.hd[i-1]![c]!)/(stock.hd[i]![0]!-stock.hd[i-1]![0]!)));
  return most;
}
export const steep = (stock: Medium, mono: boolean) => contrast(stock,mono)>=2;
// source: accepted prints of 12 Dec (neg 0.05–1.05, slide 1.4–1.8 stops)
const PRINT_AIM = .6, SLIDE_AIM = 1.6;

export function filmParameters(frame: FilmFrame, width: number, height: number) {
  const {lens,body,stock,reflection,mono,reader,cine,print} = filmDevice(frame.id);
  const {params:p} = stock;
  const view = viewExtentMm(stock, body.formatMm!, frame.presentation);
  const fit = view === body.formatMm ? Math.min : Math.max;
  const pitch = fit(view[0]! / width, view[1]! / height)*1000/frame.crop;
  const diagonal = Math.hypot(...body.formatMm!)*500;
  const lo = frame.unlockOptics ? Math.min(frame.fNumber,lens.fRange![0]!) : lens.fRange![0]!;
  const hi = frame.unlockOptics ? Math.max(frame.fNumber,lens.fRange![1]!) : lens.fRange![1]!;
  const seconds = Math.max(body.shutterS![0]!, frame.seconds);
  const f = frame.unlockOptics ? frame.fNumber : cine ? Math.max(lo,Math.min(hi,frame.fNumber)) : lo === hi ? lo : filmStop(lens, frame.fNumber);
  if (![pitch, seconds, f, frame.cdPerUnit].every(v => v > 0 && Number.isFinite(v)) ||
      f < lo || f > hi || frame.skyCd < 0) broken('Invalid film exposure');
  const data = stockTables(frame.id).slice();
  const silver = mono && !stock.chromogenic;
  const reversal = isReversalMedium(stock);
  const ghost = lensGhostProfile(lens, cine, frame.ghostOptics);
  // source: ESTIMATE, cloud variance ∝ ISO from 400T reference
  const scale = reflection || silver ? 1 : Math.sqrt((1+p.iso/400)/2);
  const {radius,weights} = grainKernel(Math.max(pitch,2),silver,scale);
  writeSlot(data, FILM_SLOT.grainKernelHeader, radius, reader?.printExponent ?? 0,
    stock.scan?.opponent ?? (print ? 1 : reader?.opponent ?? 1), +!!stock.scan?.cineon);
  if (reader?.printHalf) writeSlot(data, FILM_SLOT.printHalf, ...reader.printHalf);
  for (let i=0;i<weights.length;i++) writeSlot(data, FILM_SLOT.grainKernelWeights + i, weights[i]!);
  writeSlot(data, FILM_SLOT.gate, width, height, pitch, diagonal);
  writeSlot(data, FILM_SLOT.radiance, frame.cdPerUnit, frame.skyCd, (frame.focalMm ?? lens.focalMm!)*1000, lens.transmission!);
  const bulb = body.bulb && seconds > body.shutterS![1]!;
  const program = frame.program;
  const priority = program === 'Av' ? 2 : program === 'P' ? 3 : program === 'Auto' ? 4 : 1;
  writeSlot(data, FILM_SLOT.exposure, f, seconds, frame.automatic && (!bulb || priority > 1) ? priority : 0, +(frame.tracking || !!frame.still));
  const chem = stock.instant;
  const warm = developC(frame)-21;
  const age = chem ? effectiveAge(frame,chem) : 0;
  const tempGain = [0,1,2].map(c => (chem?.tempShift ? 10**(-chem.tempShift[c]!*warm) : 1)*
    10**(-(chem?.aging?.speed?.[c] ?? 0)*age));
  const failure = (t: number) => layerFailure(stock,t).map((g,c)=>g*tempGain[c]!);
  if (frame.automatic) for (let i=0;i<=58;i++) {
    const t=2**(i/2-10);
    writeSlot(data, FILM_SLOT.reciprocityTableStart + i, ...failure(t), Math.log2(effectiveSeconds(stock,t)));
  }
  writeSlot(data, FILM_SLOT.meterControl, frame.metering==='matrix' ? 1 : frame.metering==='spot' ? 2 : frame.metering==='highlight' ? 3 : 0,
    1, cine ? cineSeconds : 0, Number(cine && stock.times?.at(-1)?.[0]===20));
  if (!frame.unlockOptics && lens.stops) writeSlot(data, FILM_SLOT.discreteStops, lens.stops.length, ...lens.stops);
  writeSlot(data, FILM_SLOT.aperture, lo, hi, lens.blades!, lens.mechanicalEv!);
  writeSlot(data, FILM_SLOT.stock, frame.index ?? p.iso, p.criticalS, p.p, body.k!);
  writeSlot(data, FILM_SLOT.shutter, ...body.shutterS!, ...(body.meterEv ?? [0,0]));
  writeSlot(data, FILM_SLOT.focusShift, ...lens.focusShiftUm!, lens.lateralUm!);
  writeSlot(data, FILM_SLOT.mtf, ...p.mtf50, lens.aberrationUm!);
  const base = stock.base;
  writeSlot(data, FILM_SLOT.baseOptics, 2000*(base?.mm ?? 0), base?.index ?? 1.48, +(base?.backing==='none'), +ghost.doubleGaussPupil);
  // source: Double-Gauss 8 to 4 ray intercept at f/1.8
  writeSlot(data, FILM_SLOT.ghostRay, ghost.raySlope ?? -1.19545, ghost.rayInterceptUm ?? 904.6);
  writeSlot(data, FILM_SLOT.ghostColourAndAim, ...ghost.ghostTint, reversal ? SLIDE_AIM : PRINT_AIM);
  if (!chem) {
    const seed = grainSeed(frame.frame,frame.exposure ?? 0), n = frame.frameNumber ?? 0;
    const leader = n>=1 && n<=handling.leader.length ? handling.leader[n-1]! : 0;
    writeSlot(data, FILM_SLOT.defects, frame.dust ?? 0, frame.hair ?? 0, frame.scratches ?? 0, seed);
    writeSlot(data, FILM_SLOT.leaks, frame.lightPiping ?? 0, leader, frame.backingFog ?? 0, frame.pressureMarks ?? 0);
    writeSlot(data, FILM_SLOT.leakTint, ...handling.throughBase.map(w=>w*handling.flash*.8/p.iso), 0);
    writeSlot(data, FILM_SLOT.defectBounds, width*pitch/2, height*pitch/2, handling.dustDensity, handling.scratchDensity);
  }
  writeSlot(data, FILM_SLOT.flags, +reflection, +mono, lens.reflectance!**2, Number(frame.p3 ?? false));
  const hd = mono || reflection ? stock.hd : analyticalHD(stock);
  const density = aged(stock,hd,frame,mono);
  const fog = [0,1,2].map(c=>Math.abs(density(-9)[c]!-sample(hd,-9,mono ? 1 : c+1)));
  writeSlot(data, FILM_SLOT.grain, ...p.rms.map((r,c)=>r*(1+ageing.grain.perFogD*fog[c]!)), grainSeed(frame.frame,frame.exposure ?? 0));
  writeSlot(data, FILM_SLOT.baseDensity, ...density(-5));
  writeSlot(data, FILM_SLOT.reciprocity, ...failure(seconds), 1/Math.sqrt(frame.stackCount ?? 1));
  writeSlot(data, FILM_SLOT.reversalAndStops, +reversal, Math.log2(effectiveSeconds(stock,seconds)), Number(frame.perPixelFlux ?? false));
  writeSlot(data, FILM_SLOT.skyFilter, ...[0,1,2].map(c=>stock.transmission?.length ? layerBasis(stock,c,[.2,1],0).transmission : 1));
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
  writeSlot(data, FILM_SLOT.exposureLimit, 2**19, correction, highlightRoom(stock,mono), Number(!!frame.handHeld));
  if (reflection) {
    const k = stock.instant!;
    writeSlot(data, FILM_SLOT.instantDiffusion, transferSigma(k.transferUm ?? 0)*(1+(k.aging?.bloom ?? 0)*age), k.whiteUm ?? 55, k.veil ?? 0, k.veilUm ?? 2000);
  }
  if (reflection) writeSlot(data, FILM_SLOT.densityScale, 1, 1, 1, 0);
  if ((frame.ageYears ?? 0) > 0) {
    for (let i=0;i<=256;i++) writeSlot(data, FILM_SLOT.hdCurveStart + i, ...density(i/32-5));
    if (!silver && !reflection && !stock.grain?.length) borrowedGrain(data,stock,reversal);
  }
  const positive = [pitch,diagonal,frame.cdPerUnit,lens.focalMm!,lens.transmission!,
    f,seconds,lo,frame.index ?? p.iso,body.k!,...body.shutterS!,...p.mtf50,correction];
  if (!data.every(Number.isFinite) || frame.skyCd > 1e30 ||
      positive.some(value=>Math.fround(value)<2**-126) || (base && base.index<=1)) {
    broken('Invalid film calibration or exposure');
  }
  return data;
}
