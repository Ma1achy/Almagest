import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { withFiles } from './file-patterns.mjs';

const TITLE_WITHOUT_GLASS='export const bareTitle=()=>({digicam:{outside:false},frame(){},open(){},enter(){}});';
/** A profile cuts an address off after so many characters (seen in Node 22), and a data: address is the whole bundle. */
export const URL_KEPT = 1024;
/** Of the bundles that were given a name: their source maps, by the start of the address. Each begins with a line that holds its name. */
export const maps = new Map();
export async function bundle(contents,define,head='',name) {
  const {code,map} = await built(contents,define,head,!!name);
  const named = name ? Buffer.concat([Buffer.from(`// ${maps.size} ${name}\n`), Buffer.from(code)]) : Buffer.from(code);
  const url = 'data:text/javascript;base64,' + named.toString('base64');
  if (name) maps.set(url.slice(0,URL_KEPT), {name,map,code:named.toString()});
  return import(url);
}
/** The code of such a bundle, for whoever runs it elsewhere than here. */
export async function bundled(contents,define,head='') {
  return (await built(contents,define,head,false)).code;
}
async function built(contents,define,head,mapped) {
  const inputs = {
    name:'engine-inputs',
    setup(b) {
      b.onResolve({filter:/\?(raw|url|worker&url)$/},async({path,importer,resolveDir,kind})=>{
        const [file,form] = path.split('?'), found = await b.resolve(file,{importer,resolveDir,kind});
        return found.errors.length ? {errors:found.errors} : {path:found.path,namespace:form==='raw' ? 'raw' : 'url'};
      });
      b.onLoad({filter:/.*/,namespace:'raw'},a=>({contents:readFileSync(a.path,'utf8'),loader:'text'}));
      b.onLoad({filter:/src\/app\/bare-title\.ts$/},()=>({contents:TITLE_WITHOUT_GLASS,loader:'ts'}));
      b.onLoad({filter:/\/src\/.*\.ts$/},a=>{
        const text = readFileSync(a.path,'utf8');
        return text.includes('import.meta.glob') ? {loader:'ts',contents:withFiles(text,a.path)} : undefined;
      });
      b.onLoad({filter:/.*/,namespace:'url'},a=>({contents:pathToFileURL(a.path).href,loader:'text'}));
    },
  };
  const banner = `import { readFileSync as readTable } from 'node:fs';` + head;
  const {outputFiles} = await build({
    stdin:{contents,resolveDir:process.cwd()}, platform:'node', format:'esm', bundle:true,write:false,
    plugins:[inputs],loader:{'.wgsl':'text','.css':'empty'},banner:{js:banner},logLevel:'error',
    ...mapped && {sourcemap:'external',outfile:'bundle.js'},
    define:{...define,'import.meta.env':'{}','import.meta.url':JSON.stringify(import.meta.url)},
  });
  const map = outputFiles.find(f => f.path.endsWith('.map'));
  return {code:outputFiles.find(f => f !== map).contents, map:map && JSON.parse(map.text)};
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
