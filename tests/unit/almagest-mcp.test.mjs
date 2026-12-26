import { views } from '../../src/engine/debug-views';
import {expect,it} from 'vitest';
import {spawn,spawnSync} from 'node:child_process';
import {existsSync,unlinkSync,readFileSync} from 'node:fs';
import {mcp} from '../../tools/look/mcp.mjs';
import {pairing} from '../../tools/look/pair.mjs';
import {livePage,pageRequest,pageUrl} from '../../src/ui/agent-verbs.mjs';
import {parse} from '../../src/ui/verbs.mjs';

const rpc=(id,method,params)=>JSON.stringify({jsonrpc:'2.0',id,method,params});
const init=rpc(1,'initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}});
const ready=rpc(undefined,'notifications/initialized');
const ask=(name,args={})=>rpc(4,'tools/call',{name,arguments:args});
it('speaks newline JSON-RPC on stdio with the same structured answer as the CLI',async()=>{
  const lines=[init,ready,rpc(2,'tools/list'),ask('open',{on:'twin'}),ask('do',{verb:'read',args:['counts.bodies']}),ask('close')];
  const run=(words,input)=>spawnSync(process.execPath,['tools/almagest.mjs',...words],{encoding:'utf8',input});
  // The server ends with its caller, so the input stays open until every reply is here.
  const response=await new Promise((done,no)=>{
    const child=spawn(process.execPath,['tools/almagest.mjs','mcp']);
    let stdout='',stderr='';
    child.stdout.on('data',d=>{ stdout+=d; if (stdout.split('\n').length>5) child.stdin.end(); });
    child.stderr.on('data',d=>{ stderr+=d; });
    child.on('error',no).on('close',status=>done({status,stdout,stderr}));
    child.stdin.write(lines.join('\n')+'\n');
  });
  expect(response.status,response.stderr).toBe(0);
  const replies=response.stdout.trim().split('\n').map(line=>JSON.parse(line));
  expect(replies).toHaveLength(5);
  expect(replies[0].result.protocolVersion).toBe('2025-06-18');
  expect(replies[1].result.tools.map(t=>t.name)).toEqual(['open','do','look','read','help','job','close']);
  expect(replies[2].result.structuredContent.ok).toBe(true);
  const result=replies[3].result;
  expect(result.structuredContent).toEqual(JSON.parse(run(['read','counts.bodies']).stdout));
  expect(result.content[0].text).toBe(JSON.stringify(result.structuredContent));
  expect(replies[4].result.structuredContent.ok).toBe(true);
});
it('rejects bad handshakes, unknown methods, unlisted verbs, bad flags and arbitrary files',async()=>{
  const {request}=mcp({launch:async()=>({close(){},on:'twin'})});
  expect((await request('?!')).error.code).toBe(-32700);
  expect((await request('{}')).error.code).toBe(-32600);
  expect((await request(ask('help'))).error.code).toBe(-32002);
  await request(init); await request(ready);
  expect((await request(rpc(1,'some-method'))).error.code).toBe(-32601);
  for (const a of [ask('do',{verb:'eval'}),ask('do',{verb:'read',args:[{}]}),ask('open',{file:'a'})])
    expect((await request(a)).error.code).toBe(-32602);
  await request(ask('open'));
  for (const a of [ask('do',{verb:'read',args:['--out','a']}),ask('do',{verb:'turn',args:['bad']}),ask('read',{file:'package.json'}),ask('do',{verb:'read',args:['--file','package.json']}),ask('do',{verb:'gen',args:['diff','a.json','b.json']})])
    expect((await request(a)).result.isError).toBe(true);
});
it('lets a stranger follow help, doctor and the named verbs to three planted faults',async()=>{
  const frame={ground:{late:14,coarser:3},errors:['maker stopped'],counts:{bodies:0}};
  const data={rows:Array.from({length:1000},(_,i)=>({index:i,temperature:i})),shape:[1000,2]};
  const server=mcp({launch:async()=>({on:'twin',close(){},run({name}){
    if (name==='doctor') return {frame,findings:[{severity:'error',text:'Camera width is invalid.',value:0,next:'read camera.width'}]};
    if (name==='lod') return frame.ground;
    if (name==='read') return 0;
    if (name==='frame') return frame;
    if (name==='dump') return data;
  }})});
  await server.request(init); await server.request(ready);
  const call=async (...args)=>(await server.request(ask(...args))).result.structuredContent;
  const help=await call('help'), names=help.data.verbs.map(v=>v.name);
  await call('open');
  const report=await call('do',{verb:help.next[0]});
  const answers=[];
  for (const {next} of report.findings) {
    const [verb,...args]=next.split(' ');
    expect(names).toContain(verb);
    answers.push((await call('do',{verb,args})).data);
  }
  expect(answers).toContainEqual(frame);
  expect(answers).toContainEqual(frame.ground);
  expect(answers).toContain(0);
  const dump=await call('do',{verb:'dump',args:['bodies','here']});
  expect(dump.data.omitted).toBe(996);
  const file=dump.data.artifact.file;
  try {
    const parts=[];
    let offset=0;
    while (offset!==null) {
      const result=await call('read',{file,offset,count:12345});
      parts.push(Buffer.from(result.data.base64,'base64'));
      offset=result.data.next;
    }
    expect(Buffer.concat(parts)).toEqual(readFileSync(file));
    expect(JSON.parse(Buffer.concat(parts))).toEqual(data);
  } finally {if (existsSync(file)) unlinkSync(file);}
  await server.close();
});
it('pairs one requesting visitor by origin, code and secret and closes pending calls',async()=>{
  const pair=pairing(), body={code:'1234ABCD',token:'a'.repeat(32)}, sent=[];
  const accept=(action,b=body,origin=pair.origin)=>pair.accept(origin,action,b,v=>sent.push(v));
  expect(accept('/invite',body,'https://elsewhere.test')).toBe(false);
  expect(accept('/invite')).toBe(true);
  expect(()=>pair.open('wrong')).toThrow('code');
  const channel=pair.open(body.code);
  expect(()=>pair.open(body.code)).toThrow();
  expect(accept('/poll',{...body,token:'b'.repeat(32)})).toBe(false);
  const answer=channel.call(parse(['where']));
  expect(accept('/poll')).toBe(true);
  expect(sent.at(-1)).toEqual({words:['where']});
  expect(accept('/poll',{...body,reply:{value:7}})).toBe(true);
  await expect(answer).resolves.toEqual({value:7});
  const pending=channel.call(parse(['frame']));
  pair.drop();
  await expect(pending).rejects.toThrow('ended');
  expect(accept('/poll')).toBe(false);
});
it('keeps scripts, storage, keys, files, and third party targets outside the page hook',()=>{
  expect(pageUrl('live')).toBe(livePage);
  for (const url of ['file:///etc','http://127.0.0.1.example','https://ma1achy.github.io/other/','https://example.org'])
    expect(()=>pageUrl(url)).toThrow();
  for (const words of [['page'],['eval','alert(1)'],['copy'],['export'],['film','a'],['shader','run','x'],['look','--out','a'],['read','--page','live'],['read','--file','a'],['__proto__']])
    expect(()=>pageRequest(words)).toThrow();
  expect(pageRequest(['turn','-1']).name).toBe('turn');
});
it('follows the engine’s own doctor findings from help to an invalid body, camera and engine error',async()=>{
  const {rig}=await import('./interface/rig');
  const {askEngine}=await import('../../src/app/agent-hook');
  const {pageWords}=await import('../../src/ui/agent-verbs.mjs');
  const {pageHost}=await import('../../tools/look/remote.mjs');
  const {start}=await import('../../tools/look/driver.mjs');
  const {engine,session,m}=rig();
  m.attach(engine);
  engine.loadScene('system:42');
  engine.record.bodies[0].mass=-5;
  session.camera.width=0;
  m.console.error('maker stopped');
  const server=mcp({launch:async ask=>start(ask,await pageHost({call:q=>askEngine(m,pageWords(q)),close(){}}))});
  const call=async (...args)=>(await server.request(ask(...args))).result.structuredContent;
  await server.request(init); await server.request(ready);
  const files=[];
  async function follow(command) {
    const [verb,...args]=command.split(' ');
    const answer=await call('do',{verb,args});
    expect(answer.ok,answer.error).toBe(true);
    if (answer.data?.artifact) files.push(answer.data.artifact.file);
    return answer;
  }
  try {
    const help=await call('help');
    expect((await call('open',{on:'soft'})).ok).toBe(true);
    const report=await follow(help.next[0]);
    const causes=[];
    for (const {next} of report.findings) {
      expect(help.data.verbs.some(v=>v.name===next.split(' ')[0])).toBe(true);
      causes.push((await follow(next)).data);
    }
    expect(causes).toContain(0);
    expect(causes.find(c=>c.rows).rows[0].mass).toBe(-5);
    expect(causes.find(c=>c.errors).errors).toContain('maker stopped');
    const failed=await call('do',{verb:'read',args:['absent']});
    expect(failed.ok).toBe(false);
    expect(failed.at).toEqual(report.at);
  } finally {
    await server.close();
    for (const file of files) if (existsSync(file)) unlinkSync(file);
  }
});
it('asks each build the same engine question and closes one before opening the other',async()=>{
  const {compareBuilds}=await import('../../tools/look/builds.mjs');
  const visits=[];
  const result=await compareBuilds({a:'live',b:'local',verb:'read counts.bodies'},async q=>{
    const build=q.flags.page;
    visits.push(build);
    return {run(request){
      expect(request.args).toEqual(['counts.bodies']);
      return build==='local'?4:3;
    },context:()=>({build}),close(){visits.push('closed');}};
  });
  expect(visits).toEqual([livePage,'closed','local','closed']);
  expect(result.rows[0].delta).toBe(1);
  expect(result.a.build).toBe(livePage);
  expect(result.b.build).toBe('local');
});
it('returns a picture as MCP image content and serves both picture files by byte offset',async()=>{
  const {pageHost}=await import('../../tools/look/remote.mjs');
  const {start}=await import('../../tools/look/driver.mjs');
  const {pngBytes}=await import('../../tools/drawn/files');
  const bytes=pngBytes(2,1,Uint8Array.of(4,7,9,255,255,255));
  const server=mcp({launch:async ask=>start(ask,await pageHost({
    call(q) {
      const regions={columns:1,rows:1,samples:[{thing:'world',level:1}]};
      const value=q.name==='look' ? {width:2,height:1,regions,view:'photometric',colours:'Camera bands',png:bytes.toString('base64')} : {};
      return {value,at:{build:'test'}};
    },close(){},
  }))});
  await server.request(init); await server.request(ready);
  await server.request(ask('open',{on:'soft'}));
  const {result}=await server.request(ask('look',{args:['--describe']}));
  const files=result.structuredContent.pictures.map(p=>p.file);
  try {
    expect(result.isError,result.structuredContent.error).toBe(false);
    expect(result.content[1]).toEqual({type:'image',mimeType:'image/png',data:bytes.toString('base64')});
    expect(files.length).toBe(2);
    for (const file of files) {
      const part=(await server.request(ask('read',{file,count:4}))).result.structuredContent.data;
      expect(part.next).toBe(4);
      expect(Buffer.from(part.base64,'base64')).toEqual(readFileSync(file).subarray(0,4));
    }
  } finally {
    for (const file of files) if (existsSync(file)) unlinkSync(file);
    await server.close();
  }
});
it('only invites loopback on request, keeps a visible mark and ends access on disconnect or page hide',async()=>{
  const {vi}=await import('vitest');
  const {loopback}=await import('../../src/ui/agent-verbs.mjs');
  const pair=pairing();
  const events=new EventTarget(),marks=new Set(),urls=[];
  const createElement=()=>({style:{},remove(){marks.delete(this);}});
  vi.stubGlobal('document',{createElement,body:{append:node=>marks.add(node)}});
  vi.stubGlobal('addEventListener',events.addEventListener.bind(events));
  vi.stubGlobal('removeEventListener',events.removeEventListener.bind(events));
  vi.stubGlobal('window',{almagest:{ask:async words=>({at:{build:'tab'},value:pageRequest(words).name})}});
  vi.stubGlobal('fetch',(url,options)=>new Promise((resolve,reject)=>{
    urls.push(url);
    if (!url.startsWith(loopback+'/') || options.credentials!=='omit' || options.redirect!=='error') return reject(Error('Unexpected destination'));
    const ok=pair.accept(pair.origin,new URL(url).pathname,JSON.parse(options.body),reply=>resolve({ok:true,json:async()=>reply}));
    if (!ok) reject(Error('Request denied'));
  }));
  try {
    const {shareTab}=await import('../../src/app/agent-tab');
    expect(urls).toEqual([]);
    for (const end of ['press','hide']) {
      const finished=shareTab(),[mark]=marks;
      expect(mark.textContent).toMatch(/^Agent code [A-F0-9]{8}/);
      const code=mark.textContent.split(' ')[2];
      const channel=pair.open(code);
      const answer=await channel.call(parse(['where']));
      expect(answer.value).toBe('where');
      expect(mark.textContent).toContain('Disconnect');
      if (end==='press') mark.onclick();
      else events.dispatchEvent(new Event('pagehide'));
      await finished;
      expect(marks.size).toBe(0);
      expect(()=>pair.open(code)).toThrow();
      await expect(channel.call(parse(['where']))).rejects.toThrow();
    }
    expect(urls.filter(url=>url===loopback+'/leave')).toHaveLength(2);
  } finally {pair.drop();vi.unstubAllGlobals();}
});

it('lets an agent read a pixel and every view of the one list on a page',()=>{
  for (const {id} of views) expect(pageRequest(['view',id]).args).toEqual([id]);
  expect(pageRequest(['view','list','json']).name).toBe('view');
  expect(pageRequest(['pixel','3','4','--why']).flags.why).toBe(true);
});
