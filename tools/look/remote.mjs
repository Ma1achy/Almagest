import { pageWords, pageUrl } from '../../src/ui/agent-verbs.mjs';
import { parse, usage } from '../../src/ui/verbs.mjs';
import { bareQuery } from './bare-query.mjs';
import { writeFileSync } from 'node:fs';

export async function pageHost(channel, info={}) {
  let at;
  const run=async ask=>{
    const result=await channel.call(ask);
    if (!result?.at?.build) throw Error('This page has no engine build name');
    at=result.at;
    const value=result.value;
    if (ask.name==='look' && at.settings?.engine!=='bare') {
      if (typeof value?.png!=='string') throw Error('This page did not return a PNG');
      const out=ask.flags.out ?? 'look.png';
      writeFileSync(out,Buffer.from(value.png,'base64'));
      delete value.png;
      return {...value,out};
    }
    if (ask.flags.out && typeof value?.png==='string') {
      writeFileSync(ask.flags.out,Buffer.from(value.png,'base64'));
      delete value.png;
      value.out=ask.flags.out;
    }
    return value;
  };
  try {
    await run(parse(['where']));
    const sample=count=>run(parse(['watch','--n',String(count)]));
    return {run,sample,bare:at.settings?.engine==='bare',info:{...info,build:at.build},context:()=>at,close:channel.close,onDeath:channel.onDeath};
  } catch (error) { await channel.close(); throw error; }
}

export async function published(page, url, flags, close) {
  const target=pageUrl(url), path=flags.bare ? 'index.html'+bareQuery({seed:flags.seed,change:flags.change}) : '?menu=0&scenario=spiral';
  const timeout=1000*Number(flags.within ?? 180);
  await page.goto(target+path,{waitUntil:'domcontentloaded',timeout});
  if (new URL(page.url()).origin!==new URL(target).origin) usage('The build changed origin');
  await page.waitForFunction(()=>window.almagest && (!window.almagest.ask || window.almagest.ready),null,{timeout});
  const host=await pageHost({
    async call(ask) {
      if (ask.flags.size) {
        const [width,height]=ask.flags.size.split('x').map(Number);
        await page.setViewportSize({width,height});
      }
      return page.evaluate(words=>{
        if (!window.almagest?.ask) throw Error('Agent hook not in yet in this build');
        return window.almagest.ask(words);
      },pageWords(ask));
    },
    close,onDeath:stop=>page.on('crash',stop),
  },{url:target});
  return {...host,run:async ask=>{
    // The bare engine reads its own buffers and pictures (ui/bare-frame.ts).
    if (!host.bare && ['texture','buffer'].includes(ask.name)) {
      if (ask.flags.after || ask.flags.before) usage('Pass boundaries require an instrumented local build');
      const {resource}=await import('./resources.mjs');
      return resource(page,ask,async()=>{await host.run(parse(['frame']));});
    }
    return host.run(ask);
  }};
}
