// What the files of src give out, by TypeScript's own reading: name and type. A name may move to another file; a name may not go,
// come, or change its type.
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';

export function exportsOf(root) {
  const ts = createRequire(join(root, 'package.json'))('typescript');
  const { config } = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
  const { fileNames, options } = ts.parseJsonConfigFileContent({ ...config, include: ['src'] }, ts.sys, root);
  const program = ts.createProgram(fileNames, options), check = program.getTypeChecker(), out = new Map();
  const flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.WriteArrowStyleSignature | ts.TypeFormatFlags.InTypeAlias;
  const print = ts.createPrinter({ removeComments: true });
  const printedType = ts.createPrinter({ removeComments: true }, {
    substituteNode(_, node) {
      const byText = (a, b) => a.text < b.text ? -1 : a.text > b.text ? 1 : 0;
      if (ts.isUnionTypeNode(node) && node.types.every(t => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal))) {
        return ts.factory.updateUnionTypeNode(node, [...node.types].sort((a, b) => byText(a.literal, b.literal)));
      }
      if (ts.isTypeLiteralNode(node) && node.members.every(m => ts.isPropertySignature(m) && ts.isIdentifier(m.name))) {
        return ts.factory.updateTypeLiteralNode(node, [...node.members].sort((a, b) => byText(a.name, b.name)));
      }
      return node;
    },
  });
  const member = (symbol, declaration) => {
    const type = check.getTypeOfSymbolAtLocation(symbol, declaration);
    if (!type.symbol?.declarations?.some(ts.isSourceFile)) {
      const node = check.typeToTypeNode(type, declaration, flags);
      return printedType.printNode(ts.EmitHint.Unspecified, node, declaration.getSourceFile());
    }
    const fields = check.getPropertiesOfType(type).map(field => {
      const value = check.getTypeOfSymbolAtLocation(field, declaration);
      return `${field.name}: ${check.typeToString(value, declaration, flags)}`;
    });
    return `typeof { ${fields.sort().join('; ')} }`;
  };
  for (const file of program.getSourceFiles()) {
    const path = relative(root, file.fileName), symbol = check.getSymbolAtLocation(file);
    if (!path.startsWith('src/') || !symbol) continue;
    for (const given of check.getExportsOfModule(symbol)) {
      const s = given.flags & ts.SymbolFlags.Alias ? check.getAliasedSymbol(given) : given, d = s.declarations?.[0];
      // A name passed on stands in its own file.
      if (!d || d.getSourceFile() !== file) continue;
      // Interfaces, types and classes by their members; the rest by its type. The bodies of functions are the tests' business.
      const type = s.flags & ts.SymbolFlags.Value ? check.getTypeOfSymbolAtLocation(s, d) : check.getDeclaredTypeOfSymbol(s);
      const members = ts.isClassDeclaration(d) ? check.getPropertiesOfType(check.getDeclaredTypeOfSymbol(s)).map(m => `${check.symbolToString(m, d)}: ${member(m, d)}`).sort().join('; ')
        : ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d) || ts.isEnumDeclaration(d) ? print.printNode(ts.EmitHint.Unspecified, d, file).replace(/\s+/g, ' ') : '';
      const text = `${members || check.typeToString(type, d, flags)}`.replace(/import\((["'])[^"']*\1\)\./g, '');
      out.set(given.name, [...out.get(given.name) ?? [], { path, text }]);
    }
  }
  return out;
}

export function exportsMoved(was, is) {
  const out = [], texts = l => l.map(x => x.text).sort().join('\n'), at = l => l.map(x => x.path).join(', ');
  for (const [name, l] of was) {
    const now = is.get(name);
    if (!now) out.push(`${name} of ${at(l)} is gone`);
    else if (now.length !== l.length) out.push(`${name}: in ${at(l)}, now in ${at(now)}`);
    else if (texts(l) !== texts(now)) out.push(`${name} of ${at(now)} has another type`);
  }
  for (const [name, l] of is) if (!was.has(name)) out.push(`${name} of ${at(l)} is new`);
  return out;
}
