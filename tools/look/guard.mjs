import { existsSync } from 'node:fs';

export function permitted(env = process.env) {
  const { GPU_STOP_FILE: stop, GPU_JOB_STOP: job, GALAXY_GPU_LOCK: lock, GPU_LANE: lane } = env;
  if (!lane || !stop || !lock || existsSync(stop) || job && existsSync(job))
    throw Object.assign(Error('Chip stopped. Check GPU_LANE, GPU_STOP_FILE, GPU_JOB_STOP and GALAXY_GPU_LOCK or use --on soft'), { status: 86 });
  return lock;
}
