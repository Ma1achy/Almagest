import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { parse, usage, wordsOf } from '../../src/ui/verbs.mjs';

export function filmPath(entries) {
  if (!Array.isArray(entries) || !entries.length) usage('Give a non-empty JSON array of commands');
  return entries.map(item => {
    if (Array.isArray(item) && !item.length) usage('Give a command in each frame');
    return [item].flat().map(line=>{
      if (typeof line !== 'string') usage('Use a command string or an array of commands per frame');
      const request = parse(wordsOf(line));
      if (!['goto','go','tp','time','speed','seed','view','debug','turn','lens','orbit','walk','set'].includes(request.name)
          || ['session','scene','on'].some(key=>request.flags[key])) usage('Use camera, time or settings commands inside a film');
      return request;
    });
  });
}
export function softwareCommands(entries) {
  if (!Array.isArray(entries) || !entries.length) usage('Supply a JSON list of command argument arrays');
  const outputs = new Map();
  return entries.map((args,i)=>{
    if (!Array.isArray(args) || args.some(x=>typeof x!=='string')) usage('Use one argument array per command');
    const {name,flags,args:words} = parse(args);
    if (['open','close'].includes(name) || flags.session || flags.on && flags.on !== 'soft') usage('Use one-shot software commands');
    const out = flags.out;
    delete flags.soft;
    flags.on = 'soft';
    if (name === 'compare' || name === 'gen' && words[0]==='diff')
      for (const [j,file] of words.entries()) if (outputs.has(file)) words[j] = outputs.get(file);
    let ext;
    if (['look','film'].includes(name) || name === 'gen' && words[0]==='map' && words[1] ||
        name === 'compare' && words.every(w=>/\.png$/i.test(w))) ext = 'png';
    if (name === 'profile') ext = words[0] === 'cpu' ? 'cpuprofile' : 'json';
    if (name === 'export') ext = 'txt';
    if (ext || out) flags.out = 'pictures/'+i+'-'+(out ? basename(out) : name+'.'+ext);
    if (out) outputs.set(out,flags.out);
    return [name,...words,...Object.entries(flags).flatMap(([key,value])=>value===true ? ['--'+key] : ['--'+key,value])];
  });
}
export function runSoftware() {
  const source = process.env.COMMANDS || (existsSync('look.json') && readFileSync('look.json','utf8')) || '[["look","spiral","--size","256x256"]]';
  mkdirSync('pictures',{recursive:true});
  for (const args of softwareCommands(JSON.parse(source))) {
    const call = spawnSync('nice',['-n','10',process.execPath,'tools/cli/almagest.mjs',...args],
      {encoding:'utf8',timeout:300000,maxBuffer:64*1024*1024});
    appendFileSync('pictures/answers.jsonl',call.stdout || JSON.stringify({ok:false,asked:args,error:String(call.error ?? call.signal)})+'\n');
    if (call.status!==0) { console.error(call.stderr); process.exitCode=1; }
  }
}
