import { expect, it } from 'vitest';
import { commandPlaces } from '../../../../tools/checks/code/commands.mjs';

const pipe = ['| xargs', 'kill'].join(' '), ends = ['pk', 'ill'].join(''), finds = ['pg', 'rep'].join(''), all = ['kill', 'all'].join(''), chrome = ['Google', 'Chrome'].join(' ');
const rules = (file: string, text: string) => commandPlaces(new Map([[file, text]])).map(p => p.rule);

it.each([
  ['launch', 'tools/a.mjs', 'const b = await chromium.launch();'],
  ['launch', 'tools/a.mjs', 'b = await (phone ? webkit : chromium).launch({ headless: true });'],
  ['launch', 'tests/a.spec.ts', 'await chromium.connectOverCDP(address);'],
  ['launch', 'src/app/a.ts', "import { chromium } from 'playwright'; await chromium.launch();"],
  ['launch', 'tools/a.mjs', "const { create } = await import('webgpu');"],
  ['launch', 'tools/a.mjs', `spawn('/Applications/${chrome}.app');`],
  ['launch', 'playwright.config.ts', "export default { use: { channel: 'chrome' } };"],
  ['launch', 'tools/a.py', 'with sync_playwright() as p:'],
  ['by-name', 'tools/a.mjs', `spawnSync('${ends}', ['-f', 'vite']);`],
  ['by-name', 'tools/a.mjs', `execSync(\`while ${finds} -f \${tool}; do sleep 1; done\`);`],
  ['by-name', 'tools/a.sh', `${all} node`],
  ['by-name', 'tools/a.sh', `ps ax | grep vite ${pipe}`],
  ['by-name', 'package.json', `{ "scripts": { "stop": "${ends} vite" } }`],
])('%s in %s: %s', (rule, file, text) => { expect(rules(file, text)).toEqual([rule]); });

it.each([
  ['tools/cli/browser/soft-browser.mjs', 'await type.launch(options);'],
  ['tools/a.mjs', 'const browser = await softBrowser(chromium);'],
  ['tools/a.mjs', `// ${ends} is not for us, nor chromium.launch()`],
  ['src/kinds/rocket/a.ts', 'rocket.launch(at);'],
  ['tools/a.py', "R = Tr.launch(m, x, D, frame='zamo')"],
  ['tools/a.mjs', 'process.kill(child.pid);'],
  ['tools/a.mjs', `spawnSync('${finds}', ['-P', String(child.pid)]);`],
  ['tools/a.sh', `${finds} -P "$started"`],
  ['tools/a.sh', 'wait "$started"; kill "$started"'],
])('is allowed in %s: %s', (file, text) => { expect(rules(file, text)).toEqual([]); });
