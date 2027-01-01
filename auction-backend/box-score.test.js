const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { PLAYERS } = require('./data');
const {
  parseGameStats,
  formatInningsPitched,
  aggregatePlayerStats,
  BoxScoreError,
  RIO_CHARACTER_CODES,
} = require('./box-score');

const sample = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'decoded-sample-game.json'), 'utf8')
);

const parsed = parseGameStats(sample, PLAYERS);

assert.strictEqual(parsed.awayScore, 5);
assert.strictEqual(parsed.homeScore, 6);
assert.strictEqual(parsed.stadium, "Peach's Garden");
assert.strictEqual(parsed.inningsPlayed, 8);
assert.strictEqual(parsed.awayPlayerName, 'Kc');
assert.strictEqual(parsed.homePlayerName, 'RileyScott64');
assert.strictEqual(parsed.lines.length, 18);

assert.strictEqual(parsed.away.batting[0].char_id, 'Yoshi');
assert.strictEqual(parsed.away.batting[0].player_id, 'yoshi');
assert.strictEqual(parsed.home.batting[0].char_id, 'Noki(G)');
assert.strictEqual(parsed.home.batting[0].player_name, 'Green Noki');
assert.strictEqual(parsed.home.batting[2].is_captain, true);
assert.strictEqual(parsed.away.totals.hits, 13);
assert.strictEqual(parsed.home.totals.hits, 18);
assert.strictEqual(parsed.away.totals.homeruns, 1);
assert.strictEqual(parsed.away.pitching.length, 1);
assert.strictEqual(parsed.away.pitching[0].char_id, 'Peach');
assert.strictEqual(parsed.away.pitching[0].innings_pitched, '7.2');
assert.strictEqual(parsed.home.pitching.length, 2);
assert.deepStrictEqual(
  parsed.home.pitching.map((line) => line.char_id),
  ['Boo', 'Shy Guy(G)']
);
assert.strictEqual(formatInningsPitched(21), '7.0');

const season = aggregatePlayerStats(parsed.lines);
const yoshi = season.find((row) => row.player_id === 'yoshi');
const peach = season.find((row) => row.player_id === 'peach');
const waluigi = season.find((row) => row.player_id === 'waluigi');
assert.strictEqual(season.length, 18);
assert.strictEqual(yoshi.games, 1);
assert.strictEqual(yoshi.at_bats, 4);
assert.strictEqual(yoshi.hits, 1);
assert.strictEqual(yoshi.batting_average, '.250');
assert.strictEqual(waluigi.homeruns, 1);
assert.strictEqual(peach.pitching_games, 1);
assert.strictEqual(peach.outs_pitched, 23);
assert.strictEqual(peach.innings_pitched, '7.2');
assert.strictEqual(peach.era, '5.87');

const twoGames = aggregatePlayerStats([...parsed.lines, ...parsed.lines]);
assert.strictEqual(twoGames.find((row) => row.player_id === 'yoshi').games, 2);
assert.strictEqual(twoGames.find((row) => row.player_id === 'yoshi').hits, 2);

assert.throws(
  () => parseGameStats({ ...sample, 'Away Score': -1 }, PLAYERS),
  (error) => error instanceof BoxScoreError && /Away score/.test(error.message)
);

const missingStats = { ...sample };
delete missingStats['Character Game Stats'];
assert.throws(
  () => parseGameStats(missingStats, PLAYERS),
  (error) => error instanceof BoxScoreError && /Character Game Stats/.test(error.message)
);

const unknown = JSON.parse(JSON.stringify(sample));
unknown['Character Game Stats']['Team 0 Roster 0'].CharID = 'Nobody';
assert.throws(
  () => parseGameStats(unknown, PLAYERS),
  (error) => error instanceof BoxScoreError && /Unknown character/.test(error.message)
);

const withoutEvents = { ...sample };
delete withoutEvents.Events;
const fallback = parseGameStats(withoutEvents, PLAYERS);
assert.strictEqual(fallback.away.batting[0].char_id, 'Yoshi');
assert.strictEqual(fallback.home.batting[0].char_id, 'Noki(G)');

const nameToRioId = new Map(RIO_CHARACTER_CODES.map((code, rioId) => [code, rioId]));
const numeric = JSON.parse(JSON.stringify(sample));
for (const row of Object.values(numeric['Character Game Stats'])) {
  row.CharID = nameToRioId.get(row.CharID);
}
if (numeric.Events?.[0]?.['Runner Batter']) {
  const batterName = numeric.Events[0]['Runner Batter']['Runner Char Id'];
  numeric.Events[0]['Runner Batter']['Runner Char Id'] = nameToRioId.get(batterName);
}
const numericParsed = parseGameStats(numeric, PLAYERS);
assert.strictEqual(numericParsed.away.batting[0].char_id, 'Yoshi');
assert.strictEqual(numericParsed.home.batting[0].char_id, 'Noki(G)');
assert.strictEqual(numericParsed.lines.find((line) => line.playerId === 'mario').charId, 'Mario');

const marioZero = JSON.parse(JSON.stringify(sample));
marioZero['Character Game Stats']['Team 0 Roster 2'].CharID = 0;
assert.strictEqual(parseGameStats(marioZero, PLAYERS).home.batting[2].player_id, 'mario');

const paratroopaSheet = JSON.parse(JSON.stringify(sample));
paratroopaSheet['Character Game Stats']['Team 0 Roster 0'].CharID = 'Paratroopa(G)';
assert.strictEqual(
  parseGameStats(paratroopaSheet, PLAYERS).home.batting[0].player_id,
  'paratroopa-g'
);

const legacyCatalog = PLAYERS.map((player) => (
  player.id === 'paratroopa-g' ? { ...player, code: 'Paratoopa(G)' } : player
));
assert.strictEqual(
  parseGameStats(paratroopaSheet, legacyCatalog).home.batting[0].player_id,
  'paratroopa-g'
);

console.log('box-score tests passed');
