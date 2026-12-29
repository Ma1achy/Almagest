import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const law = 'A second built law can disagree with the fitted parts. Use the existing law in makers/built/kit.';
const choice = 'A built design was selected by name. Put its fittings and causes in a record.';
const lawName = /^(?:[a-z]*?(?:wear|draught|draftM|strain|jetPower|drivePower|liftForce)(?:Of|Rate|Law|At|For|M|N|W|Share|PerS)?|(?:solve|compute|calculate|local|other|second)?(?:lift|drive)(?:N|W|Law|Of|At)?)$/i;
const builtName = /^(cart|mill|tower|liner|station|cloud[ -]city|ship|boat|car|train|airship|house|wagon|vehicle|building|instrument|raft|submarine)$/i;
const kindSubject = /(?:^|\.)(?:kind|name|family|design|builtKind|vehicleKind|buildingKind|machineKind|shipKind|type)$/i;
const physicalName = /^(?:get|calculate|compute|solve|find|rate|local|second|extra|other)?(?:wear|draught|draft|strain|lift|drive|drivePower|propulsionPower|workOfDrive|powerOfDrive|wearAndTear|wearRate|buoyancy|buoyantForce)(?:For|At|Of|By)?(?:Load|Body|Time|Age|Hull|Wing|Rotor|Ground|Water|Air|Motor)?(?:N|W|M|Law|PerS|Share|Rate|MPers|MPerS|MPerYear)?$/i;
const operations = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken, ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.PercentToken]);

