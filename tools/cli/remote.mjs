import { pageWords, pageUrl } from '../../src/ui/agent/verbs.dev.mjs';
import { parse, usage } from '../../src/ui/verbs.mjs';
import { bareQuery } from './twin/query.mjs';
import { writeFileSync } from 'node:fs';
import { releaseVisit } from './session/release.mjs';

export function writeOutputFile(ask, value) {
  if (!ask.flags.out) return;
  if (ask.flags.out.endsWith('.f32')) {
    if (typeof value?.f32 !== 'string') usage('The page did not return raw float32 bytes for ' + ask.flags.out);
    writeFileSync(ask.flags.out, Buffer.from(value.f32, 'base64'));
    delete value.f32;
    value.out = ask.flags.out;
  } else if (typeof value?.f32 === 'string') {
    writeFileSync(ask.flags.out, Buffer.from(value.f32, 'base64'));
    delete value.f32;
    value.out = ask.flags.out;
  } else if (typeof value?.png === 'string') {
    writeFileSync(ask.flags.out, Buffer.from(value.png, 'base64'));
    delete value.png;
    value.out = ask.flags.out;
  }
}

export async function pageHost(channel, info={}) {
  let at;
  const run=async (ask, progress)=>{
    const result=await channel.call(ask, progress);
    if (!result?.at?.build) throw Error('This page has no engine build name');
    at=result.at;
    const value=result.value;
    writeOutputFile(ask, value);
    return value;
  };
  try {
    await run(parse(['where']));
    return {run,info:{...info,build:at.build},context:()=>at,close:channel.close,onDeath:channel.onDeath};
  } catch (error) { await channel.close(); throw error; }
}

export async function published(page, url, flags, close, { tools = false } = {}) {
  const target=pageUrl(url), path='index.html'+bareQuery({seed:flags.seed,change:flags.change,tools:tools ? '1' : undefined});
  const timeout=1000*Number(flags.within ?? 180);
  await page.goto(target+path,{waitUntil:'domcontentloaded',timeout});
  if (new URL(page.url()).origin!==new URL(target).origin) usage('The build changed origin');
  await page.waitForFunction(() => window.almagest?.ready ?? globalThis.almagestPlace?.()?.pictureFrame > 0, null, { timeout });
  const release = await page.evaluate(() => !window.almagest?.ask) ? releaseVisit(page, timeout) : undefined;
  return pageHost({
    async call(ask) {
      if (ask.flags.size) {
        const [width,height]=ask.flags.size.split('x').map(Number);
        await page.setViewportSize({width,height});
      }
      if (release) return release(ask);
      return page.evaluate(words=>{
        if (!window.almagest?.ask) throw Object.assign(Error('Agent tools are missing in this built page. Open with ?tools=1 on a build that includes them.'), { status: 2, kind: 'missing-tool' });
        return window.almagest.ask(words);
      },pageWords(ask));
    },
    close,onDeath:stop=>page.on('crash',stop),
  },{url:target});
}
