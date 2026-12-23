// Run from frontend with node --import tsx tests/rights-inventory.cjs
const assert = require('node:assert/strict')
const { readdirSync } = require('node:fs')
const { join } = require('node:path')
const { FRANCHISES } = require('../src/data/teams')
const { ALL_PLAYERS, PLAYER_BY_ID } = require('../src/data/players')
const { FALLBACK_STADIUMS } = require('../src/data/stadiums')
const { franchiseName } = require('../src/game/kits')

const leagues = [...new Set(FRANCHISES.map(team => team.league))]
const byName = new Map()
const players = FRANCHISES.flatMap(team => team.playerIds.map(id => {
  const name = PLAYER_BY_ID[id]?.name
  assert.ok(name, `Missing player ${id} in ${team.id}`)
  if (!byName.has(name)) byName.set(name, [])
  byName.get(name).push(`${team.short_name} (\`${id}\`)`)
  return id
}))
assert.equal(Object.keys(PLAYER_BY_ID).length, ALL_PLAYERS.length, 'Duplicate bundled player ID')
assert.deepEqual(new Set(players), new Set(Object.keys(PLAYER_BY_ID)), 'Check unassigned players')
const repeated = [...byName].filter(([, entries]) => entries.length > 1)
const files = readdirSync(join(__dirname, '../public/commentary'))
const clips = prefix => files.filter(file => file.startsWith(prefix + '-') && file.endsWith('.mp3')).length
const names = ids => ids.map(id => `${PLAYER_BY_ID[id].name} (\`${id}\`)`).join(', ')

const output = [
  '# QuickCric name and kit inventory for QC-05',
  '',
  '**Owner review pending.** Before promotion, record the decision and supporting references for each use, including any items to replace. This file lists what ships with the frontend. It contains no permission records.',
  '',
  `The bundle includes **${leagues.length} leagues**, **${FRANCHISES.length} teams**, **${players.length} roster entries** (${new Set(players).size} player IDs and ${byName.size} distinct name strings) and **${FALLBACK_STADIUMS.length} grounds**. These are game rosters. Squad assignments and ratings can differ from current competition records.`,
  '',
  '## Where the names appear',
  '',
  '- Check team selection, tournaments, match introductions, shirts, score overlays, captions, replays and saved scorecards. The [kit selector](../../frontend/src/game/kits.ts) can change the away strip when colours clash.',
  `- The [commentary folder](../../frontend/public/commentary) contains ${clips('bat')} batting and ${clips('bowl')} bowling MP3 files with player prefixes. Match the IDs below to \`bat-<id>-0.mp3\` and \`bowl-<id>-0.mp3\` and the [recording sheet](commentary-session.csv). [Device speech](../../frontend/src/game/audio.ts) also uses player names in Hindi and Punjabi.`,
  '- The counts come from local source files and filenames. Review the actual audio, captions, player appearances, artwork, screenshots, trailers and promotional copy separately.',
  '- Check synced players and venues returned by \`/api/players\` and \`/api/stadiums\`, custom teams and any older saves separately. This inventory reads no database, account or live service.',
  '',
  '## Repeated player names',
  '',
  'An identical spelling can have separate game IDs. Check both entries when reviewing or replacing a name.',
  '',
  ...repeated.map(([name, entries]) => `- ${name} — ${entries.join(', ')}`),
  ...(repeated.length ? [] : ['No exact repeats.']),
  '',
  '## Teams and players',
  '',
  'The first eleven players in each roster form its default Quick Match XI. The remaining players are also in the selection pool.',
]

for (const league of leagues) {
  const teams = FRANCHISES.filter(team => team.league === league)
  const count = teams.reduce((total, team) => total + team.playerIds.length, 0)
  output.push('', `### ${league} · ${teams.length} teams · ${count} entries`, '',
    '| Team | Match display name | Abbreviation | Base kit colour | Entries |',
    '|---|---|---|---|---:|')
  for (const team of teams) {
    output.push(`| ${team.name} | ${franchiseName(team)} | ${team.short_name} | \`${team.color}\` | ${team.playerIds.length} |`)
  }
  for (const team of teams) {
    output.push('', `#### ${team.name} (${team.short_name})`, '', `**Default XI** — ${names(team.playerIds.slice(0, 11))}.`)
    if (team.playerIds.length > 11) output.push('', `**Other players** — ${names(team.playerIds.slice(11))}.`)
  }
}

output.push('', '## Bundled grounds', '', '| ID | Ground | City | Country |', '|---|---|---|---|',
  ...FALLBACK_STADIUMS.map(ground => `| \`${ground.id}\` | ${ground.name} | ${ground.city} | ${ground.country} |`),
  '', '## Reproduction', '',
  'The [generator](../../frontend/tests/rights-inventory.cjs) reads the bundled [teams](../../frontend/src/data/teams.ts), [players](../../frontend/src/data/players.ts) and [grounds](../../frontend/src/data/stadiums.ts). Run from the repository root after changing the data. Keep review decisions separately because regeneration replaces this file.',
  '', '```sh', 'cd frontend', 'node --import tsx tests/rights-inventory.cjs > ../docs/quickcric-audit/rights-inventory.md', '```')
console.log(output.join('\n'))
