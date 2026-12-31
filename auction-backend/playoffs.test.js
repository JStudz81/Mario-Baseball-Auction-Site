const assert = require('assert');
const {
  seedsFromStandings,
  createPlayoffGames,
  applyPlayoffScore,
  championFromGames,
  currentPlayoffRound,
  propagatePlayoffs,
} = require('./playoffs');

const standings = [
  { rank: 1, manager_id: 'a', name: 'Ann', team: 'Aces' },
  { rank: 2, manager_id: 'b', name: 'Bea', team: 'Bats' },
  { rank: 3, manager_id: 'c', name: 'Cal', team: 'Cats' },
  { rank: 4, manager_id: 'd', name: 'Dee', team: 'Ducks' },
  { rank: 5, manager_id: 'e', name: 'Eve', team: 'Elks' },
  { rank: 6, manager_id: 'f', name: 'Fay', team: 'Foxes' },
];

function game(games, slot) {
  return games.find((item) => item.slot === slot);
}

const seeds = seedsFromStandings(standings);
assert.deepStrictEqual(seeds.map((row) => row.manager_id), ['a', 'b', 'c', 'd', 'e']);

let games = createPlayoffGames(seeds);
assert.strictEqual(game(games, 'play_in').home_manager_id, 'd');
assert.strictEqual(game(games, 'play_in').away_manager_id, 'e');
assert.strictEqual(game(games, 'semi_low').home_manager_id, 'b');
assert.strictEqual(game(games, 'semi_low').away_manager_id, 'c');
assert.strictEqual(game(games, 'semi_bye').home_manager_id, 'a');
assert.strictEqual(game(games, 'semi_bye').away_manager_id, null);
assert.strictEqual(game(games, 'final').home_manager_id, null);
assert.strictEqual(currentPlayoffRound(games, true), 'opening');

assert.throws(() => applyPlayoffScore(games, 'semi_bye', 4, 1), /waiting on an earlier result/);
assert.throws(() => applyPlayoffScore(games, 'play_in', 3, 3), /cannot end in a tie/);
assert.throws(() => applyPlayoffScore(games, 'play_in', -1, 2), /non-negative integer/);

games = applyPlayoffScore(games, 'play_in', 5, 2);
assert.strictEqual(game(games, 'semi_bye').away_manager_id, 'd');
assert.strictEqual(game(games, 'semi_bye').away_seed, 4);
assert.strictEqual(currentPlayoffRound(games, true), 'opening');

games = applyPlayoffScore(games, 'semi_low', 1, 6);
assert.strictEqual(game(games, 'final').home_manager_id, null);
assert.strictEqual(currentPlayoffRound(games, true), 'semifinal');

games = applyPlayoffScore(games, 'semi_bye', 7, 3);
assert.strictEqual(game(games, 'final').home_manager_id, 'a');
assert.strictEqual(game(games, 'final').away_manager_id, 'c');
assert.strictEqual(game(games, 'final').home_seed, 1);
assert.strictEqual(game(games, 'final').away_seed, 3);
assert.strictEqual(currentPlayoffRound(games, true), 'final');

games = applyPlayoffScore(games, 'final', 2, 8);
assert.strictEqual(championFromGames(games).manager_id, 'c');
assert.strictEqual(currentPlayoffRound(games, true), 'complete');

games = applyPlayoffScore(games, 'play_in', 5, 2);
assert.strictEqual(game(games, 'semi_bye').home_score, 7);
assert.strictEqual(game(games, 'final').away_score, 8);
assert.strictEqual(championFromGames(games).manager_id, 'c');

games = applyPlayoffScore(games, 'play_in', 1, 4);
assert.strictEqual(game(games, 'semi_bye').away_manager_id, 'e');
assert.strictEqual(game(games, 'semi_bye').home_score, null);
assert.strictEqual(game(games, 'final').home_manager_id, null);
assert.strictEqual(game(games, 'final').home_score, null);
assert.strictEqual(championFromGames(games), null);
assert.strictEqual(currentPlayoffRound(games, true), 'semifinal');

games = applyPlayoffScore(games, 'semi_bye', 4, 2);
assert.strictEqual(game(games, 'final').home_manager_id, 'a');
assert.strictEqual(game(games, 'final').away_manager_id, 'c');

const rebuilt = propagatePlayoffs(games);
assert.strictEqual(game(rebuilt, 'final').home_manager_id, 'a');

assert.throws(() => seedsFromStandings(standings.slice(0, 4)));
assert.strictEqual(currentPlayoffRound([], false), null);

console.log('playoff tests passed');
