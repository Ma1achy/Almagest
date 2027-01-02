import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { Goods } from '../../../makers/built/goods/shape';
import { atPlace } from '../../run/fields/addressed';
import type { BuiltVerbAsk } from '../settlements/asked';

export type Asked = Pick<BuiltVerbAsk, 'args' | 'flags' | 'address' | 'moment' | 'take'>;
export type AskedFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

const rounded = (lines: Readonly<Record<string, number>>) => Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, Number(v.toPrecision(4))]));

export interface GoodsFound { readonly address: string; readonly moment: Moment; readonly goods: Goods }

export async function goodsAsOf(ask: Asked): Promise<Result<GoodsFound, AskedFault>> {
  const address = ask.flags.address ?? ask.address;
  if (!address) return failed({ kind: 'usage', say: 'Give a world address with --address.' });
  const moment = ask.flags.at === undefined ? ask.moment : momentOf(ask.flags.at);
  if (moment === undefined) return failed({ kind: 'usage', say: 'Give --at as seconds.' });
  const goods = await atPlace(ask.take, 'goods', { address, moment });
  return goods.ok ? succeeded({ address, moment, goods: goods.value }) : goods;
}

export async function goodsAsked(ask: Asked): Promise<Result<unknown, AskedFault>> {
  const found = await goodsAsOf(ask);
  if (!found.ok) return found;
  const { address, goods } = found.value;
  const { all } = goods, [action = 'summary', number] = ask.args;
  if (action === 'why') return succeeded({ address, elapsedYears: all.elapsedYears, cannotNext: all.cannotNext });
  if (action === 'trade') return succeeded({ address, shipments: all.shipments.map(s => ({ ...s, kg: Number(s.kg.toPrecision(4)), lostKg: Number(s.lostKg.toPrecision(3)) })) });
  if (action === 'town') {
    const town = all.towns[Number(number)];
    if (!town) return failed({ kind: 'nothing-there', address, what: `town ${number} of ${all.towns.length}` });
    return succeeded({ town: town.town, works: town.works, stocks: town.stocks, shortKgDay: rounded(town.shortKgDay) });
  }
  if (action !== 'summary') return failed({ kind: 'usage', say: 'Choose summary, town, trade or why.' });
  const { flows } = all;
  return succeeded({ address, elapsedYears: all.elapsedYears, heads: all.heads, towns: all.towns.length, placement: all.placement,
    madeKgDay: rounded(flows.made), usedKgDay: rounded(flows.used), consumedKgDay: rounded(flows.consumed), drawnKgDay: rounded(flows.drawn),
    wastedKgDay: Number(flows.wastedKg.toPrecision(4)), workHoursDay: Math.round(flows.workHours), heatMJDay: Math.round(flows.heatJ / 1e6), powerMJDay: Math.round(flows.powerJ / 1e6),
    massBalance: { inKg: Number(flows.inKg.toPrecision(6)), outKg: Number(flows.outKg.toPrecision(6)) },
    energyBalance: { inMJ: Math.round((flows.heldInJ + flows.powerJ) / 1e6), keptMJ: Math.round(flows.heldOutJ / 1e6), heatMJ: Math.round(flows.heatOutJ / 1e6) },
    missing: flows.missing });
}

export function momentOf(seconds: string): Moment | undefined {
  const s = Number(seconds);
  return Number.isFinite(s) ? BigInt(Math.round(s)) << 32n : undefined;
}
