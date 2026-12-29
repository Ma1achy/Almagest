import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, usage, devices } from '../../../src/ui/verbs.mjs';
import { handPage, startHand } from './hand-page.mjs';
import { onlySession, restingBrowser } from '../rest.mjs';

export const settings = {
  configFile: false, envFile: false, logLevel: 'error', clearScreen: false,
  define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }), __ALMAGEST_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version) },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', watch: null, hmr: false, ws: false },
};

export async function start(ask, connected) {
  const { flags, name } = ask;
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
    if (name === 'record') return startHand({ page: 'bare?stamp=1', size: '1512x945' }, settings, 'screen');
    return connected ?? (flags.file || ['compare','sheet','diff'].includes(name) || name === 'profile' && ask.args[0] === 'diff' || name==='stats' && ask.args.length || name === 'shader' && on === 'twin' ? { close() {} }
    : handPage(flags.page) || ['see','hand','faults'].includes(name) ? await startHand(flags,settings,on)
    : on === 'screen' ? await startHand({...flags,page:'bare?menu=0'},settings,on)
    : on === 'twin' ? await (await import('../twin/page.mjs')).bareTwin(flags, settings.define, undefined, !!flags.title)
    : await (await import('./page.mjs')).startPage(on, flags, settings)); }
  const rest = on === 'soft' && !connected ? restingBrowser() : undefined;
  const during = work => rest ? rest.during(work) : work();
  const run = async request => {
    validate(request);
    host.guardRequest?.();
    const { flags, name, args } = request;
    if (name === 'bench') return (await import('../profile/bench.mjs')).routeCosts(host, request);
    if (name === 'doctor' && flags.chain) return (await import('../chain.mjs')).worldChain(run, flags.chain);
    if (name === 'record') return (await import('../inspect/screen-record.mjs')).recordVisit(host, flags);
    if (name === 'profile') return (await import('../profile/cpu.mjs')).profileBare(host, request, early);
    if (name==='look' && flags.previous && resolve(flags.previous)===resolve(flags.out ?? 'look.png'))
      usage('Save the new picture separately from --previous with --out');
    if (name==='read' && flags.file) return (await import('../part.mjs')).readPart(flags);
    if (name==='compare' && flags.a) usage('Comparing builds is not in yet. Choose two saved answers');
    if (name==='film') return (await import('../twin/film.mjs')).bareFilm(run, flags, args);
    if (name==='sheet') return (await import('../inspect/evidence.mjs')).sheet(args,flags.out);
    if (name==='diff' || name==='stats' && args.length) return (await import('../inspect/metrics.mjs')).readRecordings(args);
    if (name === 'compare' || name === 'gen' && args[0] === 'diff' && args.slice(1).every(x=>x.endsWith('.json')))
      return (await import('../inspect/compare.mjs')).compare(name==='compare'?args:args.slice(1), flags);
    if (flags.scene && host.run) await host.run(parse(['go', flags.scene]));
    if (name === 'shader') {
      const result = await (await import('../inspect/shader.mjs')).shader(host, on, args, flags);
      if (flags.out && args[0] !== 'text') writeFileSync(flags.out,JSON.stringify(result));
      return result;
    }
    if (name === 'check') await host.begin?.();
    let result = await host.run(request);
    if (name==='look' && flags.describe) result=await (await import('../inspect/evidence.mjs')).describeLook(result,flags,host);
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
    if (name === 'open' && flags.scene) await run(parse(['go', flags.scene]));
    if (name === 'open' && flags.view) await run(parse(['view',flags.view]));
    return { ...host, on, close: async () => { rest?.end(); try { await host.close(); } finally { leave(); } }, resting: () => rest?.resting ?? false,
      setRegister(register) {host.register=register;}, run: host.pause ? async request => {
      try { return await run(request); }
      finally { await host.pause(); }
    } : request => during(() => run(request)) };
  } catch (error) { rest?.end(); await host.close(); leave(); throw error; }
}
