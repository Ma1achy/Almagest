import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, usage, devices } from '../../../src/ui/verbs.mjs';
import { handPage, startHand } from './hand-page.mjs';
import { checkShots, findShot, shotFlight, shotList, shotNamed, shotStart, universeOf } from './shots.mjs';
import { onlySession, restingBrowser } from '../rest.mjs';

export const settings = {
  configFile: false, envFile: false, logLevel: 'error', clearScreen: false,
  define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }), __ALMAGEST_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version) },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', watch: null, hmr: false, ws: false },
};

export async function start(ask, connected) {
  const { name } = ask;
  const shot = !connected && (name === 'go' || name === 'look') ? findShot(ask.args.join(' ')) : undefined;
  const scene = !connected && name === 'open' && ask.flags.scene ? findShot(ask.flags.scene) : undefined;
  const flags = shot?.address ? { ...shotStart(shot), ...ask.flags } : scene?.address ? { ...universeOf(scene), ...ask.flags } : ask.flags;
  if (!connected && name === 'shots') {
    if (flags.on && flags.on !== 'twin') usage('Use --on twin with shots');
    return { on: 'twin', close() {}, run: request => runShots(request) };
  }
  if (!connected && name === 'look' && flags.shot) return shotVisit(ask);
  if (!connected && (name === 'first-bad' || name === 'compare' && ask.args.length > 2)) {
    if (flags.built) throw Object.assign(Error('Two commits cannot share one --built folder.'), { status: 2, kind: 'unsupported-with-built' });
    return { on: 'twin', close() {}, run: async (request, progress) => name === 'compare'
    ? (await import('../commits/compare.mjs')).compareCommits(process.cwd(), request) : (await import('../commits/first-bad.mjs')).firstBad(process.cwd(), request, progress) };
  }
  if (!connected && name === 'replay') return { on: 'twin', close() {}, run: async request => (await import('../capture/replay.mjs')).replay(request) };
  if (!connected && name === 'proof' && ask.args[0] === 'bones') {
    const on = flags.on ?? 'twin';
    return { on, close() {}, run: async (request, progress) => (await import('./bones.mjs')).proveBones({ ...request, flags: { ...request.flags, on } }, start, progress) };
  }
  if (name === 'record') {
    const { readyToRecord, routeOf } = await import('../inspect/screen-record.mjs');
    readyToRecord(flags);
    routeOf(flags.route);
  }
  const on = name === 'record' ? 'screen' : flags.on ?? (!handPage(flags.page) && devices(ask).includes('twin') ? 'twin' : 'soft');
  function validate(request) {
    const supported = devices(request);
    if (!supported.includes(on)) usage(`${request.name} needs --on ${supported.join(' or --on ')}`);
  }
  validate(ask);
  // A load asked of a visit that is not open yet is sampled from the first byte.
  const early = !connected && on === 'twin' && name === 'profile' && ask.args[0] === 'load'
    ? await (await import('../profile/cpu.mjs')).twinSampler() : undefined;
  const leave = name === 'open' && on === 'soft' && !connected ? onlySession('software browser') : () => {};
  const host = await opened().catch(async e => { leave(); await early?.stop(); throw e; });
  async function opened() {
    if (name === 'record') return startHand({ page: 'bare?stamp=1', size: '1512x945', ...flags.built && { built: flags.built } }, settings, 'screen');
    return connected ?? (flags.file || ['compare','sheet','diff','join-check'].includes(name) || name === 'profile' && ask.args[0] === 'diff' || name === 'inspect' && ['pattern', 'pictures'].includes(ask.args[0]) || name==='stats' && ask.args.length || name === 'shader' && on === 'twin' ? { close() {} }
    : handPage(flags.page) || ['see','hand','faults'].includes(name) ? await startHand(flags,settings,on)
    : on === 'screen' ? await startHand({...flags,page:'bare?menu=0'},settings,on)
    : on === 'twin' ? await (await import('../twin/page.mjs')).bareTwin(flags, settings.define, undefined, !!flags.title)
    : await (await import('./page.mjs')).startPage(on, flags, settings)); }
  const rest = on === 'soft' && !connected ? restingBrowser() : undefined;
  const during = work => rest ? rest.during(work) : work();
  const run = async (request, progress) => {
    validate(request);
    host.guardRequest?.();
    const { flags, name, args } = request;
    if (name === 'shots') return runShots(request);
    if (name === 'replay') return (await import('../capture/replay.mjs')).replay(request);
    if (name === 'capture' && !flags.part && !flags.end && !flags.zip) return (await import('../capture/take.mjs')).takeCapture(host, request);
    if (name === 'look' && flags.shot) {
      const capture = await shotVisit(request);
      try { return await capture.run(request); }
      finally { await capture.close(); }
    }
    if (name === 'bench') return (await import('../profile/bench.mjs')).routeCosts(host, request);
    if (name === 'doctor' && flags.chain) return (await import('../chain.mjs')).worldChain(run, flags.chain);
    if (name === 'gate' && flags.reference && !flags.reference.startsWith('{')) request = { ...request, flags: { ...flags, reference: readFileSync(flags.reference, 'utf8') } };
    if (name === 'record') return (await import('../inspect/screen-record.mjs')).recordVisit(host, flags);
    if (name === 'profile') return (await import('../profile/cpu.mjs')).profileBare(host, request, early);
    if (name==='look' && flags.previous && resolve(flags.previous)===resolve(flags.out ?? 'look.png'))
      usage('Save the new picture separately from --previous with --out');
    if (name==='read' && flags.file) return (await import('../part.mjs')).readPart(flags);
    if (name==='compare' && flags.a) usage('Comparing builds is not in yet. Choose two saved answers');
    if (name==='film') return (await import('../twin/film.mjs')).bareFilm(run, flags, args);
    if (name==='inspect' && args[0]==='pictures') { const { judgePictures, pictureFiles } = await import('../inspect/pictures.mjs'); return judgePictures(pictureFiles(args.slice(1)), { before: flags.before }); }
    if (name==='inspect' && args[0]==='pattern') return (await import('../inspect/pattern.mjs')).patternReport(args.slice(1));
    if (name==='sheet') return (await import('../inspect/evidence.mjs')).sheet(args,flags.out);
    if (name === 'join-check') {
      const checked = await (await import('../inspect/join-check.mjs')).joinCheck(process.cwd(), {
        base: flags.base ?? 'main',
        full: !!flags.full,
        typesRunner: process.env.ALMAGEST_TYPES_RUNNER,
        testRunner: process.env.ALMAGEST_TEST_RUNNER,
      });
      if (!checked.ok) usage(checked.error.reason || checked.error.kind);
      return checked.value;
    }
    if (name==='diff') return (await import('../inspect/metrics.mjs')).readRecordings(args);
    if (name==='stats') {
      const metrics = await import('../inspect/metrics.mjs');
      return args.length ? metrics.readRecordings(args) : metrics.analyse([await metrics.recordFrames(host, { ...flags, n: '1' })]);
    }
    if (name === 'compare' || name === 'gen' && args[0] === 'diff' && args.slice(1).every(x=>x.endsWith('.json')))
      return (await import('../inspect/compare.mjs')).compare(name==='compare'?args:args.slice(1), flags);
    if (flags.scene && host.run && name !== 'open') await host.run(toScene(flags));
    if (name === 'shader') {
      const result = await (await import('../inspect/shader.mjs')).shader(host, on, args, flags);
      if (flags.out && args[0] !== 'text') writeFileSync(flags.out,JSON.stringify(result));
      return result;
    }
    if (name === 'check') await host.begin?.();
    let result = await host.run(request, progress);
    if (name==='look' && flags.describe) result=await (await import('../inspect/evidence.mjs')).describeLook(result,flags,host);
    if (name==='look' && lightView(result.view ?? flags.view) && /\.png$/i.test(result.out ?? '')) result={...result,findings:[...result.findings ?? [],...(await import('../inspect/pattern.mjs')).patternFindings(result.out)]};
    if (name==='look' && flags.kinds && result.out) result={...result,kinds:(await import('../inspect/kinds-file.mjs')).saveKinds(result.out, await host.run(parse(['inspect','kinds'])))};
    if (name === 'check') {
      const until = performance.now() + Number(flags.within ?? 0)*1000;
      while (!result.pass && performance.now() < until) {
        if (host.profiled) await host.profiled.evaluate(() => new Promise(requestAnimationFrame));
        else if (host.turn) await host.turn();
        else if (host.advancing?.()) await new Promise(resolve => setImmediate(resolve));
        else break;
        result = await host.run(request);
      }
      if (!result.pass) throw Object.assign(Error(`Check failed: ${result.condition}, got ${JSON.stringify(result.actual)}`),{status:4});
    }
    if (flags.out && !['see','look','film','buffer','texture','profile','export','gen','dump','doctor','survey','watch','proof'].includes(name)) writeFileSync(flags.out, JSON.stringify(result, (_,v) => typeof v === 'bigint' ? String(v) : v));
    return result;
  };
  try {
    if (on === 'screen' && host.page && (name === 'record' || /[?&]stamp=1(?:&|$)/.test(flags.page))) {
      const { connectRecorder } = await import('../inspect/screen-record.mjs');
      await connectRecorder(host);
    }
    if (name === 'open' && flags.scene) await run(toScene(flags));
    if (name === 'open' && flags.view) await run(parse(['view',flags.view]));
    return { ...host, on, close: async () => { rest?.end(); try { await host.close(); } finally { leave(); } }, resting: () => rest?.resting ?? false,
      setRegister(register) {host.register=register;}, run: host.pause ? async (request, progress) => {
      try { return await run(request, progress); }
      finally { await host.pause(); }
    } : (request, progress) => during(() => run(request, progress)) };
  } catch (error) { rest?.end(); await host.close(); leave(); throw error; }
}

