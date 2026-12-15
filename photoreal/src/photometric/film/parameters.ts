import {cineSeconds} from '../../../data/devices/imax';
import {analyticalHD, configureReader, scanGrey} from './reader';
import ageing from '../../../data/parts/ageing.json';
import defects from '../../../data/parts/defects.json';
import { layerFailure, effectiveSeconds, layerBasis, filmDevice, sample, haloReturn, type FilmId, type Medium } from './device';

// One exposure, layer-equivalent linear radiances on a centred crop of the
// film gate. Kept independent of detector pixel units and display transforms.
export interface FilmFrame {
  id: FilmId;
  p3?: boolean;
  perPixelFlux?: boolean;
  cdPerUnit: number;
  skyCd: number;
  seconds: number;
  fNumber: number;
  automatic: boolean;
  program?: 'Av'|'Tv'|'P'|'Auto';
  index?: number;
  metering?: 'centre'|'whole'|'spot';
  tracking: boolean;
  stackCount?: number;
  crop: number;
  frame: number;
  temperatureC?: number;
  developmentMin?: number;
  // Expired film: years between manufacture and exposure, storage
  // temperature (C) and background dose (mR/yr). Unset = fresh.
  ageYears?: number;
  storageC?: number;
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

// Illustrative diffusion-transfer kinetics. The published time window
// constrains maturity, not the individual rate constants or colour shift.
export function transfer(temperatureC: number, minutes: number, id: string = 'instant') {
  const relativeRate = Math.exp(38000 / 8.314 * (1/294.15 - 1/(temperatureC+273.15)));
  const time = Math.min(900, minutes*60) * relativeRate;
  // Time-Zero: separate receiver clearing from diffusion and shutdown.
  // Layer times estimated from diffusion distance order. Match
  // first visibility (~10 s), strong colour (60 s), and completion (5 min).
  if (id === 'time_zero') {
    const elapsed = Math.max(0,Math.min(300,time)-8);
    const [c,m,y] = [31,28,25].map(tau=>-Math.expm1(-elapsed/tau));
    return [c!,m!,y!,Math.exp(-elapsed/15)];
  }
  if (id === 'sx70_bw') {
    const silver = -Math.expm1(-Math.min(time,600)/100);
    return [silver,silver,silver,Math.exp(-time/60)];
  }
  const shift = (temperatureC-21)/8;
  const fractions = [190,165,145].map((tau,c) =>
    -Math.expm1(-time/tau) * (1 + (c-1)*.11*shift));
  return [...fractions,Math.exp(-time/155)];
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
//   989-999  free
//   1000-1002 interimage rows; 1003 signed mid gamma              (film-stocks)
//   1004     scanner film term; 1005 scanner black point          (film-stocks)
//   1006-1007 free
//   1008-1013 halation lobes and plate share                      (film-halation)
//   1014-1019 halation return matrix rows                         (film-halation)
//   1020     instant dye/white/veil blur                          (film-instant)
//   1021-1023 free
// Raw-stock ageing (data/parts/ageing.json): radiation and thermal fog as
// an equivalent uniform flash on each layer's own curve, toe speed loss
// and contrast loss about the fogged base. Identity when fresh.
export function aged(stock: Medium, hd: number[][], frame: Pick<FilmFrame,'ageYears'|'storageC'|'doseMRPerYear'>, mono: boolean) {
  const curve = (c: number) => (x: number) => sample(hd,x,mono ? 1 : c+1);
  const years = frame.ageYears ?? 0;
  const rates = (ageing as Record<string,unknown>)[stock.impl] as {kJPerMol:number;fog:number[];speedStops:number[];gamma:number[]} | undefined;
  if (!(years > 0) || !rates) return (x: number) => [0,1,2].map(c => curve(c)(x));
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

// Shape of the support return (lamp-profile fit, commit ee39635b):
// critical ring, scattered skirt, second bounce, sub-critical and fill.
export const defaultLobes = [[.528,1.18,1/1.18,.78],[.352,1.65,1.18/1.65,.4],[.08,2.7,2/2.7,.25],
  [.03,1,.75,1],[.01,1,0,1]];

const rear = coating(1.658);
const ghostColour = coating(1.699).map((r,i)=>r*rear[i]!);

export function filmParameters(frame: FilmFrame, width: number, height: number) {
  const {lens,body,stock,reflection,mono,reader,cine,print} = filmDevice(frame.id);
  const {params:p} = stock;
  // Inscribe the viewport in the film gate. Overscan would extend
  // the SX-70 fluid-trap gradient beyond the physical edge of the print.
  const pitch = Math.min(body.formatMm![0]! / width, body.formatMm![1]! / height)*1000/frame.crop;
  const diagonal = Math.hypot(...body.formatMm!)*500;
  const lo = lens.fRange![0]!, hi = lens.fRange![1]!;
  const seconds = Math.max(body.shutterS![0]!, frame.seconds);
  const f = cine ? Math.max(lo,Math.min(hi,frame.fNumber)) : lo === hi ? lo : frame.fNumber;
  if (![pitch, seconds, f, frame.cdPerUnit].every(v => v > 0 && Number.isFinite(v)) ||
      f < lo || f > hi || frame.skyCd < 0) throw Error('Invalid film exposure');
  const data = new Float32Array(4*1024);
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
  put(1,frame.cdPerUnit,frame.skyCd,lens.focalMm!*1000,lens.transmission!);
  const bulb = body.bulb && seconds > body.shutterS![1]!;
  const program = frame.program;
  const priority = program === 'Av' ? 2 : program === 'P' ? 3 : program === 'Auto' ? 4 : 1;
  put(2,f,seconds,frame.automatic && (!bulb || priority > 1) ? priority : 0,+frame.tracking);
  // The GPU determines t after these uniforms are uploaded. Tabulate
  // reciprocity in log time so Auto never uses a stale manual duration.
  if (frame.automatic) for (let i=0;i<=58;i++) {
    const t=2**(i/2-10);
    put(471+i,...layerFailure(stock,t),Math.log2(effectiveSeconds(stock,t)));
  }
  put(470,frame.metering==='whole' ? 1 : frame.metering==='spot' ? 2 : 0,
    1, cine ? cineSeconds : 0, Number(cine && stock.times?.at(-1)?.[0]===20));
  put(3,lo,hi,lens.blades!,lens.mechanicalEv!);
  put(4,frame.index ?? p.iso,p.criticalS,p.p,body.k!);
  put(5,...body.shutterS!,...(body.meterEv ?? [0,0]));
  put(6,...lens.focusShiftUm!,lens.lateralUm!);
  put(7,...p.mtf50,lens.aberrationUm!);
  const base = stock.base;
  put(8,...haloReturn(stock),base ? 2000*base.mm/Math.sqrt(base.index**2-1) : 0);
  // Support-return lobes: [weight, outer radius / critical radius,
  // inner/outer, directional memory]. Fitted to lamp profiles; a stock
  // may override them with measured halation data.
  const lobes = stock.halation?.lobes ?? defaultLobes;
  lobes.forEach((lobe,i)=>put(1008+i,...lobe));
  put(1013,stock.halation?.plate ?? .04);
  // Support travel (µm), index, bare pressure plate and FD field model.
  put(467,2000*(base?.mm ?? 0),base?.index ?? 1.48,+(base?.backing==='none'),+(!cine && lens.focalMm===50));
  // Double-Gauss 8 -> 4 intercept and pupil radius in µm at f/1.8.
  put(468,-1.19545,904.6);
  put(469,...(!cine && lens.focalMm===50 ? ghostColour : [.65,1,.8]));
  // Independent registered scans averaged in density space.
  {
    const seed = grainSeed(frame.frame,frame.exposure ?? 0), n = frame.frameNumber ?? 0;
    const leader = n>=1 && n<=defects.leader.length ? defects.leader[n-1]! : 0;
    put(985,frame.dust ?? 0,frame.hair ?? 0,frame.scratches ?? 0,seed);
    put(986,frame.lightPiping ?? 0,leader,frame.backingFog ?? 0,frame.pressureMarks ?? 0);
    put(988,...defects.throughBase.map(w=>w*defects.flash*.8/p.iso),0);
    put(987,width*pitch/2,height*pitch/2,defects.dustDensity,defects.scratchDensity);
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
  put(12,...layerFailure(stock,seconds),1/Math.sqrt(frame.stackCount ?? 1));
  const reversal = stock.impl === 'photochemical_reversal';
  // Manual exposures use the same log-seconds convention as the Auto table.
  put(14,+reversal,Math.log2(effectiveSeconds(stock,seconds)),Number(frame.perPixelFlux ?? false),Number(!!stock.grain?.length));
  // Attenuate the reference sky through the same filter as the scene.
  put(15,...[0,1,2].map(c=>stock.transmission?.length ? layerBasis(stock,c,[.2,1],0).transmission : 1));
  const grain = stock.grain;
  if (!silver && !reflection && !grain?.length) {
    // Borrow the measured 5219 envelope shape about net D=1.
    const reference = filmDevice('vision3_500t_remjet').stock.grain!;
    data[14*4+3] = 1;
    for (let i=0;i<=256;i++) put(530+i,...reference.map((rows,c)=>{
      const start = rows[0]![0]!;
      const net = i/64-(reversal ? 0 : data[44+c]!);
      return .001*p.rms[c]!*sample(rows,start+net)/sample(rows,start+1);
    }));
  }
  if (grain?.length) {
    for (let i=0;i<=256;i++) put(530+i,...grain.map(rows=>sample(rows,i/64)));
  }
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
  put(465,Number(stock.id==='time_zero'),correction);
  if (reflection) put(13,...transfer(frame.temperatureC ?? 21, frame.developmentMin ?? 15,stock.id));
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
