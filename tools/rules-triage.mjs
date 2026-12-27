import { posix } from 'node:path';
import ts from 'typescript';
import { treeOf } from './parsed.mjs';
import { suffixesOf } from './suffixes.mjs';

export const NEW_ENTRIES = ['src/app/bare.ts', 'src/app/bare-flight.ts', 'src/app/flight.worker.ts'];
export const OLD_ENTRIES = ['src/main.ts', 'src/headless.ts'];

const DEVICE_TEXT = /\bGPU(?:Device|Queue|Buffer|Texture|CommandEncoder|ComputePassEncoder|RenderPassEncoder|RenderBundleEncoder|CommandBuffer)\b|\.(?:createBuffer|createTexture|createSampler|createShaderModule|createBindGroup|createBindGroupLayout|createPipelineLayout|createComputePipeline|createComputePipelineAsync|createRenderPipeline|createRenderPipelineAsync|createCommandEncoder|createRenderBundleEncoder|createQuerySet|createView|writeBuffer|writeTexture|beginComputePass|beginRenderPass|setPipeline|setBindGroup|dispatchWorkgroups|drawIndexed|mapAsync|onSubmittedWorkDone)\b/;

function resolveRuntime(files, from, spec) {
  const clean = spec.split('?')[0];
  if (clean.startsWith('@engine/') || clean.startsWith('/src/')) {
    const local = clean.replace(/^@engine\//, 'src/').replace(/^\//, '');
    return resolveRuntime(files, from, './' + posix.relative(posix.dirname(from), local));
  }
  if (!clean.startsWith('.')) return null;
  const parts = from.split('/').slice(0, -1);
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  const base = parts.join('/');
  return [base, `${base}.ts`, `${base}/index.ts`, `${base}.mjs`, base.replace(/\.js$/, '.ts')].find(p => files.has(p)) ?? null;
}

const typeOnlyClause = node => ts.isImportTypeNode(node) || node.isTypeOnly || node.importClause?.isTypeOnly
  || (!node.importClause?.name && !!(node.importClause?.namedBindings ?? node.exportClause)?.elements?.length
    && (node.importClause?.namedBindings ?? node.exportClause).elements.every(e => e.isTypeOnly));

export function runtimeGraph(files, includeTypes = false) {
  const edges = new Map(), valueImporters = new Map(), lines = new Map();
  const shRe = /\/\/\s*#import\s+["']?([^\s"']+)/g;
  for (const [file, text] of files) {
    if (!/\.(ts|mjs|wgsl|mts)$/.test(file) || (!includeTypes && file.endsWith('.d.ts'))) continue;
    const out = new Set();
    const locations = new Map();
    if (includeTypes) lines.set(file, locations);
    const add = (to, node) => {
      if (!to || out.has(to)) return;
      out.add(to);
      if (includeTypes) locations.set(to, typeof node === 'number' ? text.slice(0, node).split('\n').length : sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1);
    };
    if (file.endsWith('.wgsl')) {
      for (const m of text.matchAll(shRe)) {
        const to = resolveRuntime(files, file, m[1]);
        add(to, m.index);
      }
      edges.set(file, out);
      continue;
    }
    const sf = treeOf(file, text);
    const visit = n => {
      if (includeTypes && ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) {
        const to = resolveRuntime(files, file, n.argument.literal.text);
        add(to, n);
      }
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'glob' && n.expression.getText(sf) === 'import.meta.glob' && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
        const spec = n.arguments[0].text;
        const pattern = spec.startsWith('/') ? spec.slice(1) : posix.join(posix.dirname(file), spec);
        for (const path of files.keys()) if (posix.matchesGlob(path, pattern)) add(path, n);
      }
      if (!ts.isTypeNode(n)) {
        if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteralLike(n.moduleSpecifier) && (includeTypes || !typeOnlyClause(n))) {
          const to = resolveRuntime(files, file, n.moduleSpecifier.text);
          if (to) { add(to, n); valueImporters.set(to, (valueImporters.get(to) ?? 0) + 1); }
        } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
          const to = resolveRuntime(files, file, n.arguments[0].text);
          if (to) { add(to, n); valueImporters.set(to, (valueImporters.get(to) ?? 0) + 1); }
        } else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'URL' && n.arguments?.[0] && ts.isStringLiteralLike(n.arguments[0])) {
          const to = resolveRuntime(files, file, n.arguments[0].text);
          add(to, n);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    edges.set(file, out);
  }
  const reachFrom = starts => {
    const seen = new Set(), queue = starts.filter(s => edges.has(s));
    while (queue.length) {
      const cur = queue.pop();
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const next of edges.get(cur) ?? []) if (!seen.has(next)) queue.push(next);
    }
    return seen;
  };
  return {
    edges, lines,
    valueImporters,
    reachFrom,
    newReach: reachFrom(NEW_ENTRIES),
    oldReach: reachFrom(OLD_ENTRIES),
  };
}

