/**
 * The engine's files, fetched before they are asked for as modules, so that the way they have come is known. The build writes their list
 * into the page (tools/page/file-list.ts); without one (a development server) there is nothing to count.
 */
import { tellProgress } from './progress';
import type { Progress } from '../core/progress';

/** [file, bytes unpacked, bytes as sent, 1 when the first picture needs it, name in the source] */
export type Listed = [file: string, bytes: number, sent: number, first: 0 | 1, name: string];
export function listed(): Listed[] { try { return JSON.parse(document.getElementById('files')?.textContent || '[]') as Listed[]; } catch { return []; } }

const AGAIN_MS = [500, 2000], SILENT_MS = 20_000, EVERY_MS = 80, MB = 1e6;
const plain = (file: string) => file.split('/').pop()!.replace(/-[\w-]{8}(?=\.\w+$)/, '');

export class Files {
  /** Failed ones that wait for a word. */ private stuck = new Map<string, () => void>();
  /** Those that are here to the last byte. */ private whole = new Map<string, Promise<void>>();
  constructor(readonly list: readonly Listed[] = listed(), private readonly base = import.meta.env?.BASE_URL ?? '/', private readonly tell: (p: Progress) => void = tellProgress,
    private readonly get: typeof fetch = (...a) => fetch(...a), private readonly wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))) {}

  /** What the engine cannot start without. */
  first() { return this.load(this.list.filter(f => f[3])); }
  /** One more, by its name in the source: a film's table. */
  named(name: string, quiet = false) { const files = this.list.filter(f => f[4] === name); return quiet ? this.quietly(files) : this.load(files); }
  /** Fetched without a word; what fails is left to whoever asks next. */
  private async quietly(files: readonly Listed[]) { for (const f of files) if (!this.whole.has(f[0])) { await this.read(this.base + f[0], () => {}); this.whole.set(f[0], Promise.resolve()); } }

  async load(files: readonly Listed[]): Promise<void> {
    if (!files.length) return;
    const got = new Map(files.map(f => [f[0], 0])), all = files.reduce((n, f) => n + f[2], 0) || 1; let said = -Infinity;
    const say = (always = false, failed?: Progress['failed']) => {
      const now = performance.now();
      if (!always && now - said < EVERY_MS) return;
      said = now;
      const sent = files.reduce((n, f) => n + f[2] * Math.min(1, got.get(f[0])! / (f[1] || 1)), 0);
      this.tell({ step: 'load', done: sent, of: all, megabytes: [sent / MB, all / MB], ...(failed ? { failed } : {}) });
    };
    say(true);
    // Asked for once more: that is the word.
    for (const f of files) this.stuck.get(f[0])?.();
    await Promise.all(files.map(f => {
      let one = this.whole.get(f[0]);
      if (!one) this.whole.set(f[0], one = this.one(f, n => { got.set(f[0], n); say(); }, retry => say(true, { file: plain(f[0]), retry })));
      return one.then(() => { got.set(f[0], f[1]); say(); });
    }));
    say(true);
  }
  /** Goes on asking until the file is here: twice by itself, then when the visitor says so. */
  private async one([file]: Listed, count: (bytes: number) => void, ask: (retry: () => void) => void): Promise<void> {
    for (let n = 0; ; n++) {
      try { return await this.read(this.base + file, count); } catch (error) {
        console.warn('File', file, error);
        count(0);
        if (n % 3 < AGAIN_MS.length) await this.wait(AGAIN_MS[n % 3]!); else await new Promise<void>(go => { const on = () => { this.stuck.delete(file); go(); }; this.stuck.set(file, on); ask(on); });
      }
    }
  }
  private async read(url: string, count: (bytes: number) => void) {
    const stop = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('No answer')), SILENT_MS); };
    alive();
    try {
      const r = await this.get(url, { signal: stop.signal, credentials: 'same-origin' });
      if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw new Error(`Answer ${r.status}`);
      // The browser would not keep it: it comes once, when the module is asked for.
      if (/no-store/.test(r.headers.get('cache-control') ?? '') || !r.body) { r.body?.cancel().catch(() => { /* It is not wanted in any case. */ }); return; }
      const from = r.body.getReader();
      for (let n = 0; ;) { const { done, value } = await from.read(); if (done) return; alive(); count(n += value.length); }
    } finally { clearTimeout(timer); }
  }
}
/** The page's own script came out of the browser's store: a visitor who was here before. */
export function seenBefore(script: string): boolean {
  const e = performance.getEntriesByType?.('resource').find(r => r.name === script) as PerformanceResourceTiming | undefined;
  return !!e && e.encodedBodySize > 0 && e.transferSize < e.encodedBodySize / 2;
}
