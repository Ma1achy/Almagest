import { succeeded, type Result } from '../../core/result';
import { lifeOfBody } from '../../kinds/land/planet/living/life-of-body';
import type { WorldLife } from '../../makers/life/biospheres';
import { bodyAsked, dirAsked, say, type AskFault } from '../../search/place-asked';
import type { VerbAsk } from '../plug/contract';

export type LifeAction = 'web' | 'kinds' | 'numbers' | 'fuels' | 'why' | 'gone';
const kept = new WeakMap<object, WorldLife>();

export function lifeAsked(ask: VerbAsk): Result<unknown, AskFault> {
  const [action, ...rest] = ask.args as [LifeAction, ...string[]], named = action === 'why' || action === 'gone', found = bodyAsked(ask), dir = dirAsked(named ? rest.slice(1) : rest);
  if (!found.ok) return found;
  if (!dir.ok) return dir;
  const { system, body } = found.value, made = lifeOfBody(system, body, ask.how), life = kept.get(body) ?? (made.ok ? made.value : undefined);
  if (!life) return say(`${body.id} has no ground under air`);
  kept.set(body, life);
  const web = life.webAt(dir.value, ask.moment);
  if (!web.ok) return say('That date lies before this world');
  const { value: w } = web, id = rest[0] ?? '';
  const place = { body: body.id, age: w.stage, landShare: w.place.landShare, region: (w.region ?? w.seaRegion)?.address };
  switch (action) {
    case 'web': return succeeded({ ...place, energyWm2: w.energyWm2, matter: w.matter, kinds: w.species.map(s => ({ id: s.record.id, name: s.record.name, role: s.record.role, level: s.trophicLevel, perKm2: s.densityPerKm2 })), meals: w.meals });
    case 'kinds': return succeeded({ ...place, land: life.regionLife(dir.value, ask.moment, false), sea: life.regionLife(dir.value, ask.moment, true) });
    case 'numbers': return succeeded({ ...place, numbers: life.numbersAt(dir.value, ask.moment) });
    case 'fuels': return succeeded({ ...place, fuels: life.fuelsAt(dir.value, ask.moment) });
    case 'why': { const facts = life.factSheet(id, dir.value, ask.moment); return facts.ok && facts.value ? succeeded({ ...place, ...facts.value }) : say(`No kind ${id}. life kinds LAT LON lists them`); }
    case 'gone': { const told = life.whatIfGone(dir.value, ask.moment, [id]); return told.ok && w.species.some(s => s.record.id === id) ? succeeded({ ...place, changes: told.value }) : say(`${id} does not live there. life web LAT LON lists what does`); }
  }
}
