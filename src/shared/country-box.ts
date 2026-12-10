// A text box for typing a country, with suggestions from all 194 countries (so the list never
// hints at an answer). Used by the timed games, where speed matters: a name typed in full can be
// accepted straight away, without pressing Enter.
import { WORLD, normalise } from '../data/world';
import { didYouMean } from './spelling';

// "&" reads as "and" (Trinidad & Tobago); the compact form ignores spaces and dots (U.S.A., U.K.).
const norm = (s: string) => normalise(s.replace(/&/g, ' and '));
const compact = (s: string) => s.replace(/ /g, '');
const ENTRIES = Object.entries(WORLD).map(([code, w]) => {
  const keys = [w.name, ...(w.aka ?? [])].map(norm);
  return { code, name: w.name, keys, compact: keys.map(compact) };
});
type Entry = (typeof ENTRIES)[number];
const isExact = (e: Entry, q: string) => e.keys.includes(q) || e.compact.includes(compact(q));

export const countryName = (code: string) => WORLD[code]?.name ?? code.toUpperCase();

function findMatches(q: string, limit = 5) {
  return ENTRIES.map((e) => ({ e, rank: isExact(e, q) ? -1 : Math.min(...e.keys.map((k) => (k.startsWith(q) ? 0 : k.split(' ').some((w) => w.startsWith(q)) ? 1 : k.includes(q) ? 2 : 9))) }))
    .filter((x) => x.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((x) => x.e);
}

/** The country typed in full, if it can't be the start of a longer name ("Niger" waits for "Nigeria"). */
function finishedName(q: string): string | null {
  if (!q) return null;
  const exact = ENTRIES.find((e) => isExact(e, q));
  if (!exact) return null;
  const longer = ENTRIES.some((e) => e !== exact && e.keys.some((k) => k !== q && k.startsWith(q)));
  return longer ? null : exact.code;
}

export interface CountryBoxOptions {
  input: HTMLInputElement;
  list: HTMLUListElement;
  /** Enter, or a tapped suggestion. code is null when the text doesn't settle on one country. */
  onSubmit: (code: string | null, typed: string) => void;
  /** Called as soon as a name is typed in full. Return true to accept it (the box then clears). */
  onTyped?: (code: string) => boolean;
  /** Enter on a misspelling: the box now offers these, and Enter again takes a single one. */
  onSuggest: (codes: string[]) => void;
}

export function countryBox({ input, list, onSubmit, onTyped, onSuggest }: CountryBoxOptions) {
  let matches: Entry[] = [];
  let active = -1;
  let navigated = false;
  let correcting = false; // the list is offering spelling fixes

  function close() {
    matches = [];
    active = -1;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function draw() {
    if (!matches.length) return close();
    list.replaceChildren(
      ...matches.map((m, idx) => {
        const li = document.createElement('li');
        li.id = `opt-${m.code}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(idx === active));
        li.dataset.code = m.code;
        li.textContent = correcting ? `Did you mean ${m.name}?` : m.name;
        return li;
      }),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `opt-${matches[active].code}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function clear() {
    input.value = '';
    close();
  }

  function resolve(): string | null {
    const q = norm(input.value);
    // An exact name or alias always wins ("UK" is the United Kingdom, not Ukraine).
    const exact = q ? ENTRIES.find((e) => isExact(e, q)) : undefined;
    if (exact) return exact.code;
    if (navigated && active >= 0 && matches[active]) return matches[active].code;
    const found = matches.length ? matches : q ? findMatches(q) : [];
    return found.length === 1 ? found[0].code : null;
  }

  function submit() {
    const typed = input.value.trim();
    const code = resolve();
    if (!code && typed && !findMatches(norm(typed)).length) {
      const codes = didYouMean(typed);
      if (codes.length) {
        matches = codes.map((c) => ENTRIES.find((e) => e.code === c)!);
        active = matches.length === 1 ? 0 : -1;
        navigated = false;
        correcting = true;
        draw();
        onSuggest(codes);
        return;
      }
    }
    // A taken correction replaces the misspelling, and the offer goes away.
    if (code && correcting) {
      correcting = false;
      input.value = countryName(code);
      close();
    }
    onSubmit(code, typed);
  }

  input.addEventListener('input', () => {
    correcting = false;
    const q = norm(input.value);
    if (!q) return close();
    const done = onTyped ? finishedName(q) : null;
    if (done && onTyped!(done)) {
      clear();
      return;
    }
    matches = findMatches(q);
    active = matches.length === 1 ? 0 : -1;
    navigated = false;
    draw();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!matches.length) return;
      e.preventDefault();
      active = active < 0 ? (e.key === 'ArrowDown' ? 0 : matches.length - 1) : (active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      navigated = true;
      draw();
    } else if (e.key === 'Enter') {
      // Enter that confirms an accent or IME composition is not an answer.
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      // A held key must not confirm a "Did you mean" before it has been read.
      if (e.repeat) return;
      submit();
    } else if (e.key === 'Escape') {
      close();
    }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  // Keep focus in the box when pressing a suggestion, but only commit on a real click or tap
  // (so starting to scroll the list on a phone never submits).
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('li[data-code]');
    const m = li && matches.find((x) => x.code === li.dataset.code);
    if (!m) return;
    input.value = m.name;
    submit();
  });

  return { clear, close, submit };
}
