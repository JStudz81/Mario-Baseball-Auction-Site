const { PLAYERS } = require('./data');
const { XlsxError, parseWorkbookSheets } = require('./xlsx-reader');

class SeasonArchiveError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const STAT_COLUMNS = {
  3: 'fantasy_points',
  5: 'batters_faced',
  6: 'runs_allowed',
  7: 'earned_runs',
  8: 'walks_allowed',
  9: 'batters_hit',
  10: 'hits_allowed',
  11: 'hrs_allowed',
  12: 'pitches_thrown',
  13: 'stamina',
  14: 'was_pitcher',
  15: 'star_pitches',
  16: 'big_plays',
  17: 'outs_pitched',
  21: 'errors',
  22: 'strikeouts_pitched',
  24: 'at_bats',
  25: 'hits',
  26: 'singles',
  27: 'doubles',
  28: 'triples',
  29: 'homeruns',
  30: 'bunts',
  31: 'sac_flys',
  32: 'strikeouts',
  33: 'walks',
  34: 'hit_by_pitch',
  35: 'rbi',
  36: 'stolen_bases',
  37: 'star_hits',
  38: 'runs_while_on_base',
};

function asNumber(value) {
  if (value == null || value === '') {
    return 0;
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new SeasonArchiveError(`Could not read a numeric stat value "${value}".`);
  }
  return number;
}

function asCount(value, label) {
  const number = asNumber(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new SeasonArchiveError(`${label} must be a whole number of 0 or more.`);
  }
  return number;
}

function cell(row, col) {
  return row?.get(col);
}

function playerCatalog(players = PLAYERS) {
  const map = new Map();
  for (const player of players) {
    map.set(String(player.code).trim().toLowerCase(), player);
    map.set(String(player.name).trim().toLowerCase(), player);
    map.set(String(player.id).trim().toLowerCase(), player);
  }
  return map;
}

function lookupPlayer(catalog, name) {
  const key = String(name || '').trim().toLowerCase();
  return catalog.get(key) || null;
}

function slugName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'team';
}

function parseStatLine(row, player, extras = {}) {
  const line = {
    player_id: player.id,
    char_id: player.code,
    player_name: player.name,
    team_label: String(cell(row, 4) || extras.team_label || '').trim(),
    fantasy_points: asNumber(cell(row, 3)),
    ...extras,
  };
  for (const [col, key] of Object.entries(STAT_COLUMNS)) {
    if (key === 'fantasy_points') {
      continue;
    }
    const raw = cell(row, Number(col));
    if (key === 'was_pitcher') {
      line.was_pitcher = asNumber(raw) > 0 ? 1 : 0;
      line.pitching_games = asCount(raw || 0, `${player.code} pitching games`);
      continue;
    }
    if (['batters_faced', 'runs_allowed', 'earned_runs', 'walks_allowed', 'hits_allowed', 'hrs_allowed',
      'pitches_thrown', 'stamina', 'star_pitches', 'big_plays', 'outs_pitched', 'errors',
      'strikeouts_pitched', 'at_bats', 'hits', 'singles', 'doubles', 'triples', 'homeruns',
      'bunts', 'sac_flys', 'strikeouts', 'walks', 'hit_by_pitch', 'rbi', 'stolen_bases',
      'star_hits', 'runs_while_on_base', 'batters_hit'].includes(key)) {
      line[key] = asCount(raw || 0, `${player.code} ${key.replace(/_/g, ' ')}`);
    }
  }
  if (!line.hit_by_pitch && line.batters_hit) {
    line.hit_by_pitch = line.batters_hit;
  }
  return line;
}

function isHeaderRow(row) {
  return cell(row, 3) === 'Points' || cell(row, 2) === 'Mugshots';
}

function parseSeasonTotals(rows, catalog) {
  const players = [];
  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    const name = cell(row, 2);
    const team = cell(row, 4);
    if (!name || !team || name === 'Mugshots' || name === 'Points') {
      continue;
    }
    const player = lookupPlayer(catalog, name);
    if (!player) {
      throw new SeasonArchiveError(`Unknown character "${name}" on the Season Totals sheet.`);
    }
    players.push(parseStatLine(row, player));
  }
  if (players.length !== 54) {
    throw new SeasonArchiveError(`Season Totals should list all 54 characters; found ${players.length}.`);
  }
  return players;
}

