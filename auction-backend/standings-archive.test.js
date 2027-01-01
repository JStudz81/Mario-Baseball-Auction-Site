const assert = require('assert');
const fs = require('fs');
const { parseStandingsArchiveWorkbook, looksLikeStandingsPayload } = require('./standings-archive');
const { SeasonArchiveError } = require('./season-archive');
const { parseSeasonArchiveWorkbook } = require('./season-archive');

assert.throws(
  () => parseStandingsArchiveWorkbook(Buffer.from('not a workbook')),
  (error) => error instanceof SeasonArchiveError || error instanceof Error
);

const statsFile = 'C:/Users/jacks/Documents/Fantasy MSB Season 4.xlsx';
if (fs.existsSync(statsFile)) {
  assert.strictEqual(looksLikeStandingsPayload(fs.readFileSync(statsFile)), false);
  const stats = parseSeasonArchiveWorkbook(fs.readFileSync(statsFile));
  assert.strictEqual(stats.player_count, 54);
}

const realFile = 'C:/Users/jacks/Documents/Standings Season 4.xlsx';
if (fs.existsSync(realFile)) {
  const buffer = fs.readFileSync(realFile);
  assert.strictEqual(looksLikeStandingsPayload(buffer), true);
  const parsed = parseStandingsArchiveWorkbook(buffer);
  assert.strictEqual(parsed.format, 'msb-standings-workbook');
  assert.strictEqual(parsed.divisions.length, 3);
  assert.strictEqual(parsed.regular_game_count, 99);
  assert.strictEqual(parsed.playoff_game_count, 3);

  const main = parsed.divisions.find((division) => division.id === 'special');
  const star = parsed.divisions.find((division) => division.id === 'star');
  const lightning = parsed.divisions.find((division) => division.id === 'lightning');
  assert.strictEqual(main.teams.length, 6);
  assert.strictEqual(main.league_id, 'Main');
  assert.strictEqual(star.league_id, 'Fantasy');
  assert.strictEqual(lightning.league_id, 'Noob');
  assert.strictEqual(star.standings[0].name, 'Klim');
  assert.strictEqual(star.standings[0].wins, 8);
  assert.strictEqual(star.champion_name, 'Dawsun');
  assert.strictEqual(lightning.standings[0].name, 'Johnny');
  assert.strictEqual(lightning.standings[0].wins, 7);
  assert.strictEqual(lightning.standings[1].name, 'BJ');
  assert.strictEqual(lightning.standings[2].name, 'Adam');
  assert.strictEqual(lightning.champion_name, 'Johnny');
  const crossover = parsed.games.filter((game) => game.division_id === 'crossover');
  assert.strictEqual(crossover.length, 6);
  assert.ok(crossover.every((game) => game.home_league_id !== game.away_league_id));
  assert.ok(star.teams.every((team) => ['Klim', 'Dawsun', 'Jason', 'Trevor', 'Brandon', 'Ty'].includes(team.name)));
  assert.ok(lightning.teams.every((team) => ['Johnny', 'BJ', 'Adam', 'Sean', 'Cobie', 'Eddie'].includes(team.name)));
  assert.ok(main.teams.some((team) => team.name === 'Bob' && team.team === 'Blue Shell Bombers'));
  const playIn = parsed.games.find((game) => game.kind === 'playoff' && game.slot === 'play_in');
  assert.strictEqual(playIn.home_name, 'Studz');
  assert.strictEqual(playIn.away_name, 'Day');
  assert.strictEqual(playIn.home_score, 17);
  assert.strictEqual(playIn.away_score, 26);
}

console.log('standings-archive tests passed');
