import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('names the module in the VM before stack traces contain the bundled script', () => {
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { bundle, maps } from './tools/cli/twin/bundle.mjs';
    const name = 'fixture for a stack';
    const offered = await bundle('export function planted() { throw Error("Planted fault"); }', {}, '', name);
    try { offered.planted(); }
    catch (error) {
      const line = error.stack.split('\\n')[1];
      const url = line.slice(line.indexOf('(') + 1, line.lastIndexOf(':', line.lastIndexOf(':') - 1));
      console.log(JSON.stringify({ message: error.message, line, mapped: maps.get(url)?.name }));
    }
  `], { encoding: 'utf8' });
  const { message, line, mapped } = JSON.parse(result);
  expect(message).toBe('Planted fault');
  expect(line).not.toContain('data:text/javascript;base64,');
  expect(line).toContain('almagest-twin:');
  expect(mapped).toBe('fixture for a stack');
});