function parseWeekSheet(rows, catalog, week) {
  const byPlayer = new Map();
  const fantasyManagers = [];
  let currentManager = null;

  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    if (isHeaderRow(row)) {
      continue;
    }
    const name = cell(row, 2);
    const team = cell(row, 4);
    if (!name || name === 'Mugshots') {
      continue;
    }
    if (!team) {
      currentManager = String(name).trim();
      fantasyManagers.push({
        name: currentManager,
        points: asNumber(cell(row, 3)),
      });
      continue;
    }
    const player = lookupPlayer(catalog, name);
    if (!player) {
      throw new SeasonArchiveError(`Unknown character "${name}" on the Week ${week} sheet.`);
    }
    const line = parseStatLine(row, player, { week, manager_name: currentManager });
    const existing = byPlayer.get(player.id);
    if (existing) {
      for (const key of Object.keys(STAT_COLUMNS).map((col) => STAT_COLUMNS[col])) {
        if (key === 'fantasy_points') {
          continue;
        }
        if (key === 'was_pitcher') {
          if (existing.was_pitcher !== line.was_pitcher) {
            throw new SeasonArchiveError(`Week ${week} has conflicting ${player.code} lines.`);
          }
          continue;
        }
        if (existing[key] !== line[key]) {
          throw new SeasonArchiveError(`Week ${week} has conflicting ${player.code} lines.`);
        }
      }
      continue;
    }
    byPlayer.set(player.id, line);
  }

  if (byPlayer.size !== 54) {
    throw new SeasonArchiveError(`Week ${week} should include all 54 characters; found ${byPlayer.size}.`);
  }
  return { lines: [...byPlayer.values()], fantasyManagers };
}

function parseFantasyRosters(rows, catalog) {
  const teams = [];
  let current = null;
  for (const rowNumber of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(rowNumber);
    if (isHeaderRow(row)) {
      continue;
    }
    const name = cell(row, 2);
    const team = cell(row, 4);
    if (!name || name === 'Mugshots') {
      continue;
    }
    if (!team) {
      current = {
        name: String(name).trim(),
        team: String(name).trim(),
        players: [],
      };
      teams.push(current);
      continue;
    }
    if (!current) {
      throw new SeasonArchiveError('The Player Page sheet is missing a fantasy manager name.');
    }
    const player = lookupPlayer(catalog, name);
    if (!player) {
      throw new SeasonArchiveError(`Unknown character "${name}" on the Player Page sheet.`);
    }
    current.players.push({
      player_id: player.id,
      batting_order: current.players.length + 1,
      club: String(team).trim(),
    });
  }

  if (!teams.length) {
    throw new SeasonArchiveError('The Player Page sheet does not list fantasy rosters.');
  }
  for (const team of teams) {
    if (team.players.length !== 9) {
      throw new SeasonArchiveError(`${team.name} should have 9 characters; found ${team.players.length}.`);
    }
  }
  return teams;
}

function parseIngameTeams(rows, catalog) {
  if (!rows.size) {
    return [];
  }
  const header = rows.get(1) || new Map();
  const teams = [];
  for (const [col, label] of header.entries()) {
    if (col < 15) {
      continue;
    }
    const name = String(label || '').trim();
    if (!name) {
      continue;
    }
    const players = [];
    for (let rowNumber = 2; rowNumber <= 10; rowNumber += 1) {
      const raw = cell(rows.get(rowNumber), col);
      if (!raw) {
        continue;
      }
      const player = lookupPlayer(catalog, raw);
      if (!player) {
        throw new SeasonArchiveError(`Unknown character "${raw}" on the Teams sheet.`);
      }
      players.push({
        player_id: player.id,
        batting_order: players.length + 1,
      });
    }
    teams.push({ name, team: name, players });
  }
  return teams;
}

function assertWeeklyTotals(seasonTotals, weeks) {
  const summed = new Map();
  const keys = [
    'at_bats', 'hits', 'singles', 'doubles', 'triples', 'homeruns', 'rbi', 'strikeouts',
    'walks', 'hit_by_pitch', 'stolen_bases', 'star_hits', 'batters_faced', 'runs_allowed',
    'earned_runs', 'hits_allowed', 'hrs_allowed', 'outs_pitched', 'strikeouts_pitched',
  ];
  for (const week of weeks) {
    for (const line of week.lines) {
      if (!summed.has(line.player_id)) {
        summed.set(line.player_id, Object.fromEntries(keys.map((key) => [key, 0])));
      }
      const total = summed.get(line.player_id);
      for (const key of keys) {
        total[key] += Number(line[key]) || 0;
      }
    }
  }
  for (const total of seasonTotals) {
    const weekTotal = summed.get(total.player_id);
    if (!weekTotal) {
      throw new SeasonArchiveError(`Season Totals includes ${total.char_id}, but the weekly sheets do not.`);
    }
    for (const key of keys) {
      if (weekTotal[key] !== Number(total[key])) {
        throw new SeasonArchiveError(
          `${total.char_id} ${key.replace(/_/g, ' ')} is ${weekTotal[key]} across the weekly sheets and ${total[key]} on Season Totals.`
        );
      }
    }
  }
}

