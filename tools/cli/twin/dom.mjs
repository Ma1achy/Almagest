export function fakePage(context, width, height) {
  const all = [];
  const painting = { putImageData() {}, drawImage() {} };
  class HTMLInputElement {}
  let active;
  function element(tag) {
    const listeners = {}, attributes = {};
    const node = Object.assign(tag === 'input' ? new HTMLInputElement() : {}, {
      tagName: tag.toUpperCase(), children: [], dataset: {}, style: {}, textContent: '', value: '', hidden: false, disabled: false, width: 0, height: 0,
      clientWidth: width, clientHeight: height, options: [], parent: null,
      append(...nodes) { for (const child of nodes) if (typeof child === 'object') node.insertBefore(child, null); },
      prepend(...nodes) { for (const child of nodes) if (typeof child === 'object') node.insertBefore(child, node.firstElementChild); },
      insertBefore(child, next) {
        child.remove?.();
        child.parent = node;
        node.children.splice(next ? node.children.indexOf(next) : node.children.length, 0, child);
      },
      before(child) { node.parent?.insertBefore(child, node); },
      add(option) { node.options.push(option); if (node.options.length === 1) node.value = option.value; },
      replaceChildren(...children) {
        if (tag === 'select') { node.options = []; for (const option of children) node.add(option); return; }
        for (const child of [...node.children]) child.remove();
        node.append(...children);
      },
      remove() {
        const list = node.parent?.children;
        if (list) list.splice(list.indexOf(node), 1);
        node.parent = null;
        if (active === node) active = undefined;
      },
      setAttribute(k, v) { if (k === 'aria-label') node.ariaLabel = String(v); else attributes[k] = String(v); },
      getAttribute: k => (k === 'aria-label' ? node.ariaLabel : attributes[k]) ?? null,
      addEventListener(type, f) { (listeners[type] ??= []).push(f); }, removeEventListener() {},
      dispatchEvent(event) {
        Object.defineProperty(event, 'target', { value: node, configurable: true });
        node['on' + event.type]?.(event);
        for (const f of listeners[event.type] ?? []) f(event);
        return true;
      },
      click() { if (!node.disabled) node.dispatchEvent({ type: 'click', detail: 0 }); },
      focus() { active = node; }, select() {},
      setPointerCapture(id) { node.captured = id; }, hasPointerCapture: id => node.captured === id, releasePointerCapture() { node.captured = undefined; },
      getContext: kind => kind === 'webgpu' ? context : kind === '2d' ? painting : null,
      getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, width, height }),
    });
    Object.defineProperties(node, {
      parentNode: { get: () => node.parent },
      firstElementChild: { get: () => node.children[0] ?? null },
      nextElementSibling: { get: () => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null },
    });
    all.push(node);
    return node;
  }
  const body = element('body'), canvas = element('canvas'), output = element('output'), nav = element('nav');
  const root = element('div');
  root.id = 'viewport-root';
  root.style.visibility = 'hidden';
  body.append(canvas, root, nav, output);
  const attached = node => node === body || !!node.parent && attached(node.parent);
  const document = Object.assign(new EventTarget(), {
    body, hidden: false, createElement: element, createElementNS: (_, tag) => element(tag),
    getElementById: id => all.find(n => n.id === id && attached(n)) ?? null,
    querySelector: selector => document.querySelectorAll(selector)[0] ?? null,
    querySelectorAll(selector) {
      const tests = selector.split(',').map(word => word.trim().toUpperCase().split(/\s*>\s*/));
      return all.filter(n => attached(n) && tests.some(([first, child]) => child ? n.tagName === child && n.parent?.tagName === first : n.tagName === first));
    },
  });
  Object.defineProperty(document, 'activeElement', { get: () => active ?? body });
  return { document, canvas, output, nav, element, HTMLInputElement };
}
