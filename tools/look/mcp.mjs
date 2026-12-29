import { createInterface } from 'node:readline';
import { readFileSync, unlinkSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parse, usage, verbs } from '../../src/ui/verbs.mjs';
import { answerFor, engineFailure, localBuild } from './answer.mjs';
import { encode, save } from './artifacts.mjs';
import { readPart, maxPartBytes } from './part.mjs';
import { start } from './driver.mjs';

const string={type:'string'}, args={type:'array',items:string};
const names=verbs.filter(v=>v.on.length && !['mcp','open','close','help','sheet','film','export','copy','page','bench','profile','proof'].includes(v.name)).map(v=>v.name);
const tool=(name,description,properties={},required=[])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});
export const tools=[
  tool('open','Open a private visit or connect using the code shown by the visitor.',{on:{enum:['twin','soft','chip']},page:string,scene:string,size:string,view:string,code:string}),
  tool('do','Run a verb. Supply arguments as individual command line words. Use --schema for the answer form.',{verb:{enum:names},args},['verb']),
  tool('look','Capture the picture and its numbers.',{args}),
  tool('read','Read bytes from a returned file. Continue with the next offset. Contents are base64.',{file:string,offset:{type:'integer',minimum:0},count:{type:'integer',minimum:1,maximum:maxPartBytes}},['file']),
  tool('help','Discover commands, arguments, units, devices and examples.',{verb:string,schema:{type:'boolean'}}),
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

export function mcp({flags={},pair,launch=start}={}) {
  const files=new Map();
  const register=(file,raw)=>files.set(file,raw);
  let engine,phase='new';
  const close=async()=>{ const old=engine; engine=undefined; await old?.close(); };
  async function call(name,input) {
    checked(name,input);
    let words=[name],temp;
    try {
      if (name==='read') {
        const data=readPart(input,files);
        return content(await answerFor({name,flags:{}},words,engine,undefined,data));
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
          for (const key of ['on','page','scene','size','view']) {
            const value=input[key] ?? flags[key];
            if (value) words.push('--'+key,value);
          }
          engine=await launch(parse(words));
        }
        engine.setRegister?.(register);
        return content(await answerFor(parse(words),words,engine,register,{opened:true,...engine.info}));
      }
      words=[name==='do'?input.verb:'look',...input.args ?? []];
      const automatic=words[0]==='texture' && words[1]==='read' && !words.some(w=>/^--out(?:=|$)/.test(w));
      const ask=parse(automatic ? [...words,'--out','texture.f32'] : words);
      if (automatic) delete ask.flags.out;
      if (ask.flags.schema) return content(await answerFor(ask,words));
      if (ask.name==='read' && ask.flags.file)
        return content(await answerFor(ask,words,engine,undefined,readPart(ask.flags,files)));
      if (!engine) usage('Open a visit first');
      if (['session','out','with','previous','page','scene','on','march'].some(key=>key in ask.flags))
        usage('Choose the device and scene at open. Files are assigned by the server');
      if (ask.name==='shader' && ask.args[0]==='run' || ask.name==='gen' && ask.args[0]==='diff' && ask.args.slice(1).some(x=>!/^\d+$/.test(x)))
        usage('Use a numeric seed or a read-only shader request');
      if (['diff','sheet','compare'].includes(ask.name) || ask.name==='stats' && ask.args.length) {
        if (ask.name==='compare' && !ask.flags.a || ask.name==='sheet') usage('Use compare --a live --b local or run sheet on saved files in the shell');
        if (ask.name!=='compare') {
          const {analyse}=await import('./metrics.mjs');
          const inputs=ask.args.map(file=>{
            if (!files.has(file)) usage('Choose a recording returned by this server');
            return JSON.parse(files.get(file).toString());
          });
          return content(await answerFor(ask,words,engine,register,await analyse(inputs)));
        }
      }
      const texture=ask.name==='texture' && ask.args[0]==='read';
      const picture=ask.name==='look' || ask.name==='gen' && ask.args[0]==='map' && ask.args.length>1;
      if (!picture && !texture) return content(await answerFor(ask,words,engine,register));
      const format=texture?'f32':'png';
      temp='.almagest-'+randomBytes(16).toString('hex')+'.'+format;
      ask.flags.out=temp;
      const value=await engine.run(ask);
      if (value.out!==temp) usage('The engine did not return the requested file');
      const bytes=readFileSync(temp);
      value.artifact=save(bytes,format,undefined,[value.height,value.width,...texture?[value.channels]:[]],register);
      value.out=value.artifact.file;
      for (const picture of value.pictures ?? []) if (picture.file===temp) picture.file=value.out;
      return content(await answerFor(ask,words,engine,register,value),picture?bytes:undefined);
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
  const pair=flags.attach ? await (await import('./pair.mjs')).listenForTab(flags.page) : undefined;
  const server=mcp({flags,pair});
  const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
  try {
    for await (const line of lines) {
      const response=await server.request(line);
      if (response) process.stdout.write(encode(response)+'\n');
    }
  } finally { pair?.close(); await server.close(); }
}
