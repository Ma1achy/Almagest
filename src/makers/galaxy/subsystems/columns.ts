import { f16BitsToF32 } from '../procedural-half';
import { Word, SOURCE_FLOATS } from '../types';
import type { SourceWriter } from './writer';
import type { GalaxyStructureContext } from './galaxy-field';
import { emitFractalDustSubsystem as emitS0Dust } from './s0-dust';
import { absorbedLuminosity } from '../physics/dust-budget';
import { bins, radialPair } from '../physics/gas/gas-field';
import { bolometricUvNirPerLr } from '../spectra';
import { emitFractalDustSubsystem } from './fractal-dust';

export function sampleColumns(writer: SourceWriter, ctx: GalaxyStructureContext, count: number, exactBudgetMode: boolean,
  resolvedStarLum1e6LsunR: number, light: { resolved: number; field: number; fieldAge: number },
  fieldSlot?: (index: number) => boolean) {
  const { gas, params } = ctx;
  const annuli = new Float64Array(gas ? bins : 0);
  const restoreField = fieldSlot && light.field > 0 ? light.resolved / light.field : 0;
  let totalBolStellar = 0;
  for (let i = 0; i < writer.count; i++) {
    const o = i * SOURCE_FLOATS;
    const logAmp = writer.buf[o + Word.log_amp] ?? -20;
    if (logAmp < -16) continue;
    let lr = logAmp > 20 ? logAmp : Math.log1p(Math.exp(logAmp));
    if (restoreField && fieldSlot!(i)) lr *= 1 + restoreField;
    const bits = writer.words[o + Word.spec01]!;
    const u0Age = f16BitsToF32(bits & 0xffff), u1LogZ = f16BitsToF32(bits >>> 16);
    const bol = lr * bolometricUvNirPerLr(u0Age, u1LogZ, writer.buf[o + Word.dust_or_neb] ?? 0);
    totalBolStellar += bol;
    if (gas) {
      const x = writer.buf[o]!, y = writer.buf[o + 1]!;
      const r = Math.hypot(x, y) * gas.kpcPerUnit;
      const { a, f } = radialPair(gas.tables, r);
      const index = a.index;
      annuli[index]! += (1 - f) * bol;
      annuli[index + 1]! += f * bol;
    }
  }
  const reserved = restoreField ? 0 : resolvedStarLum1e6LsunR * bolometricUvNirPerLr(light.fieldAge, 0, 0);
  totalBolStellar += reserved;

  const meanAbsFrac =
    1.0 - Math.exp(-0.82 * Math.min(Math.max(params.dust, 0), 1.6));
  if (gas) {
    const t = gas.tables;
    const tail = (r: number) => (1 + r / gas.model.rd) * Math.exp(-r / gas.model.rd);
    t.rings.forEach((a, i) => { annuli[i]! += reserved * (tail(a.lo) - (i + 1 === bins ? 0 : tail(a.hi))); });
  }
  const balance = gas ? absorbedLuminosity(annuli, gas) : null;
  const absorbedBol = balance?.absorbed ?? totalBolStellar * meanAbsFrac;

  const dustColumnBudget = ctx.useDustColumn
    ? emitFractalDustSubsystem(writer, ctx, count, absorbedBol, exactBudgetMode) : 0;
  if (!ctx.useDustColumn) emitS0Dust(writer, ctx, count, absorbedBol, exactBudgetMode);
  return { balance, absorbedBol, dustColumnBudget };
}
