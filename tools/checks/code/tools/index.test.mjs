import { describe, expect, it } from 'vitest';
import { TOOL_SAYS, toolsPlaces } from './index.mjs';

const filesOf = entries => new Map(Object.entries(entries));

const baseFiles = {
  'src/engine/render/picture/mode.ts': "const MODES = { 'lit/plain': 'light' };",
  'src/engine/render/views/view-forms.dev.ts': 'export const PLUG_WAITS = {};',
  'src/ui/page/actions-verbs.dev.ts': 'export function pageVerbs() { return {}; }',
  'src/ui/page/verbs.dev.ts': 'export async function pageVerb(name) { switch (name) { default: return 0; } }',
  'src/session/flight/shots.json': '{"storm-day":{"address":"10/1/1/1/0"}}',
  'tools/cli/almagest.mjs': "if (name === 'help') return 1;",
  'tools/cli/session/driver.mjs': 'export async function start() {}',
  'tools/cli/mcp.mjs': "export const left = { help: 'tool' };",
};

describe('toolsPlaces catches developer tool faults', () => {
  it('omits the static view-inert heuristic and flags worker worlds reading main-thread state under apart-live', () => {
    expect('view-inert' in TOOL_SAYS).toBe(false);
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/engine/render/memory/plug.ts': `export default {
        id: 'gpu-memory',
        world: { when: {}, open: async () => (await import('./view')).gpuMemoryView() },
        views: [
          { id: 'owners', label: 'Chip owners', sentence: 'Show owners.' },
          { id: 'leaks', label: 'Chip leaks', sentence: 'Show leaks.' },
        ],
      } satisfies Plug;`,
      'src/engine/render/memory/view.ts': `
        import { readChipMemory } from './inspect';
        export function gpuMemoryView() {
          return {
            drawView(out, view) {
              if (view !== 'owners' && view !== 'leaks') return;
              const live = readChipMemory();
              if (live) out.line();
            },
          };
        }`,
      'src/engine/render/memory/inspect.ts': `
        const activeReaders = new Set();
        export function attachMemoryReader(reader) { activeReaders.add(reader); }
        export function readChipMemory() { return [...activeReaders][0]?.snapshot(); }`,
    })).filter(f => f.rule === 'apart-live');
    expect(found.map(f => f.what)).toEqual([
      'worker world gpu-memory reads main-thread activeReaders',
    ]);
  });

  it('flags verb examples that fail parse or parse as another verb', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/session/demo/plug.ts': `export default {
        id: 'demo',
        verbs: [
          { name: 'close', words: '[session]', help: 'Close', example: 'close --session NAME', byTool: true, answer: async () => ({ ok: true, value: 0 }) },
          { name: 'ping', help: 'Ping', example: 'close', answer: async () => ({ ok: true, value: 0 }) },
        ],
      } satisfies Plug;`,
    })).filter(f => f.rule === 'verb-example');
    expect(found.map(f => f.what)).toEqual([
      expect.stringContaining('close example "close --session NAME" fails parse'),
      'ping example "close" parses as close',
    ]);
  });

  it('flags byTool verbs missing dispatch or 0-arg handling in CLI/MCP', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'tools/cli/session/driver.mjs': "if (name === 'stats' && args.length) return 1; if (name === 'ready' && args.length) return 1; if (name === 'ready') return 2;",
      'src/session/demo/plug.ts': `export default {
        id: 'demo',
        verbs: [
          { name: 'join-check', help: 'Check', example: 'join-check', byTool: true, answer: async () => ({ ok: true, value: 0 }) },
          { name: 'stats', words: '[recording]', help: 'Stats', example: 'stats', byTool: true, answer: async () => ({ ok: true, value: 0 }) },
          { name: 'ready', words: '[recording]', help: 'Ready', example: 'ready', byTool: true, answer: async () => ({ ok: true, value: 0 }) },
        ],
      } satisfies Plug;`,
    })).filter(f => f.rule === 'tool-verb');
    expect(found.map(f => f.what)).toEqual([
      'byTool verb join-check has no handler in almagest.mjs or driver.mjs',
      'byTool verb stats allows zero arguments but driver.mjs guards it with args.length',
    ]);
  });

  it('flags apart-worker verbs reading main-thread let or const Set state outside liveActions', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/session/mem/plug.ts': `export default {
        id: 'mem',
        verbs: [
          { name: 'chip-let', calculates: true, help: 'Let', example: 'chip-let', answer: ask => import('./inspect').then(m => m.answerLet(ask)) },
          { name: 'chip-set', calculates: true, help: 'Set', example: 'chip-set', answer: ask => import('./readers').then(m => m.answerSet(ask)) },
          { name: 'guarded', calculates: true, liveActions: ['live'], words: '[live|pure]', help: 'Guarded', example: 'guarded pure', answer: ask => import('./guarded').then(m => m.answerGuarded(ask)) },
        ],
      } satisfies Plug;`,
      'src/session/mem/inspect.ts': 'let activeReader; export function attachMemoryReader(r) { activeReader = r; } export function answerLet() { return activeReader?.snapshot(); }',
      'src/session/mem/readers.ts': 'const activeReaders = new Set(); export function attachMemoryReader(r) { activeReaders.add(r); } export function answerSet() { return [...activeReaders]; }',
      'src/session/mem/guarded.ts': "export function answerGuarded(ask) { const action = ask.args[0]; if (action === 'live') return ask.live; return 1; }",
    })).filter(f => f.rule === 'apart-live');
    expect(found.map(f => f.what)).toEqual([
      'apart-worker verb chip-let reads main-thread activeReader',
      'apart-worker verb chip-set reads main-thread activeReaders',
    ]);
  });

  it('flags duplicate view or verb names, labels and aliases while allowing shared orders', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/session/a/plug.ts': `export default {
        id: 'a',
        views: [{ order: 10, id: 'light', label: 'Gathered', sentence: 'Light.' }],
        verbs: [{ order: 5, name: 'ping', help: 'Ping', example: 'ping', answer: async () => ({ ok: true, value: 0 }) }],
      } satisfies Plug;`,
      'src/session/b/plug.ts': `export default {
        id: 'b',
        world: { open: () => import('./w').then(m => m.w()) },
        views: [
          { order: 10, id: 'other', label: 'Other', sentence: 'Other.' },
          { id: 'glow', label: 'Light', sentence: 'Colliding label.' },
        ],
        verbs: [
          { order: 5, name: 'pong', help: 'Pong', example: 'pong', answer: async () => ({ ok: true, value: 0 }) },
          { name: 'ping', help: 'Dup', example: 'ping', answer: async () => ({ ok: true, value: 0 }) },
        ],
      } satisfies Plug;`,
      'src/session/b/w.ts': "export const w = () => ({ drawView(out, view) { if (view === 'glow') out.line(); } });",
    })).filter(f => f.rule === 'tool-duplicate');
    expect(found.map(f => f.what)).toEqual([
      'view b/glow label "Light" collides with ordered view light',
      'verb ping duplicates verb in a',
    ]);
  });

  it('flags page and driver handlers called by nobody', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/ui/page/actions-verbs.dev.ts': 'export function pageVerbs() { return { used: () => 1, orphan: () => 2 }; }',
      'src/ui/page/verbs.dev.ts': "export async function pageVerb(name) { switch (name) { case 'go': return 1; case 'stale': return 2; } }",
      'tools/cli/session/driver.mjs': "if (name === 'ghost') return 1;",
      'src/session/demo/plug.ts': `export default {
        id: 'demo',
        verbs: [
          { name: 'used', help: 'Used', example: 'used', answer: ({ page }) => page!('used') },
          { name: 'go', words: 'dest', help: 'Go', example: 'go galaxy', answer: ({ page }) => page!('go') },
        ],
      } satisfies Plug;`,
    })).filter(f => f.rule === 'dead-handler');
    expect(found.map(f => f.what)).toEqual([
      'page handler "orphan" is never called by any plug',
      'page handler "stale" is never called by any plug',
      'driver handler "ghost" matches no registered verb',
    ]);
  });

  it('reports unreadable shots.json instead of silently ignoring it', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/session/flight/shots.json': '{not valid json',
      'src/session/demo/plug.ts': `export default {
        id: 'demo',
        verbs: [{ name: 'go', words: 'dest', help: 'Go', example: 'go galaxy', answer: ({ page }) => page!('go') }],
      } satisfies Plug;`,
    }));
    expect(found.some(f => f.file === 'src/session/flight/shots.json' && f.what.includes('shots.json'))).toBe(true);
  });

  it('reports a plug card missing a string id instead of silently ignoring it', () => {
    const found = toolsPlaces(filesOf({
      ...baseFiles,
      'src/session/broken/plug.ts': 'export default { name: "Nameless", views: [] };',
    }));
    expect(found).toEqual([
      expect.objectContaining({
        file: 'src/session/broken/plug.ts',
        what: expect.stringMatching(/string id/i),
      }),
    ]);
  });

  it('gives every rule two sentences saying what is wrong and what to do instead', () => {
    for (const say of Object.values(TOOL_SAYS)) expect(say.split('. ').length).toBeGreaterThan(1);
  });
});
