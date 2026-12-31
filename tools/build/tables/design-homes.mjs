// source: session/worlds/design/home.ts, the galaxy in which each designed place of shots.json stands, by the seed of its universe; a search of 0.2 s a place, after 16 s for each universe
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../../', import.meta.url)), OUT = 'src/session/worlds/design/homes.gen.json';

export async function homes() {
  const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const at = path => server.ssrLoadModule('/src/' + path);
    const [{ openCatalogue, placeOf, keyOf }, { firstGalaxy }, { TODAY }, { homedDesigns }, { wishName }, { HOMES_FROM }, { filesDigest }] = await Promise.all([at('universe/catalogue/index.ts'), at('session/galaxy/start.ts'),
      at('universe/time/now.ts'), at('session/worlds/design/home.ts'), at('session/galaxy/search.ts'), at('session/worlds/design/homes-from.ts'), server.ssrLoadModule('/tools/build/page/laws.ts')]);
    const shots = JSON.parse(readFileSync(root + 'src/session/flight/shots.json', 'utf8')), designs = new Map(homedDesigns().map(design => [design.name, design]));
    const wanted = new Map();
    for (const { seed, address } of Object.values(shots)) {
      const design = designs.get(address?.split('>')[0]);
      if (design) wanted.set(seed, (wanted.get(seed) ?? new Map()).set(wishName(design.home.wish), design.home.wish));
    }
    const seeds = {};
    for (const [seed, wishes] of [...wanted].sort(([a], [b]) => a - b)) {
      const sky = openCatalogue({ seed }), found = {};
      for (const [name, wish] of [...wishes].sort(([a], [b]) => a < b ? -1 : 1)) {
        const home = await firstGalaxy(wish.start, TODAY, choice => sky.pick(choice, placeOf(wish.fromMpc)), () => false);
        if (home.ok) found[name] = keyOf(home.value);
      }
      seeds[seed] = found;
    }
    return JSON.stringify({ laws: filesDigest(root, HOMES_FROM), seeds }, null, 1) + '\n';
  } finally { await server.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(root + OUT, await homes());
