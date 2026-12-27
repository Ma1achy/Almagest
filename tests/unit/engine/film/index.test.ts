import {layerFailure,reciprocityWarning,stockOptions, type FilmId} from '../../../../src/engine/film/device';
import {filmCamera} from '../../../../src/engine/film/camera';
import {cameraFocalPx, defaultCamera} from '../../../../src/core/camera/state';

import {it, expect} from 'vitest';
import documents from '../../../../data/devices/film.json';
import {compileDevice, filmDevice, sample, effectiveSeconds, grainTable, layerBasis} from '../../../../src/engine/film/device';
import {filmParameters,grainKernel,transfer} from '../../../../src/engine/film/parameters';
import {compileBandLut} from '../../../../src/makers/galaxy/spectrum/spectra';
import {makeDefaultObs} from '../../../../src/session/defaults';

it('requires a complete, ordered transmission or reflection chain', () => {
  const doc = structuredClone(documents[0]!);
  doc.stages[3]!.part = 'print';
  expect(() => compileDevice(doc)).toThrow();
  doc.stages.splice(3, 1);
  expect(() => compileDevice(doc)).toThrow();
  doc.stages.pop();
  expect(() => compileDevice(doc)).toThrow();
});

it('reaches nominal speed and the box-speed development contrast', () => {
  for (const id of ['cinestill','trix'] as const) {
    const {stock, mono} = filmDevice(id);
    const x = Math.log10((mono ? .8 : Math.SQRT2)/stock.params.iso);
    const net = (x: number) => sample(stock.hd,x) - sample(stock.hd,-5);
    expect(net(x)).toBeCloseTo(mono ? .1 : .15, 3);
    // Kodak's box-speed development (F-4017 p.7, T-MAX Developer 6 min,
    // CI 0.56) gives 0.67 D over the ISO 6 1.3 log H interval, not the
    // 0.80 of ISO 6 development: the curve is the datasheet's (2026 audit).
    if (mono) expect(net(x+1.3)-net(x)).toBeCloseTo(.67, 2);
  }
});

it('matches F-4017 time compensation to within a sixth of a stop', () => {
  for (const [i,t] of [2,50,1200].entries()) {
    const effective = effectiveSeconds(filmDevice('trix').stock,t);
    expect(Math.abs(Math.log2(effective/10**i)/.72)).toBeLessThan(1/6);
  }
  expect(grainTable[64]).toBe(1);
});

it('integrates one reference lux second on each layer', () => {
  const grid = Array.from({length:501}, (_,i) => (250+i)/1000);
  for (const id of ['portra','ektar','cinestill','trix','instant','pro_400h'] as const) {
    const {stock} = filmDevice(id as FilmId);
    const a = 14387769/stock.params.kelvin;
    for (let c=0;c<3;c++) {
      const {weights} = layerBasis(stock,c,grid,0);
      const h = weights.reduce((sum,w,i) => sum + w*(555/(250+i))**3 *
        Math.expm1(a/555)/Math.expm1(a/(250+i)),0);
      expect(h).toBeCloseTo(1,6);
    }
  }
});


it('gives Fuji 4th-layer stocks a negative red lobe near 510 nm only', () => {
  const grid = Array.from({length:501}, (_,i) => (250+i)/1000);
  const red = (id: string) => layerBasis(filmDevice(id as FilmId).stock,0,grid,0).weights;
  const lobe = red('pro_400h');
  expect(Math.min(...lobe.slice(250,265))).toBeLessThan(0);
  expect(lobe.slice(310).every(w=>w>=0)).toBe(true);
  expect(red('fujicolor_c200').every(w=>w>=0)).toBe(true);
});

it('compiles film responses independently of the selected telescope filters', () => {
  const obs = {...makeDefaultObs(),presentMode:1 as const,filmDevice:'portra' as const};
  const first = compileBandLut(obs);
  const second = compileBandLut({...obs,surveyPreset:'custom_lambda',halphaNarrowbandWeight:100});
  expect(first.lut).toEqual(second.lut);
  expect(first.lut.every(Number.isFinite)).toBe(true);
  expect(compileBandLut({...obs,filmDevice:'trix'}).kExt[0]).not.toBe(first.kExt[0]);
  const [r,g,b] = compileBandLut({...obs,filmDevice:'trix'}).kExt;
  expect([r,b]).toEqual([g,g]);
});

