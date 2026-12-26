/** What the old makers (src/makers/made) are asked for a station or ship worked out from its task by the engine's own law (kinds/space-station, kinds/space-ship): the same numbers as changes to their records. */
import type { Station } from '../../kinds/space-station/form';
import type { Ship } from '../../kinds/space-ship/work';

const words = (o: Record<string, number | string>) => Object.entries(o).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toPrecision(9) : v}`).join(' ');
/** Its seed has 53 bits there. */
export const stationAsk = (s: Station): string => words({ seed: s.seed, crew: s.crew, each: s.eachW, work: s.workW, sun: s.sunWm2, shade: s.shade, sink: s.sinkK, cell: s.cellShare, cooler: s.coolerK, piece: s.pieceM });
export const shipAsk = (s: Ship): string => words({ 'set.seed': s.seed, 'set.when': s.year, 'set.need.load': s.loadKg, 'set.need.crew': s.crew, 'set.need.days': s.days, 'set.need.speed': s.speed, 'set.need.burn': s.burnDays, 'set.need.gravity': s.gravity, 'set.craft.spin': s.spinRpm, 'set.craft.sym': s.sides, 'set.place.sun': s.sinkK > 200 ? 1361 : 600, 'set.state.cold': s.pushing ? 0 : 1 });
/** Pictures that may be asked with a number, `mars-spin~7`: another ship or station of the same makers, by the same law. */
export const RELATED: Readonly<Record<string, 'station' | 'ship'>> = { station: 'station', 'station-sun': 'station', 'mars-spin': 'ship', 'mars-spin-push': 'ship' };
