const { PLAYOFF_TEAMS, standingsFromSchedule } = require('./schedule');

const PLAYOFF_SLOTS = ['play_in', 'semi_low', 'semi_bye', 'final'];

const SLOT_LABELS = {
  play_in: 'Play-in',
  semi_low: 'Semifinal',
  semi_bye: 'Semifinal',
  final: 'Championship',
};

function playoffError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function parseNonNegativeInteger(value, label = 'Score') {
  if (value === null || value === undefined || value === '') {
    throw playoffError(`${label} is required`);
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw playoffError(`${label} must be a non-negative integer`);
  }
  return number;
}

function gameIsScored(game) {
  return game && game.home_score != null && game.away_score != null;
}

function winnerFromGame(game) {
  if (!gameIsScored(game) || !game.home_manager_id || !game.away_manager_id) {
    return null;
  }
  if (Number(game.home_score) === Number(game.away_score)) {
    return null;
  }
  if (Number(game.home_score) > Number(game.away_score)) {
    return { manager_id: game.home_manager_id, seed: game.home_seed };
  }
  return { manager_id: game.away_manager_id, seed: game.away_seed };
}

function emptyGame(slot, homeSeed, awaySeed, homeManagerId, awayManagerId) {
  return {
    slot,
    label: SLOT_LABELS[slot],
    home_seed: homeSeed,
    away_seed: awaySeed,
    home_manager_id: homeManagerId || null,
    away_manager_id: awayManagerId || null,
    home_score: null,
    away_score: null,
  };
}

function seedsFromStandings(standings) {
  if (!Array.isArray(standings) || standings.length < PLAYOFF_TEAMS) {
    throw playoffError(`Playoffs need at least ${PLAYOFF_TEAMS} ranked teams`);
  }
  return standings.slice(0, PLAYOFF_TEAMS).map((row) => ({
    seed: row.rank,
    manager_id: row.manager_id,
    name: row.name,
    team: row.team || null,
  }));
}

function createPlayoffGames(seeds) {
  const bySeed = new Map((seeds || []).map((row) => [Number(row.seed), row.manager_id]));
  for (let seed = 1; seed <= PLAYOFF_TEAMS; seed += 1) {
    if (!bySeed.get(seed)) {
      throw playoffError(`Missing seed ${seed} for the playoff bracket`);
    }
  }

  return [
    emptyGame('play_in', 4, 5, bySeed.get(4), bySeed.get(5)),
    emptyGame('semi_low', 2, 3, bySeed.get(2), bySeed.get(3)),
    emptyGame('semi_bye', 1, null, bySeed.get(1), null),
    emptyGame('final', null, null, null, null),
  ];
}

function cloneGames(games) {
  const bySlot = new Map();
  for (const game of games || []) {
    if (game?.slot) {
      bySlot.set(game.slot, {
        ...game,
        label: game.label || SLOT_LABELS[game.slot],
        home_score: game.home_score == null ? null : Number(game.home_score),
        away_score: game.away_score == null ? null : Number(game.away_score),
      });
    }
  }
  return PLAYOFF_SLOTS.map((slot) => {
    const game = bySlot.get(slot);
    if (!game) {
      throw playoffError(`Playoff bracket is missing the ${slot} game`);
    }
    return game;
  });
}

function assignParticipants(game, homeManagerId, awayManagerId, homeSeed, awaySeed) {
  const nextHome = homeManagerId || null;
  const nextAway = awayManagerId || null;
  if (game.home_manager_id !== nextHome || game.away_manager_id !== nextAway) {
    game.home_manager_id = nextHome;
    game.away_manager_id = nextAway;
    game.home_seed = homeSeed == null ? null : homeSeed;
    game.away_seed = awaySeed == null ? null : awaySeed;
    game.home_score = null;
    game.away_score = null;
    return;
  }
  game.home_seed = homeSeed == null ? game.home_seed : homeSeed;
  game.away_seed = awaySeed == null ? game.away_seed : awaySeed;
}

function propagatePlayoffs(games) {
  const next = cloneGames(games);
  const bySlot = Object.fromEntries(next.map((game) => [game.slot, game]));
  const playInWinner = winnerFromGame(bySlot.play_in);
  assignParticipants(
    bySlot.semi_bye,
    bySlot.semi_bye.home_manager_id,
    playInWinner?.manager_id || null,
    1,
    playInWinner?.seed || null
  );

  const semiLowWinner = winnerFromGame(bySlot.semi_low);
  const semiByeWinner = winnerFromGame(bySlot.semi_bye);
  if (semiLowWinner && semiByeWinner) {
    const higher = semiLowWinner.seed < semiByeWinner.seed ? semiLowWinner : semiByeWinner;
    const lower = higher === semiLowWinner ? semiByeWinner : semiLowWinner;
    assignParticipants(bySlot.final, higher.manager_id, lower.manager_id, higher.seed, lower.seed);
  } else {
    assignParticipants(bySlot.final, null, null, null, null);
  }

  return PLAYOFF_SLOTS.map((slot) => bySlot[slot]);
}

function applyPlayoffScore(games, slot, homeScore, awayScore) {
  const next = propagatePlayoffs(games);
  const game = next.find((item) => item.slot === slot);
  if (!game) {
    throw playoffError('Unknown playoff game');
  }
  if (!game.home_manager_id || !game.away_manager_id) {
    throw playoffError('That playoff game is waiting on an earlier result');
  }
  const home = parseNonNegativeInteger(homeScore, 'Home score');
  const away = parseNonNegativeInteger(awayScore, 'Away score');
  if (home === away) {
    throw playoffError('Playoff games cannot end in a tie');
  }
  game.home_score = home;
  game.away_score = away;
  return propagatePlayoffs(next);
}

function championFromGames(games) {
  const finalGame = (games || []).find((game) => game.slot === 'final');
  return winnerFromGame(finalGame);
}

function currentPlayoffRound(games, started) {
  if (!started) {
    return null;
  }
  const bySlot = Object.fromEntries((games || []).map((game) => [game.slot, game]));
  if (!gameIsScored(bySlot.play_in) || !gameIsScored(bySlot.semi_low)) {
    return 'opening';
  }
  if (!gameIsScored(bySlot.semi_bye)) {
    return 'semifinal';
  }
  if (!gameIsScored(bySlot.final)) {
    return 'final';
  }
  return 'complete';
}

function seedsFromSchedule(managers, weeks) {
  return seedsFromStandings(standingsFromSchedule(managers, weeks));
}

module.exports = {
  PLAYOFF_SLOTS,
  SLOT_LABELS,
  parseNonNegativeInteger,
  seedsFromStandings,
  seedsFromSchedule,
  createPlayoffGames,
  propagatePlayoffs,
  applyPlayoffScore,
  winnerFromGame,
  championFromGames,
  currentPlayoffRound,
};
