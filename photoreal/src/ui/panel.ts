import type { RendererSession } from '../session/renderer-session';
import { installObserve } from './observe';
import { createField, element } from './fields';
import type { Control } from './schema';
import type { ViewerHistory } from './history';

function installSheet() {
  const panel = document.querySelector<HTMLElement>('#imgui-hud')!;
  const handle = document.querySelector<HTMLButtonElement>('#sheet-handle')!;
  const expand = (open: boolean) => {
    panel.classList.toggle('expanded', open);
    handle.ariaExpanded = String(open);
    handle.ariaLabel = open ? 'Collapse settings' : 'Expand settings';
  };
  let start = 0;
  handle.onpointerdown = e => {
    start = e.clientY;
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointerup = e => {
    if (Math.abs(e.clientY - start) > 12) expand(e.clientY < start);
    else expand(!panel.classList.contains('expanded'));
  };
  handle.onclick = e => { if (!e.detail) expand(!panel.classList.contains('expanded')); };
  return expand;
}

export function installPanel(session:RendererSession, controls: Control[], history: ViewerHistory, changed: () => void) {
  const dock = document.querySelector<HTMLElement>('#gui-dock')!;
  const scroll = document.querySelector<HTMLElement>('.panel-scroll')!;
  const search = document.querySelector<HTMLInputElement>('#viewer-search')!;
  const status = document.querySelector<HTMLElement>('#search-status')!;
  const performance = document.querySelector<HTMLElement>('#performance-panel')!;
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-panel]');
  const expand = installSheet();
  const observe=installObserve(session,controls,history,changed,refresh);
  dock.prepend(observe.body);
  let current = 'galaxy';
  const sections = new Map<string, ReturnType<typeof makeSection>>();
  function makeSection(name: string, tab: string) {
    const root = element('section');
    root.dataset.section = name;
    root.dataset.tab = tab;
    const heading = element('h2', '', name);
    const basic = element('div', 'rows');
    const advanced = element('details');
    advanced.append(element('summary', '', 'Advanced'));
    root.append(heading, basic, advanced);
    dock.append(root);
    return {root, basic, advanced, tab};
  }

  const fields = controls.map(c => {
    if (!sections.has(c.section)) sections.set(c.section, makeSection(c.section, c.tab));
    const section = sections.get(c.section)!;
    const {row, sync} = createField(c, (v, ongoing) => {
      const apply = () => {
        if (c.action) c.action();
        else c.write!(v);
      };
      if (ongoing || c.transient) apply();
      else history.edit(apply);
      changed();
    });
    const parent = c.tier === 'advanced' ? section.advanced : section.basic;
    if (c.group && parent.lastElementChild?.getAttribute('data-group') !== c.group) {
      parent.append(element('h3', '', c.group));
    }
    if (c.group) row.dataset.group = c.group;
    parent.append(row);
    const keywords = [c.label, c.section, c.id, c.group, c.help, c.unit].join(' ').toLowerCase();
    return {c, row, sync, keywords, section};
  });

  sections.get('Rendering')!.root.after(performance);

  // The same clock drives the encounter and quasar time delay. Move its
  // single set of controls to the lens when that is the active timeline.
  const clock = fields.filter(f => ['mTime', 'play', 'resetTime'].includes(f.c.id));
  const time = element('div', 'clock');
  time.id = 'timeline-bar';
  time.append(...clock.map(f => f.row));
  const isMerger = controls.find(c => c.id === 'mergerActive')!.read!;
  const isQuasar = () => controls.find(c => c.id === 'lensMode')!.read!() === 'quasar_cross'
    && controls.find(c => c.id === 'enableLensing')!.read!()
    && controls.find(c => c.id === 'enableLensedSource')!.read!();

  function refresh() {
    const query = search.value.trim().toLowerCase();
    const stage=observe.refresh(current==='observation' && !query);
    const clockSection = sections.get(isQuasar() && !isMerger() ? 'Lensing' : 'Merger')!;
    if (time.parentElement !== clockSection.basic) clockSection.basic.append(time);
    const prerequisites = new Set<string>();
    if (query) {
      for (const {c, keywords} of fields) {
        if (keywords.includes(query) && c.requires && c.visibleWhen && !c.visibleWhen()) {
          prerequisites.add(c.requires);
        }
      }
    }
    let count = 0;
    for (const field of fields) {
      const {c, row, sync, keywords} = field;
      const section = clock.includes(field) ? clockSection : field.section;
      const inPanel = section.tab===current && (current!=='observation' || c.section===stage);
      const visible = (query ? keywords.includes(query) || prerequisites.has(c.id) : inPanel) && (c.visibleWhen?.() ?? true);
      row.hidden = !visible;
      if (visible) { count++; sync(); }
    }
    time.hidden = clock[0]!.row.hidden;
    for (const {root, advanced} of sections.values()) {
      root.hidden = !root.querySelector('.field:not([hidden])');
      advanced.hidden = !advanced.querySelector('.field:not([hidden])');
      if (query && !advanced.hidden) {
        if (!advanced.open) advanced.dataset.auto = 'true';
        advanced.open = true;
      } else if (advanced.dataset.auto) {
        advanced.open = false;
        delete advanced.dataset.auto;
      }
      for (const group of root.querySelectorAll('h3')) {
        group.hidden = !root.querySelector(`[data-group="${group.textContent}"]:not([hidden])`);
      }
    }
    performance.hidden = current !== 'analysis' || !!query;
    status.hidden = !query;
    status.textContent = count ? count + (count === 1 ? ' setting' : ' settings') : 'No settings match your search.';
    for (const tab of tabs) tab.ariaPressed = String(!query && current === tab.dataset.panel);
  }
  for (const tab of tabs) tab.onclick = () => {
    current = tab.dataset.panel!;
    search.value = '';
    expand(true);
    refresh();
    scroll.scrollTop = 0;
  };
  search.oninput = () => { refresh(); scroll.scrollTop = 0; };
  search.onkeydown = e => {
    if (e.key === 'Escape') {
      search.value = '';
      refresh();
      search.blur();
    }
  };
  const meters = fields.filter(f => f.c.id === 'filmSeconds');
  let nextMeter = 0;
  return {
    refresh,
    updateTime: clock[0]!.sync,
    updateCamera: () => {
      if (current === 'observation' && window.performance.now() > nextMeter) {
        nextMeter = window.performance.now()+400;
        observe.updateMeter();
        for (const f of meters) if (!f.row.hidden && !f.row.contains(document.activeElement)) f.sync();
      }
      if (current === 'navigation' || current === 'observation' || search.value) {
        for (const f of fields) if (f.c.scope === 'camera' && !f.row.hidden) f.sync();
      }
    },
  };
}
