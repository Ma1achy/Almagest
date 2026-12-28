import { relative, sep } from 'node:path';
import { BaseSequencer } from 'vitest/node';
import vite from '../../../vite.config.ts';
import { deal } from './parts.mjs';
import seconds from './seconds.json';

class ByDuration extends BaseSequencer {
  async shard(specs) {
    const { root, shard } = this.ctx.config;
    const names = specs.map(spec => relative(root, spec.moduleId).split(sep).join('/'));
    const byName = new Map(names.map((name, i) => [name, specs[i]]));
    const part = deal(names, seconds, shard.count)[shard.index - 1];
    return part.files.map(name => byName.get(name));
  }

  async sort(specs) {
    return specs;
  }
}

export default env => {
  const config = vite(env);
  return { ...config, test: { ...config.test, sequence: { sequencer: ByDuration } } };
};
