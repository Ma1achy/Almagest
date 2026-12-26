import { relative } from 'node:path';
import type { ModuleNode, Plugin } from 'vite';

export interface Edit {
  file: string;
  stamp: number;
  kinds: string[];
  fields: boolean;
  surface: boolean;
  scene?: boolean;
  text: string;
}

export function affected(roots: readonly ModuleNode[]) {
  const seen = new Set<ModuleNode>(), kinds = new Set<string>();
  let fields = false, surface = false, scene = false;
  function visit(m: ModuleNode) {
    if (seen.has(m)) return;
    seen.add(m);
    const url = m.url.split('?')[0]!;
    if (url === '/src/engine/renderer.ts') { scene = true; return; }
    if (url === '/src/kinds/index.ts' || url === '/src/kinds/world.ts' || url === '/src/kinds/worker.ts') return;
    const kind = /^\/src\/kinds\/([^/]+)\/(?:index|world)\.ts$/.exec(url);
    if (kind) kinds.add(kind[1]!);
    if (url.startsWith('/src/engine/fields/')) fields = true;
    if (url === '/src/engine/surface/pipes.ts') surface = true;
    for (const parent of m.importers) visit(parent);
  }
  roots.forEach(visit);
  return { kinds: [...kinds], fields, surface, scene };
}

export function hot(): Plugin {
  return {
    name: 'almagest-edit', apply: 'serve',
    async handleHotUpdate(ctx) {
      const { server, modules, timestamp } = ctx;
      const file = relative(server.config.root, ctx.file).replaceAll('\\', '/');
      if (!/^src\/(?:(?:kinds|makers|engine\/fields)\/.+\.ts|.+\.wgsl)$/.test(file)) return;
      const changes = affected(modules);
      if (!file.endsWith('.wgsl')) changes.scene = false;
      if (!modules.length) return;
      const text = await ctx.read();
      const seen = new Set<ModuleNode>();
      for (const m of modules) server.moduleGraph.invalidateModule(m, seen, timestamp, true);
      const data: Edit = { file, stamp: timestamp, ...changes, text };
      server.ws.send({ type: 'custom', event: 'almagest:edit', data });
      return [];
    },
  };
}
