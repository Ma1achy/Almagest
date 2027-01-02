import { succeeded } from '../core/result';
import type { Answer, Face, PlaceAsked, Take, UniverseAsked } from '../universe/address/faces';
import type { Guide as GuideFaceValue, GuideEntry, GuideUnavailable } from './gives';
import { Book, readingsOf, type Store } from './keep';
import { universeGuide } from './layers/universe';
import { guideFromLife, guideFromPeoples, guidesFromFacts } from './live';
import { leaf, type Leaf } from './open';
import type { Guide as GuideBook } from './record';

function memoryStore(): Store {
  const map = new Map<string, string>();
  return { get: key => map.get(key) ?? null, set: (key, value) => { map.set(key, value); } };
}

export function guideFace(take: Take, universe: UniverseAsked, store: Store = memoryStore()): Face<GuideFaceValue> {
  const book = new Book(store, String(universe.seed));
  const universal = universeGuide();

  async function of(asked: PlaceAsked): Promise<Answer<GuideFaceValue>> {
    const guides: GuideBook[] = [universal];
    const unavailable: GuideUnavailable[] = [];

    const factsTaken = await take('facts');
    if (factsTaken.ok) {
      const facts = await factsTaken.value.of(asked);
      if (facts.ok) guides.push(...guidesFromFacts(facts.value));
      else unavailable.push({ face: 'facts', fault: facts.error });
    } else {
      unavailable.push({ face: 'facts', fault: factsTaken.error });
    }

    if (universe.how.imagined > 0) {
      const lifeTaken = await take('life');
      if (lifeTaken.ok) {
        const life = await lifeTaken.value.of(asked);
        if (life.ok) {
          const made = guideFromLife(life.value, asked);
          if (made) guides.push(made);
        } else unavailable.push({ face: 'life', fault: life.error });
      } else {
        unavailable.push({ face: 'life', fault: lifeTaken.error });
      }
    }

    if (universe.how.peoples > 0) {
      const peoplesTaken = await take('peoples');
      if (peoplesTaken.ok) {
        const peoples = await peoplesTaken.value.of(asked);
        if (peoples.ok) {
          const made = guideFromPeoples(peoples.value, asked);
          if (made) guides.push(made);
        } else unavailable.push({ face: 'peoples', fault: peoples.error });
      } else {
        unavailable.push({ face: 'peoples', fault: peoplesTaken.error });
      }
    }

    const entries = (layer?: string): readonly GuideEntry[] => {
      const out: GuideEntry[] = [];
      for (const guide of guides) {
        if (layer && guide.layer !== layer) continue;
        for (const page of guide.pages) {
          const opened = leaf(guide, page, book, guides);
          if (!opened) continue;
          if (opened.state === 'found') {
            out.push({
              id: page.id,
              layer: page.layer,
              title: page.name,
              found: true,
              address: asked.address,
              kind: page.kind,
              group: page.group,
              truth: page.truth,
              readings: readingsOf(opened.shown.find.got),
              lines: opened.shown.parts,
            });
          } else {
            out.push({
              id: page.id,
              layer: page.layer,
              title: page.name,
              found: false,
              address: asked.address,
              kind: page.kind,
              group: opened.group,
              truth: page.truth,
              hint: opened.hint,
            });
          }
        }
      }
      return out;
    };

    const pageOf = (id: string): Leaf | null => {
      for (const guide of guides) {
        const found = guide.pages.find(p => p.id === id);
        if (found) return leaf(guide, found, book, guides);
      }
      return null;
    };

    return succeeded({
      address: asked.address,
      entries,
      ...unavailable.length ? { unavailable } : {},
      photograph: picture => book.take(picture, guides),
      page: pageOf,
      exportBook: () => book.export(),
      importBook: text => book.import(text),
    });
  }

  return { of };
}
