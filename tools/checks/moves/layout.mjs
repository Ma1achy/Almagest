import { copyFileSync, constants, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crateFaults } from './crates.mjs';
import { references } from './paths/references.mjs';
import { obsolete } from './obsolete.mjs';
import { allowances } from './allowances.mjs';

const table = 'tools/checks/moves/layout.tsv';
const failed = (kind, message) => ({ ok: false, error: { kind, message } });
const succeeded = value => ({ ok: true, value });
const fold = path => path.normalize('NFC').toLowerCase();
const valid = path => /^(src|tools|tests)\//.test(path) && !/[\\\x00-\x1f]/.test(path)
  && path.split('/').every(part => part && !['.', '..', 'node_modules', '.git', 'target'].includes(part));
const suffix = path => path.match(/\.(?:worker|gpu|gen|hot|twin|dev)\.[^.]+$/)?.[0];

function inventory(root) {
  const files = new Set(), folders = new Set(['.']), links = new Set();
  function scan(dir) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        folders.add(path);
        if (dir === '.' && !['src', 'tools', 'tests', 'data', 'public', 'assets', 'site', 'docs', '.github'].includes(path)) continue;
        if (entry.name !== 'node_modules' && entry.name !== 'target') scan(path);
      } else if (entry.isFile()) files.add(path);
      else links.add(path);
    }
  }
  scan('.');
  return { files, folders, links };
}

function plan(text, { files, folders, links }) {
  const moves = new Map(), errors = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const parts = line.split('\t'), [from, to] = parts;
    const reject = reason => errors.push(`${table}:${index + 1} ${reason}`);
    if (parts.length !== 2 || !valid(from) || !valid(to) || from === table || to === table) reject('Give two safe project file names separated by a tab.');
    else if (from === to || moves.has(from)) reject('List a moving file only once: ' + from);
    else if (!files.has(from)) reject('Restore or correct the missing source and check its case: ' + from);
    else if (suffix(from) !== suffix(to)) reject('Keep the suffix of ' + from);
    else moves.set(from, to);
  }
  errors.push(...crateFaults(files, moves));
  const used = new Map();
  function claim(name, kind) {
    const key = fold(name), other = used.get(key);
    if (!other) used.set(key, { name, kind });
    else if (name !== other.name || kind !== 'folder' || other.kind !== 'folder')
      errors.push(`Choose distinct names even without case: ${other.name} and ${name}`);
  }
  for (const name of folders) claim(name, 'folder');
  for (const name of links) claim(name, 'link');
  for (const file of files) {
    const next = moves.get(file) ?? file;
    claim(next, 'file');
    if (file !== next) for (let dir = dirname(next); dir !== '.'; dir = dirname(dir)) claim(dir, 'folder');
  }
  return errors.length ? failed('table', errors.join('\n')) : succeeded(moves);
}

function apply(root, moves, edits) {
  const stage = mkdtempSync(join(root, '.layout-'));
  const originals = new Map(), created = [], parents = new Set();
  try {
    for (const file of new Set([...moves.keys(), ...edits.keys()])) {
      const backup = join(stage, String(originals.size));
      renameSync(join(root, file), backup);
      originals.set(file, backup);
    }
    for (const [from, backup] of originals) {
      const to = join(root, moves.get(from) ?? from);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(backup, to, constants.COPYFILE_EXCL);
      created.push(to);
      if (edits.has(from)) writeFileSync(to, edits.get(from));
      for (let dir = dirname(from); dir !== '.'; dir = dirname(dir)) parents.add(dir);
    }
  } catch (cause) {
    try {
      for (const file of created) unlinkSync(file);
      for (const [from, backup] of originals) renameSync(backup, join(root, from));
      rmdirSync(stage);
    } catch (rollback) {
      return failed('restore', `${cause.message}\nRestore the remaining files from ${stage}: ${rollback.message}\n` + JSON.stringify([...originals]));
    }
    return failed('write', 'Files restored. Correct the write error: ' + cause.message);
  }
  try {
    rmSync(stage, { recursive: true });
    for (const dir of [...parents].sort().reverse()) {
      const path = join(root, dir);
      if (readdirSync(path).length === 0) rmdirSync(path);
    }
  } catch (cause) {
    return failed('cleanup', 'Files moved. Check empty folders and ' + stage + ': ' + cause.message);
  }
  return succeeded(created.length);
}

export function layout(root, write = false) {
  try {
    const tree = inventory(root);
    if (!tree.files.has(table)) return failed('table', 'Supply ' + table + ' in the project root.');
    const checked = plan(readFileSync(join(root, table), 'utf8'), tree);
    if (!checked.ok) return checked;
    const moves = checked.value, texts = new Map();
    for (const path of tree.files) {
      if (!/\.(?:[cm]?[jt]sx?|wgsl|rs|json|html|css|py|sh|toml|ya?ml|cpp|hpp|h)$/.test(path)) continue;
      if (path === 'package-lock.json' || /^(assets|public|data)\/.*\.json$/.test(path)) continue;
      const source = readFileSync(join(root, path), 'utf8');
      if (!source.includes('\0')) texts.set(path, source);
    }
    const result = references(tree, moves, texts);
    if (!result.ok) return result;
    const edits = result.value;
    const lists = allowances(root, texts, moves, edits);
    if (!lists.ok) return lists;
    const stale = obsolete(moves, texts, edits);
    if (stale.length) return failed('reference', stale.join('\n'));
    if (write) {
      const done = apply(root, moves, edits);
      if (!done.ok) return done;
    }
    return succeeded({ moves: moves.size, edits: edits.size, written: write });
  } catch (cause) {
    return failed('read', 'Check the project files and table: ' + cause.stack);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const result = args.length === 0 || args.length === 1 && args[0] === '--apply'
    ? layout(process.cwd(), args.length === 1) : failed('usage', 'Use node tools/checks/moves/layout.mjs [--apply] from the project root.');
  if (!result.ok) {
    console.error(result.error.kind, result.error.message);
    process.exitCode = 1;
  } else {
    const { moves, edits, written } = result.value;
    console.log(`${moves} moves, ${edits} files with references to update. ${written ? 'Applied.' : 'Preview only. Review the table before using --apply.'}`);
  }
}