it('uses a fixed SX-70 aperture and refuses impossible AE-1 settings', () => {
  const frame = {id:'instant' as const,cdPerUnit:1,skyCd:0,seconds:5,fNumber:1.4,
    automatic:true,tracking:false,crop:1,frame:0};
  const data = filmParameters(frame,1000,1000);
  expect(data[2]).toBe(79);
  expect(data[8]).toBe(8);
  expect(filmParameters(frame,1000,500)[2]).toBe(79);
  const bulb = filmParameters({...frame,id:'portra',fNumber:2.8},1000,1000);
  expect(bulb[2]).toBe(24);
  expect(bulb[10]).toBe(0);
  expect(() => filmParameters({...frame,id:'portra'},1000,1000)).toThrow();
});

it('finishes transfer at room temperature; heat cuts the slowest dye short', () => {
  expect(transfer(21,undefined).slice(0,3).every(f => Math.abs(f-1)<1e-9)).toBe(true);
  const hot = transfer(35,undefined), cold = transfer(10,undefined);
  expect(hot[0]!).toBeLessThan(hot[2]!);
  expect(cold[0]!).toBeGreaterThan(hot[0]!);
  expect(transfer(21,0)[3]).toBeGreaterThan(.3);
});

it('keeps the FD field fixed through a dolly and in fly mode', () => {
  for (const orbitDistance of [5,50]) {
    const camera = filmCamera({...defaultCamera(1500,1000),orbitDistance},'portra');
    expect(camera.focalLength_mm).toBe(50);
    expect(cameraFocalPx(camera)).toBeCloseTo(1500*50/36);
    expect(cameraFocalPx({...camera,mode:'fly'})).toBeCloseTo(1000*50/24);
    expect(cameraFocalPx(filmCamera(camera,'portra',2))).toBeCloseTo(2*1500*50/36);
  }
});

it('compiles finite exposures and spectral tables for every exposed stock', () => {
  for (const id of Object.values(stockOptions) as FilmId[]) {
    // Instant bodies have slow fixed or narrow apertures.
    const data = filmParameters({id,cdPerUnit:1,skyCd:.0002,seconds:1200,fNumber:Math.max(2,filmDevice(id).lens.fRange![0]!),
      automatic:false,tracking:true,crop:1,frame:0},900,600);
    expect(data.every(Number.isFinite),id).toBe(true);
    expect(data[17],id).toBeGreaterThan(0);
    const lut = compileBandLut({...makeDefaultObs(),presentMode:1,filmDevice:id});
    expect(lut.lut.every(Number.isFinite),id).toBe(true);
  }
});

it('uses the published Acros plateau and HP5 power, and reverses slides', () => {
  const acros = filmDevice('acros_100_ii').stock;
  expect(effectiveSeconds(acros,90)).toBeCloseTo(90);
  expect(effectiveSeconds(acros,1000*Math.SQRT2)).toBeCloseTo(1000);
  expect(effectiveSeconds(filmDevice('ilford_hp5_plus').stock,16**1.31)).toBeCloseTo(16);
  for (const id of ['velvia_50','ektachrome_e100'] as const) {
    const {hd} = filmDevice(id).stock;
    expect(sample(hd,-2)).toBeGreaterThan(sample(hd,0));
  }
});

it('preserves filter losses and separates near-IR, red and green', () => {
  const grid = Array.from({length:601},(_,i)=>(300+i)/1000);
  const rolled = layerBasis(filmDevice('rollei_infrared_400').stock,0,grid,0);
  expect(rolled.restUm).toBeGreaterThan(.7);
  expect(rolled.weights[250]).toBe(0);
  expect(rolled.weights.reduce((a,b)=>a+b)).toBeLessThan(.2);
  const bands = [0,1,2].map(c=>layerBasis(filmDevice('aerochrome_1443').stock,c,grid,0).restUm);
  // The IR trace also has a visible lobe. Test an actual 800 nm stimulus.
  expect(bands[0]).toBeGreaterThan(bands[1]!);
  const response = [0,1,2].map(c=>layerBasis(filmDevice('aerochrome_1443').stock,c,grid,0).weights[500]);
  expect(response[0]).toBeGreaterThan(0);
  expect(response.slice(1)).toEqual([0,0]);
  expect(bands[1]).toBeGreaterThan(bands[2]!);
});

