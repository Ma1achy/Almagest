import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, usage, devices } from '../../src/ui/verbs.mjs';
import { handPage, startHand } from './hand-page.mjs';
import { onlySession, restingBrowser } from './rest.mjs';

export const settings = {
  configFile: false, envFile: false, logLevel: 'error', clearScreen: false,
  define: { __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'development' }), __ALMAGEST_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version) },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', watch: null, hmr: false, ws: false },
};

export async function start(ask, connected) {
  const { flags, name } = ask;
  const on = flags.on ?? (!handPage(flags.page) && devices(ask).includes('twin') ? 'twin' : 'soft');
  function validate(request) {
    const supported = devices(request);
    if (!supported.includes(on)) usage(`${request.name} needs --on ${supported.join(' or --on ')}`);
  }
  validate(ask);
  // A load asked of a visit that is not open yet is sampled from the first byte.
  const early = flags.bare && !connected && on === 'twin' && name === 'profile' && ask.args[0] === 'load'
    ? await (await import('./profile-bare.mjs')).twinSampler() : undefined;
  const leave = name === 'open' && on === 'soft' && !connected ? onlySession('software browser') : () => {};
  const host = await opened().catch(async e => { leave(); await early?.stop(); throw e; });
  async function opened() { return connected ?? (flags.file || ['compare','sheet','diff'].includes(name) || name === 'profile' && ask.args[0] === 'diff' || name==='stats' && ask.args.length || name === 'shader' && on === 'twin' ? { close() {} }
    : handPage(flags.page) || !flags.bare && ['see','hand','faults'].includes(name) ? await startHand(flags,settings,on)
    // A window on the screen is used by hand: the bare engine there is the bare page, never another in software.
    : on === 'screen' ? flags.bare ? await startHand({...flags,page:'bare?menu=0'},settings,on) : usage('Use --on screen with --page bare or app')
    : on === 'twin' && flags.bare ? await (await import('./bare-twin.mjs')).bareTwin(flags,settings.define)
    : on === 'twin' ? await (await import('./twin.mjs')).twin(flags,settings.define) : await (await import('./page.mjs')).startPage(on, flags, settings)); }
  const rest = on === 'soft' && !connected ? restingBrowser() : undefined;
  const during = work => rest ? rest.during(work) : work();
  const run = async request => {
    validate(request);
    host.guardRequest?.();
    const { flags, name, args } = request;
    if (name === 'profile' && (args[0] === 'diff' || host.bare)) return (await import('./profile-bare.mjs')).profileBare(host, request, early);
    if (name==='look' && flags.previous && resolve(flags.previous)===resolve(flags.out ?? 'look.png'))
      usage('Save the new picture separately from --previous with --out');
    if (name==='read' && flags.file) return (await import('./part.mjs')).readPart(flags);
    if (flags.bare && name==='compare' && flags.a) usage('Comparing two builds runs the old renderer. Not in yet on the bare engine');
    if (flags.bare && name==='film') return (await import('./bare-film.mjs')).bareFilm(run, flags, args);
    if (name==='compare' && flags.a) return (await import('./builds.mjs')).compareBuilds(flags,start);
    if (name==='sheet') return (await import('./evidence.mjs')).sheet(args,flags.out);
    if (name==='diff' || name==='stats' && args.length) return (await import('./metrics.mjs')).readRecordings(args);
    if (name === 'compare' || name === 'gen' && args[0] === 'diff' && args.slice(1).every(x=>x.endsWith('.json')))
      return (await import('./compare.mjs')).compare(name==='compare'?args:args.slice(1), flags);
    if (flags.scene && host.run) await host.run(parse(['go', flags.scene]));
    if (name==='record' || name==='watch') return (await import('./metrics.mjs')).recordFrames(host,flags);
    if (name==='shader' && !host.page && on!=='twin' && !flags.bare) usage('Shader inspection not in yet on this page');
    if (name === 'shader') {
      const result = await (await import('./shader.mjs')).shader(host, on, args, flags);
      if (flags.out && args[0] !== 'text') writeFileSync(flags.out,JSON.stringify(result));
      return result;
    }
    if (name==='texture' && args[0]==='read' && !flags.out && !flags.bare) usage('Use --out FILE.png or FILE.f32');
    if (name === 'check') await host.begin?.();
    let result = await host.run(request);
    if (name==='look' && flags.describe) result=await (await import('./evidence.mjs')).describeLook(result,flags,host);
    if (name === 'gen' && !flags.bare) {
      const {changes, mapPicture} = await import('./compare.mjs');
      if (args[0] === 'diff') result = changes(...result);
      if (args[0] === 'trace' && host.page) result.jobs = await host.page.evaluate(()=>globalThis.deviceRecord.jobs);
      if (result.pending) {
        if (!host.page) usage('The map needs a page worker. Use --on soft');
        await host.page.waitForFunction(()=>window.__interface.digicam.engine.worldMaps() !== null,null,{timeout:Number(flags.within ?? 60)*1000});
        result = await host.run(request);
      }
      if (result.rgba) {
        result.out = flags.out ?? 'map.png';
        await mapPicture(result,result.out);
        delete result.rgba;
      } else if (flags.out) writeFileSync(flags.out,JSON.stringify(result,(_,v)=>typeof v==='bigint'?String(v):v));
    }
    if (name === 'check') {
      const until = performance.now() + Number(flags.within ?? 0)*1000;
      while (!result.pass && performance.now() < until) {
        if (host.page) await host.page.evaluate(() => new Promise(requestAnimationFrame));
        else if (host.turn) await host.turn();
        else if (host.advancing?.()) await new Promise(resolve => setImmediate(resolve));
        else break;
        result = await host.run(request);
      }
      if (!result.pass) throw Object.assign(Error(`Check failed: ${result.condition}, got ${JSON.stringify(result.actual)}`),{status:4});
    }
    if (flags.out && !['see','look','film','buffer','texture','profile','export','gen','dump','doctor','survey'].includes(name)) writeFileSync(flags.out, JSON.stringify(result, (_,v) => typeof v === 'bigint' ? String(v) : v));
    return result;
  };
  try {
    if (name === 'open' && flags.scene) await run(parse(['go', flags.scene]));
    if (name === 'open' && flags.view) await run(parse(['view',flags.view]));
    return { ...host, on, close: async () => { rest?.end(); try { await host.close(); } finally { leave(); } }, resting: () => rest?.resting ?? false,
      setRegister(register) {host.register=register;}, run: host.pause ? async request => {
      try { return await run(request); }
      finally { await host.pause(); }
    } : request => during(() => run(request)) };
  } catch (error) { rest?.end(); await host.close(); leave(); throw error; }
}
