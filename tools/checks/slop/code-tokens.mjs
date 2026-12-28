import ts from 'typescript';
import { treeOf } from '../parsed.mjs';
import { WgslScanner } from 'wgsl_reflect/wgsl_reflect.module.js';

const WGSL_TOKEN = /[A-Za-z_]\w*|(?:0[xX][\da-fA-F.]+(?:[pP][+-]?\d+)?|\d*\.?\d+(?:[eE][+-]?\d+)?)[iufh]?|<<=|>>=|->|&&|\|\||==|!=|<=|>=|<<|>>|\+\+|--|[-+*/%&|^]=|\S/g;
const RUST_OPERATORS = ['..=', '...', '<<=', '>>=', '::', '->', '=>', '..', '<=', '>=', '==', '!=', '&&', '||', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='];

function tsCodeTokens(sourceFile) {
  const tokens = [];
  const visit = node => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    if (node.getChildCount(sourceFile) === 0) {
      const start = node.getStart(sourceFile, false);
      const end = node.getEnd();
      if (start < end || node.kind === ts.SyntaxKind.EndOfFileToken) {
        tokens.push({ kind: node.kind, start, end, text: sourceFile.text.slice(start, end) });
      }
      return;
    }
    for (const child of node.getChildren(sourceFile)) visit(child);
  };
  visit(sourceFile);
  return tokens;
}

function scanGapComments(text, from, to, nestBlock, spans) {
  let i = from;
  while (i < to) {
    const ch = text.charCodeAt(i);
    if (ch === 47 && i + 1 < to) {
      const next = text.charCodeAt(i + 1);
      if (next === 47) {
        let end = i + 2;
        while (end < to && text.charCodeAt(end) !== 10 && text.charCodeAt(end) !== 13) end++;
        spans.push({ start: i, end, block: false });
        i = end;
        continue;
      }
      if (next === 42) {
        const start = i;
        i += 2;
        let depth = 1;
        while (i < to && depth > 0) {
          if (nestBlock && text.charCodeAt(i) === 47 && i + 1 < to && text.charCodeAt(i + 1) === 42) {
            depth++;
            i += 2;
          } else if (text.charCodeAt(i) === 42 && i + 1 < to && text.charCodeAt(i + 1) === 47) {
            depth--;
            i += 2;
          } else {
            i++;
          }
        }
        if (depth !== 0) throw new Error('Unclosed block comment');
        spans.push({ start, end: i, block: true });
        continue;
      }
    }
    i++;
  }
}

function tsCommentSpans(file, text) {
  const sourceFile = treeOf(file, text);
  const spans = [];
  let cursor = 0;
  if (text.startsWith('#!')) {
    const newline = text.indexOf('\n');
    cursor = newline < 0 ? text.length : newline + 1;
  }
  const visit = node => {
    const start = node.getStart(sourceFile, false), end = node.getEnd();
    if (start > cursor) { scanGapComments(text, cursor, start, false, spans); cursor = start; }
    if (node.kind > ts.SyntaxKind.LastToken) {
      ts.forEachChild(node, visit);
      if (end > cursor) scanGapComments(text, cursor, end, false, spans);
    }
    cursor = Math.max(cursor, end);
  };
  visit(sourceFile);
  scanGapComments(text, cursor, text.length, false, spans);
  return spans;
}

