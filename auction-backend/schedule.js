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

function gameIsScored(game) {
  return game && game.home_score != null && game.away_score != null;
}

function regularSeasonComplete(weeks) {
  if (!Array.isArray(weeks) || weeks.length === 0) {
    return false;
  }
  return weeks.every((week) => (week.games || []).length > 0 && (week.games || []).every(gameIsScored));
}

function scheduleHasScores(weeks) {
  return (weeks || []).some((week) => (week.games || []).some(gameIsScored));
}

function emptyStanding(manager) {
  return {
    manager_id: manager.id,
    name: manager.name,
    team: manager.team || null,
    wins: 0,
    losses: 0,
    ties: 0,
    runs_for: 0,
    runs_against: 0,
    run_diff: 0,
    games_played: 0,
    win_pct: 0,
    streak: null,
    results: [],
  };
}

function applyResult(standing, runsFor, runsAgainst) {
  standing.runs_for += runsFor;
  standing.runs_against += runsAgainst;
  standing.games_played += 1;
  if (runsFor > runsAgainst) {
    standing.wins += 1;
    standing.results.push('W');
  } else if (runsFor < runsAgainst) {
    standing.losses += 1;
    standing.results.push('L');
  } else {
    standing.ties += 1;
    standing.results.push('T');
  }
}

function streakFromResults(results) {
  if (!results.length) {
    return null;
  }
  const latest = results[results.length - 1];
  let count = 0;
  for (let index = results.length - 1; index >= 0 && results[index] === latest; index -= 1) {
    count += 1;
  }
  return `${latest}${count}`;
}

function standingSort(left, right) {
  if (right.win_pct !== left.win_pct) {
    return right.win_pct - left.win_pct;
  }
  if (right.run_diff !== left.run_diff) {
    return right.run_diff - left.run_diff;
  }
  if (right.runs_for !== left.runs_for) {
    return right.runs_for - left.runs_for;
  }
  const leftLabel = left.team || left.name || '';
  const rightLabel = right.team || right.name || '';
  return leftLabel.localeCompare(rightLabel);
}

function standingsFromSchedule(managers, weeks) {
  const table = new Map();
  for (const manager of managers || []) {
    if (manager?.id) {
      table.set(manager.id, emptyStanding(manager));
    }
  }

  for (const week of weeks || []) {
    for (const game of week.games || []) {
      if (!gameIsScored(game)) {
        continue;
      }
      const homeId = game.home?.id || game.home_manager_id;
      const awayId = game.away?.id || game.away_manager_id;
      const home = table.get(homeId);
      const away = table.get(awayId);
      if (!home || !away) {
        continue;
      }
      const homeScore = Number(game.home_score);
      const awayScore = Number(game.away_score);
      applyResult(home, homeScore, awayScore);
      applyResult(away, awayScore, homeScore);
    }
  }

  return [...table.values()]
    .map((standing) => {
      const { results, ...row } = standing;
      row.run_diff = row.runs_for - row.runs_against;
      row.win_pct = row.games_played === 0 ? 0 : (row.wins + row.ties * 0.5) / row.games_played;
      row.streak = streakFromResults(results);
      return row;
    })
    .sort(standingSort)
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

module.exports = {
  TEAM_COUNT,
  PLAYOFF_TEAMS,
  regularSeasonGames,
  generateRegularSeasonSchedule,
  countGamesByManager,
  currentWeekFromSchedule,
  standingsFromSchedule,
  regularSeasonComplete,
  scheduleHasScores,
};
