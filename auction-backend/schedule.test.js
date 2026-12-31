const assert = require('assert');
const {
  generateRegularSeasonSchedule,
  countGamesByManager,
  regularSeasonGames,
  currentWeekFromSchedule,
  standingsFromSchedule,
  regularSeasonComplete,
  scheduleHasScores,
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
assert.strictEqual(regularSeasonComplete([]), false);
assert.strictEqual(
  regularSeasonComplete([
    { week: 1, games: [{ home_score: 3, away_score: 1 }] },
    { week: 2, games: [{ home_score: null, away_score: null }] },
  ]),
  false
);
assert.strictEqual(
  regularSeasonComplete([
    { week: 1, games: [{ home_score: 3, away_score: 1 }] },
    { week: 2, games: [{ home_score: 2, away_score: 4 }] },
  ]),
  true
);
assert.strictEqual(scheduleHasScores([{ week: 1, games: [{ home_score: null, away_score: null }] }]), false);
assert.strictEqual(scheduleHasScores([{ week: 1, games: [{ home_score: 1, away_score: 0 }] }]), true);

const standingManagers = [
  { id: 'a', name: 'Ann', team: 'Aces' },
  { id: 'b', name: 'Bea', team: 'Bats' },
  { id: 'c', name: 'Cal', team: 'Cats' },
];
const emptyStandings = standingsFromSchedule(standingManagers, []);
assert.strictEqual(emptyStandings.length, 3);
assert.ok(emptyStandings.every((row) => row.wins === 0 && row.losses === 0 && row.runs_for === 0 && row.streak == null));

const scoredStandings = standingsFromSchedule(standingManagers, [
  {
    week: 1,
    games: [
      { home: { id: 'a' }, away: { id: 'b' }, home_score: 5, away_score: 2 },
      { home: { id: 'c' }, away: { id: 'a' }, home_score: null, away_score: null },
    ],
  },
  {
    week: 2,
    games: [
      { home: { id: 'b' }, away: { id: 'c' }, home_score: 1, away_score: 1 },
      { home: { id: 'a' }, away: { id: 'c' }, home_score: 3, away_score: 4 },
    ],
  },
]);

assert.deepStrictEqual(
  scoredStandings.map((row) => ({
    rank: row.rank,
    id: row.manager_id,
    wins: row.wins,
    losses: row.losses,
    ties: row.ties,
    runs_for: row.runs_for,
    runs_against: row.runs_against,
    run_diff: row.run_diff,
    streak: row.streak,
  })),
  [
    { rank: 1, id: 'c', wins: 1, losses: 0, ties: 1, runs_for: 5, runs_against: 4, run_diff: 1, streak: 'W1' },
    { rank: 2, id: 'a', wins: 1, losses: 1, ties: 0, runs_for: 8, runs_against: 6, run_diff: 2, streak: 'L1' },
    { rank: 3, id: 'b', wins: 0, losses: 1, ties: 1, runs_for: 3, runs_against: 6, run_diff: -3, streak: 'T1' },
  ]
);

console.log('schedule tests passed');