const lightView=view=>!view || view==='none' || view.startsWith('light-picture');

function toScene({ scene, ...flags }) {
  const options = ['height', 'within', 'arrive', 'distance', 'lens', 'aim', 'at', 'ticks', 'spot', 'stand'];
  return parse(['go', scene, ...options.filter(key => flags[key] !== undefined)
    .map(key => flags[key] === true ? '--' + key : '--' + key + '=' + flags[key])]);
}

function runShots({ args, flags }) {
  if (!args.length) return { shots: shotList() };
  if (args[0] !== 'check') {
    if (args.length !== 1) usage('Use shots NAME or shots check [NAME]');
    return { shots: [shotNamed(args[0])] };
  }
  return checkShots(args.slice(1), async setup => (await import('../twin/page.mjs')).bareTwin(setup, settings.define), flags.within);
}

const isGalaxyAddress = address => /^-?\d+\//.test(address);
const openingPage = ({ address }) => isGalaxyAddress(address) ? 'bare?at=' + encodeURIComponent(address) : 'bare';

async function shotVisit(ask) {
  const { flags } = ask;
  if (ask.args.length || flags.scene) usage('Use --shot alone for the destination');
  const shot = shotNamed(flags.shot);
  if (shot.reason) usage(shot.name + ': ' + shot.reason);
  if (flags.on === 'twin') usage('The twin checks shot addresses. Use --on soft, chip or screen for a picture');
  const { shot: name, ...captureFlags } = flags;
  const setup = shotStart(shot);
  const open = { name: 'open', args: [], flags: { ...setup, on: flags.on ?? 'soft', page: flags.page === true || flags.page === 'bare' ? openingPage(shot) : flags.page,
    size: flags.size ?? setup.size, march: flags.march, within: flags.within, passing: true, ...flags.built && { built: flags.built } } };
  const visit = await start(open);
  try {
    await visit.run(shotFlight(shot, flags.within, true));
    const settling = shotFlight(shot, flags.within);
    await visit.run(flags.rays ? { ...settling, flags: { ...settling.flags, rays: flags.rays } } : settling);
    return { ...visit, run: async () => {
      const picture = await visit.run({ name: 'look', args: [], flags: { ...captureFlags, settled: true } });
      return { ...picture, shot: name, old: shot.old };
    } };
  } catch (error) {
    await visit.close();
    throw error;
  }
}
