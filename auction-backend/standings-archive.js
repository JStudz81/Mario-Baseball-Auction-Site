const { XlsxError, parseWorkbookSheets } = require('./xlsx-reader');
const { SeasonArchiveError, slugName } = require('./season-archive');
const { standingsFromSchedule } = require('./schedule');

const NAME_ALIASES = {
  trev: 'Trevor',
  trevor: 'Trevor',
  jack: 'Klim',
  klim: 'Klim',
  bj: 'BJ',
  colin: 'Colin',
};

const DIVISIONS = [
  { id: 'special', league_id: 'Main', label: 'Main', standings_sheet: 'Special Standings', schedule_sheet: 'Schedule by Team - Special', expected_teams: 6, regular_weeks: 13 },
  { id: 'star', league_id: 'Fantasy', label: 'Fantasy', standings_sheet: 'Star Standings', schedule_sheet: 'Schedule by Team - Star', expected_teams: 6, regular_weeks: 10 },
  { id: 'lightning', league_id: 'Noob', label: 'Noob', standings_sheet: 'Lightning Standings', schedule_sheet: 'Schedule by Team - Lightning', expected_teams: 6, regular_weeks: 10 },
];

const CROSSOVER_LEAGUES = new Set(['Fantasy', 'Noob']);

function cell(row, col) {
  return row?.get(col);
}

function asNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new SeasonArchiveError(`Could not read ${label} "${value}".`);
  }
  return number;
}

function canonicalName(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  return NAME_ALIASES[raw.toLowerCase()] || raw;
}

function namesMatch(left, right) {
  return canonicalName(left).toLowerCase() === canonicalName(right).toLowerCase();
}

function almostEqual(left, right, tolerance = 0.051) {
  return Math.abs(Number(left) - Number(right)) <= tolerance;
}

function roundScore(value) {
  return Math.round(Number(value) * 10) / 10;
}

function sheetMap(sheets) {
  return new Map(sheets.map((sheet) => [sheet.name, sheet.rows]));
}

function isStandingsWorkbookSheets(sheets) {
  const names = new Set((sheets || []).map((sheet) => sheet.name));
  return names.has('Schedule') && names.has('Special Standings') && names.has('Star Standings') && names.has('Lightning Standings');
}

function parseGameLabel(value) {
  const text = String(value || '').trim();
  const match = /^Game\s+(\d+)(?:\s+(Playin|Semi|Final|Championship))?$/i.exec(text);
  if (!match) {
    return null;
  }
  const week = Number(match[1]);
  const tag = String(match[2] || '').toLowerCase();
  let kind = 'regular';
  let slot = null;
  if (tag === 'playin') {
    kind = 'playoff';
    slot = 'play_in';
  } else if (tag === 'semi') {
    kind = 'playoff';
    slot = 'semi';
  } else if (tag === 'final' || tag === 'championship') {
    kind = 'playoff';
    slot = 'final';
  }
  return { week, kind, slot, label: text };
}

function parseSpecialTeams(rows) {
  const teams = [];
  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    const rank = cell(row, 1);
    const team = cell(row, 2);
    const owner = cell(row, 3);
    if (!rank || !team || !owner || String(team) === 'Team') {
      continue;
    }
    if (!Number.isFinite(Number(rank))) {
      continue;
    }
    teams.push({
      name: canonicalName(owner),
      team: String(team).trim(),
      published: {
        rank: Number(rank),
        wins: asNumber(cell(row, 4), `${owner} wins`),
        losses: asNumber(cell(row, 5), `${owner} losses`),
        runs_for: asNumber(cell(row, 7), `${owner} runs`),
        runs_against: asNumber(cell(row, 8), `${owner} runs against`),
      },
    });
  }
  return teams;
}

function parseFantasyTeams(rows, divisionId) {
  const teams = [];
  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    const rank = cell(row, 1);
    const owner = cell(row, 2);
    if (!rank || !owner || String(owner) === 'Owner') {
      continue;
    }
    if (!Number.isFinite(Number(rank))) {
      continue;
    }
    const name = canonicalName(owner);
    teams.push({
      name,
      team: name,
      published: {
        rank: Number(rank),
        wins: asNumber(cell(row, 3), `${owner} wins`),
        losses: asNumber(cell(row, 4), `${owner} losses`),
        runs_for: asNumber(cell(row, 6), `${owner} points`),
        runs_against: asNumber(cell(row, 7), `${owner} points against`),
      },
    });
  }
  if (teams.length !== 6) {
    throw new SeasonArchiveError(`${divisionId} standings should list 6 teams; found ${teams.length}.`);
  }
  return teams;
}

