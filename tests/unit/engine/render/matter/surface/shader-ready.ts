export async function finishShaders(host: { readonly waiting?: boolean }, wakeWith: (wake: () => void) => void, render: () => void) {
  do {
    const woke = new Promise<void>(wake => wakeWith(wake));
    render();
    if (!host.waiting) return;
    await woke;
  } while (host.waiting);
}
