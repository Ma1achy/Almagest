export function normaliseWgslPath(path) {
  const posix = path.replace(/\\/g, '/');
  const leading = posix.startsWith('/') ? '/' : '';
  const out = [];
  for (const part of posix.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0 || out[out.length - 1] === '..') {
        if (!leading) out.push('..');
      } else {
        out.pop();
      }
    } else {
      out.push(part);
    }
  }
  return leading + out.join('/');
}

export function resolveWgslImports(entry, read) {
  const seen = new Set();
  const visit = (path) => {
    const key = normaliseWgslPath(path);
    if (seen.has(key)) return '';
    seen.add(key);
    const src = read(key);
    const slash = key.lastIndexOf('/');
    const dir = slash < 0 ? '' : slash === 0 ? '/' : key.slice(0, slash);
    return src.replace(/^\/\/\s*#import\s+(.+)$/gm, (_line, rel) =>
      visit(dir ? `${dir}/${rel.trim()}` : rel.trim()),
    );
  };
  return visit(entry);
}
