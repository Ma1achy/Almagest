// As much of a page as bare.html and its controls use. What a hand does to it goes to the same handlers as in a browser.
export function fakePage(context, width, height) {
  const all = [];
  function element(tag) {
    const listeners = {}, attributes = {};
    const node = {
      tagName: tag.toUpperCase(), children: [], style: {}, textContent: '', value: '', hidden: false, disabled: false, width: 0, height: 0,
      clientWidth: width, clientHeight: height, options: [], parent: null,
      append(...nodes) { for (const n of nodes) if (typeof n === 'object') { n.parent = node; node.children.push(n); } },
      add(option) { node.options.push(option); if (node.options.length === 1) node.value = option.value; },
      replaceChildren(...options) { node.options = []; for (const o of options) node.add(o); },
      remove() { const list = node.parent?.children; if (list) list.splice(list.indexOf(node), 1); },
      setAttribute(k, v) { attributes[k] = String(v); }, getAttribute: k => attributes[k] ?? null,
      addEventListener(type, f) { (listeners[type] ??= []).push(f); }, removeEventListener() {},
      dispatchEvent(event) {
        Object.defineProperty(event, 'target', { value: node, configurable: true });
        node['on' + event.type]?.(event);
        for (const f of listeners[event.type] ?? []) f(event);
        return true;
      },
      click() { if (!node.disabled) node.dispatchEvent({ type: 'click' }); },
      setPointerCapture(id) { node.captured = id; }, hasPointerCapture: id => node.captured === id, releasePointerCapture() { node.captured = undefined; },
      getContext: kind => kind === 'webgpu' ? context : null,
      getBoundingClientRect: () => ({ x: 0, y: 0, left: 0, top: 0, width, height }),
    };
    all.push(node);
    return node;
  }
  const body = element('body'), canvas = element('canvas'), output = element('output'), nav = element('nav');
  body.append(canvas, nav, output);
  const attached = node => node === body || !!node.parent && attached(node.parent);
  const document = {
    body, hidden: false, createElement: element, addEventListener() {},
    querySelector: s => ({ canvas, output, nav, body })[s] ?? null,
    querySelectorAll: s => { const tags = s.split(',').map(t => t.trim().toUpperCase()); return all.filter(n => tags.includes(n.tagName) && attached(n)); },
  };
  return { document, canvas, output, nav };
}
