import { pageWords, pageUrl } from '../../src/ui/agent/verbs.dev.mjs';
import { parse, usage } from '../../src/ui/verbs.mjs';
import { bareQuery } from './twin/query.mjs';
import { writeFileSync } from 'node:fs';

export async function pageHost(channel, info={}) {
  let at;
  const run=async ask=>{
    const result=await channel.call(ask);
    if (!result?.at?.build) throw Error('This page has no engine build name');
    at=result.at;
    const value=result.value;
    if (ask.flags.out && typeof value?.png==='string') {
      writeFileSync(ask.flags.out,Buffer.from(value.png,'base64'));
      delete value.png;
      value.out=ask.flags.out;
    }
    return value;
  };
  try {
    await run(parse(['where']));
    return {run,info:{...info,build:at.build},context:()=>at,close:channel.close,onDeath:channel.onDeath};
  } catch (error) { await channel.close(); throw error; }
}

export async function published(page, url, flags, close) {
  const target=pageUrl(url), path='index.html'+bareQuery({seed:flags.seed,change:flags.change});
  const timeout=1000*Number(flags.within ?? 180);
  await page.goto(target+path,{waitUntil:'domcontentloaded',timeout});
  if (new URL(page.url()).origin!==new URL(target).origin) usage('The build changed origin');
  await page.waitForFunction(()=>window.almagest && (!window.almagest.ask || window.almagest.ready),null,{timeout});
  return pageHost({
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
}
