/** Works one place out for the page (slow.ts) and ends. */
import { fungiTable, type FungiId } from '../flora/fungi';
import { type LandName, solved } from './niches';
self.onmessage = (e: MessageEvent<{ kind: string; id: string }>) => { const { kind, id } = e.data; postMessage(kind === 'fungi' ? fungiTable(id as FungiId) : solved(id as LandName)); };
