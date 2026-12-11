// After a game: one tap into the next one. The games still to play today, most popular first,
// right under the Share button, so players go game to game without a trip back home.
import { readToday, type GameId } from './grades';
import { unplayed, thumbOf, POPULAR } from './games';
import { shareDay } from './share';
import { icon } from './icons';
import { haptic } from './haptics';

const SHOW = 3;

export function upNext(result: HTMLElement, game: GameId) {
  const actions = result.querySelector<HTMLElement>('.result-actions') ?? result;
  const done = readToday();
  const left = unplayed(done).filter((g) => g.id !== game);
  const played = POPULAR.filter((g) => done[g.id]).length;

  let box = result.querySelector<HTMLElement>('.up-next');
  if (!box) {
    box = document.createElement('nav');
    box.className = 'up-next';
    box.setAttribute('aria-labelledby', 'up-next-title');
    actions.append(box);
  }
  const head = document.createElement('div');
  head.className = 'up-next-head';
  const h = document.createElement('h3');
  h.id = 'up-next-title';
  h.textContent = left.length ? 'Up next' : 'All done for today';
  head.append(h);
  if (left.length) {
    const count = document.createElement('span');
    count.textContent = `${left.length} left today`;
    head.append(count);
  }
  const parts: HTMLElement[] = [head];

  if (left.length) {
    const list = document.createElement('ol');
    list.className = 'up-next-list';
    list.setAttribute('role', 'list');
    for (const g of left.slice(0, SHOW)) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.className = 'up-next-row';
      a.href = `/games/${g.id}`;
      a.addEventListener('click', () => haptic.tap());
      const thumb = document.createElement('span');
      thumb.className = 'up-next-thumb';
      thumb.append(thumbOf(g));
      const text = document.createElement('span');
      text.className = 'up-next-text';
      const name = document.createElement('strong');
      name.textContent = g.name;
      const pitch = document.createElement('span');
      pitch.textContent = g.pitch;
      text.append(name, pitch);
      const go = document.createElement('span');
      go.className = 'up-next-go';
      go.textContent = 'Play';
      a.append(thumb, text, go);
      li.append(a);
      list.append(li);
    }
    parts.push(list);
  } else {
    const p = document.createElement('p');
    p.className = 'up-next-done';
    p.textContent = `You played all ${POPULAR.length} games. New ones arrive at midnight.`;
    parts.push(p);
  }

  // Two or more games played: one message with the whole day.
  if (played >= 2) {
    const day = document.createElement('button');
    day.type = 'button';
    day.className = 'btn btn-quiet up-next-day';
    day.append(icon('share', 18), `Share today's ${played} scores`);
    day.addEventListener('click', async () => {
      haptic.tap();
      const res = await shareDay();
      const msg = result.querySelector('#result-msg');
      if (msg) msg.textContent = res === 'copied' ? "Today's scores copied. Paste them anywhere." : res === 'failed' ? "Couldn't share from this browser." : '';
    });
    parts.push(day);
  }

  const all = document.createElement('a');
  all.className = 'up-next-all';
  all.href = '/';
  all.textContent = 'All games';
  parts.push(all);
  box.replaceChildren(...parts);
}
