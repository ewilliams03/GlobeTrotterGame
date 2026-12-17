// The nine games as search engines and AI assistants should read them. Used by gen-seo.mjs for
// structured data (JSON-LD), per-game preview images and llms.txt. Each game's longer description
// is read from its own page's meta description at build time, so the copy lives in one place.
// Pictures: public/screenshots/<id>.png (1280x800 gameplay) and public/og/<id>.png (1200x630 link preview).
// To refresh them, take new 1280x800 screenshots of each game and save them under the same names.
export const GAMES = [
  { id: 'globe-links', name: 'Globe Links', kind: 'country grouping puzzle', genre: ['Puzzle', 'Geography quiz'] },
  { id: 'fact-or-fib', name: 'Fact or Fib', kind: 'country trivia game', genre: ['Trivia', 'Geography quiz'] },
  { id: 'rank-the-world', name: 'Rank the World', kind: 'country ranking game', genre: ['Puzzle', 'Geography quiz'] },
  { id: 'mystery-passport', name: 'Mystery Passport', kind: 'guess the country from clues', genre: ['Guessing game', 'Geography quiz'] },
  { id: 'outline-sketch', name: 'Outline Drop', kind: 'country outline and map game', genre: ['Map game', 'Geography quiz'] },
  { id: 'flag-forge', name: 'Flag Forge', kind: 'rebuild flags from memory', genre: ['Flag quiz', 'Puzzle'] },
  { id: 'flag-dash', name: 'Flag Dash', kind: 'timed flag quiz: name as many flags as you can in 45 seconds', genre: ['Flag quiz', 'Timed quiz'] },
  { id: 'country-craft', name: 'Country Craft', kind: 'build your dream country from world rankings', genre: ['Strategy', 'Geography quiz'] },
  { id: 'countrygories', name: 'Countrygories', kind: 'name countries that fit a topic in 30 seconds', genre: ['Trivia', 'Timed quiz'] },
];
