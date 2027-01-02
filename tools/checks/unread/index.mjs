import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { programOf } from '../code/switches.mjs';
import { writeUnread } from '../lists.mjs';
import { findReach, isDebugFile } from './reach.mjs';
import { collectSchema, DEFAULT_ROOTS } from './schema.mjs';
import { collectReads } from './reads.mjs';

export { DEFAULT_ROOTS, isDebugFile, writeUnread };

export function unreadFields(program, root, options = {}) {
  const roots = options.roots ?? DEFAULT_ROOTS;
  const note = options.progress ? msg => process.stderr.write(msg + '\n') : () => {};
  note('reach...');
  const reach = findReach(program, root, options);
  note(`reach: ${reach.loadedPage.size} page files, ${reach.loadedDebug.size} debug files, ${reach.seenPage.size} page nodes, ${reach.seenDebug.size} debug nodes`);
  const schema = collectSchema(program, root, roots);
  note(`schema: ${schema.fields.length} fields across ${schema.typeNodes.size} types`);
  const reads = collectReads(program, root, reach, schema);
  note(`reads: ${reads.pageReads.size} page decls, ${reads.debugReads.size} debug decls`);

  const statusOf = field => {
    const ids = [...field.declIds];
    if (ids.some(id => reads.pageReads.has(id))) return 'read';
    if (ids.some(id => reads.debugReads.has(id))) return 'debug-only';
    return 'unread';
  };

  const branchStatusOf = (field, branch) => {
    const ids = [...field.declIds];
    if (ids.some(id => reads.pageBranches.has(`${id}#${branch}`))) return 'read';
    if (ids.some(id => reads.debugBranches.has(`${id}#${branch}`))) return 'debug-only';
    return 'unread';
  };

  const fieldStatus = new Map();
  for (const field of schema.fields) fieldStatus.set(field, statusOf(field));

  const ownerReadable = new Map();
  const isOwnerReadable = (key, visiting = new Set()) => {
    if (ownerReadable.has(key)) return ownerReadable.get(key);
    const node = schema.typeNodes.get(key);
    if (!node || !node.parentFields.size) { ownerReadable.set(key, true); return true; }
    if (visiting.has(key)) return false;
    visiting.add(key);
    const ok = [...node.parentFields].some(pf => fieldStatus.get(pf) !== 'unread' && isOwnerReadable(pf.ownerKey, visiting));
    visiting.delete(key);
    ownerReadable.set(key, ok);
    return ok;
  };

  const found = [];
  for (const field of schema.fields) {
    if (!isOwnerReadable(field.ownerKey)) continue;
    const status = fieldStatus.get(field);
    if (status !== 'read') {
      const debugAt = status === 'debug-only'
        ? [...new Set([...field.declIds].flatMap(id => reads.debugReads.get(id) ?? []))]
        : [];
      found.push({ key: field.path, status, ...(debugAt.length ? { debugAt } : {}) });
      continue;
    }
    for (const branch of field.primitiveBranches) {
      const bStatus = branchStatusOf(field, branch);
      if (bStatus !== 'read') {
        found.push({ key: `${field.path} as ${branch}`, status: bStatus });
      }
    }
  }

  return found.sort((a, b) => a.key.localeCompare(b.key));
}

export function against(list, found) {
  const listed = new Map(), errors = [];
  for (const entry of list) {
    if (!entry || typeof entry.key !== 'string' || !entry.key.trim() || listed.has(entry.key)) {
      errors.push(`Give one unique field key for ${JSON.stringify(entry)}.`);
      continue;
    }
    if (entry.status !== 'unread' && entry.status !== 'debug-only') {
      errors.push(`Give status "unread" or "debug-only" for ${entry.key}.`);
    }
    if (typeof entry.for !== 'string' || !entry.for.trim()) {
      errors.push(`Say in a few words what ${entry.key} is for.`);
    }
    listed.set(entry.key, entry);
  }
  const fresh = [], changed = [];
  for (const item of found) {
    const prev = listed.get(item.key);
    if (!prev) fresh.push(item);
    else {
      if (prev.status !== item.status) changed.push({ key: item.key, was: prev.status, now: item.status });
      listed.delete(item.key);
    }
  }
  return { fresh, mended: [...listed.values()], changed, errors };
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const listPath = join(root, 'tools/checks/unread/unread.json');
  const args = process.argv.slice(2);
  const less = args.includes('--less');
  const json = args.includes('--json');
  const progress = args.includes('--progress');

  if (progress) process.stderr.write('program...\n');
  const program = programOf(root);
  const found = unreadFields(program, root, { progress });

  if (json) {
    console.log(JSON.stringify(found, null, 2));
    return;
  }

  if (!existsSync(listPath)) {
    console.error(`Missing ${listPath}. Found ${found.length} unread or debug-only fields.`);
    for (const item of found) console.error(`  [${item.status}] ${item.key}`);
    process.exitCode = 1;
    return;
  }

  const list = JSON.parse(readFileSync(listPath, 'utf8'));
  const { fresh, mended, changed, errors } = against(list, found);
  const shrunk = list.filter(entry => !mended.includes(entry)).map(entry => {
    const diff = changed.find(c => c.key === entry.key);
    return diff && entry.status === 'unread' && diff.now === 'debug-only' ? { ...entry, status: diff.now } : entry;
  });

  if (less && !errors.length && !fresh.length) {
    const onlyImproved = changed.every(c => c.was === 'unread' && c.now === 'debug-only');
    if (onlyImproved) writeFileSync(listPath, writeUnread(shrunk));
  }

  for (const err of errors) console.error(err);
  for (const item of fresh) {
    console.error(`${item.key} is ${item.status} in code the page reaches. Read it where it belongs on the page, or remove the field from the record.`);
  }
  for (const diff of changed) {
    const msg = diff.was === 'debug-only' && diff.now === 'unread'
      ? `${diff.key} fell from debug-only to unread. Wire it into the page or remove the field.`
      : `${diff.key} moved from ${diff.was} to ${diff.now}. Update tools/checks/unread/unread.json with npm run unread -- --less.`;
    console.error(msg);
  }
  if (!less) {
    for (const entry of mended) {
      console.error(`Mended, take it off the list with npm run unread -- --less: ${entry.key}`);
    }
  }
  const unreadCount = found.filter(f => f.status === 'unread').length;
  const debugCount = found.filter(f => f.status === 'debug-only').length;
  console.log(`${found.length} fields (${unreadCount} unread, ${debugCount} debug-only), ${less ? shrunk.length : list.length} on the list, ${fresh.length} new`);
  const regressed = changed.some(c => c.was === 'debug-only' && c.now === 'unread');
  process.exitCode = errors.length || fresh.length || regressed || (!less && (mended.length || changed.length)) ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
