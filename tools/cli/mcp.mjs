import { createInterface } from 'node:readline';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { filmPath } from './batch.mjs';
import { jobs } from './jobs.mjs';
import { endWithCaller } from './owner.mjs';
import { randomBytes } from 'node:crypto';
import { usage } from '../../src/ui/verbs.mjs';
import { parse, verbs } from './words.mjs';
import { answerFor, engineFailure, localBuild } from './answer.mjs';
import { encode, save } from './artifacts.mjs';
import { readPart, maxPartBytes } from './part.mjs';
import { start } from './session/driver.mjs';
import { startVisit } from './session/apart.mjs';

const string={type:'string'}, args={type:'array',items:string};
/** Verbs that `do` does not take, each with why. A verb is in this list or offered (tests/unit/ui/agent/mcp.test.mjs). */
export const left={
  mcp:'It is this server', open:'The open tool does it', close:'The close tool does it', help:'The help tool does it',
  look:'The look tool does it',   copy:'It writes the clipboard of the person; export returns the text',
};
export const names=verbs.filter(v=>v.on.length && !Object.hasOwn(left,v.name)).map(v=>v.name);
const tool=(name,description,properties={},required=[])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});
export const tools=[
  tool('open','Open a private visit with an optional seed and settings such as imagined=1,peoples=1, or connect using the code shown by the visitor.',{on:{enum:['twin','soft','chip','screen']},page:string,built:string,scene:string,size:string,view:string,seed:string,change:string,code:string,arrive:{type:'boolean'},within:string,distance:string,height:string,aim:string,lens:string,at:string,ticks:string,spot:string,stand:string}),
  tool('do','Run a verb. Supply arguments as individual command line words. Use --schema for the answer form.',{verb:{enum:names},args},['verb']),
  tool('look','Capture the picture and its numbers.',{args}),
  tool('read','Read bytes from a returned file. Continue with the next offset. Contents are base64.',{file:string,offset:{type:'integer',minimum:0},count:{type:'integer',minimum:1,maximum:maxPartBytes}},['file']),
  tool('help','Discover commands, arguments, units, devices and examples.',{verb:string,schema:{type:'boolean'}}),
  tool('job','Progress and result of a long run that do started (film), or stop it.',{id:string,stop:{type:'boolean'}},['id']),
  tool('close','Close the current visit.'),
];
const invalid=message=>{ throw Object.assign(Error(message),{code:-32602}); };
function checked(name,input) {
  const schema=tools.find(t=>t.name===name)?.inputSchema;
  if (!schema || !input || Array.isArray(input) || typeof input!=='object') invalid('Choose a listed tool and give an object');
  for (const k of schema.required) if (!Object.hasOwn(input,k)) invalid('Give '+k);
  for (const [key,v] of Object.entries(input)) {
    if (!Object.hasOwn(schema.properties,key)) invalid('Unknown argument '+key);
    const s=schema.properties[key];
    const ok=s.enum ? s.enum.includes(v) : s.type==='array' ? Array.isArray(v) && v.every(x=>typeof x==='string') :
      s.type==='boolean' ? typeof v==='boolean' :
      s.type==='integer' ? Number.isSafeInteger(v) && v>=s.minimum && v<=(s.maximum ?? Number.MAX_SAFE_INTEGER) :
      typeof v===s.type && (s.type!=='string' || !!v);
    if (!ok) invalid('Check '+key+' against tools/list');
  }
}

function content(answer,png) {
  const {status,...body}=answer;
  const content=[{type:'text',text:encode(body)}];
  if (png) content.push({type:'image',mimeType:'image/png',data:png.toString('base64')});
  return {content,structuredContent:body,isError:!body.ok};
}