export function lexRust(text) {
  const items = [];
  const length = text.length;
  let pos = 0;
  const isIdentStart = ch => (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95 || ch >= 128;
  const isIdentCont = ch => isIdentStart(ch) || (ch >= 48 && ch <= 57);
  const rawStringEnd = at => {
    let p = at;
    const first = text.charCodeAt(p);
    if ((first === 98 || first === 99) && p + 1 < length && text.charCodeAt(p + 1) === 114) p += 2;
    else if (first === 114) p += 1;
    else return -1;
    let hashes = 0;
    while (p < length && text.charCodeAt(p) === 35) {
      hashes++;
      p++;
    }
    if (p >= length || text.charCodeAt(p) !== 34) return -1;
    p++;
    const closing = '"' + '#'.repeat(hashes);
    const endIdx = text.indexOf(closing, p);
    if (endIdx < 0) throw new Error(`Unclosed Rust raw string at byte ${at}`);
    return endIdx + closing.length;
  };
  const charLiteralEnd = at => {
    if (at + 2 >= length) return -1;
    if (text.charCodeAt(at + 1) === 92) {
      let p = at + 2;
      if (p >= length) return -1;
      const esc = text.charCodeAt(p);
      if (esc === 120) p += 3;
      else if (esc === 117 && text.charCodeAt(p + 1) === 123) {
        const closeBrace = text.indexOf('}', p + 2);
        if (closeBrace < 0) return -1;
        p = closeBrace + 1;
      } else p += 1;
      return p < length && text.charCodeAt(p) === 39 ? p + 1 : -1;
    }
    const ch = text.charCodeAt(at + 1);
    if (ch === 39 || ch === 10 || ch === 13) return -1;
    const step = text.codePointAt(at + 1) > 0xffff ? 2 : 1;
    return at + 1 + step < length && text.charCodeAt(at + 1 + step) === 39 ? at + 2 + step : -1;
  };

  while (pos < length) {
    const ch = text.charCodeAt(pos);
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
      pos++;
      continue;
    }
    if (ch === 47 && pos + 1 < length && text.charCodeAt(pos + 1) === 47) {
      let end = pos + 2;
      while (end < length && text.charCodeAt(end) !== 10 && text.charCodeAt(end) !== 13) end++;
      items.push({ comment: true, block: false, start: pos, end, text: text.slice(pos, end) });
      pos = end;
      continue;
    }
    if (ch === 47 && pos + 1 < length && text.charCodeAt(pos + 1) === 42) {
      const start = pos;
      pos += 2;
      let depth = 1;
      while (pos < length && depth > 0) {
        if (text.charCodeAt(pos) === 47 && pos + 1 < length && text.charCodeAt(pos + 1) === 42) {
          depth++;
          pos += 2;
        } else if (text.charCodeAt(pos) === 42 && pos + 1 < length && text.charCodeAt(pos + 1) === 47) {
          depth--;
          pos += 2;
        } else {
          pos++;
        }
      }
      if (depth !== 0) throw new Error(`Unclosed Rust block comment at byte ${start}`);
      items.push({ comment: true, block: true, start, end: pos, text: text.slice(start, pos) });
      continue;
    }
    if (ch === 114 || ch === 98 || ch === 99) {
      const rawEnd = rawStringEnd(pos);
      if (rawEnd > pos) {
        items.push({ comment: false, start: pos, end: rawEnd, text: text.slice(pos, rawEnd) });
        pos = rawEnd;
        continue;
      }
      if ((ch === 98 || ch === 99) && pos + 1 < length && text.charCodeAt(pos + 1) === 34) {
        const start = pos;
        pos += 2;
        while (pos < length && text.charCodeAt(pos) !== 34) {
          if (text.charCodeAt(pos) === 92) pos++;
          pos++;
        }
        if (pos >= length) throw new Error(`Unclosed Rust byte/c string at byte ${start}`);
        pos++;
        items.push({ comment: false, start, end: pos, text: text.slice(start, pos) });
        continue;
      }
      if (ch === 98 && pos + 1 < length && text.charCodeAt(pos + 1) === 39) {
        const charEnd = charLiteralEnd(pos + 1);
        if (charEnd > pos) {
          items.push({ comment: false, start: pos, end: charEnd, text: text.slice(pos, charEnd) });
          pos = charEnd;
          continue;
        }
      }
    }
    if (ch === 34) {
      const start = pos;
      pos++;
      while (pos < length && text.charCodeAt(pos) !== 34) {
        if (text.charCodeAt(pos) === 92) pos++;
        pos++;
      }
      if (pos >= length) throw new Error(`Unclosed Rust string at byte ${start}`);
      pos++;
      items.push({ comment: false, start, end: pos, text: text.slice(start, pos) });
      continue;
    }
    if (ch === 39) {
      const charEnd = charLiteralEnd(pos);
      if (charEnd > pos) {
        items.push({ comment: false, start: pos, end: charEnd, text: text.slice(pos, charEnd) });
        pos = charEnd;
        continue;
      }
      if (pos + 1 < length && isIdentStart(text.charCodeAt(pos + 1))) {
        let end = pos + 2;
        while (end < length && isIdentCont(text.charCodeAt(end))) end++;
        items.push({ comment: false, start: pos, end, text: text.slice(pos, end) });
        pos = end;
        continue;
      }
    }
    if (ch === 114 && pos + 2 < length && text.charCodeAt(pos + 1) === 35 && isIdentStart(text.charCodeAt(pos + 2))) {
      let end = pos + 3;
      while (end < length && isIdentCont(text.charCodeAt(end))) end++;
      items.push({ comment: false, start: pos, end, text: text.slice(pos, end) });
      pos = end;
      continue;
    }
    if (isIdentStart(ch)) {
      let end = pos + 1;
      while (end < length && isIdentCont(text.charCodeAt(end))) end++;
      items.push({ comment: false, start: pos, end, text: text.slice(pos, end) });
      pos = end;
      continue;
    }
    if (ch >= 48 && ch <= 57) {
      let end = pos + 1;
      if (ch === 48 && end < length && [120, 88, 98, 66, 111, 79].includes(text.charCodeAt(end))) {
        end++;
        while (end < length && isIdentCont(text.charCodeAt(end))) end++;
      } else {
        while (end < length && ((text.charCodeAt(end) >= 48 && text.charCodeAt(end) <= 57) || text.charCodeAt(end) === 95)) end++;
        if (end < length && text.charCodeAt(end) === 46 && (end + 1 >= length || (text.charCodeAt(end + 1) !== 46 && !isIdentStart(text.charCodeAt(end + 1))))) {
          end++;
          while (end < length && ((text.charCodeAt(end) >= 48 && text.charCodeAt(end) <= 57) || text.charCodeAt(end) === 95)) end++;
        }
        if (end < length && (text.charCodeAt(end) === 101 || text.charCodeAt(end) === 69)) {
          end++;
          if (end < length && (text.charCodeAt(end) === 43 || text.charCodeAt(end) === 45)) end++;
          while (end < length && ((text.charCodeAt(end) >= 48 && text.charCodeAt(end) <= 57) || text.charCodeAt(end) === 95)) end++;
        }
        while (end < length && isIdentCont(text.charCodeAt(end))) end++;
      }
      items.push({ comment: false, start: pos, end, text: text.slice(pos, end) });
      pos = end;
      continue;
    }
    const operator = RUST_OPERATORS.find(op => text.startsWith(op, pos));
    if (operator) {
      items.push({ comment: false, start: pos, end: pos + operator.length, text: operator });
      pos += operator.length;
    } else {
      items.push({ comment: false, start: pos, end: pos + 1, text: text[pos] });
      pos++;
    }
  }
  return items;
}

