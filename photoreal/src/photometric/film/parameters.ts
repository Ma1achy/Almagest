import { effectiveSeconds, filmDevice, sample, type FilmId } from './device';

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
  tracking: boolean;
  crop: number;
  frame: number;
  temperatureC?: number;
  developmentMin?: number;
}

// Illustrative diffusion-transfer kinetics. The published time window
// constrains maturity, not the individual rate constants or colour shift.
export function transfer(temperatureC: number, minutes: number) {
  const relativeRate = Math.exp(38000 / 8.314 * (1/294.15 - 1/(temperatureC+273.15)));
  const time = Math.min(900, minutes*60) * relativeRate;
  const shift = (temperatureC-21)/8;
  const fractions = [190,165,145].map((tau,c) =>
    -Math.expm1(-time/tau) * (1 + (c-1)*.11*shift));
  return [...fractions,Math.exp(-time/155)];
}

export function filmParameters(frame: FilmFrame, width: number, height: number) {
  const {lens,body,stock,reflection,mono} = filmDevice(frame.id);
  const {params:p} = stock;
  // Inscribe the viewport in the film gate. Overscan would extend
  // the SX-70 fluid-trap gradient beyond the physical edge of the print.
  const pitch = Math.min(body.formatMm![0]! / width, body.formatMm![1]! / height)*1000/frame.crop;
  const diagonal = Math.hypot(...body.formatMm!)*500;
  const lo = lens.fRange![0]!, hi = lens.fRange![1]!;
  const seconds = Math.max(body.shutterS![0]!, frame.seconds);
  const f = reflection ? lo : frame.fNumber;
  if (![pitch, seconds, f, frame.cdPerUnit].every(v => v > 0 && Number.isFinite(v)) ||
      f < lo || f > hi || frame.skyCd < 0) throw Error('Invalid film exposure');
  const data = new Float32Array(4*(16+514));
  const put = (i: number, ...values: number[]) => data.set(values, 4*i);
  put(0,width,height,pitch,diagonal);
  put(1,frame.cdPerUnit,frame.skyCd,lens.focalMm!*1000,lens.transmission!);
  const bulb = body.bulb && seconds > body.shutterS![1]!;
  put(2,f,seconds,Number(frame.automatic && !bulb),+frame.tracking);
  put(3,lo,hi,lens.blades!,lens.mechanicalEv!);
  put(4,p.iso,p.criticalS,p.p,body.k!);
  put(5,...body.shutterS!,...(body.meterEv ?? [0,0]));
  put(6,...lens.focusShiftUm!,lens.lateralUm!);
  put(7,...p.mtf50,lens.aberrationUm!);
  put(8,...p.halo,254/Math.sqrt(1.48**2-1));
  put(9,...p.rms,frame.frame);
  put(10,+reflection,+mono,lens.reflectance!**2,Number(frame.p3 ?? false));
  // Subtract the orange mask separately in each Status M channel. Anchor
  // the scanner to a fixed grey card, never to the image being scanned.
  const density = (x: number) => [0,1,2].map(c => sample(stock.hd,x,mono ? 1 : c+1));
  put(11,...density(-5));
  const reversal = stock.impl === 'photochemical_reversal';
  put(14,+reversal,stock.times?.length ? effectiveSeconds(stock,seconds) : 0,Number(frame.perPixelFlux ?? false));
  // Attenuate the reference sky through the same filter as the scene.
  const sky = [1,1,1];
  if (stock.transmission?.length) {
    for (let c=0;c<3;c++) {
      const a = 14387769/p.kelvin;
      const curve = stock.logSensitivity[c] ?? stock.logSensitivity[0]!;
      let total = 0, filtered = 0;
      for (let nm=curve[0]![0]!;nm<=curve.at(-1)![0]!;nm++) {
        const w = 10**sample(curve,nm)/nm**5/Math.expm1(a/nm);
        total += w;
        filtered += w*sample(stock.transmission,nm);
      }
      sky[c] = filtered/total;
    }
  }
  put(15,...sky);
  if (reflection) put(13,...transfer(frame.temperatureC ?? 21, frame.developmentMin ?? 15));
  put(12,...density(Math.log10(0.65*body.k!/p.iso)));
  for (let i=0;i<=256;i++) put(16+i,...density(i/32-5));
  // Neutral wedge calibration. Match each dye to the green curve
  // at equal exposure, including the toe. Restrict to increasing knots.
  if (!reflection && !mono && stock.impl === 'photochemical_negative') {
    const curves = [1,2,3].map(c => {
      const rows: number[][] = [];
      for (const row of stock.hd) {
        if (row[c]! > (rows.at(-1)?.[0] ?? -Infinity)) rows.push([row[c]!,row[2]!]);
      }
      return rows;
    });
    for (let i=0;i<=256;i++) put(273+i,...curves.map(rows=>sample(rows,i/64)));
  }
  return data;
}
