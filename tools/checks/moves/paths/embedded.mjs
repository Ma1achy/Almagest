import ts from 'typescript';

function writtenTo(host, item) {
  const entries = ts.isCallExpression(host) ? host.arguments : ts.isArrayLiteralExpression(host) ? host.elements : [];
  for (let i = entries.indexOf(item) - 1; i >= 0; i--) {
    const entry = entries[i];
    if (ts.isStringLiteralLike(entry) && /^(?:src|tools|tests)\/[\w./-]+\.[cm]?[jt]sx?$/.test(entry.text)) return entry.text;
  }
  if (ts.isCallExpression(host) && host.expression.name?.text === 'toContain')
    return /\.get\(['"]([^'"]+)['"]\)/.exec(host.expression.getText())?.[1];
}

export function embeddedPaths(text, { repair, record }) {
  const notes = new Set();
  function notePaths({ pos, end }) {
    if (notes.has(pos)) return;
    notes.add(pos);
    const paths = /(?<=[\s'"`(])(?:\.{1,2}\/)+[\w./-]+\.[a-z0-9]+\b/g;
    for (const match of text.slice(pos, end).matchAll(paths)) {
      const start = pos + match.index;
      record(start, start + match[0].length, repair(match[0], start));
    }
  }
  return node => {
    if (node.pos < node.getStart()) {
      ts.getLeadingCommentRanges(text, node.pos)?.forEach(notePaths);
      ts.getTrailingCommentRanges(text, node.pos)?.forEach(notePaths);
    }
    const head = ts.isTemplateHead(node);
    if (!head && !ts.isStringLiteralLike(node) || !/\b(?:from|import|new URL)\b/.test(node.text)) return;
    const item = head ? node.parent : node;
    const file = writtenTo(item.parent, item);
    if (!file) return;
    const start = node.getStart() + 1, source = text.slice(start, node.end - (head ? 2 : 1));
    const imports = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)['"](\.{1,2}\/[^'"\n]+)['"]/g;
    for (const match of source.matchAll(imports)) {
      const pos = start + match.index + match[0].length - match[1].length - 1;
      record(pos, pos + match[1].length, repair(match[1], pos, file));
    }
  };
}
