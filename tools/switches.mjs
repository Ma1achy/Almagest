import { join, relative, sep } from 'node:path';
import ts from 'typescript';

export const SWITCH_SAYS = {
  switch: 'A new kind would pass here unseen. Give each kind its case, and hand what is left to unhandled(...) of src/core/result.ts.',
};

const UNIT = ts.TypeFlags.StringLiteral | ts.TypeFlags.NumberLiteral | ts.TypeFlags.BooleanLiteral | ts.TypeFlags.EnumLiteral | ts.TypeFlags.Undefined | ts.TypeFlags.Null;
const near = file => file.split('/').slice(-2).join('/');

function keepsAll(clause, checker, on) {
  let kept = false;
  const visit = n => {
    if (ts.isIdentifier(n) && n.text === on && checker.getTypeAtLocation(n).flags & ts.TypeFlags.Never) kept = true;
    if (!kept) ts.forEachChild(n, visit);
  };
  clause.statements.forEach(visit);
  return kept;
}

export function openSwitches(program, root) {
  const checker = program.getTypeChecker(), out = [];
  for (const source of program.getSourceFiles()) {
    const file = relative(root, source.fileName).split(sep).join('/');
    if (!file.startsWith('src/') || source.isDeclarationFile) continue;
    const visit = n => {
      if (ts.isSwitchStatement(n)) {
        const type = checker.getTypeAtLocation(n.expression), kinds = type.isUnion() ? type.types : [];
        if (kinds.length > 1 && kinds.every(k => k.flags & UNIT)) {
          const named = new Set(n.caseBlock.clauses.filter(ts.isCaseClause).map(c => checker.typeToString(checker.getTypeAtLocation(c.expression))));
          const missing = kinds.map(k => checker.typeToString(k)).filter(k => !named.has(k)).sort();
          const rest = n.caseBlock.clauses.find(ts.isDefaultClause);
          if (missing.length && !(rest && keepsAll(rest, checker, n.expression.getText(source)))) {
            const what = `switch (${n.expression.getText(source).replace(/\s+/g, ' ')}) leaves out ${missing.join(', ')}`;
            out.push({ rule: 'switch', file, line: source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1, key: `${near(file)}: ${what}`, what });
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(source);
  }
  return out;
}

export function programOf(root) {
  const read = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
  const { options, fileNames } = ts.parseJsonConfigFileContent({ ...read.config, include: ['src'] }, ts.sys, root);
  return ts.createProgram(fileNames, options);
}
