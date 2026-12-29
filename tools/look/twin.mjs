import { build } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { plugFiles } from '../plug-cards.mjs';

export async function bundle(contents,define,head='') {
  return import('data:text/javascript;base64,' + Buffer.from(await bundled(contents,define,head)).toString('base64'));
}
/** The code of such a bundle, for whoever runs it elsewhere than here. */
export async function bundled(contents,define,head='') {
  const inputs = {
    name:'engine-inputs',
    setup(b) {
      b.onResolve({filter:/\?(raw|url|worker&url)$/},async({path,importer,resolveDir,kind})=>{
        const [file,form] = path.split('?'), found = await b.resolve(file,{importer,resolveDir,kind});
        return found.errors.length ? {errors:found.errors} : {path:found.path,namespace:form==='raw' ? 'raw' : 'url'};
      });
      b.onLoad({filter:/.*/,namespace:'raw'},a=>({contents:readFileSync(a.path,'utf8'),loader:'text'}));
      b.onLoad({filter:/session\/plug\/cards\.ts$/},a=>{
        const files = plugFiles(process.cwd());
        return {loader:'ts',resolveDir:dirname(a.path),contents:files.map((file,i)=>`import p${i} from ${JSON.stringify(file)};`).join('\n')
          +`\nexport const plugs = [${files.map((_,i)=>'p'+i)}].sort((a,b)=>a.id<b.id?-1:1);`};
      });
      b.onLoad({filter:/.*/,namespace:'url'},a=>({contents:pathToFileURL(a.path).href,loader:'text'}));
    },
  };
  const tables = readdirSync('data/halation').filter(f=>f.endsWith('.json'));
  const banner = `const filmTables = () => Object.fromEntries(${JSON.stringify(tables)}.map(file => [
    '../../../data/halation/'+file, async () => JSON.parse(readTable('data/halation/'+file,'utf8'))
  ])); import { readFileSync as readTable } from 'node:fs';` + head;
  const {outputFiles} = await build({
    stdin:{contents,resolveDir:process.cwd()}, platform:'node', format:'esm', bundle:true,write:false,
    plugins:[inputs],loader:{'.wgsl':'text','.css':'empty'},banner:{js:banner},logLevel:'error',
    define:{...define,'import.meta.env':'{}','import.meta.glob':'filmTables','import.meta.url':JSON.stringify(import.meta.url)},
  });
  return outputFiles[0].contents;
}

export async function twin(flags,define) {
  const contents = `
    export { answerPlace } from './src/ui/answer-place';
    export { rig } from './tests/unit/interface/rig';
    export { STILL } from './src/ui/controls/pilot';
    export { NO_FLY_INPUT } from './src/session/renderer-session';
    export { execute, environmentOf } from './src/ui/commands';
  `;
  const {rig,execute,environmentOf,NO_FLY_INPUT,STILL,answerPlace}=await bundle(contents,define);
  let makers;
  const {engine,m,session} = rig();
  m.attach(engine);
  const env = environmentOf(m);
  if (flags.size) {
    const [width,height] = flags.size.split('x').map(Number);
    session.setCamera({width,height});
  }
  const advancing = () => !!(engine.playing || engine.trip || engine.landing || engine.arriving || engine.onward || session.timelinePlaying);
  let then = performance.now();
  return { close() {}, context:()=>answerPlace(engine), advancing, info:{graphics:false}, run(ask) {
    const now = performance.now();
    if (advancing() || engine.walking) {
      const seconds = (now-then)/1000;
      if (engine.walking || engine.onward) engine.step(STILL,seconds);
      engine.pass(seconds);
      if (session.timelinePlaying) session.advance(seconds,NO_FLY_INPUT,true);
    }
    then = now;
    if (ask.name==='dump' && !['items','system','chain','bodies','orbits','galaxy','web','world'].includes(ask.args[0])) {
      makers ??= bundle("export {makerDump} from './tools/look/maker';",define);
      return makers.then(({makerDump})=>makerDump(ask,session.clock.now));
    }
    return execute(ask,env);
  } };
}