function sheetMap(sheets) {
  return new Map(sheets.map((sheet) => [sheet.name, sheet.rows]));
}

function parseSeasonArchiveWorkbook(buffer, players = PLAYERS) {
  let sheets;
  try {
    sheets = parseWorkbookSheets(buffer);
  } catch (error) {
    if (error instanceof XlsxError) {
      throw new SeasonArchiveError(error.message, error.status);
    }
    throw error;
  }

  const byName = sheetMap(sheets);
  const catalog = playerCatalog(players);
  const totalsSheet = byName.get('Season Totals');
  const playerPage = byName.get('Player Page');
  if (!totalsSheet || !playerPage) {
    throw new SeasonArchiveError('This workbook needs Player Page and Season Totals sheets.');
  }

  const weekSheets = sheets
    .map((sheet) => {
      const match = /^Week\s+(\d+)$/i.exec(sheet.name);
      return match ? { week: Number(match[1]), rows: sheet.rows } : null;
    })
    .filter(Boolean)
    .sort((left, right) => left.week - right.week);

  if (!weekSheets.length) {
    throw new SeasonArchiveError('This workbook needs Week 1, Week 2, and the rest of the season sheets.');
  }

  const seasonTotals = parseSeasonTotals(totalsSheet, catalog);
  const weeks = weekSheets.map((sheet) => ({
    week: sheet.week,
    ...parseWeekSheet(sheet.rows, catalog, sheet.week),
  }));
  assertWeeklyTotals(seasonTotals, weeks);
  const fantasyTeams = parseFantasyRosters(playerPage, catalog);
  const ingameTeams = parseIngameTeams(byName.get('Teams') || new Map(), catalog);

  return {
    format: 'msb-fantasy-season-workbook',
    week_count: weeks.length,
    player_count: seasonTotals.length,
    season_totals: seasonTotals,
    weeks,
    fantasy_teams: fantasyTeams,
    ingame_teams: ingameTeams,
  };
}

const STAR_MANAGERS = new Set(['dawsun', 'trevor', 'jason', 'brandon', 'klim', 'jack', 'ty']);
const LIGHTNING_MANAGERS = new Set(['adam', 'cobie', 'johnny', 'sean', 'bj', 'eddie']);

function managerKey(name) {
  return String(name || '').trim().toLowerCase();
}

const CLUB_KEYS = ['bombers', 'warriors', 'swingers', 'defenders', 'drifters', 'chasers'];

function clubKey(value) {
  const text = String(value || '').toLowerCase();
  return CLUB_KEYS.find((key) => text.includes(key)) || '';
}

function parseIngameClub(name) {
  const text = String(name || '').trim();
  const match = /^(.*?)\s+-\s+(.*)$/.exec(text);
  return {
    club: match ? match[1].trim() : text,
    owner: match ? match[2].trim() : text,
    label: text,
    key: clubKey(text),
  };
}

function splitArchiveFantasyTeams(fantasyTeams) {
  const teams = fantasyTeams || [];
  if (teams.length !== 12) {
    return null;
  }
  const star = [];
  const lightning = [];
  for (const team of teams) {
    const key = managerKey(team.name);
    if (STAR_MANAGERS.has(key)) {
      star.push(team);
    } else if (LIGHTNING_MANAGERS.has(key)) {
      lightning.push(team);
    } else {
      return null;
    }
  }
  if (star.length !== 6 || lightning.length !== 6) {
    return null;
  }
  return [
    { league_id: 'Fantasy', fantasy_teams: star },
    { league_id: 'Noob', fantasy_teams: lightning },
  ];
}

function parseSeasonArchivePayload(payload, players = PLAYERS) {
  if (Buffer.isBuffer(payload)) {
    return parseSeasonArchiveWorkbook(payload, players);
  }
  if (payload && payload.format === 'msb-fantasy-season-workbook') {
    return payload;
  }
  throw new SeasonArchiveError('Upload the Fantasy season Excel workbook, or a previously converted archive JSON file.');
}

module.exports = {
  SeasonArchiveError,
  parseSeasonArchiveWorkbook,
  parseSeasonArchivePayload,
  splitArchiveFantasyTeams,
  clubKey,
  parseIngameClub,
  slugName,
};
