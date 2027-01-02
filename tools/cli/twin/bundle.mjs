import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Worker as Thread } from 'node:worker_threads';
import { withFiles } from './file-patterns.mjs';
import { importCode } from './import-code.mjs';
import { keptCode, outsideSum } from './kept-code.mjs';

/** A profile cuts an address off after so many characters (seen in Node 22). */
export const URL_KEPT = 1024;
/** Of the bundles that were given a name: their source maps, by the start of the address. Each begins with a line that holds its name. */
export const maps = new Map();
export function workerBundle(contents, define, head = '', name, live) {
  return bundle(contents, define, '\nconst document = undefined, window = undefined;' + head, name, live);
}
export async function bundle(contents,define,head='',name,live) {
  const {code,map} = await builtOnce(contents,define,head);
  if (live && !live()) return;
  const source = name && `almagest-twin:${maps.size}/${encodeURIComponent(name)}`;
  const named = source ? Buffer.concat([Buffer.from(`// ${maps.size} ${name}\n`), Buffer.from(code), Buffer.from(`\n//# sourceURL=${source}\n`)]) : Buffer.from(code);
  return importCode(named, url => {
    if (!source) return;
    const mapped = { name, get map() { return JSON.parse(map); }, get code() { return named.toString(); } };
    maps.set(source, mapped);
    maps.set(url.slice(0, URL_KEPT), mapped);
  });
}
/** The code of such a bundle, for whoever runs it elsewhere than here. */
export async function bundled(contents,define,head='') {
  return (await builtOnce(contents,define,head)).code;
}
// The head of each opening is its own, and stands on the line of the banner so that no place moves.
const HEAD = '/*head*/';
async function builtOnce(contents,define,head) {
  // source: OURS, the code names its workers and files by their whole path, so that of another checkout with the same source is not ours
  const {code,map} = await keptCode([process.cwd(),contents,define],() => builtApart(contents,define,HEAD));
  const at = code.indexOf(HEAD);
  return {code:Buffer.concat([code.subarray(0,at),Buffer.from(head.replaceAll('\n',' ')),code.subarray(at + HEAD.length)]),map};
}
function builtApart(...asked) {
  return new Promise((resolve, reject) => {
    const thread = new Thread(new URL('./bundle-thread.mjs', import.meta.url), { workerData: asked, execArgv: [] });
    thread.once('message', ({ code, map, outside }) => { resolve({ code: Buffer.from(code), map, outside }); });
    thread.once('error', reject);
    thread.once('exit', code => reject(Error('The bundler ended with ' + code)));
  });
}
export async function built(contents,define,head) {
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
  const {outputFiles,metafile} = await build({
    stdin:{contents,resolveDir:process.cwd()}, platform:'node', format:'esm', bundle:true,write:false,
    plugins:[inputs],loader:{'.wgsl':'text','.css':'empty'},banner:{js:banner},logLevel:'error',
    metafile:true,sourcemap:'external',sourcesContent:false,outfile:'bundle.js',
    define:{...define,'import.meta.env.DEV':'true','import.meta.env':'{}','import.meta.url':JSON.stringify(import.meta.url)},
  });
  const map = outputFiles.find(f => f.path.endsWith('.map'));
  return {code:outputFiles.find(f => f !== map).contents, map:map.text,
    outside:outsideSum(Object.keys(metafile.inputs).filter(file => !/^(<|url:)/.test(file)).map(file => file.replace(/^raw:/,'')))};
}