function faults(path: string, source: string) {
  const inside = path.startsWith('src/makers/built/kit/');
  const found: string[] = [];
  const report = (name: string, message: string) => found.push(path + ' ' + name + ' — ' + message);
  if (!path.endsWith('.ts')) {
    if (!inside) for (const match of source.matchAll(/\b(?:fn|def)\s+(\w+)\s*\(/g))
      if (lawName.test(match[1]!) || physicalName.test(match[1]!)) report(match[1]!, law);
    for (const match of source.matchAll(/\b(?:match|switch)\s*\(?([\w.]+)\)?\s*(?:\{|:)\s*(?:case\s+)?["']([\w -]+)["']/g))
      if (kindSubject.test(match[1]!) || builtName.test(match[2]!)) report(match[1]!, choice);
    return found;
  }
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, false);
  function calculates(node: ts.Node): boolean {
    if (ts.isBinaryExpression(node) && operations.has(node.operatorToken.kind)) return true;
    return ts.forEachChild(node, child => calculates(child) || undefined) ?? false;
  }
  function inspect(node: ts.Node) {
    if (ts.isSwitchStatement(node)) {
      const subject = node.expression.getText(tree);
      const names = node.caseBlock.clauses.flatMap(clause => ts.isCaseClause(clause) && ts.isStringLiteral(clause.expression)
        ? [clause.expression.text] : []);
      const discriminant = /(?:^|\.)(?:error|fault)\.kind$/.test(subject) ||
        inside && subject === 'base.kind' && names.every(name => /^(held|contact|flight|ground|tether|orbit|spin|envelope|hull)$/.test(name));
      if (names.length && (kindSubject.test(subject) && !discriminant || names.some(name => builtName.test(name))))
        report(subject, choice);
    }
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(node.operatorToken.kind)) {
      const literal = ts.isStringLiteral(node.right) ? node.right : ts.isStringLiteral(node.left) ? node.left : undefined;
      const subject = (literal === node.right ? node.left : node.right).getText(tree);
      if (literal && builtName.test(literal.text) && /(?:^|\.)(?:kind|family|design|name|type|builtKind|vehicleKind|buildingKind)$/.test(subject))
        report(subject + ' ' + literal.text, choice);
    }
    if (!inside) {
      const functionLike = ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node);
      if (functionLike || ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) {
        const name = node.name?.getText(tree);
        const body = functionLike ? node.body : node.initializer;
        const callable = functionLike || body && (ts.isArrowFunction(body) || ts.isFunctionExpression(body));
        if (name && body && ((lawName.test(name) || physicalName.test(name)) && (name !== 'lift' || callable) && (name !== 'draft' || !ts.isPropertyAssignment(node) || callable) || /^(?:jetW|liftN|driveW)$/.test(name) ||
          name === 'workW' && /thrust|speed|efficiency|force/i.test(body.getText(tree))) && calculates(body))
          report(name, law);
      }
    }
    ts.forEachChild(node, inspect);
  }
  inspect(tree);
  return found;
}

it('catches planted equations and name dispatch but admits a call to the shared law', () => {
  for (const text of [
    'function wear(age) { return age * 0.2 }', 'const liftN = q * area * coefficient',
    'const draughtM = mass / area / rho', 'function strain(stress) { return stress / modulus }',
    'const drivePowerW = thrust * speed', 'const drive = (force, speed) => force * speed',
    'const jetW = 0.5 * pushN * exhaustMps', 'function wearByAge(years) { return years / 60 }',
    'const buoyantForceN = rho * gravity * displaced', 'const drivePowerForLoadW = forceN * speedMps',
  ]) expect(faults('maker.ts', text)).toEqual([expect.stringContaining(law)]);
  expect(faults('maker.ts', 'const draughtM = draughtOf(hull, pose)')).toEqual([]);
  expect(faults('parts.rs', 'match item.kind { "cart" => wheel() }')).toEqual([expect.stringContaining(choice)]);
  for (const text of ["switch (kind) { case 'unknown craft': break; }", "switch (base.family) { case 'new': break; }", "switch (name) { case 'mill': break; }",
    "if (part.kind === 'cart') draw()"]) expect(faults('maker.ts', text)).toEqual([expect.stringContaining(choice)]);
});

it('keeps the legacy list closed across built makers, their adapters and drawing kinds', () => {
  const roots = ['src/makers/built', 'src/makers/life/alien/machines', 'src/kinds/built', 'src/engine/simulate/ways',
    'src/engine/simulate/space-works'];
  const paths = ['src/makers/shared/light/adapters/ships.ts'];
  for (const root of roots) for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (/\.(?:ts|wgsl|rs|py)$/.test(file) && !file.includes('target/')) paths.push(join(root, file));
  }
  const legacy = [
    'src/kinds/built/space-ship/form.ts name — ' + choice,
    'src/kinds/built/space-station/form.ts name — ' + choice,
    'src/makers/built/made/rust/src/base/world/scenes.rs name — ' + choice,
    'src/makers/built/made/rust/src/craft/views/scenes.rs name — ' + choice,
    'src/makers/built/made/rust/src/green/places.rs name — ' + choice,
    'src/makers/built/made/rust/src/instruments/scenes.rs name — ' + choice,
    'src/makers/built/made/rust/src/little/scenes.rs name — ' + choice,
    'src/makers/built/made/rust/src/little/stuff.rs name — ' + choice,
    'src/makers/built/networks/grow/town/streets.ts kind — ' + choice,
    'src/makers/built/networks/grow/town/streets.ts kind — ' + choice,
    'src/kinds/built/space-ship/work.ts jetW — ' + law,
    'src/makers/built/made/rust/src/craft/ships/ship.rs drive — ' + law,
    'src/makers/built/towns/architecture/buildings/sweep.ts lift — ' + law,
    'src/makers/built/towns/ground/kit.ts lift — ' + law,
    'src/makers/built/networks/grow/town/civic-nets.ts work.kind station — ' + choice,
    'src/makers/built/networks/grow/town/civic-nets.ts work.kind station — ' + choice,
    'src/makers/built/space-works/made-asks.ts kind station — ' + choice,
    'src/makers/built/towns/architecture/build.ts P.kind house — ' + choice,
    'src/makers/built/towns/architecture/build.ts P.kind house — ' + choice,
    'src/makers/built/towns/architecture/buildings/kinds.ts W.name tower — ' + choice,
    'src/makers/built/towns/settlements/plan.ts l.plan — ' + choice,
  ];
  expect(paths.flatMap(path => faults(path, readFileSync(path, 'utf8'))).sort()).toEqual(legacy.sort());
});
