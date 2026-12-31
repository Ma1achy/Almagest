export function workerPending(name, number) {
  const label = `${name} #${number}`;
  const requests = new Map();
  let loading = true;

  return {
    started() { loading = false; },
    sent(data) {
      const id = data?.id;
      if (id !== undefined) {
        if (data.step === 'drop') requests.delete(id);
        else if (!data.step) {
          const job = data.job ?? data.do ?? data.name ?? 'read';
          requests.set(id, `${data.source ? data.source + ' / ' : ''}${job} (job ${id})`);
        }
      } else if (name === 'address.worker.ts' && !data.landing) {
        requests.set(name, data.camera ? `make picture at ${data.address}` : `open ${data.at ?? 'the starting place'}`);
      } else if (name === 'field.worker.ts' || name === 'strips.worker.ts') {
        requests.set(name, data?.kind ?? (data?.wanted ? 'make sound strips' : 'measure sound'));
      }
    },
    received(data) {
      if (data?.wake || data?.done === false || data?.paused || data?.ready || data?.fetching !== undefined) return;
      requests.delete(data?.id ?? name);
    },
    list() {
      return [...loading ? [`${label}: load script`] : [], ...[...requests.values()].map(job => `${label}: ${job}`)];
    },
  };
}