function parseChampion(rows, teams) {
  for (const row of rows.values()) {
    for (const value of row.values()) {
      const text = String(value || '').trim();
      const champ = /^(.*?)\s+champ$/i.exec(text);
      if (champ) {
        return canonicalName(champ[1]);
      }
    }
  }
  const marker = rows.get(23);
  if (marker) {
    for (const value of marker.values()) {
      const name = canonicalName(value);
      if (teams.some((team) => namesMatch(team.name, name))) {
        return name;
      }
    }
  }
  return null;
}

function parseScheduleGames(rows) {
  const games = [];
  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    const parsed = parseGameLabel(cell(row, 1));
    if (!parsed) {
      continue;
    }
    const homeName = canonicalName(cell(row, 3));
    const awayName = canonicalName(cell(row, 6));
    if (!homeName || !awayName) {
      throw new SeasonArchiveError(`Schedule row ${rowNumber} is missing a team name.`);
    }
    games.push({
      ...parsed,
      home_name: homeName,
      away_name: awayName,
      home_score: roundScore(asNumber(cell(row, 4), `${parsed.label} home score`)),
      away_score: roundScore(asNumber(cell(row, 5), `${parsed.label} away score`)),
    });
  }
  if (!games.length) {
    throw new SeasonArchiveError('The Schedule sheet does not list any games.');
  }
  return games;
}

function teamIndex(divisions) {
  const index = new Map();
  for (const division of divisions) {
    for (const team of division.teams) {
      index.set(team.name.toLowerCase(), { ...team, division_id: division.id, league_id: division.league_id });
    }
  }
  return index;
}

function classifyGame(game, teams) {
  const home = teams.get(game.home_name.toLowerCase());
  const away = teams.get(game.away_name.toLowerCase());
  if (!home || !away) {
    throw new SeasonArchiveError(`Unknown team in ${game.label}: ${game.away_name} at ${game.home_name}.`);
  }
  if (home.league_id !== away.league_id
    && !(CROSSOVER_LEAGUES.has(home.league_id) && CROSSOVER_LEAGUES.has(away.league_id))) {
    throw new SeasonArchiveError(`${game.label} mixes ${home.league_id} and ${away.league_id} teams.`);
  }
  const divisionId = home.division_id === away.division_id ? home.division_id : 'crossover';
  return {
    ...game,
    league_id: home.league_id,
    home_league_id: home.league_id,
    away_league_id: away.league_id,
    division_id: divisionId,
    home_team: home.team,
    away_team: away.team,
  };
}

function gamesForDivision(games, division, { includeCrossover = true, regularOnly = true } = {}) {
  return games.filter((game) => {
    if (regularOnly && game.kind !== 'regular') {
      return false;
    }
    if (game.division_id === division.id) {
      return true;
    }
    return includeCrossover && game.division_id === 'crossover' && CROSSOVER_LEAGUES.has(division.league_id)
      && (division.teams.some((team) => namesMatch(team.name, game.home_name) || namesMatch(team.name, game.away_name)));
  });
}

function weeksFromGames(games) {
  const weeksByNumber = new Map();
  for (const game of games) {
    if (!weeksByNumber.has(game.week)) {
      weeksByNumber.set(game.week, []);
    }
    weeksByNumber.get(game.week).push({
      home: { id: game.home_name },
      away: { id: game.away_name },
      home_score: game.home_score,
      away_score: game.away_score,
    });
  }
  return [...weeksByNumber.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([week, weekGames]) => ({ week, games: weekGames }));
}

function standingsForDivision(division, games, leagueTeams = division.teams) {
  const managers = leagueTeams.map((team) => ({
    id: team.name,
    name: team.name,
    team: team.team,
  }));
  const divisionNames = new Set(division.teams.map((team) => team.name.toLowerCase()));
  return standingsFromSchedule(managers, weeksFromGames(games))
    .filter((row) => divisionNames.has(String(row.name).toLowerCase()))
    .map((row, index) => ({
      ...row,
      rank: index + 1,
      manager_id: row.manager_id,
      division_id: division.id,
      league_id: division.league_id,
      runs_for: roundScore(row.runs_for),
      runs_against: roundScore(row.runs_against),
      run_diff: roundScore(row.run_diff),
      win_pct: roundScore(row.win_pct * 1000) / 1000,
    }));
}

