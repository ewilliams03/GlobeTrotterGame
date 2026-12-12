// The agent team, drawn on the Control page as a transit map: the owner is the hub and each
// department is a line, its head first. `planned` agents are on the map but not built yet.
// The Control page reads this through /api/agents?a=team, so this file is the one roster.
export const LINES = [
  { id: 'growth', name: 'Growth', route: 1 },
  { id: 'quality', name: 'Quality', route: 2 },
  { id: 'content', name: 'Content', route: 3 },
  { id: 'ops', name: 'Operations', route: 4 },
];

export const TEAM = [
  { id: 'duet', name: 'Claude Duet', title: 'Head of growth', line: 'growth', head: true, where: 'Claude Duet app', role: 'Outreach: daily Reddit kit, hook calendar, pitches to teachers, newsletters and creators, watching mentions, morning brief. Drafts only; the owner sends.', schedule: 'All day, morning brief' },
  { id: 'growth-lead', name: 'Growth engineer', title: 'Site experiments', line: 'growth', where: 'Claude Code', role: 'Builds the backlog build requests as small measured site experiments, through review and tests. Writes the Tuesday growth report.', schedule: 'Tuesday 9am' },
  { id: 'social-video', name: 'Video producer', title: 'Trivia videos', line: 'growth', where: 'Claude Code', role: 'Makes one short vertical trivia video (a question, a countdown, the answer) with /brag for Reels, TikTok and Shorts, at 4am so it never uses the owner\'s coding time. Emails it ready to post; the owner posts.', schedule: 'Mon, Wed, Fri 4am' },
  { id: 'seo', name: 'Search', title: 'Evergreen pages', line: 'growth', planned: true, where: 'Claude Code', role: 'Planned: practice pages people search for and a playable archive of past days.', schedule: 'Planned' },
  { id: 'qa-reviewer', name: 'QA reviewer', title: 'Head of quality', line: 'quality', head: true, where: 'Claude Code', role: 'Reviews every code change before it ships and runs the Monday health check of the live site, with the quality team\'s findings.', schedule: 'Every push, Monday 9am' },
  { id: 'nightly-check', name: 'Nightly check', title: 'Live smoke test', line: 'quality', where: 'Claude Code', role: 'Every night checks the live site: every game loads today\'s puzzle on laptop and iPhone, no errors, puzzles in stock.', schedule: 'Daily 6am' },
  { id: 'overnight-fix', name: 'Overnight fixer', title: 'Small fixes', line: 'quality', where: 'Claude Code', role: 'Each night fixes up to two small items from content/quality/minor-fixes.md, through the reviewer and the test gate, and ships them. Leaves anything bigger for the owner.', schedule: 'Daily 5:30am' },
  { id: 'fact-checker', name: 'Fact checker', title: 'Puzzle facts', line: 'quality', where: 'Claude Code', role: 'Independently checks the next week of puzzles against reliable sources and reports mistakes to the question master.', schedule: 'Saturday 10am' },
  { id: 'question-master', name: 'Question master', title: 'Head of content', line: 'content', head: true, where: 'Claude Code', role: 'Owns every daily puzzle and keeps 60 days of stock. Fixes what the fact checker finds.', schedule: 'Sunday 7pm' },
  { id: 'ops', name: 'Operations', title: 'Costs, privacy, security', line: 'ops', head: true, planned: true, where: 'Claude Code', role: 'Planned: monthly check of hosting and email limits and costs, privacy and children\'s-privacy rules, and security.', schedule: 'Planned' },
];

export const AGENT_IDS = new Set(TEAM.map((a) => a.id));
