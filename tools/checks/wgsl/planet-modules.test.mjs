import { expect, it } from 'vitest';
import { resolveWgslModule } from '../../../src/engine/render/gpu/wgsl-modules';
import { cloudSources } from '../../../src/kinds/land/planet/cloud/atmosphere';
import { planetShaderPath } from '../../studies/objects/planet-speed/shader-path.mjs';
import { planetShaders } from '../../studies/objects/planet-speed/shaders.mjs';

it('resolves every planet shader by its pass name and shares the cloud sources with the page', () => {
  const files = planetShaders('.');
  expect(Object.keys(files)).toHaveLength(25);
  const clouds = cloudSources();
  for (const path of Object.keys(files)) {
    const name = path.replace('.wgsl', '').replace('/', '-').replace('cloud-interpolation', 'cloud-blend');
    expect(planetShaderPath(name)).toBe(path);
    const source = resolveWgslModule(path, files);
    expect(source).not.toContain('// #import');
    if (name in clouds && clouds[name]) expect(clouds[name].endsWith(source), name).toBe(true);
  }
});