export function mcp({flags={},pair,launch=startVisit,spawnJob}={}) {
  const files=new Map(), long=jobs(spawnJob);
  const register=(file,raw)=>files.set(file,raw);
  let engine,phase='new';
  const close=async()=>{
    const old=engine;
    engine=undefined;
    long.close();
    await old?.close();
    // What was handed back goes with the visit.
    for (const file of files.keys()) try { unlinkSync(file); } catch (e) { if (e.code!=='ENOENT') throw e; }
    files.clear();
  };
  async function call(name,input) {
    checked(name,input);
    let words=[name],temp;
    try {
      if (name==='read') {
        const data=readPart(input,files);
        return content(await answerFor({name,flags:{}},words,engine,undefined,data));
      }
      if (name==='job') {
        const state=long.read(input.id,input.stop);
        if (!state) usage('Unknown job. Use the handle that do returned');
        const strip=state.state==='done' && state.file && files.get(state.file);
        return content(await answerFor({name,flags:{}},words,engine,undefined,state),strip);
      }
      // On the chip the film is of the visit that is open. In software it is long and runs beside the server.
      if (name==='do' && input.verb==='film') {
        if (!engine) usage('Open a visit first: the film is of the engine that is open');
        const [text,...options]=input.args ?? [];
        let entries;
        try { entries=JSON.parse(text); } catch { usage('Give the film as a JSON list of commands, then --strip or --size'); }
        filmPath(entries);
        const ask=parse(['film','film.json',...options]);
        if (Object.keys(ask.flags).some(k=>!['strip','size','settled'].includes(k))) usage('A film takes --strip, --size and --settled');
        const stem='.almagest-'+randomBytes(16).toString('hex');
        writeFileSync(stem+'.json',JSON.stringify(entries),{flag:'wx',mode:0o600});
        if (engine.on==='chip') {
          const {bareFilm}=await import('./twin/film.mjs'), own={...ask.flags,out:stem+'.png',strip:true};
          const film=await bareFilm(command=>engine.run(typeof command==='string' ? parse(command) : command),own,[stem+'.json']).finally(()=>unlinkSync(stem+'.json'));
          register(film.strip,readFileSync(film.strip));
          for (const frame of film.frames) register(frame,readFileSync(frame));
          return content(await answerFor({name:'job',flags:{}},words,engine,undefined,{state:'done',file:film.strip,frames:film.frames,engine:'bare',on:'chip',from:'the visit that is open'}));
        }
        const job=long.begin(['film',stem+'.json','--on','soft','--out',stem+'.png',...options],ended=>{
          unlinkSync(stem+'.json');
          if (ended.state==='done' && existsSync(stem+'.png')) register(stem+'.png',readFileSync(stem+'.png'));
        });
        job.file=stem+'.png';
        return content(await answerFor({name:'job',flags:{}},words,engine,undefined,{job:job.id,state:job.state,file:job.file,
          engine:'bare',on:'soft',from:'a fresh visit, not the one that is open'}));
      }
      if (name==='help') {
        words=['help',...input.verb?[input.verb]:[],input.schema?'--schema':'--json'];
        return content(await answerFor(parse(words),words));
      }
      if (name==='close') {
        if (!engine) usage('Open a visit first');
        const reply=await answerFor(parse(words),words,engine,undefined,{closed:true});
        await close();
        return content(reply);
      }
      if (name==='open') {
        if (engine) usage('Close the current visit first');
        if (input.code) {
          if (!pair || Object.keys(input).length!==1) usage('Start mcp --attach, then give only the code');
          const {pageHost}=await import('./remote.mjs');
          const channel=await pageHost(pair.open(input.code));
          engine={...await start(parse(['open','--on','soft']),channel),on:'visitor'};
        } else {
          for (const key of ['on','page','built','scene','size','view','seed','change','arrive','within','distance','height','aim','lens','at','ticks','spot','stand']) {
            const value=input[key] ?? flags[key];
            if (value === true) words.push('--'+key);
            else if (value) words.push('--'+key,value);
          }
          engine=await launch(parse(words));
        }
        engine.setRegister?.(register);
        return content(await answerFor(parse(words),words,engine,register,{opened:true,...engine.info}));
      }
      words=[name==='do'?input.verb:'look',...input.args ?? []];
      const ask=parse(words);
      if (ask.flags.schema) return content(await answerFor(ask,words));
      if (ask.name==='read' && ask.flags.file)
        return content(await answerFor(ask,words,engine,undefined,readPart(ask.flags,files)));
      if (ask.name === 'first-bad' || !engine && (ask.name === 'shots' || ask.name === 'join-check' || ask.name === 'look' && ask.flags.shot)) {
        const standalone = await launch(ask);
        try {
          const answer = await answerFor(ask, words, standalone, register);
          return content(answer, files.get(answer.pictures?.[0]?.file));
        } finally { await standalone.close(); }
      }
      if (!engine) usage('Open a visit first');
      if (['session','out','with','previous','page','built','scene','on','march'].some(key=>key in ask.flags))
        usage('Choose the device and scene at open. Files are assigned by the server');
      if (ask.name==='shader' && ask.args[0]==='run' || ask.name==='gen' && ask.args[0]==='diff' && ask.args.slice(1).some(x=>!/^\d+$/.test(x)))
        usage('Use a numeric seed or a read-only shader request');
      if (ask.name==='sheet') {
        if (ask.args.some(file=>!files.has(file))) usage('Choose pictures and answers returned by this server');
        temp='.almagest-'+randomBytes(16).toString('hex')+'.html';
        const {sheet}=await import('./inspect/evidence.mjs');
        const value=await sheet(ask.args,temp);
        value.artifact=save(readFileSync(temp),'html',undefined,[ask.args.length],register);
        value.out=value.artifact.file;
        return content(await answerFor(ask,words,engine,register,value));
      }
      if (['diff','compare'].includes(ask.name) || ask.name==='stats' && ask.args.length) {
        if (ask.name==='compare' && !ask.flags.a) {
          if (ask.args.some(file=>!files.has(file))) usage('Choose two answers or two pictures returned by this server, or --a live --b local');
          const {compareHeld}=await import('./inspect/compare.mjs');
          const {value,picture}=await compareHeld(ask.args.map(file=>({name:file,bytes:files.get(file)})));
          if (picture) value.artifact=save(picture,'png',undefined,[value.width,value.height],register);
          return content(await answerFor(ask,words,engine,register,value));
        }
        if (ask.name!=='compare') {
          const {analyse}=await import('./inspect/metrics.mjs');
          const inputs=ask.args.map(file=>{
            if (!files.has(file)) usage('Choose a recording returned by this server');
            return JSON.parse(files.get(file).toString());
          });
          return content(await answerFor(ask,words,engine,register,await analyse(inputs)));
        }
      }
      if (ask.name==='bench' && ask.flags.against) {
        const earlier = files.get(ask.flags.against);
        if (!earlier) usage('Choose a bench file returned by this server');
        ask.baseline = earlier.toString();
      }
      if (ask.name==='profile' && ask.args[0]==='diff' && ask.args.slice(1).some(file=>!files.has(file))) usage('Choose profiles returned by this server');
      const toFile=ask.name==='see' || ask.name==='look' && (ask.flags.describe || engine.info?.page==='bare');
      if (toFile) ask.flags.out=temp='.almagest-'+randomBytes(16).toString('hex')+'.png';
      const value=await engine.run(ask);
      if (toFile && value?.out!==temp) usage('The engine did not return the requested file');
      const bytes=toFile ? readFileSync(temp) : value?.png && Buffer.from(value.png,'base64');
      if (bytes) {
        delete value.png;
        for (const picture of value.pictures ?? []) if (picture.file===temp) delete picture.file;
        value.artifact=save(bytes,'png',undefined,[value.height,value.width],register);
        value.out=value.artifact.file;
        for (const picture of value.pictures ?? []) picture.file??=value.out;
      }
      if (value?.f32) {
        value.artifact=save(Buffer.from(value.f32,'base64'),'f32',undefined,[value.height,value.width,value.channels ?? 1],register);
        delete value.f32;
        value.out=value.artifact.file;
      }
      if (value?.wav) {
        value.artifact=save(Buffer.from(value.wav,'base64'),'wav',undefined,[value.sampleRateHz],register);
        delete value.wav;
        value.out=value.artifact.file;
      }
      return content(await answerFor(ask,words,engine,register,value ?? null),bytes);
    } catch (e) {
      return content(await engineFailure(words,e,engine));
    } finally {
      if (temp) try { unlinkSync(temp); } catch (e) { if (e.code!=='ENOENT') throw e; }
    }
  }
  async function request(line) {
    let id=null,notification=false;
    try {
      let q;
      try { q=JSON.parse(line); } catch { throw Object.assign(Error('Invalid JSON'),{code:-32700}); }
      if (q?.jsonrpc!=='2.0' || typeof q.method!=='string' || 'id' in q && !(typeof q.id==='string'||Number.isSafeInteger(q.id)))
        throw Object.assign(Error('Invalid request'),{code:-32600});
      notification=!Object.hasOwn(q,'id');
      id=q.id ?? null;
      if (notification) {
        if (q.method==='notifications/initialized' && phase==='initializing') phase='ready';
        return;
      }
      const p=q.params ?? {};
      let result;
      if (q.method==='initialize') {
        if (phase!=='new' || typeof p.protocolVersion!=='string') invalid('Initialize once with a protocolVersion');
        const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
        result={protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],
          capabilities:{tools:{}},serverInfo:{name:'almagest',version:localBuild}};
        phase='initializing';
      } else if (q.method==='ping') result={};
      else if (phase!=='ready') throw Object.assign(Error('Initialize and send notifications/initialized first'),{code:-32002});
      else if (q.method==='tools/list') result={tools};
      else if (q.method==='tools/call') result=await call(p.name,p.arguments ?? {});
      else throw Object.assign(Error('Method not found'),{code:-32601});
      return {jsonrpc:'2.0',id,result};
    } catch (e) {
      if (!notification) return {jsonrpc:'2.0',id,error:{code:Number.isInteger(e.code)?e.code:-32603,message:e.message}};
    }
  }
  return {request,close};
}

