/**
 * A person's way through the bare page, spoken only in MCP. It starts a browser that draws in software, so it runs when asked:
 * ALMAGEST_BROWSER=1 npx vitest run tests/unit/ui/controls/walk.test.mjs
 */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { unlinkSync } from 'node:fs';
import { expect, it } from 'vitest';

/** The server as another program would start it. */
function server() {
  const child = spawn(process.execPath, ['tools/cli/almagest.mjs', 'mcp'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator](), files = new Set();
  let id = 0;
  const rpc = async (method, params) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    return JSON.parse((await lines.next()).value).result;
  };
  const call = async (name, args = {}) => {
    const result = await rpc('tools/call', { name, arguments: args });
    for (const p of result.structuredContent.pictures) files.add(p.file);
    expect(result.structuredContent.error).toBeUndefined();
    return { ...result, data: result.structuredContent.data };
  };
  const hand = async (...args) => (await call('do', { verb: 'hand', args })).data;
  const open = async options => {
    await rpc('initialize', { protocolVersion: '2025-06-18' });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    await call('open', options);
  };
  const end = async () => {
    child.stdin.end();
    await new Promise(done => child.once('close', done));
    for (const file of files) try { unlinkSync(file); } catch { /* gone */ }
  };
  const see = async () => (await call('do', { verb: 'see' })).data;
  const names = seen => seen.things.filter(t => t.presses).map(t => t.name);
  return { open, call, hand, see, names, end };
}

it.runIf(process.env.ALMAGEST_BROWSER)('opens the page, sees it, presses, turns, zooms, turns the window upright and lists faults', async () => {
  const { open, call, hand, end } = server();
  try {
    await open({ on: 'soft', page: 'bare', size: '800x500' });

    const seen = await call('do', { verb: 'see' });
    expect(seen.content[1].mimeType).toBe('image/png');
    expect(seen.data.things.filter(t => t.presses).map(t => t.name)).toEqual(expect.arrayContaining(['Universe', 'View', 'Fill', 'Axes', 'Uncapped', 'Memory', 'Nearest ground']));

    expect((await hand('choose', 'View', 'Volume', 'cells')).changed).toContainEqual({ thing: 'combobox View', was: 'Bare', is: 'Volume cells' });
    expect((await hand('press', 'Fill')).pictureChanged).toBe(true);
    const turned = await hand('drag', '400,200', '550,200');
    expect(turned.turnedDeg).toBeGreaterThan(5);
    const near = await hand('wheel', '400,200', '-300');
    expect(near.to).not.toEqual(near.from);

    // Keys held for a while fly the eye; the answer says how far it came.
    expect((await hand('keys', 'w', '2')).movedM).toBeGreaterThan(0);

    await hand('size', '390x844');
    const upright = await call('do', { verb: 'see' });
    expect([upright.data.width, upright.data.height]).toEqual([390, 844]);

    const { data } = await call('do', { verb: 'faults', args: ['upright'] });
    expect(data.sizes[0].controls).toEqual(expect.arrayContaining(['button Fill', 'button Axes']));
    expect(data.faults.map(f => f.fault)).toContain('lies over another');
    await call('close');
  } finally { await end(); }
}, 900000);

it.runIf(process.env.ALMAGEST_BROWSER)('uses the whole interface: opens it, the map, the camera page, Find, the console and the menu', async () => {
  const { open, call, hand, see, names, end } = server();
  try {
    await open({ on: 'soft', page: 'app?bare=1&menu=0', size: '800x550' });
    await hand('wait', '5');
    /** The interface goes away by itself and on Esc: a hand brings it back. */
    const wheel = async () => { if (names(await see()).includes('Open the interface')) await hand('press', 'Open the interface'); };
    await wheel();
    expect(names(await see())).toEqual(expect.arrayContaining(['Map', 'Find', 'Camera', 'Settings', 'Fly']));
    expect((await hand('press', 'Map')).appeared).toContain('writing Milky Way');
    await hand('keys', 'Escape');
    await wheel();
    expect((await hand('press', 'Camera')).appeared).toContain('button Exposes, Auto');
    await hand('keys', 'Escape');
    await wheel();
    await hand('press', 'Find');
    // Letters that are a command elsewhere are left out: the dev page takes U while one types (open, see REPORT).
    await hand('text', 'mars');
    expect((await see()).things.find(t => t.name === 'Find' && t.role === 'textbox').value).toBe('mars');
    await hand('keys', 'Escape');
    await hand('keys', 'Slash');
    await hand('text', 'help');
    expect((await hand('keys', 'Enter')).appeared.join(' ')).toContain('/doctor [address]');
    await hand('keys', 'Escape');
    await call('close');
  } finally { await end(); }
}, 1800000);
