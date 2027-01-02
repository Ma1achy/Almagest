import { relativeFrequencyWeight } from '../../../../core/physics/light/planck';
import { broken } from '../../../../core/result';
import { filmDevice, layerBasis, type FilmId } from '../../../../makers/cosmos/galaxy/spectrum/film-device';
import { INSTANT_CFG_ROWS, INSTANT_SLOT, writeSlot } from '../layout';
import { clockExponent, developC, development, effectiveAge, type Defect, type FilmFrame } from '../parameters';
import type { Spread } from '../../../../makers/cosmos/galaxy/spectrum/film-device';

export const leakFamilies = ['door_seal','advance','end_of_roll','red_window','toy','bellows',
  'ejection','xray','expired'] as const;
export type LeakFamily = typeof leakFamilies[number];

export function leakColour(id: FilmId, kelvin: number) {
  const {stock} = filmDevice(id);
  const grid = Array.from({length:451},(_,i)=>(300+i)/1000);
  const h = [0,1,2].map(c => layerBasis(stock,c,grid,0).weights
    .reduce((s,w,i)=>s+w*relativeFrequencyWeight(grid[i]!, kelvin),0));
  return h.map(v=>v/h[1]!);
}

export const instantRows = INSTANT_CFG_ROWS;
export function instantParameters(frame: FilmFrame) {
  const {stock, body, mono, reflection} = filmDevice(frame.id);
  const data = new Float32Array(4 * instantRows);
  const k = stock.instant;
  const leak = body.leak as {family:string;strength:number;probability:number;idleS:number;kelvin:number;doseLuxS?:number;width?:number;baseSide?:number;side?:number} | undefined;
  const userLeak = frame.leak ?? (leak ? 1 : 0);
  const family = frame.leakStyle ?? leak?.family ?? 'door_seal';
  const code = leakFamilies.indexOf(family as LeakFamily);
  if (code < 0) broken('Unknown light-leak style');
  const ageYears = k ? effectiveAge(frame,k) : 0;
  const opacity = family === 'ejection' && k ? ejectionTransmission(frame) : 1;
  const own = leak && family === leak.family ? leak.strength : family==='ejection' || code >= 7 ? 1 : 1e-4;
  const shield = family === 'ejection' && k ? 1-.98*Math.min(1,Math.max(0,frame.shield ?? 0)) : 1;
  const strength = userLeak*own*opacity*shield;
  const spreadGain = Math.max(0, frame.spread ?? 1);
  const s: Spread = {...k?.spread, ...(body as {spread?: Spread}).spread};
  const user = (d: Defect) => Math.max(0, frame.defects?.[d] ?? 1)*spreadGain;
  const pull = (s.pull ?? 0)*Math.abs(Math.log(Math.max(.05,frame.pullSpeed ?? 1)));
  const aging = k?.aging ?? {};
  const deficit = Math.min(1.6, ((s.shortfall ?? 0)*user('gaps') + (aging.shortfall ?? 0)*ageYears*spreadGain) + .5*pull*user('gaps'));
  const spreadOn = !!k && (reflection || spreadGain > 0 || ageYears > 0 || !!k.crosstalk || !!k.tone || !!k.trap);
  writeSlot(data, INSTANT_SLOT.controls, +(strength > 0), spreadGain, +(!!k && reflection), frame.frame);
  writeSlot(data, INSTANT_SLOT.gateHalfUm, body.formatMm![0]!*500, body.formatMm![1]!*500, +mono, +spreadOn);
  writeSlot(data, INSTANT_SLOT.leakSpec, code, strength, leak?.idleS ?? 1, leak?.probability ?? 1);
  const back = mono ? 0 : leak?.baseSide ?? (['door_seal','red_window','toy','advance','end_of_roll'].includes(family) ? .6 : 0);
  const colour = strength > 0 ? leakColour(frame.id, leak?.kelvin ?? 2900).map((w,c)=>w*(1-back+back*[1,.35,.06][c]!)) : [0,0,0];
  writeSlot(data, INSTANT_SLOT.leakColour, ...colour, leak?.doseLuxS ?? .02);
  writeSlot(data, INSTANT_SLOT.leakWidth, leak?.width ?? .15, leak && family === leak.family ? leak.side ?? 0 : 0);
  if (!k) return data;
  const m = k.crosstalk ?? [[1,0,0],[0,1,0],[0,0,1]];
  writeSlot(data, INSTANT_SLOT.crosstalkRow0, ...m[0]!, k.trap?.loss ?? 0);
  writeSlot(data, INSTANT_SLOT.crosstalkRow1, ...m[1]!, k.trap?.um ?? 3000);
  writeSlot(data, INSTANT_SLOT.crosstalkRow2, ...m[2]!, ((s.streak ?? 0)+pull)*user('streak'));
  const contrast = Math.max(0, 1-(aging.contrast ?? 0)*ageYears);
  const heat = (k.heatFog ?? 0)*Math.max(0,developC(frame)-24);
  writeSlot(data, INSTANT_SLOT.toneAndFog, ...(k.tone ?? [1,1,1]), (aging.fog ?? 0)*ageYears+heat);
  writeSlot(data, INSTANT_SLOT.rollerAndDeficit, deficit, (s.rollerMm ?? 0)*1000, Math.min(1,(s.roller ?? 0)*user('roller')), s.spots ?? 0);
  writeSlot(data, INSTANT_SLOT.bubbleCounts, Math.round((s.bubbles ?? 0)*user('bubbles')), Math.round((s.crystals ?? 0)*user('crystals')));
  writeSlot(data, INSTANT_SLOT.unspreadColour, ...(s.unspread ?? [.12,.11,.1]));
  writeSlot(data, INSTANT_SLOT.defectWaves, Math.min(1,(s.pressure ?? 0)*user('pressure')), Math.min(2,(s.blob ?? 0)*user('blob')),
    Math.min(.6,((s.mottle ?? 0)*spreadGain+(aging.mottle ?? 0)*ageYears)*Math.max(0,frame.defects?.mottle ?? 1)), 0);
  writeSlot(data, INSTANT_SLOT.ageContrast, ...[0,1,2].map(c => contrast*Math.exp(-(aging.fade?.[c] ?? 0)*ageYears)));
  writeSlot(data, INSTANT_SLOT.ageStain, ...[0,1,2].map(c => Math.exp(-(aging.stain?.[c] ?? 0)*ageYears)));
  writeSlot(data, INSTANT_SLOT.whiteAndFlare, ...k.white, k.flare);
  if (reflection) {
    const dev = development(developC(frame), frame.developmentMin, frame.id);
    writeSlot(data, INSTANT_SLOT.veilOd, ...dev.veil, dev.veilK);
    writeSlot(data, INSTANT_SLOT.devTauAndTime, ...dev.tau, Number.isFinite(dev.t) ? dev.t : -1);
    writeSlot(data, INSTANT_SLOT.devKinetics, dev.kd, dev.a, dev.delay, clockExponent);
    // source: CHEMISTRY.md §4.4
    writeSlot(data, INSTANT_SLOT.devNorm, ...dev.norm, +(mono && k.pullS !== undefined));
    const column = (i: number) => stock.hd.map(row => row[mono ? 1 : i+1]!);
    writeSlot(data, INSTANT_SLOT.devYield, ...dev.yieldT, Math.max(...column(0))-Math.min(...column(0)));
    writeSlot(data, INSTANT_SLOT.veilHalfS, ...dev.halfS, dev.fast);
    writeSlot(data, INSTANT_SLOT.veilFastS, dev.fastS);
  } else {
    writeSlot(data, INSTANT_SLOT.devTauAndTime, 1, 1, 1, -1);
    writeSlot(data, INSTANT_SLOT.devKinetics, 0, 0, 0, clockExponent);
    writeSlot(data, INSTANT_SLOT.devNorm, 1, 1, 1, 0);
    writeSlot(data, INSTANT_SLOT.devYield, 1, 1, 1, 0);
  }
  writeSlot(data, INSTANT_SLOT.residual, ...(k.residual ?? [1,1,1]));
  writeSlot(data, INSTANT_SLOT.dmin, ...[0,1,2].map(i => Math.min(...stock.hd.map(row => row[mono ? 1 : i+1]!))));
  const sheet = stock.print;
  const mode = ['image','print','table'].indexOf(frame.presentation ?? 'image');
  if (sheet && mode > 0) {
    const edition = sheet.frames[frame.frameEdition ?? Object.keys(sheet.frames)[0]!];
    if (!edition) broken('Unknown frame edition');
    writeSlot(data, INSTANT_SLOT.printGeometry, ...sheet.sizeMm.map(v=>v*500), ...sheet.offsetMm.map(v=>v*1000));
    writeSlot(data, INSTANT_SLOT.frameEdition, ...edition, sheet.texture ?? .015);
    writeSlot(data, INSTANT_SLOT.tableMode, .30, .29, .27, mode);
    writeSlot(data, INSTANT_SLOT.edgeRagged, ...(sheet.edge ?? [.2,.18,.15]), (sheet.raggedMm ?? 0)*1000);
    const notches = (sheet.notches ?? []).slice(0,4);
    writeSlot(data, INSTANT_SLOT.sheetFlags, +!reflection, Math.round((sheet.liftoff ?? 0)*user('crystals')*(1+pull*10)), sheet.edgeFog ?? 0, notches.length);
    notches.forEach((n,i) => writeSlot(data, INSTANT_SLOT.notchStart + i, ['left','right','top','bottom'].indexOf(n.edge), n.atMm*1000, n.widthMm*1000,
      (n.shape === 'v' ? -1 : 1)*n.depthMm*1000));
    const code = sheet.codes;
    if (code) {
      writeSlot(data, INSTANT_SLOT.edgeCodeSpec, ['left','right','top','bottom'].indexOf(code.edge), code.pitchMm*1000, code.diaMm*1000, code.rows);
      writeSlot(data, INSTANT_SLOT.edgeCodeLayout, code.insetMm*1000, code.rowGapMm*1000, code.fill, 0);
    }
  }
  return data;
}

export function ejectionTransmission(frame: FilmFrame) {
  const k = filmDevice(frame.id).stock.instant!;
  const dev = development(developC(frame), undefined, frame.id);
  const loss = (k.aging?.opacifier ?? 0)*effectiveAge(frame,k);
  const od = Math.max(0, (k.opacifierOD ?? 7)-loss), low = Math.max(0, Math.min(od, (k.opacifierMinOD ?? od)-loss));
  const scale = k.opacifierS ?? Infinity, n = 64;
  let sum = 0;
  for (let i=0;i<n;i++) {
    const t = (i+.5)/n*dev.a;
    sum += 10**-(low+(od-low)/(1+(t/scale)**6));
  }
  return sum/n;
}
