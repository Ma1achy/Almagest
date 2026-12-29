import { failed, succeeded, type Result } from '../core/result';
import type { VerbAsk, VerbFault } from '../session/plug/contract';
import { WHOLE_UNIVERSE } from '../universe/address/place-key';
import { universeGuide } from './layers/universe';
import { faults } from './record';

export async function guideVerb(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [action = 'status', first, second, third] = ask.args;
  const address = ask.flags.address ?? ask.address ?? WHOLE_UNIVERSE;

  if (action === 'atlas') {
    const taken = await ask.take('records');
    if (!taken.ok) return taken;
    const records = await taken.value.of({ address, moment: ask.moment });
    if (!records.ok) return records;
    if (first === 'draw') {
      const seed = second !== undefined ? Number(second) : ask.seed;
      if (!Number.isFinite(seed)) return failed({ kind: 'usage', say: 'Use guide atlas draw [seed]' });
      const imagined = [...ask.how.imagined > 0 ? ['life' as const] : [], ...ask.how.peoples > 0 ? ['peoples' as const] : []];
      const drawn = records.value.draw('world', { causes: { warmth: 288, pull: 9.81, air: 101325 }, imagined }, seed);
      if (!drawn.ok) return drawn;
      return succeeded({ id: drawn.value.id, name: drawn.value.name, family: drawn.value.family, author: drawn.value.author, base: drawn.value.recipe.base });
    }
    if (first) {
      const design = records.value.design(first.startsWith('world:') ? first : `world:${first}`);
      if (!design.ok) return design;
      return succeeded({ id: design.value.id, name: design.value.name, family: design.value.family, author: design.value.author, causes: design.value.causes, parts: design.value.parts });
    }
    const list = records.value.family('atlas world');
    return succeeded({ count: list.length, worlds: list.slice(0, 20).map(w => ({ id: w.id, name: w.name, imagined: w.imagined ?? 'none' })) });
  }

  if (action === 'check') {
    const universal = universeGuide();
    const issues = faults(universal);
    return succeeded({ ok: issues.length === 0, universePages: universal.pages.length, issues });
  }

  const taken = await ask.take('guide');
  if (!taken.ok) return taken;
  const opened = await taken.value.of({ address, moment: ask.moment });
  if (!opened.ok) return opened;
  const guide = opened.value;

  switch (action) {
    case 'status': {
      const all = guide.entries();
      return succeeded({
        address,
        total: all.length,
        found: all.filter(entry => entry.found).length,
        unavailable: guide.unavailable ?? [],
      });
    }
    case 'entries': {
      const layer = first ?? ask.flags.layer;
      const list = guide.entries(layer);
      return succeeded({ address, layer: layer ?? 'all', count: list.length, entries: list });
    }
    case 'show': {
      if (!first) return failed({ kind: 'usage', say: 'Use guide show ID' });
      const shown = guide.page?.(first) ?? null;
      if (!shown) return failed({ kind: 'nothing-there', address: first, what: 'guide page' });
      return succeeded(shown);
    }
    case 'photograph': {
      if (!first) return failed({ kind: 'usage', say: 'Use guide photograph ID [acrossPx] [band]' });
      const across = second !== undefined ? Number(second) : 200;
      const band = third ?? 'visible';
      if (!Number.isFinite(across) || across <= 0) return failed({ kind: 'usage', say: 'acrossPx must be a positive number' });
      const news = guide.photograph?.({
        id: `photo:${ask.moment.toString()}`,
        time: ask.moment,
        band,
        width: 1600,
        height: 1000,
        span: 0,
        sights: [{ id: first, pixels: across * across, across, whole: across * across, blur: 1, light: 0.4, signal: 30, distance: 100 }],
      }) ?? [];
      return succeeded({ photographed: first, band, news });
    }
    case 'why':
      return succeeded({
        address,
        reads: ['facts', 'records', 'life', 'peoples'],
        imagined: ask.how.imagined,
        peoples: ask.how.peoples,
        unavailable: guide.unavailable ?? [],
      });
    default:
      return failed({ kind: 'usage', say: 'Use guide status|entries|show|photograph|atlas|why|check [arg]' });
  }
}
