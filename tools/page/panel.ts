export function panel(bottom = false) {
  const box = document.createElement('pre');
  box.style.cssText = `position:fixed;${bottom ? 'bottom' : 'top'}:10px;left:12px;z-index:10000;margin:0;padding:10px 14px;max-width:92vw;max-height:42vh;overflow:auto;background:#111721e8;color:#eef4ff;font:12px/1.5 monospace`;
  box.setAttribute('role', 'status');
  return (text: string) => {
    if (!text) return box.remove();
    if (!box.isConnected) document.body.append(box);
    if (box.textContent !== text) box.textContent = text;
  };
}
