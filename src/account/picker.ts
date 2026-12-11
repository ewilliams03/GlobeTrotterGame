// The country picker sheet: a search box and every country with its flag. Two modes:
// "many" (countries trotted: tick as many as you like, then Done) and "one" (favourite country:
// tap one and it's chosen).
import { el, flag, fold, uiIcon, iconButton, sheet, headButton, ALL_COUNTRIES, COUNTRY_TOTAL } from './ui';
import { haptic } from '../shared/haptics';

interface ManyOptions {
  mode: 'many';
  title: string;
  selected: string[];
  /** Called with the new list when Done is pressed (only if it changed). Throw to keep the sheet open. */
  onDone: (codes: string[]) => Promise<void> | void;
}
interface OneOptions {
  mode: 'one';
  title: string;
  selected: string | null;
  onPick: (code: string | null) => Promise<void> | void;
}

export function openCountryPicker(o: ManyOptions | OneOptions) {
  const chosen = new Set(o.mode === 'many' ? o.selected : o.selected ? [o.selected] : []);
  const before = [...chosen].sort().join(',');
  const done = headButton(o.mode === 'many' ? 'Done' : 'Clear', o.mode === 'many');
  const cancel = headButton('Cancel');
  const s = sheet({ title: o.title, tall: true, cls: 'picker', left: cancel, right: o.mode === 'many' ? done : undefined });
  if (o.mode === 'one') {
    if (chosen.size) s.head.querySelector('.sheet-side')!.replaceChildren(done);
    else cancel.remove();
  }
  cancel.addEventListener('click', () => void s.close());

  const top = el('div', 'picker-top');
  const search = el('div', 'search');
  const input = el('input', 'search-input');
  Object.assign(input, { type: 'search', placeholder: 'Search countries', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  input.setAttribute('aria-label', 'Search countries');
  input.setAttribute('autocapitalize', 'off');
  const clear = iconButton('close', 'Clear search', 'icon-btn search-clear');
  clear.hidden = true;
  search.append(uiIcon('search'), input, clear);
  const meta = el('p', 'picker-meta');
  meta.setAttribute('aria-live', 'polite');
  top.append(search, meta);

  const list = el('ul', 'lg');
  list.setAttribute('role', 'list');
  const empty = el('p', 'picker-empty', 'No country matches that.');
  empty.hidden = true;
  const rows = ALL_COUNTRIES.map((c) => {
    const li = el('li', 'has-lead');
    const b = el('button', 'lg-row');
    b.type = 'button';
    if (o.mode === 'many') b.setAttribute('aria-pressed', String(chosen.has(c.code)));
    else b.setAttribute('aria-checked', String(chosen.has(c.code)));
    if (o.mode === 'one') b.setAttribute('role', 'radio');
    const lead = el('span', 'lg-lead');
    const img = flag(c.code, 32);
    img.loading = 'lazy';
    lead.append(img);
    const text = el('span', 'lg-text');
    text.append(el('span', 'lg-title', c.name));
    const mark = el('span', 'pick-mark');
    mark.append(uiIcon('check'));
    b.append(lead, text, mark);
    li.append(b);
    b.addEventListener('click', async () => {
      haptic.select();
      if (o.mode === 'many') {
        if (chosen.has(c.code)) chosen.delete(c.code);
        else chosen.add(c.code);
        b.setAttribute('aria-pressed', String(chosen.has(c.code)));
        count();
        return;
      }
      list.querySelectorAll('[aria-checked="true"]').forEach((x) => x.setAttribute('aria-checked', 'false'));
      b.setAttribute('aria-checked', 'true');
      await pickOne(c.code);
    });
    return { li, key: c.key };
  });
  if (o.mode === 'one') list.setAttribute('role', 'radiogroup');
  if (o.mode === 'one') list.setAttribute('aria-label', o.title);
  list.append(...rows.map((r) => r.li));
  s.body.append(top, list, empty);

  const count = () => {
    meta.textContent = o.mode === 'many' ? `${chosen.size} of ${COUNTRY_TOTAL} selected` : 'Tap a country to choose it.';
  };
  count();

  const filter = () => {
    const q = fold(input.value);
    clear.hidden = !input.value;
    let shown = 0;
    for (const r of rows) {
      const hit = !q || r.key.split(' ').some((w) => w.startsWith(q)) || r.key.includes(q);
      r.li.hidden = !hit;
      if (hit) shown++;
    }
    empty.hidden = shown > 0;
    list.hidden = shown === 0;
  };
  input.addEventListener('input', filter);
  clear.addEventListener('click', () => {
    input.value = '';
    filter();
    input.focus();
  });
  input.addEventListener('keydown', (e) => {
    // Enter picks the only match.
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const visible = rows.filter((r) => !r.li.hidden);
    if (visible.length === 1) visible[0].li.querySelector('button')!.click();
  });

  let busy = false;
  const err = el('p', 'field-error');
  err.setAttribute('role', 'alert');
  top.append(err);
  const pickOne = async (code: string | null) => {
    if (o.mode !== 'one' || busy) return;
    busy = true;
    err.textContent = '';
    try {
      await o.onPick(code);
      void s.close();
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : 'Couldn’t save that. Please try again.';
    } finally {
      busy = false;
    }
  };
  done.addEventListener('click', async () => {
    if (o.mode === 'one') return pickOne(null);
    if (busy) return;
    const next = [...chosen].sort();
    if (next.join(',') === before) return void s.close();
    busy = true;
    done.disabled = true;
    err.textContent = '';
    try {
      await o.onDone(next);
      haptic.success();
      void s.close();
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : 'Couldn’t save that. Please try again.';
    } finally {
      busy = false;
      done.disabled = false;
    }
  });
  s.onClose(() => s.dialog.remove());
  s.open();
  // Start at the chosen favourite so it's in view.
  if (o.mode === 'one' && o.selected) requestAnimationFrame(() => list.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'center' }));
  return s;
}