export function commentSpansOf(file, text) {
  if ((file.endsWith('.ts') || file.endsWith('.mjs')) && !/\.d\.m?ts$/.test(file)) {
    return tsCommentSpans(file, text);
  }
  if (file.endsWith('.wgsl')) {
    const spans = [];
    scanGapComments(text, 0, text.length, true, spans);
    return spans;
  }
  if (file.endsWith('.rs')) {
    return lexRust(text).filter(item => item.comment).map(item => ({ start: item.start, end: item.end, block: item.block }));
  }
  return [];
}

function stripWgslComments(code) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    const pair = code.slice(i, i + 2);
    if (pair === '/*') {
      depth++;
      i++;
      out += ' ';
    } else if (depth && pair === '*/') {
      depth--;
      i++;
      out += ' ';
    } else if (depth) {
      if (code[i] === '\n') out += '\n';
    } else if (pair === '//') {
      while (i < code.length && code[i] !== '\n') i++;
      if (i < code.length) out += '\n';
    } else {
      out += code[i];
    }
  }
  if (depth !== 0) throw new Error('Unclosed WGSL block comment');
  return out;
}

export function tokensOf(file, text) {
  if (file.endsWith('.ts') || file.endsWith('.mjs')) {
    const sourceFile = treeOf(file, text);
    if (sourceFile.parseDiagnostics?.length) {
      const diag = sourceFile.parseDiagnostics[0];
      const line = sourceFile.getLineAndCharacterOfPosition(diag.start ?? 0).line + 1;
      throw new Error(`${file}:${line}: TypeScript parse error: ${ts.flattenDiagnosticMessageText(diag.messageText, ' ')}`);
    }
    return tsCodeTokens(sourceFile).map(token => `${token.kind}:${token.text}`);
  }
  if (file.endsWith('.wgsl')) {
    const wgslTokens = code => {
      const scanned = new WgslScanner(code).scanTokens().map(token => `${token.type}:${token.lexeme}`);
      const raw = stripWgslComments(code).match(WGSL_TOKEN) ?? [];
      return [...scanned, '|', ...raw];
    };
    const directives = [...text.matchAll(/^[ \t]*\/\/\s*#[A-Za-z_][\w-]*[^\n]*/gm)].map(match => match[0].trim());
    const result = [...wgslTokens(text), '#directives', ...directives];
    if (/^\s*\/\/ #flow /m.test(text)) {
      result.push('#flow', ...wgslTokens(text.replace(/^(\s*)\/\/ #flow /gm, '$1')));
    }
    if (text.includes('/*gas*/') || text.includes('/*legacy:')) {
      const legacy = text.replace(/\/\*gas\*\/[\s\S]*?\/\*endgas\*\//g, '').replace(/\/\*legacy:([\s\S]*?)\*\//g, '$1');
      result.push('#legacy', ...wgslTokens(legacy));
    }
    return result;
  }
  if (file.endsWith('.rs')) {
    return lexRust(text).filter(item => !item.comment).map(item => item.text);
  }
  throw new Error(`Unsupported file kind: ${file}`);
}

export function proveSameTokens(file, before, after) {
  const beforeTokens = tokensOf(file, before);
  const afterTokens = tokensOf(file, after);
  if (beforeTokens.length !== afterTokens.length) {
    let i = 0;
    while (i < beforeTokens.length && i < afterTokens.length && beforeTokens[i] === afterTokens[i]) i++;
    throw new Error(`${file}: token count changed (${beforeTokens.length} -> ${afterTokens.length}) near token ${i}: ${beforeTokens[i] ?? '<eof>'} vs ${afterTokens[i] ?? '<eof>'}`);
  }
  for (let i = 0; i < beforeTokens.length; i++) {
    if (beforeTokens[i] !== afterTokens[i]) {
      throw new Error(`${file}: token ${i} changed: ${beforeTokens[i]} -> ${afterTokens[i]}`);
    }
  }
  return beforeTokens.length;
}
