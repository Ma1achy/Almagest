import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { inlined } from '../../tests/unit/engine/inlined';

type Area = 'private' | 'workgroup' | 'local';
type Field = { area: Area; name: string; type: string; bytes: number; owner?: string; members?: string[] };

function fields(code: string): Field[] {
  const fields: Field[] = [];
  const text = code.replace(/\/\/.*$/gm, '');
  const structs = new Set([...text.matchAll(/\bstruct\s+(\w+)/g)].map(m => m[1]));
  const results = new Map([...text.matchAll(/\bfn\s+(\w+)\s*\([^{}]*?\)\s*->\s*(\w+)\s*\{/g)].map(m => [m[1], m[2]]));
  let owner: string | undefined;
  for (const [line, fn, space, name, hint, init] of text.matchAll(/\bfn\s+(\w+)|\b(?:var|let)(?:\s*<\s*(private|workgroup)\s*>)?\s+(\w+)\s*(?::\s*([^=;]+))?(?:=\s*([^;]+))?;/g)) {
    if (fn) { owner = fn; continue; }
    const construct = init?.match(/^(array\s*<.+?>|\w+)\s*\(/)?.[1];
    const type = (hint ?? results.get(construct) ?? construct ?? (/^(true|false)$/.test(init ?? '') ? 'bool' : '')).replace(/\s/g, '');
    if (!space && !type.startsWith('array<') && (line.startsWith('let') || !structs.has(type))) continue;
    if (!type) throw Error(`Give the type of ${name} in the memory inventory`);
    fields.push({ area: (space ?? 'local') as Area, name: name!, type, bytes: 0, owner: space ? undefined : owner });
  }
  if (!fields.length) return fields;
  const module = text.replace(/\boverride\b/g, 'const').replace(/struct\s+\w+\s*\{[^}]+\}/g, s => s.replace(/\bbool\b/g, 'u32'));
  const types = fields.map((x, i) => `f${i}: ${x.type.replace(/\bbool\b/g, 'u32')},`).join('\n');
  const parsed = new WgslReflect(module + '\nstruct Inventory {\n' + types + '\n}');
  const members = parsed.structs.find(s => s.name === 'Inventory')!.members;
  const nested = (name: string, path: string): string[] => {
    const record = parsed.structs.find(s => s.name === name);
    return record?.members.flatMap(m => {
      const field = path + '.' + m.name;
      return m.type.isArray ? [field + ' ' + m.size + 'B'] : nested(m.type.name, field);
    }) ?? [];
  };
  fields.forEach((x, i) => {
    x.members = nested(x.type, (x.owner ? x.owner + '.' : '') + x.name);
    x.bytes = members[i]!.size;
    if (!x.bytes) throw Error(`Measure ${x.name} of type ${x.type} before reporting memory`);
  });
  return fields;
}

function writes(text: string, live: string, stage: string) {
  const out = new Set<string>();
  for (const [, name] of live.matchAll(/\btextureStore\s*\(\s*(\w+)/g)) {
    const format = text.match(new RegExp('\\b' + name + '\\s*:\\s*texture_storage_\\w+\\s*<\\s*(\\w+)'))?.[1];
    out.add(name + (format ? '/' + format : ''));
  }
  for (const [, name] of text.matchAll(/var\s*<storage,\s*read_write>\s+(\w+)/g)) {
    if (new RegExp('\\b' + name + '(?:\\.[\\w]+|\\[[^;]+?\\])*\\s*[+*|&-]?=(?!=)|atomic(?!Load)\\w+\\(\\s*&' + name + '\\b').test(live)) out.add(name!);
  }
  if (stage === 'fragment') out.add('render target');
  return [...out];
}

export function kernelStock(code: string) {
  const text = code.replace(/\/\/.*$/gm, ''), vars = fields(code);
  const parameters = new Map([...text.matchAll(/\bfn\s+(\w+)\s*\(([^{}]*?)\)\s*(?:->[^{}]+)?\s*\{/g)].map(m =>
    [m[1], [...m[2]!.matchAll(/\b(\w+)\s*:/g)].map(x => x[1])]));
  const defaults = new Map([...text.matchAll(/(?:const|override)\s+(\w+)(?:\s*:\s*u32)?\s*=\s*(\d+)u?;/g)].map(m => [m[1], Number(m[2])]));
  return [...text.matchAll(/@(compute|vertex|fragment)\s*(?:@workgroup_size\(([^)]+)\)\s*)?fn\s+(\w+)/g)].map(([, stage, dimensions, name]) => {
    const { bodies, calls } = inlined(code, name!);
    const live = [...calls.keys()].map(k => bodies.get(k)).join('\n');
    const used = new Set<string>();
    for (const fn of calls.keys()) {
      const body = bodies.get(fn)!;
      const local = new Set([...(parameters.get(fn) ?? []), ...[...body.matchAll(/\b(?:let|var|const)\s+(\w+)/g)].map(x => x[1])]);
      for (const [word] of body.matchAll(/(?<!\.)\b[a-zA-Z_]\w*/g)) if (!local.has(word)) used.add(word);
    }
    const sizes = vars.filter(x => x.area !== 'local' && used.has(x.name));
    const bytes = (area: Area) => sizes.filter(x => x.area === area).reduce((s, f) => s + f.bytes, 0);
    const locals = vars.filter(x => x.owner && calls.has(x.owner));
    const arrays = sizes.concat(locals).filter(x => x.type.startsWith('array<'));
    const records = locals.filter(x => !x.type.startsWith('array<'));
    const describe = (x: Field) => `${x.area} ${x.owner ? x.owner + '.' : ''}${x.name} ${x.type} ${x.bytes}B`;
    const lanes = dimensions?.split(',').reduce((n, x) => n * (defaults.get(x.trim()) ?? Number(x.trim().replace(/u$/, ''))), 1) ?? 1;
    if (!lanes) throw Error(`Resolve the workgroup size for ${name}`);
    return { entry: name!, stage: stage!, textBytes: new TextEncoder().encode(code).length, functions: bodies.size, called: calls.size,
      privateBytes: bytes('private'), groupBytes: bytes('workgroup'), lanes, groupBytesPerLane: bytes('workgroup') / lanes,
      localArrayBytes: arrays.filter(a => a.area === 'local').reduce((n, x) => n + x.bytes, 0),
      localStructBytes: records.reduce((n, x) => n + x.bytes, 0),
      structs: records.map(describe), arrays: arrays.map(describe),
      memberArrays: sizes.concat(locals).flatMap(x => x.members ?? []), writes: writes(text, live, stage!) };
  });
}
