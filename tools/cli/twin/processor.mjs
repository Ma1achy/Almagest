// Processor time of this process: a busy machine makes a piece of work last longer, and does not make it dearer.
export function usedMs() {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
}
