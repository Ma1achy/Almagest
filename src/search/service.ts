import type { HuntRequest, Progress } from './hunt/request';
import type { scan } from './hunt/ranking';
import { spawn } from '../core/workers/spawn';
import { nextTurn } from '../core/workers/turn';
import { openCatalogue } from '../universe/catalogue';
import { galaxyKey, type StarAt, type Where } from '../names/place/where';
import type { FieldRequest, addressedFieldService } from './field/service';
import type { FieldPage } from './field/page';
import type { AskFar } from './distance/far.worker';
import { sameSky, NONE } from '../universe/common';
import { galaxiesOf } from '../universe/census/causes';
import { UniverseChanges } from '../names/change/updates';
import type { ChangeRecord } from '../names/change/record';
import type { GroundTileDiff } from '../names/place/ground-tile';
import { failed } from '../core/result';
import { sayFault, type Answer, type AnswerFault } from '../universe/address/faces';
import { nowIn } from '../universe/time/now';
import { placeKey } from '../universe/address/place-key';
import type { Plug } from '../session/plug/contract';
import type { DatedCraft } from './catalogue/craft';
import { Tagged, asksForShips, type ReadCraft, type MissingCraft, type Asked, type Found, type Open, type Reach, type Rings } from './tagged';
import { Finder, SEARCH_BATCH, type AskOptions, type Far, type Count, type Hit, type Look, type SceneEntry, type Told } from './find/match';

export type ToSearch = { do: 'hunt'; id: number; request?: HuntRequest } | { do: 'field'; id: number; request: FieldRequest } | { do: 'open'; seed?: number }
  | { do: 'changes'; records: readonly ChangeRecord[]; tiles: readonly GroundTileDiff[] }
  | { do: 'scenes'; list: SceneEntry[] } | { do: 'move'; to: Look } | { do: 'ask'; id: number; text: string; options?: Omit<AskOptions, 'signal'> } | { do: 'count'; id: number; texts: string[] } | { do: 'stop' } | { do: 'find'; id: number; question: Asked; max?: number } | { do: 'tags'; id: number; question: Asked } | { do: 'about'; id: number; where: Where };
export type FromSearch = { hunt?: Progress; page?: FieldPage; id: number; hits: (Hit | Told)[]; count?: Count | null; found?: Found[]; reach?: Reach; open?: Open; done: boolean; error?: string; fault?: AnswerFault };

