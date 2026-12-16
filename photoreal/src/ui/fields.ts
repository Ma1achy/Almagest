import type { Control, Value } from './schema';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

export function createField(c: Control, change: (v: Value, ongoing?: boolean) => void) {
  const row = element('div', 'field');
  row.dataset.control = c.id;
  row.dataset.kind = c.kind;
  const label = element('label', '', c.label);
  label.htmlFor = 'field-' + c.id;
  if (c.unit) label.append(element('span', 'unit', ' ' + c.unit));
  const sync: (() => void)[] = [];
  const read = c.read!;
  if (c.action) {
    const button = element('button', 'action', c.label);
    button.onclick = () => change(true);
    row.append(button);
    if (c.caption) sync.push(() => { button.textContent = c.caption!(); });
  } else {
    row.append(label);
    if (c.help) {
      // The label doubles as a touch and keyboard help target.
      const tip = element('span', 'hint', c.help);
      tip.id = 'hint-' + c.id;
      tip.setAttribute('role', 'tooltip');
      label.tabIndex = 0;
      label.setAttribute('aria-describedby', tip.id);
      const position = () => {
        const top = row.closest('.panel-scroll')!.getBoundingClientRect().top;
        tip.classList.toggle('below', row.getBoundingClientRect().top - top < tip.offsetHeight + 4);
      };
      label.onmouseenter = label.onfocus = position;
      label.onclick = e => {
        e.preventDefault();
        label.focus({preventScroll: true});
        position();
      };
      label.onkeydown = e => { if (e.key === 'Escape') label.blur(); };
      row.append(tip);
    }
    function associate(input: HTMLElement) {
      input.id = label.htmlFor;
      if (c.help) input.setAttribute('aria-describedby', 'hint-' + c.id);
    }
    if (c.range) {
      let [min, max, step] = c.range;
      const slider = element('input');
      slider.type = 'range';
      associate(slider);
      const value = element('input');
      value.type = 'number';
      value.inputMode = 'decimal';
      value.ariaLabel = c.label + ' value' + (c.unit ? ' in ' + c.unit : '');
      Object.assign(value, {min, max, step: 'any'});
      const log = c.logarithmic;
      Object.assign(slider, log ? {min: 0, max: 10000, step: 1} : {min, max, step});
      const clamp = (v: number) => Math.min(max, Math.max(min, v));
      const round = (v: number) => step < 1e-5 || c.openRange?.() ? Number(v.toPrecision(12)) : Number(v.toFixed(5));
      let ongoing = false;
      slider.oninput = () => {
        const n = slider.valueAsNumber;
        const v = log ? min * (max / min) ** (n / 10000) : n;
        change(round(clamp(min + Math.round((v - min) / step) * step)), ongoing);
        ongoing = true;
      };
      slider.onchange = slider.onblur = () => { ongoing = false; };
      value.onchange = () => {
        if (Number.isFinite(value.valueAsNumber)) {
          const n = c.openRange?.() && value.valueAsNumber > 0 ? value.valueAsNumber : clamp(value.valueAsNumber);
          change(step === 1 ? Math.round(n) : n);
        }
        value.value = String(round(Number(read())));
      };
      value.onkeydown = e => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const n = clamp(round(Number(read()) + (e.key === 'ArrowUp' ? step : -step)));
          value.value = String(n);
          change(n);
        }
        if (e.key === 'Escape') value.value = String(round(Number(read())));
        if (e.key === 'Enter' || e.key === 'Escape') value.blur();
      };
      row.append(slider, value);
      sync.push(() => {
        if (c.deviceRange) {
          [min,max,step]=c.deviceRange();
          Object.assign(value,{min,max});
          if (c.openRange?.()) value.removeAttribute('max');
          if (!log) Object.assign(slider,{min,max,step});
        }
        slider.disabled = value.disabled = c.lockedWhen?.() ?? false;
        const v = Number(read());
        slider.value = String(min === max ? 0 : log ? Math.log(clamp(v) / min) / Math.log(max / min) * 10000 : v);
        const fraction = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
        slider.style.setProperty('--fraction', String(fraction));
        slider.ariaValueText = round(v) + (c.unit ?? '');
        if (document.activeElement !== value) value.value = String(round(v));
      });
    } else if (c.options && c.segmented) {
      const group = element('div', 'segments');
      label.removeAttribute('for');
      group.setAttribute('role', 'group');
      group.ariaLabel = c.label;
      for (const [name, v] of Object.entries(c.options)) {
        const button = element('button', '', name);
        button.onclick = () => { if (read() !== v) change(v); };
        group.append(button);
        sync.push(() => { button.ariaPressed = String(read() === v); });
      }
      row.append(group);
    } else if (c.deviceOptions) {
      const select = element('select');
      associate(select);
      select.onchange = () => change(select.value);
      row.append(select);
      sync.push(() => {
        const keys = c.deviceOptions!();
        if (keys.length !== select.length || keys.some((key,i) => select.options[i]?.value !== key)) {
          select.replaceChildren(...keys.map(key => new Option(key[0]!.toUpperCase() + key.slice(1), key)));
        }
        select.value = String(read());
      });
    } else if (c.options) {
      const select = element('select');
      associate(select);
      if (c.wide) row.classList.add('wide');
      const groups = new Map<string, HTMLOptGroupElement>();
      const choices = new Map<string, Value>();
      for (const [name, v] of Object.entries(c.options)) {
        choices.set(String(v), v);
        const family = c.groups?.[String(v)];
        if (family && !groups.has(family)) {
          const group = element('optgroup');
          group.label = family;
          groups.set(family, group);
          select.append(group);
        }
        const parent = family ? groups.get(family)! : select;
        parent.append(new Option(name, String(v)));
      }
      select.onchange = () => change(choices.get(select.value)!);
      row.append(select);
      sync.push(() => {
        if (c.optionLabel) for (const option of select.options) {
          const label = c.optionLabel(choices.get(option.value)!);
          if (label && option.text !== label) option.text = label;
        }
        const v = String(read());
        if (select.value !== v) select.value = v;
        select.title = select.selectedOptions[0]?.text ?? '';
      });
    } else {
      const input = element('input');
      input.type = 'checkbox';
      associate(input);
      input.onchange = () => change(input.checked);
      row.append(input);
      sync.push(() => { input.checked = !!read(); });
    }
    if (c.caption) {
      const note = element('small');
      row.append(note);
      sync.push(() => { note.textContent = c.caption!(); });
    }
  }
  return {row, sync: () => sync.forEach(fn => fn())};
}

export function observeButton(label:string, action:()=>void, selected=false) {
  const b=element('button','',label);
  b.type='button';
  b.onclick=action;
  if (selected) b.className='active';
  return b;
}