it('uses physical prime focus geometry and a fixed 100 mm entrance pupil', () => {
  const camera = filmCamera(defaultCamera(1500,1000),'prime1000');
  expect(cameraFocalPx(camera)).toBeCloseTo(1500*1000/36);
  const params = filmParameters({id:'prime1000',seconds:90,automatic:false,fNumber:1.8,
    cdPerUnit:1,skyCd:0,tracking:true,crop:1,frame:0},1500,1000);
  expect(params[8]).toBe(10);
  expect(params[2]).toBe(24);
});

it('references AR-5 to filtered daylight without losing the near-IR record', () => {
  const stock = filmDevice('aerochrome_1443').stock;
  const grid = Array.from({length:601},(_,i)=>(300+i)/1000);
  const signals = [0,1,2].map(c=>{
    const layer = layerBasis(stock,c,grid,0);
    expect(layer.transmission).toBeCloseTo(1,6);
    return layer.weights.reduce((v,w,i)=>v+w*(i>=400 ? .5 : .05),0);
  });
  expect(signals[0]!).toBeGreaterThan(4*signals[1]!);
});

it('keeps integral silver achromatic and separates clearing from colour transfer', () => {
  const bw = filmDevice('sx70_bw');
  expect(bw.mono && bw.reflection).toBe(true);
  expect(sample(bw.stock.hd,-2)).toBeGreaterThan(sample(bw.stock.hd,-1));
  expect(filmDevice('time_zero').stock.params.iso).toBe(150);
  expect(transfer(21,0,'time_zero')[3]).toBeGreaterThan(.3);
  expect(transfer(21,1,'time_zero')[0]).toBeGreaterThan(.6);
  expect(transfer(21,5,'time_zero')[0]).toBeGreaterThan(.93);
});

it('uses conditioned plate passbands once and preserves redscale crossover', () => {
  const j = filmDevice('iiia_j').stock;
  const f = filmDevice('iiia_f').stock;
  expect(j.logSensitivity[0]!.at(-1)![0]).toBeLessThan(f.logSensitivity[0]![0]![0]!);
  expect(effectiveSeconds(filmDevice('tp4415').stock,4200)).toBe(4200);
  expect(filmDevice('harman_red').stock.preserveCrossover).toBe(true);
  expect(filmDevice('turquoise').stock.logSensitivity[0]).toEqual(filmDevice('gold_200').stock.logSensitivity[2]);
});

it('changes the chart reader independently of Portra chemistry', () => {
  const original = filmDevice('portra');
  const lab = filmDevice('portra_lab');
  expect(lab.stock).toBe(original.stock);
  expect(lab.reader?.printExponent).toBeGreaterThan(0);
  expect(lab.reader?.printHalf?.every(x=>x>0)).toBe(true);
});

it('reproduces the measured mid-band shape of the silver and dye scan proxies', () => {
  for (const silver of [false,true]) {
    const {radius,weights} = grainKernel(6,silver);
    const power = (frequency:number) => {
      let response = 0;
      for (let y=-radius;y<=radius;y++) for (let x=-radius;x<=radius;x++) {
        response += (weights[x*x+y*y] ?? 0)*Math.cos(2*Math.PI*x*.006*frequency);
      }
      return response**2;
    };
    const reference = silver ? [.563,.272,.125] : [1.646,.448,.028];
    for (const [i,frequency] of [17.5,27.5,37.5].entries()) {
      expect(Math.abs(power(frequency)/power(7.5)/reference[i]!-1)).toBeLessThan(.25);
    }
  }
});

