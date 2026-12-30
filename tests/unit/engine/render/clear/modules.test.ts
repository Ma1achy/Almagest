import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clearComposeCode } from '../../../../../src/engine/render/clear/shader-code';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';

it('compiles exactly the imports checked by the WGSL validator, once each', () => {
  const source = resolveWgslImports('src/engine/render/clear/compose.wgsl', file => readFileSync(file, 'utf8'));
  expect(clearComposeCode() === source).toBe(true);
});

it('exposes the same crossings to the frame host and the tile compositor', () => {
  const shader = clearComposeCode();
  expect(shader.match(/fn clr_events\(/g)).toHaveLength(1);
  expect(shader).toContain('let hits = clr_events(');
});

it('keeps painted sky, duplicate solar flux and post-transport gains out of clear shading', () => {
  const source = clearComposeCode();
  expect(source.match(/\b(?:sunG|hBlend|silver|corona|backDimK|waveDim|halo)\b|km\.(?:front|back)\s*\*/g)).toBeNull();
  expect(readFileSync('src/engine/render/clear/air.ts', 'utf8')).not.toContain('clearNoise2');
});
