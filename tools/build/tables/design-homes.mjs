// source: session/worlds/design/home.ts, the galaxy in which each designed place of shots.json stands, by the seed of its universe; a search of 0.2 s a place, after 16 s for each universe, so it is made only when the laws are others than those it stands under
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../../', import.meta.url)), OFFERED = 3;

export async function homes(only) {
  const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const at = path => server.ssrLoadModule('/src/' + path);
    const [{ HOMES, HOMES_FROM }, { filesDigest }] = await Promise.all([at('session/worlds/design/homes-from.ts'), server.ssrLoadModule('/tools/build/page/laws.ts')]);
    const laws = filesDigest(root, HOMES_FROM), stands = JSON.parse(readFileSync(root + HOMES, 'utf8')).laws === laws;
    if (only === '--laws') { console.log(laws); return; }
    if (stands) return;
    if (only === '--check') { console.error(`${HOMES} is stale: its laws are now ${laws}. Run: node tools/build/tables/design-homes.mjs, or take the file "design-homes" from the last run of the suite`); process.exitCode = 1; return; }
    const [{ openCatalogue, placeOf, keyOf }, { firstGalaxy }, { TODAY }, { homedDesigns }, { wishName }] = await Promise.all([at('universe/catalogue/index.ts'), at('session/galaxy/start.ts'),
      at('universe/time/now.ts'), at('session/worlds/design/home.ts'), at('session/galaxy/search.ts')]);
    const shots = JSON.parse(readFileSync(root + 'src/session/flight/shots.json', 'utf8')), designs = new Map(homedDesigns().map(design => [design.name, design]));
    const wanted = new Map(), views = {};
    for (const { seed } of Object.values(shots)) views[seed] = (views[seed] ?? 0) + 1;
    for (const { seed, address } of Object.values(shots)) {
      const design = designs.get(address?.split('>')[0]);
      // source: OURS, a universe that has fewer views than this is a trial of one place and not one that is offered
      if (design && views[seed] >= OFFERED) wanted.set(seed, (wanted.get(seed) ?? new Map()).set(wishName(design.home.wish), design.home.wish));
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
    writeFileSync(root + HOMES, JSON.stringify({ laws, seeds }, null, 1) + '\n');
  } finally { await server.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await homes(process.argv[2]);