let helper: Worker | undefined, failFar: (() => void) | undefined, before: Promise<unknown> = Promise.resolve();
const askFar = <T>(q: AskFar): Promise<T | null> => {
  const mine = before.then(() => new Promise<T | null>(yes => {
    helper ??= spawn('distant stars', () => new Worker(new URL('./distance/far.worker.ts', import.meta.url), { type: 'module' }), () => {
      helper?.terminate(); helper = undefined; const fail = failFar; failFar = undefined; fail?.();
    });
    const w = helper, end = (s: T | null) => { w.onmessage = null; failFar = undefined; yes(s); };
    failFar = () => end(null);
    w.onmessage = (e: MessageEvent<T | null>) => end(e.data);
    w.postMessage(q);
  }));
  before = mine; return mine;
};
const far = (universe: number): Far | undefined => typeof Worker === 'undefined' ? undefined : (galaxy, star, how, now) => askFar<StarAt>({ universe, how, now, galaxy, star });
const rings = (universe: number): Rings | undefined => typeof Worker === 'undefined' ? undefined : (l, k) => askFar<StarAt[]>({ universe, how: l.how ?? NONE, now: l.now, galaxy: l.galaxy, ring: { at: l.at, k, ...l.params && { params: l.params } } });
export function serveSearch(post: (m: FromSearch) => void, outside?: Rings) {
  let hunt: ReturnType<typeof scan> | undefined;
  let pages: Promise<ReturnType<typeof addressedFieldService>> | undefined;
  let changes = new UniverseChanges(), finder = new Finder(null, changes.seed, undefined, undefined, changes);
  let more = outside, stop: AbortController | undefined, counting: AbortController | undefined;
  let scenes: SceneEntry[] = [];
  let readingFaces: Promise<ReturnType<typeof import('../session/plug/visit-faces').visitFaces>> | undefined;
  const searchWorker: Plug = { id: 'catalogue-search-worker', name: 'Catalogue search', ticket: 'debug-hunt', reads: ['works'] };
  const readCraft: ReadCraft = async (look, star): Promise<Answer<DatedCraft>> => {
    const galaxy = galaxyKey(look.galaxy);
    if (!star.in) return failed({ kind: 'nothing-there', address: galaxy, what: 'a catalogue star for space works' });
    const store = changes, how = look.how ?? NONE;
    if (look.moment === undefined && look.now && look.now.eta !== nowIn(how).eta) {
      return failed({ kind: 'outside-law', law: 'space works', says: 'Give the visit moment to read dated works.' });
    }
    readingFaces ??= import('../session/plug/visit-faces').then(module => module.visitFaces());
    const [{ datedCraftAt }, faces] = await Promise.all([import('./catalogue/craft'), readingFaces]);
    const take = faces({ seed: store.seed, how }, store).take(searchWorker);
    return datedCraftAt(take, { address: placeKey({ galaxy, star: star.in }), moment: look.moment ?? 0n });
  };
  const noShips = (question: Asked): AnswerFault | undefined => question.tags.some(({ id }) => asksForShips(id))
    ? { kind: 'part-not-in-yet', what: 'a catalogue of ships in flight' } : undefined;
  const faultReply = (id: number, fault: AnswerFault) => post({ id, hits: [], error: sayFault(fault), fault, done: true });
  const answer = async (m: ToSearch) => {
    const id = m && typeof m === 'object' && 'id' in m ? m.id : 0;
    try {
      switch (m.do) {
        case 'hunt': {
          if (m.request) hunt = (await import('./hunt/ranking')).scan(m.request);
          if (!hunt) return post({ id, hits: [], error: 'Start a hunt first', done: true });
          const step = hunt.next();
          if (!step.done) return post({ id, hits: [], hunt: step.value, done: false });
          hunt = undefined;
          return post({ id, hits: [], ...step.value.ok ? { hunt: step.value.value } : { error: step.value.error.say }, done: true });
        }
        case 'field': {
          const edits = changes;
          pages ??= import('./field/service').then(m => m.addressedFieldService(edits));
          const page = await (await pages)(m.request);
          post({ id, hits: [], ...page.ok ? { page: page.value } : { error: page.error.message }, done: true });
          return;
        }
        case 'open': {
          changes = new UniverseChanges({ seed: m.seed });
          const seed = changes.seed;
          finder = new Finder(openCatalogue({ seed }), seed, far(seed), undefined, changes);
          more = outside ?? rings(seed);
          pages = undefined;
          return;
        }
        case 'changes': {
          stop?.abort();
          counting?.abort();
          changes.load(m.records, m.tiles);
          return;
        }
        case 'scenes': scenes = m.list; finder.setScenes(scenes); return;
        case 'move': {
          const how = m.to.how ?? NONE;
          if (!sameSky(how, finder.look?.how ?? NONE)) {
            const seed = finder.seed;
            finder = new Finder(openCatalogue({ seed, causes: galaxiesOf(how) }), seed, far(seed), undefined, changes);
            finder.setScenes(scenes);
          }
          finder.move(m.to);
          return;
        }
        case 'stop': stop?.abort(); return;
        case 'count': { counting?.abort(); const mine = counting = new AbortController(); post({ id, hits: [], count: await finder.count(m.texts, mine.signal), done: true }); return; }
        case 'find': {
          stop?.abort(); counting?.abort();
          const shipFault = noShips(m.question);
          if (shipFault) return faultReply(id, shipFault);
          const mine = stop = new AbortController(), most = Math.min(1e4, Math.max(1, m.max ?? 100)), tagged = new Tagged(finder, readCraft), look = finder.look, on = !!more && !!look && tagged.inside(m.question); let found: Found[] = [], n = 0, work = 0, reach: Reach | undefined, fault: AnswerFault | undefined;
          const tell = (done: boolean) => { post({ id, hits: [], found, ...reach && { reach }, done }); found = []; };
          const go = async (all: AsyncIterable<Found | Reach | MissingCraft | null>): Promise<boolean> => {
            for await (const x of all) {
              if (x && 'fault' in x) { fault = x.fault; return false; }
              if (x && 'id' in x) { found.push(x); if (!n++ || n >= most) tell(false); if (n >= most) return false; } else if (x) reach = x;
              if (++work % SEARCH_BATCH === 0) { if (found.length || reach) tell(false); await nextTurn(); if (mine.signal.aborted) return false; }
            }
            return true;
          };
          if (await go(tagged.find(m.question, on)) && on) for (let k = 0; ; k++) { const stars = await more!(look!, k); if (mine.signal.aborted) break; if (!stars || !await go(tagged.ring(m.question, stars, k))) { if (!stars && reach) reach = { ...reach, done: true }; break; } if (reach?.done) break; }
          if (fault) return faultReply(id, fault);
          tell(true); return;
        }
        case 'tags': {
          counting?.abort();
          const shipFault = noShips(m.question);
          if (shipFault) return faultReply(id, shipFault);
          const mine = counting = new AbortController(), g = new Tagged(finder, readCraft).open(m.question);
          let work = 0;
          for (;;) {
            const x = await g.next();
            if (x.done) { post({ id, hits: [], open: x.value, done: true }); return; }
            if (x.value) return faultReply(id, x.value.fault);
            if (++work % SEARCH_BATCH === 0) {
              await nextTurn();
              if (mine.signal.aborted) { post({ id, hits: [], done: true }); return; }
            }
          }
        }
        case 'about': { const h = finder.about(m.where); post({ id, hits: h ? [h] : [], done: true }); return; }
        case 'ask': {
          stop?.abort(); counting?.abort();
          const mine = stop = new AbortController();
          for await (const h of finder.ask(m.text, { ...m.options, signal: mine.signal })) { if (mine.signal.aborted) break; post({ id, hits: [h], done: false }); }
          post({ id, hits: [], done: true });
        }
      }
    } catch (e) { post({ id, hits: [], done: true, error: e instanceof Error ? e.message : String(e) }); }
  };
  let fieldLine = Promise.resolve();
  return async (m: ToSearch) => {
    if (m && (m.do === 'open' || m.do === 'changes' || m.do === 'field')) {
      return fieldLine = fieldLine.then(() => answer(m));
    }
    return fieldLine.then(() => answer(m));
  };
}
