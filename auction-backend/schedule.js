const TEAM_COUNT = 6;
const PLAYOFF_TEAMS = 5;

function regularSeasonGames(leagueId) {
  return String(leagueId || '').toLowerCase() === 'main' ? 13 : 10;
}

function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function roundRobinRounds(teams) {
  const rotation = [...teams];
  const rounds = [];

  for (let round = 0; round < rotation.length - 1; round += 1) {
    const games = [];
    for (let pair = 0; pair < rotation.length / 2; pair += 1) {
      const first = rotation[pair];
      const second = rotation[rotation.length - 1 - pair];
      const swapHome = round % 2 === 1;
      games.push({
        home: swapHome ? second : first,
        away: swapHome ? first : second,
      });
    }
    rounds.push(games);
    const last = rotation.pop();
    rotation.splice(1, 0, last);
  }

  return rounds;
}

function generateRegularSeasonSchedule(managers, gameCount, { shuffleTeams = true, random = Math.random } = {}) {
  if (!Array.isArray(managers) || managers.length !== TEAM_COUNT) {
    throw new Error(`A schedule needs exactly ${TEAM_COUNT} managers`);
  }
  if (!Number.isInteger(gameCount) || gameCount < 1) {
    throw new Error('Regular season length must be a positive number of games');
  }

  const ids = managers.map((manager) => manager.id);
  if (new Set(ids).size !== ids.length || ids.some((id) => !id)) {
    throw new Error('Each manager must have a unique id');
  }

  const seeded = shuffleTeams ? shuffle(managers, random) : [...managers];
  const cycle = roundRobinRounds(seeded);
  const weeks = [];

  for (let weekIndex = 0; weekIndex < gameCount; weekIndex += 1) {
    const cycleRound = cycle[weekIndex % cycle.length];
    const cycleNumber = Math.floor(weekIndex / cycle.length);
    const games = cycleRound.map((game) => {
      const swapHome = cycleNumber % 2 === 1;
      const home = swapHome ? game.away : game.home;
      const away = swapHome ? game.home : game.away;
      return {
        home_manager_id: home.id,
        away_manager_id: away.id,
      };
    });
    weeks.push({ week: weekIndex + 1, games });
  }

  return weeks;
}

function countGamesByManager(weeks) {
  const counts = {};
  for (const week of weeks) {
    for (const game of week.games) {
      counts[game.home_manager_id] = (counts[game.home_manager_id] || 0) + 1;
      counts[game.away_manager_id] = (counts[game.away_manager_id] || 0) + 1;
    }
  }
  return counts;
}

function currentWeekFromSchedule(weeks) {
  if (!Array.isArray(weeks) || weeks.length === 0) {
    return null;
  }
  const unfinished = weeks.find((week) =>
    (week.games || []).some((game) => game.home_score == null || game.away_score == null)
  );
  return unfinished ? unfinished.week : weeks[weeks.length - 1].week;
}

module.exports = {
  TEAM_COUNT,
  PLAYOFF_TEAMS,
  regularSeasonGames,
  generateRegularSeasonSchedule,
  countGamesByManager,
  currentWeekFromSchedule,
};
