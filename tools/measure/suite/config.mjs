import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { BaseSequencer } from 'vitest/node';
import vite from '../../../vite.config.ts';
import { deal } from './parts.mjs';
import seconds from './seconds.json';

// source: deaths/run.mjs, the files of this part that have ended or died in an earlier round
const leftOut = new Set(process.env.SUITE_LEFT_OUT ? JSON.parse(readFileSync(process.env.SUITE_LEFT_OUT, 'utf8')) : []);
// source: deaths/run.mjs, the one file that runs by itself after a process with several died
const only = process.env.SUITE_ONLY;

class ByDuration extends BaseSequencer {
  async shard(specs) {
    const { root, shard } = this.ctx.config;
    const names = specs.map(spec => relative(root, spec.moduleId).split(sep).join('/'));
    const byName = new Map(names.map((name, i) => [name, specs[i]]));
    const part = deal(names, seconds, shard.count)[shard.index - 1];
    return part.files.map(name => byName.get(name)).filter(({ moduleId }) => only ? moduleId === only : !leftOut.has(moduleId));
  }

  async sort(specs) {
    return specs;
  }
}

export default env => {
  const config = vite(env);
  return { ...config, test: { ...config.test, sequence: { sequencer: ByDuration } } };
};
