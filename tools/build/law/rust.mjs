import ts from 'typescript';

export function rustStream(source, functions, options = {}) {
  const file = ts.createSourceFile('law.ts', source, ts.ScriptTarget.Latest, true);
  const laws = new Map(), constants = new Map(), derived = new Map();
  for (const node of file.statements) {
    if (ts.isFunctionDeclaration(node)) laws.set(node.name.text, node);
    if (!ts.isVariableStatement(node)) continue;
    for (const { name, initializer } of node.declarationList.declarations) {
      if (!initializer) continue;
      if (options.constants?.includes(name.text)) derived.set(name.text, initializer);
      if (ts.isNumericLiteral(initializer)) constants.set(name.text, initializer.text + 'f64');
      if (ts.isArrowFunction(initializer)) laws.set(name.text, initializer);
      if (name.text === 'RANDOM_WORD') {
        for (const prop of initializer.expression.properties) constants.set(name.text + '.' + prop.name.text, prop.initializer.getText());
      }
    }
  }
  function write(name) {
    const law = laws.get(name);
    if (!law) throw Error('Missing random law ' + name);
    const word = name === 'advance' || name === 'fraction';
    const scalar = word ? 'u32' : 'f64';
    const locals = new Set();
    const { types = {}, returns = {}, context = [], values = {} } = options;
    function expr(n) {
      if (Object.hasOwn(values, n.getText())) return values[n.getText()];
      const custom = options.expression?.(n, expr, name, laws);
      if (custom !== undefined) return custom;
      if (ts.isParenthesizedExpression(n)) return expr(n.expression);
      if (derived.has(n.getText())) return expr(derived.get(n.getText()));
      if (constants.has(n.getText())) return constants.get(n.getText());
      if (n.getText() === 'Math.PI') return 'std::f64::consts::PI';
      if (ts.isIdentifier(n)) return ({ Infinity: 'f64::INFINITY', NaN: 'f64::NAN' })[n.text] ?? n.text;
      if (n.kind === ts.SyntaxKind.FalseKeyword || n.kind === ts.SyntaxKind.TrueKeyword) return n.getText();
      if (ts.isNonNullExpression(n)) return expr(n.expression);
      if (ts.isConditionalExpression(n)) return '(if ' + expr(n.condition) + ' { ' + expr(n.whenTrue) + ' } else { ' + expr(n.whenFalse) + ' })';
      if (ts.isPropertyAccessExpression(n) && ['reduced','out'].includes(n.expression.getText())) return n.getText();
      if (ts.isElementAccessExpression(n) && name === 'projection') {
        const axis = ['GX', 'GY', 'GZ'].indexOf(n.expression.getText());
        if (axis >= 0) return 'table[' + axis + ' * 256 + h]';
      }
      if (ts.isElementAccessExpression(n) && n.expression.getText() === 'keptCorners') return 'corners[' + expr(n.argumentExpression) + ' as usize]';
      if (ts.isElementAccessExpression(n) && n.getText() === 'f64[0]') return 'bits';
      if (ts.isElementAccessExpression(n) && n.getText() === 'u32[HI]') return '((bits.to_bits() >> 32) as f64)';
      if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) return '!' + expr(n.operand);

      if (ts.isNumericLiteral(n)) return n.text + (word ? '' : 'f64');
      if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) return '-' + expr(n.operand);
      if (ts.isBinaryExpression(n)) {
        const op = n.operatorToken.getText(), a = expr(n.left), b = expr(n.right);
        if (word && op === '+') return '(' + a + ').wrapping_add(' + b + ')';
        if (word && op === '/') return '(' + a + ' as f64 / ' + b + 'f64)';
        if (!word && ['>>>', '&', '|', '<<'].includes(op)) {
          const value = '((' + a + ' as i64 as u32) ' + (op === '>>>' ? '>>' : op) + ' (' + b + ' as u32))';
          return n.parent.kind === ts.SyntaxKind.ParenthesizedExpression && n.parent.parent.kind === ts.SyntaxKind.PrefixUnaryExpression ? '(' + value + ' != 0)' : '(' + value + ' as f64)';
        }
        if (['===', '!=='].includes(op)) return '(' + a + ' ' + op.slice(0, -1) + ' ' + b + ')';
        if (['<', '>=', '+=', '-=', '/=', '%', '||', '&&'].includes(op)) return '(' + a + ' ' + op + ' ' + b + ')';
        if (op === '>>>') return '(' + a + ' >> ' + b + ')';
        if (['*', '+', '-', '/', '|', '^', '>', '<=', '=', '*='].includes(op)) return '(' + a + ' ' + op + ' ' + b + ')';
      }
      if (ts.isCallExpression(n)) {
        if (n.expression.getText() === 'corners' && name === 'gradientNoise3D') return '0.0f64';
        const args = n.arguments.map(expr), call = n.expression.getText();
        const functionName = call.replace(/^det\./, '');
        if (options.calls?.includes(call)) return call + '(' + args.join(', ') + ')';
        if (context.includes(functionName)) args.unshift('table');
        if (locals.has(call)) return call + '(' + args.join(', ') + ')';
        if (call === 'projection') return 'projection(table, ' + args.join(', ') + ')';
        if (functions.includes(functionName) || call === 'det.cos') return functionName + '(' + args.join(', ') + ')';
        switch (call) {
          case 'Object.is': return '(' + args[0] + '.to_bits() == (' + args[1] + ').to_bits())';
          case 'Math.floor': return 'f64::floor(' + args[0] + ')';
          case 'Number.isNaN': return args[0] + '.is_nan()';
          case 'Number.isInteger': return '(' + args[0] + '.fract() == 0.0)';
          case 'Math.round': return 'round(' + args[0] + ')';
          case 'Math.sign': return 'f64::signum(' + args[0] + ')';
          case 'Math.imul': return '(' + args[0] + ').wrapping_mul(' + args[1] + ')';
          case 'Math.max': if (args.length === 3) return 'f64::max(' + args[0] + ', f64::max(' + args[1] + ', ' + args[2] + '))';
            return 'f64::max(' + args.join(', ') + ')';
          case 'Math.sqrt': case 'Math.min': case 'Math.abs': return 'f64::' + call.slice(5) + '(' + args.join(', ') + ')';
          case 'exp': case 'det.exp': return 'super::exponential(' + args[0] + ')';
          case 'normal': return 'super::normal(' + args.join(', ') + ')';
          case 'R.u': return 'R.draw()';
          case 'gauss': return 'gauss(' + args[0] + ')';
        }
      }
      throw Error('Teach the Rust law writer how to emit ' + n.getText());
    }
    function stmt(n) {
      if (ts.isForOfStatement(n) && n.expression.getText() === 'values' && name === 'hypot') return '';
      if (ts.isBlock(n)) return '{\n' + n.statements.map(stmt).join('\n') + '\n}';
      if (ts.isReturnStatement(n)) return n.expression ? 'return ' + expr(n.expression) + ';' : 'return;';
      if (ts.isBreakStatement(n)) return 'break;';
      if (ts.isForStatement(n) && n.initializer && n.condition && n.incrementor) {
        const advance = x => ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.CommaToken
          ? advance(x.left) + advance(x.right)
          : ts.isPostfixUnaryExpression(x) ? expr(x.operand) + (x.operator === ts.SyntaxKind.PlusPlusToken ? ' += ' : ' -= ') + '1.0;' : expr(x) + ';';
        return '{' + stmt(n.initializer) + '\nwhile ' + expr(n.condition) + ' { ' + stmt(n.statement) + '\n' + advance(n.incrementor) + ' } }';
      }
      if (ts.isIfStatement(n) && n.expression.getText() === 'gradOut') return '';
      if (ts.isIfStatement(n) && name === 'radians' && n.thenStatement.getText().includes('largeRadians')) return 'debug_assert!(!' + expr(n.expression) + ');';
      if (ts.isSwitchStatement(n)) {
        const branches = n.caseBlock.clauses.map(c => {
          const key = ts.isDefaultClause(c) ? '_' : c.expression.getText();
          return key + ' => { ' + c.statements.filter(v => !ts.isBreakStatement(v)).map(stmt).join(' ') + ' },';
        });
        return 'match ' + expr(n.expression) + ' as u32 {\n' + branches.join('\n') + '\n}';
      }
      if (ts.isIfStatement(n)) return 'if ' + expr(n.expression) + ' { ' + stmt(n.thenStatement) + ' }' + (n.elseStatement ? ' else { ' + stmt(n.elseStatement) + ' }' : '');
      if (ts.isWhileStatement(n)) return 'while ' + expr(n.expression) + ' ' + stmt(n.statement);
      if (ts.isVariableStatement(n)) return stmt(n.declarationList);
      if (ts.isVariableDeclarationList(n)) return n.declarations.map(d => {
        const start = 'let mut ' + d.name.text;
        if (!d.initializer) return start + ': ' + scalar + ';';
        if (!ts.isArrowFunction(d.initializer)) return start + ' = ' + expr(d.initializer) + ';';
        locals.add(d.name.text);
        const { parameters, body } = d.initializer;
        const args = parameters.map(p => p.name.text + ': ' + scalar);
        return start + ' = |' + args.join(', ') + '| ' + (ts.isBlock(body) ? stmt(body) : expr(body)) + ';';
      }).join('\n');
      if (ts.isExpressionStatement(n)) {
        const x = n.expression;
        if (ts.isBinaryExpression(x) && x.left.getText() === 'u32[HI]') return 'bits = f64::from_bits((bits.to_bits() & 0xffffffff) | ((' + expr(x.right) + ' as u64) << 32));';
        if (ts.isBinaryExpression(x) && x.left.getText() === 'u32[LO]') return 'bits = f64::from_bits((bits.to_bits() & !0xffffffff) | (' + expr(x.right) + ' as u64));';
        if (ts.isBinaryExpression(x) && x.left.getText() === 'f64[0]') return 'bits = ' + expr(x.right) + ';';
        if (ts.isBinaryExpression(x) && x.left.getText().startsWith('out.')) return x.left.getText() + ' = ' + expr(x.right) + ';';
        if (x.getText() === 'radians(x, reduced)') return 'let reduced = radians(x);';
        if (ts.isPostfixUnaryExpression(x) && x.operator === ts.SyntaxKind.PlusPlusToken) return expr(x.operand) + ' += 1.0;';
        return expr(x) + ';';
      }
      throw Error('Teach the Rust law writer how to emit ' + n.getText());
    }
    const params = law.parameters.filter(p => !p.dotDotDotToken && (p.name.text !== 'out' || p.type?.getText() === 'Float64Array')).map(p => p.name.text + ': ' + ({ Rand: '&mut super::Stream', boolean: 'bool', ...types }[p.type?.getText()] ?? scalar));
    if (context.includes(name)) params.unshift('table: &[f64]');
    let setup = '';
    if (name === 'projection') params.splice(0, 1, 'table: &[f64]', 'h: usize');
    if (name === 'gradientNoise3D') {
      params.splice(3, 3, 'seed: u32', 'table: &[f64]');
      const corner = `|x: f64, y: f64, z: f64, i: usize| {
    let at = |v: f64, k: usize| (v.floor() as i64 as u32).wrapping_add(((i >> k) & 1) as u32);
    (super::rain::hash(at(x,0),at(y,1),at(z,2),seed) & 255) as usize
}`;
      setup = options.lanes ? `let corners = Wide::corners(x, y, z, ${corner});` :
        `let corner = ${corner}; let corners: [usize; 8] = std::array::from_fn(|i| corner(x, y, z, i));`;
    }
    if (options.signature) setup = options.signature(name, params, setup);
    if (['two', 'logarithm', 'tan'].includes(name)) setup = 'let mut bits = 0.0f64;';
    if (name === 'radians') setup = 'let mut out = Reduction::default();';
    if (name === 'quadrant') setup = 'let mut out = Pair::default();';
    let body = ts.isBlock(law.body) ? stmt(law.body) : '{ ' + expr(law.body) + ' }';
    if (name === 'radians') body = body.slice(0, -1) + 'out\n}';
    body = body.replace('{', '{' + setup);
    return '#[inline]\npub fn ' + name + '(' + params.map(p => 'mut ' + p).join(', ') + ') -> ' + ({ advance: 'u32', radians: 'Reduction', quadrant: 'Pair', ...returns }[name] ?? ({ void: '()', boolean: 'bool' }[law.type?.getText()] ?? 'f64')) + ' ' + body;
  }
  const helpers = functions.includes('radians') ? `
#[derive(Default)]
pub struct Reduction { pub angle:f64, pub low:f64, pub quadrant:f64 }
#[derive(Default)]
pub struct Pair { pub s:f64, pub c:f64 }
pub fn cos(x:f64)->f64 { let r=radians(x); quadrant(r.quadrant,r.angle).c }
pub fn sin(x:f64)->f64 { let r=radians(x); quadrant(r.quadrant,r.angle).s }
` : '';
  return '#![allow(unused_parens, unused_mut, non_snake_case, unused_assignments)]\n' + (options.prelude ?? '') + helpers +
    (source && functions.some(name => ['count', 'exp'].includes(name)) ? 'fn round(x:f64)->f64 {let a=x.floor(); if x-a>=0.5 {a+1.0} else {a}}\n' : '') + functions.map(write).join('\n\n');
}
