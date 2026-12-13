import {expect,test} from '@playwright/test';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createServer} from 'node:net';
import {displayFrame} from './display-frame';

// SafariDriver controls the installed browser. Never enable Remote Automation
// here. Set REQUIRE_SAFARI=1 on a configured Mac to fail on unavailable sessions.
test('real Safari WebGPU across Navigate and the Observe library',async({baseURL})=>{
  test.setTimeout(45*60_000);
  function unavailable(message:string) {
    if (process.env.REQUIRE_SAFARI==='1') throw Error(message);
    test.skip(true,message);
  }
  if (!existsSync('/usr/bin/safaridriver')) return unavailable('SafariDriver is not installed');
  const socket=createServer();
  await new Promise<void>((resolve,reject)=>socket.once('error',reject).listen(0,'127.0.0.1',resolve));
  const address=socket.address();
  if (!address || typeof address==='string') throw Error('No local WebDriver port');
  await new Promise<void>(resolve=>socket.close(()=>resolve()));
  const port=address.port;
  const driver=spawn('/usr/bin/safaridriver',['-p',String(port)],{stdio:'inherit'});
  let session='';
  async function command(path:string,body?:object,method=body?'POST':'GET') {
    const response=await fetch('http://127.0.0.1:'+port+session+path,{
      method, headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(150000),
    });
    const {value}=await response.json();
    if (!response.ok || value?.error) throw Error(value?.message ?? response.statusText);
    return value;
  }
  try {
    await expect.poll(()=>command('/status').then(v=>v.ready,()=>false),{timeout:10000}).toBe(true);
    try {
      const created=await command('/session',{capabilities:{alwaysMatch:{browserName:'safari'}}});
      session='/session/'+created.sessionId;
    } catch (error) {
      if (/allow remote automation|remote automation is disabled|timed out while connecting to a Safari instance/i.test(String(error)))
        return unavailable(String(error));
      throw error;
    }
    await command('/timeouts',{script:120000});
    await command('/window/rect',{width:960,height:720});
    const load=()=>command('/url',{url:new URL('/?scenario=spiral',baseURL).href});
    async function sample(target:string|number) {
      const result=await command('/execute/async',{
        script:'const done=arguments[1]; ('+displayFrame.toString()+')(arguments[0]).then(done,e=>done({failure:String(e)}))',
        args:[target],
      });
      if (result.failure) throw Error(target+' '+result.failure);
      return result as Awaited<ReturnType<typeof displayFrame>>;
    }
    async function check(target:string|number, label:string) {
      await test.step(label,async()=>{
        const frame=await sample(target);
        expect(frame.label).toBe(label);
        expect.soft(frame.invalid,label+' non-finite values').toBe(0);
        expect.soft(frame.variation,label+' fraction of varied tiles').toBeGreaterThan(.05);
      });
    }
    await load();
    await check('default','default');
    await check('Navigate','Navigate');
    await load();
    const {devices}=await sample('library');
    expect(devices).toContain('Human eye');
    expect(devices?.some(name=>name.includes('Portra'))).toBe(true);
    // Isolate surveys from earlier choices, including changes of pointing.
    for (const [i,name] of devices!.entries()) {
      await load();
      await check(i,name);
    }
  } finally {
    try { if (session) await command('',undefined,'DELETE'); }
    finally { driver.kill(); }
  }
});