function mixesPureExportsWithGpu(file, text) {
  if (!file.endsWith('.ts')) return false;
  if (NEW_ENTRIES.includes(file) || suffixesOf(file).length > 0) return true;
  const sf = treeOf(file, text);
  let gpuExports = 0, pureValueExports = 0;
  for (const s of sf.statements) {
    const exported = s.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) continue;
    const chunk = s.getText(sf);
    if (DEVICE_TEXT.test(chunk)) gpuExports++;
    else pureValueExports++;
  }
  return pureValueExports > 0 && (gpuExports > 0 || pureValueExports >= 2);
}

function mendFor(rule, file, files, graph, reach) {
  if (reach === 'old-only') return 'delete with the old engine';
  if (reach === 'unreached' && (/\/old\//.test(file) || /^src\/(?:app\/(?:measure|bench)|engine\/(?:drawn|study)|guide)\//.test(file) || rule === 'twin-idle')) {
    return 'delete with the old engine';
  }
  const text = files.get(file) ?? '';
  switch (rule) {
    case 'gpu':
      return mixesPureExportsWithGpu(file, text) ? 'take apart' : 'rename';
    case 'worker':
      return (suffixesOf(file).length > 0 || (graph.valueImporters.get(file) ?? 0) > 0 || DEVICE_TEXT.test(text)) ? 'take apart' : 'rename';
    case 'gen':
    case 'gen-tool':
    case 'gpu-idle':
    case 'worker-idle':
    case 'place':
    case 'short':
      return 'rename';
    case 'twin-idle':
      return 'delete with the old engine';
    case 'suffix':
    case 'worker-import':
    case 'worker-window':
    case 'dev':
    case 'hot':
    case 'hot-import':
    case 'layer':
    case 'kinds':
    case 'stage':
    case 'bare':
    case 'storage':
    case 'twin':
    case 'twice':
      return 'take apart';
    case 'clock':
      return 'take apart (pass time in)';
    case 'chance':
      return 'take apart (seeded stream)';
    case 'frame':
      return 'rename (address frame id)';
    case 'swallow':
    case 'log-only':
    case 'throws':
    case 'result-type':
    case 'result-unread':
    case 'unwrap':
    case 'rust-swallow':
      return 'take apart (handle or surface failure)';
    case 'timer':
      return 'take apart (await event or message)';
    default:
      return 'take apart';
  }
}

export function triageRules(files, list, found) {
  const graph = runtimeGraph(files);
  const near = f => f.split('/').slice(-2).join('/');
  const pool = [...found];
  const byNear = new Map();
  for (const f of files.keys()) byNear.set(near(f), f);

  const rows = list.map(item => {
    const idx = pool.findIndex(p => p.rule === item.rule && p.key === item.key);
    const place = idx >= 0 ? pool.splice(idx, 1)[0] : null;
    const prefix = item.key.slice(0, item.key.indexOf(': '));
    const file = place?.file ?? (files.has(prefix) ? prefix : byNear.get(prefix)) ?? prefix;
    const line = place?.line ?? 1;
    const reach = graph.newReach.has(file) ? 'new' : graph.oldReach.has(file) ? 'old-only' : 'unreached';
    const mend = mendFor(item.rule, file, files, graph, reach);
    return { rule: item.rule, key: item.key, file, line, reach, mend, ...(item.held ? { held: item.held } : {}) };
  });

  const byKind = {};
  const byMend = {};
  const totals = { total: rows.length, new: 0, 'old-only': 0, unreached: 0 };
  for (const r of rows) {
    totals[r.reach]++;
    const k = (byKind[r.rule] ??= { total: 0, new: 0, 'old-only': 0, unreached: 0, rename: 0, 'take apart': 0, 'delete with the old engine': 0 });
    k.total++;
    k[r.reach]++;
    const bucket = r.mend.startsWith('rename') ? 'rename' : r.mend.startsWith('delete') ? 'delete with the old engine' : 'take apart';
    k[bucket]++;
    byMend[r.mend] = (byMend[r.mend] ?? 0) + 1;
  }
  return { totals, byKind, byMend, rows };
}