function assertPublishedStandings(division, computed) {
  if (division.league_id === 'Main') {
    return;
  }
  for (const team of division.teams) {
    const row = computed.find((item) => namesMatch(item.name, team.name));
    if (!row) {
      throw new SeasonArchiveError(`${division.label} is missing computed standings for ${team.name}.`);
    }
    const published = team.published;
    if (row.wins !== published.wins || row.losses !== published.losses
      || !almostEqual(row.runs_for, published.runs_for) || !almostEqual(row.runs_against, published.runs_against)) {
      throw new SeasonArchiveError(
        `${team.name} standings from the schedule (${row.wins}-${row.losses}, ${row.runs_for}-${row.runs_against}) do not match the ${division.label} sheet (${published.wins}-${published.losses}, ${published.runs_for}-${published.runs_against}).`
      );
    }
  }
}

function parseStandingsArchiveWorkbook(buffer) {
  let sheets;
  try {
    sheets = parseWorkbookSheets(buffer);
  } catch (error) {
    if (error instanceof XlsxError) {
      throw new SeasonArchiveError(error.message, error.status);
    }
    throw error;
  }
  if (!isStandingsWorkbookSheets(sheets)) {
    throw new SeasonArchiveError('This workbook needs Schedule, Special Standings, Star Standings, and Lightning Standings sheets.');
  }

  const byName = sheetMap(sheets);
  const divisions = DIVISIONS.map((meta) => {
    const standingsRows = byName.get(meta.standings_sheet);
    const teams = meta.league_id === 'Main'
      ? parseSpecialTeams(standingsRows)
      : parseFantasyTeams(standingsRows, meta.standings_sheet.replace(' Standings', ''));
    if (teams.length !== meta.expected_teams) {
      throw new SeasonArchiveError(`${meta.label} should have ${meta.expected_teams} teams; found ${teams.length}.`);
    }
    return {
      ...meta,
      teams,
      champion_name: parseChampion(standingsRows, teams),
    };
  });

  const teams = teamIndex(divisions);
  const games = parseScheduleGames(byName.get('Schedule')).map((game) => classifyGame(game, teams));

  const crossoverTeams = divisions
    .filter((division) => CROSSOVER_LEAGUES.has(division.league_id))
    .flatMap((division) => division.teams);

  for (const division of divisions) {
    const regular = gamesForDivision(games, division, { includeCrossover: true, regularOnly: true });
    const expectedGames = CROSSOVER_LEAGUES.has(division.league_id)
      ? (division.regular_weeks - 1) * 3 + 6
      : division.regular_weeks * 3;
    if (regular.length !== expectedGames) {
      throw new SeasonArchiveError(`${division.label} should have ${expectedGames} regular-season games; found ${regular.length}.`);
    }
    const usesCrossover = CROSSOVER_LEAGUES.has(division.league_id);
    const leagueTeams = usesCrossover ? crossoverTeams : division.teams;
    const leagueGames = usesCrossover
      ? games.filter((game) => game.kind === 'regular' && (CROSSOVER_LEAGUES.has(game.home_league_id) || CROSSOVER_LEAGUES.has(game.away_league_id)))
      : regular;
    division.standings = standingsForDivision(division, leagueGames, leagueTeams);
    assertPublishedStandings(division, division.standings);
    if (usesCrossover) {
      const publishedRank = new Map(division.teams.map((team) => [team.name.toLowerCase(), team.published.rank]));
      division.standings = division.standings
        .map((row) => ({ ...row, rank: publishedRank.get(String(row.name).toLowerCase()) || row.rank }))
        .sort((left, right) => left.rank - right.rank);
    }
  }

  const playoffGames = games.filter((game) => game.kind === 'playoff');
  return {
    format: 'msb-standings-workbook',
    divisions: divisions.map((division) => ({
      id: division.id,
      league_id: division.league_id,
      label: division.label,
      regular_weeks: division.regular_weeks,
      champion_name: division.champion_name,
      teams: division.teams.map((team) => ({ name: team.name, team: team.team })),
      standings: division.standings,
    })),
    games,
    playoff_game_count: playoffGames.length,
    regular_game_count: games.filter((game) => game.kind === 'regular').length,
  };
}

function parseStandingsArchivePayload(payload) {
  if (Buffer.isBuffer(payload)) {
    return parseStandingsArchiveWorkbook(payload);
  }
  if (payload && payload.format === 'msb-standings-workbook') {
    return payload;
  }
  throw new SeasonArchiveError('Upload the season standings Excel workbook, or a previously converted standings JSON file.');
}

function looksLikeStandingsPayload(payload) {
  if (payload && payload.format === 'msb-standings-workbook') {
    return true;
  }
  if (!Buffer.isBuffer(payload)) {
    return false;
  }
  try {
    return isStandingsWorkbookSheets(parseWorkbookSheets(payload));
  } catch (error) {
    return false;
  }
}

module.exports = {
  parseStandingsArchiveWorkbook,
  parseStandingsArchivePayload,
  looksLikeStandingsPayload,
  canonicalName,
  slugName,
};