export async function serveMcp(flags) {
  const pair=flags.attach ? await (await import('./session/pair.mjs')).listenForTab(flags.page) : undefined;
  const server=mcp({flags,pair});
  // The caller may go in any way: its end of the pipes closes, or it is killed while a long call runs.
  const gone=endWithCaller(async()=>{ pair?.close(); await server.close(); });
  const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
  process.stdin.once('error',gone);
  process.stdout.once('error',gone);
  const write=response=>{ if (response) process.stdout.write(encode(response)+'\n'); };
  // What needs the engine goes one after another; help, files, jobs and the list are answered meanwhile.
  let turn=Promise.resolve();
  const beside=line=>{
    try {
      const q=JSON.parse(line);
      return ['ping','tools/list'].includes(q.method) || q.method==='tools/call' && ['help','read','job'].includes(q.params?.name);
    } catch { return true; }
  };
  const meanwhile=new Set();
  try {
    for await (const line of lines) {
      if (beside(line)) {
        const one=server.request(line).then(write).finally(()=>meanwhile.delete(one));
        meanwhile.add(one);
      } else if (/"initialize"|"notifications\/initialized"/.test(line)) write(await server.request(line));
      else turn=turn.then(()=>server.request(line)).then(write);
    }
  } finally { gone(); }
}
