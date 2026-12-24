// On-screen status for phones, where there is no console to read: a fatal-error
// banner and a build stamp so a report can name the exact commit it saw.

function banner(): HTMLDivElement {
  let el = document.getElementById('status-banner') as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = 'status-banner';
    el.setAttribute('role', 'alert');
    document.body.appendChild(el);
  }
  return el;
}

export function showStatus(message: string, kind: 'error' | 'notice' = 'error'): void {
  const el = banner();
  const lines = [...el.querySelectorAll('.status-line:not(#graphics-status)')];
  if (lines.some(line => line.textContent === message)) return;
  if (lines.length >= 5) lines[0]?.remove();
  const line = document.createElement('div');
  line.className = `status-line status-${kind}`;
  line.textContent = message;
  el.appendChild(line);
}

export function installErrorReporting(): void {
  window.addEventListener('error', (e) => {
    showStatus(`Error: ${e.message}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason instanceof Error ? e.reason.message : String(e.reason);
    showStatus(`Error: ${reason}`);
  });
}

export function installBuildStamp(): void {
  const src = __ROSSE_BUILD_SOURCE__;
  const el = document.createElement('div');
  el.id = 'build-stamp';
  el.textContent =
    src.mode === 'build'
      ? `build ${src.commit ? src.commit.slice(0, 7) : 'unknown'}${src.dirty ? '+dirty' : ''}`
      : 'dev';
  document.body.appendChild(el);
}

export function graphicsStatus(message: string, retry?: () => void, label = 'Retry'): void {
  const existing = document.getElementById('graphics-status');
  if (!message) { existing?.remove(); return; }
  const line = existing ?? document.createElement('div');
  line.id = 'graphics-status';
  line.className = 'status-line';
  line.textContent = message;
  if (retry) {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.pointerEvents = 'auto';
    button.onclick = retry;
    line.append(' ', button);
  }
  banner().prepend(line);
}
