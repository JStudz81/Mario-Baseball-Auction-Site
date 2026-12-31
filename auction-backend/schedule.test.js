const assert = require('assert');
const {
  generateRegularSeasonSchedule,
  countGamesByManager,
  regularSeasonGames,
  currentWeekFromSchedule,
} = require('./schedule');

const managers = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id }));

function pairKey(game) {
  return [game.home_manager_id, game.away_manager_id].sort().join('-');
}

function pairCounts(weeks) {
  const counts = {};
  for (const week of weeks) {
    for (const game of week.games) {
      const key = pairKey(game);
      counts[key] = (counts[key] || 0) + 1;
    }
  }
  return counts;
}

function assertBalanced(weeks, gameCount) {
  assert.strictEqual(weeks.length, gameCount);
  const gamesPerManager = countGamesByManager(weeks);
  for (const manager of managers) {
    assert.strictEqual(gamesPerManager[manager.id], gameCount, `${manager.id} should play ${gameCount} games`);
  }

  for (const week of weeks) {
    assert.strictEqual(week.games.length, 3);
    const seen = new Set();
    for (const game of week.games) {
      assert.notStrictEqual(game.home_manager_id, game.away_manager_id);
      assert.ok(!seen.has(game.home_manager_id));
      assert.ok(!seen.has(game.away_manager_id));
      seen.add(game.home_manager_id);
      seen.add(game.away_manager_id);
    }
    assert.strictEqual(seen.size, 6);
  }
}

assert.strictEqual(regularSeasonGames('Main'), 13);
assert.strictEqual(regularSeasonGames('Fantasy'), 10);
assert.strictEqual(regularSeasonGames('Noob'), 10);

const tenGame = generateRegularSeasonSchedule(managers, 10, { shuffleTeams: false });
assertBalanced(tenGame, 10);
const tenPairs = Object.values(pairCounts(tenGame));
assert.ok(tenPairs.every((count) => count === 2), '10-game seasons should be a double round-robin');
assert.strictEqual(tenPairs.length, 15);

const thirteenGame = generateRegularSeasonSchedule(managers, 13, { shuffleTeams: false });
assertBalanced(thirteenGame, 13);
const thirteenPairs = Object.values(pairCounts(thirteenGame));
assert.strictEqual(thirteenPairs.length, 15);
assert.ok(thirteenPairs.every((count) => count === 2 || count === 3));
assert.strictEqual(thirteenPairs.filter((count) => count === 3).length, 9);
assert.strictEqual(thirteenPairs.filter((count) => count === 2).length, 6);

assert.throws(() => generateRegularSeasonSchedule(managers.slice(0, 5), 10));

assert.strictEqual(currentWeekFromSchedule([]), null);
assert.strictEqual(
  currentWeekFromSchedule([
    { week: 1, games: [{ home_score: null, away_score: null }] },
    { week: 2, games: [{ home_score: null, away_score: null }] },
  ]),
  1,
  'unscored weeks should keep week 1 current'
);
assert.strictEqual(
  currentWeekFromSchedule([
    { week: 1, games: [{ home_score: 3, away_score: 1 }] },
    { week: 2, games: [{ home_score: null, away_score: null }] },
  ]),
  2
);
assert.strictEqual(
  currentWeekFromSchedule([
    { week: 1, games: [{ home_score: 3, away_score: 1 }] },
    { week: 2, games: [{ home_score: 2, away_score: 4 }] },
  ]),
  2,
  'a fully scored season should stay on the last week'
);

console.log('schedule tests passed');
