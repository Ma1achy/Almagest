import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker as Thread } from 'node:worker_threads';
import { withFiles } from './file-patterns.mjs';

/** A profile cuts an address off after so many characters (seen in Node 22), and a data: address is the whole bundle. */
export const URL_KEPT = 1024;
/** Of the bundles that were given a name: their source maps, by the start of the address. Each begins with a line that holds its name. */
export const maps = new Map();
export function workerBundle(contents, define, head = '', name, live) {
  return bundle(contents, define, '\nconst document = undefined, window = undefined;' + head, name, live);
}
export async function bundle(contents,define,head='',name,live) {
  const {code,map} = await builtApart(contents,define,head,!!name);
  if (live && !live()) return;
  const source = name && `almagest-twin:${maps.size}/${encodeURIComponent(name)}`;
  const named = source ? Buffer.concat([Buffer.from(`// ${maps.size} ${name}\n`), Buffer.from(code), Buffer.from(`\n//# sourceURL=${source}\n`)]) : Buffer.from(code);
  const url = 'data:text/javascript;base64,' + named.toString('base64');
  if (source) {
    const mapped = { name, map, code: named.toString() };
    maps.set(source, mapped);
    maps.set(url.slice(0, URL_KEPT), mapped);
  }
  return import(url);
}
/** The code of such a bundle, for whoever runs it elsewhere than here. */
export async function bundled(contents,define,head='') {
  return (await builtApart(contents,define,head,false)).code;
}
function builtApart(...asked) {
  return new Promise((resolve, reject) => {
    const thread = new Thread(new URL('./bundle-thread.mjs', import.meta.url), { workerData: asked, execArgv: [] });
    thread.once('message', resolve);
    thread.once('error', reject);
    thread.once('exit', code => reject(Error('The bundler ended with ' + code)));
  });
}
export async function built(contents,define,head,mapped) {
  const inputs = {
    name:'engine-inputs',
    setup(b) {
      b.onResolve({filter:/\?(raw|url|worker&url)$/},async({path,importer,resolveDir,kind})=>{
        const [file,form] = path.split('?'), found = await b.resolve(file,{importer,resolveDir,kind});
        return found.errors.length ? {errors:found.errors} : {path:found.path,namespace:form==='raw' ? 'raw' : 'url'};
      });
      b.onLoad({filter:/.*/,namespace:'raw'},a=>({contents:readFileSync(a.path,'utf8'),loader:'text'}));
      b.onLoad({filter:/\/src\/.*\.ts$/},a=>{
        const source = readFileSync(a.path,'utf8');
        if (!source.includes('import.meta.')) return;
        const text = source.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(a.path).href));
        return {loader:'ts', contents:text.includes('import.meta.glob') ? withFiles(text,a.path) : text};
      });
      b.onLoad({filter:/.*/,namespace:'url'},a=>({contents:pathToFileURL(a.path).href,loader:'text'}));
    },
  };
  const banner = `import { readFileSync as readTable } from 'node:fs';` + head;
  const {outputFiles} = await build({
    stdin:{contents,resolveDir:process.cwd()}, platform:'node', format:'esm', bundle:true,write:false,
    plugins:[inputs],loader:{'.wgsl':'text','.css':'empty'},banner:{js:banner},logLevel:'error',
    ...mapped && {sourcemap:'external',outfile:'bundle.js'},
    define:{...define,'import.meta.env.DEV':'true','import.meta.env':'{}','import.meta.url':JSON.stringify(import.meta.url)},
  });
  const map = outputFiles.find(f => f.path.endsWith('.map'));
  return {code:outputFiles.find(f => f !== map).contents, map:map && JSON.parse(map.text)};
}