it('uses the guide chart assignments without altering the underlying exposure curves', () => {
  const bands = filmDevice('gold_200').stock.logSensitivity;
  expect(filmDevice('purple').stock.logSensitivity).toEqual([bands[0],bands[2],bands[1]]);
  expect(filmDevice('metropolis').stock.logSensitivity).toEqual(bands);
  for (const id of ['purple','turquoise','metropolis','ektar'] as const) {
    const profile = filmDevice(`${id}_lab`);
    expect(profile.stock).toBe(filmDevice(id).stock);
    expect(profile.reader?.printHalf?.every(x=>x>0)).toBe(true);
  }
});

it('keeps absolute Kodak chart axes and the grain and resolution order',()=>{
  const p = (id:FilmId)=>filmDevice(id).stock.params;
  expect(filmDevice('portra').stock.hd[0]).toEqual([-3.4,.22068,.64656,.86734]);
  expect(filmDevice('ektar').stock.hd[0]).toEqual([-2.8,.20992,.63484,.8493]);
  expect(p('tmax_100').mtf50[0]).toBeGreaterThan(120);
  expect(p('tmax_100').mtf50[0]).toBeGreaterThan(p('tmax_p3200').mtf50[0]!);
  const rms = (['ektar','portra_160','portra','gold_200','superia_xtra_400'] as const)
    .map(id=>p(id).rms[0]!);
  expect(rms.every((v,i)=>!i||v>rms[i-1]!)).toBe(true);
});

it('applies differential failure even when no time adjustment is required',()=>{
  const e=filmDevice('ektachrome_e100').stock;
  expect(effectiveSeconds(e,120)).toBe(120);
  const [r,g]=layerFailure(e,120);
  expect(Math.log10(g!/r!)).toBeCloseTo(.10);
  const v=filmDevice('velvia_50').stock;
  const a=layerFailure(v,32);
  expect(Math.log10(a[1]!/a[0]!)).toBeCloseTo(.125);
  expect(reciprocityWarning(v,64)).toMatch(/Not recommended/);
  expect(reciprocityWarning(e,121)).toMatch(/Estimated/);
});

it('normalises K-14 dye traces in their own Status A bands',()=>{
  const cfg=filmParameters({id:'kodachrome_64',frame:0,cdPerUnit:1,skyCd:0,
    seconds:1,fNumber:1.8,automatic:false,tracking:false,crop:1},640,480);
  for(const [channel,band] of [25,14,5].entries()){
    const curve=Array.from({length:31},(_,i)=>cfg[(273+i)*4+channel]!);
    expect(curve[band]).toBeCloseTo(1);
    expect(Math.max(...curve)).toBeLessThan(1.1);
  }
});

it('meters tracked plate and reversal midtones on their measured curves',()=>{
  for(const id of ['tp4415','iiia_j','ektachrome_eir','kodachrome_64'] as const){
    const {stock,body,mono}=filmDevice(id);
    const cfg=filmParameters({id,frame:0,cdPerUnit:1,skyCd:0,seconds:1,fNumber:1.8,
      automatic:true,program:'Auto',tracking:true,crop:1},640,480);
    const h=cfg[465*4+1]!*Math.PI/4*body.k!/stock.params.iso;
    expect(sample(stock.hd,Math.log10(h),mono?1:2)).toBeCloseTo(
      mono ? sample(stock.hd,-5)+.7 : -Math.log10(.18),4);
  }
});

it('validates f32 exposure inputs and uploads manual reciprocity in stops', () => {
  const frame = {id:'portra' as const,cdPerUnit:1,skyCd:0,seconds:360000,fNumber:1.8,
    automatic:false,tracking:true,crop:1,frame:0};
  const data = filmParameters(frame,320,480);
  expect(data[14*4+1]).toBeCloseTo(Math.log2(effectiveSeconds(filmDevice(frame.id).stock,frame.seconds)),5);
  for (const field of [{skyCd:NaN},{index:0},{index:1e-40},{cdPerUnit:1e40},{seconds:Infinity}]) {
    expect(()=>filmParameters({...frame,...field},320,480)).toThrow();
  }
});
