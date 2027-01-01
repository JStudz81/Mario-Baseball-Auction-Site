const LINEUP_SIZE = 9;

// Project Rio character IDs 0-53, matching decoded CharID names.
const RIO_CHARACTER_CODES = [
  'Mario',
  'Luigi',
  'DK',
  'Diddy',
  'Peach',
  'Daisy',
  'Yoshi',
  'Baby Mario',
  'Baby Luigi',
  'Bowser',
  'Wario',
  'Waluigi',
  'Koopa(G)',
  'Toad(R)',
  'Boo',
  'Toadette',
  'Shy Guy(R)',
  'Birdo',
  'Monty',
  'Bowser Jr',
  'Paratroopa(R)',
  'Pianta(B)',
  'Pianta(R)',
  'Pianta(Y)',
  'Noki(B)',
  'Noki(R)',
  'Noki(G)',
  'Bro(H)',
  'Toadsworth',
  'Toad(B)',
  'Toad(Y)',
  'Toad(G)',
  'Toad(P)',
  'Magikoopa(B)',
  'Magikoopa(R)',
  'Magikoopa(G)',
  'Magikoopa(Y)',
  'King Boo',
  'Petey',
  'Dixie',
  'Goomba',
  'Paragoomba',
  'Koopa(R)',
  'Paratroopa(G)',
  'Shy Guy(B)',
  'Shy Guy(Y)',
  'Shy Guy(G)',
  'Shy Guy(BK)',
  'Dry Bones(GY)',
  'Dry Bones(G)',
  'Dry Bones(R)',
  'Dry Bones(B)',
  'Bro(F)',
  'Bro(B)',
];

const CHARACTER_CODE_ALIASES = {
  'paratoopa(r)': 'Paratroopa(R)',
  'paratoopa(g)': 'Paratroopa(G)',
};

class BoxScoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function asObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BoxScoreError(`${label} is missing from the stat sheet.`);
  }
  return value;
}

function asNonNegativeInteger(value, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new BoxScoreError(`${label} must be a whole number of 0 or more.`);
  }
  return number;
}

function asFlag(value) {
  return Number(value) ? 1 : 0;
}

function readStat(stats, key, label) {
  if (!(key in stats)) {
    throw new BoxScoreError(`${label} is missing from the stat sheet.`);
  }
  return asNonNegativeInteger(stats[key], label);
}

function normalizeCharKey(value) {
  return String(value ?? '').trim().toLowerCase();
}

function canonicalCharacterCode(value) {
  const key = normalizeCharKey(value);
  return CHARACTER_CODE_ALIASES[key] || String(value ?? '').trim();
}

function rememberPlayer(map, key, player) {
  const normalized = normalizeCharKey(key);
  if (!normalized || map.has(normalized)) {
    return;
  }
  map.set(normalized, player);
}

function playersByCode(players) {
  const map = new Map();
  for (const player of players || []) {
    if (!player?.code) {
      continue;
    }
    rememberPlayer(map, player.code, player);
    rememberPlayer(map, canonicalCharacterCode(player.code), player);
    const alias = Object.entries(CHARACTER_CODE_ALIASES).find(
      ([, canonical]) => normalizeCharKey(canonical) === normalizeCharKey(player.code)
        || normalizeCharKey(canonical) === normalizeCharKey(canonicalCharacterCode(player.code))
    );
    if (alias) {
      rememberPlayer(map, alias[0], player);
    }
  }

  RIO_CHARACTER_CODES.forEach((code, rioId) => {
    const player = lookupPlayer(map, code);
    if (player) {
      rememberPlayer(map, String(rioId), player);
    }
  });
  return map;
}

function lookupPlayer(catalog, value) {
  if (value == null || value === '') {
    return null;
  }
  const raw = String(value).trim();
  if (!raw) {
    return null;
  }
  return catalog.get(normalizeCharKey(raw))
    || catalog.get(normalizeCharKey(canonicalCharacterCode(raw)))
    || null;
}

function characterEntries(payload) {
  const stats = asObject(payload['Character Game Stats'], 'Character Game Stats');
  return Object.entries(stats).map(([key, value]) => {
    const row = asObject(value, key);
    return { key, row };
  });
}

function inferTeamSides(payload, characters, catalog) {
  const events = Array.isArray(payload.Events) ? payload.Events : [];
  const topOfFirst = events.find((event) => Number(event?.['Half Inning']) === 0) || events[0];
  const batterId = topOfFirst?.['Runner Batter']?.['Runner Char Id'];
  if (batterId != null && batterId !== '') {
    const player = lookupPlayer(catalog, batterId);
    const batter = player
      ? characters.find((character) => character.playerId === player.id)
      : characters.find((character) => normalizeCharKey(character.charId) === normalizeCharKey(batterId));
    if (batter) {
      const awayTeam = batter.teamIndex;
      return {
        [awayTeam]: 'away',
        [awayTeam === 0 ? 1 : 0]: 'home',
      };
    }
  }

  const pitcherTeam = Number(topOfFirst?.Pitch?.['Pitcher Team Id']);
  if (pitcherTeam === 0 || pitcherTeam === 1) {
    return {
      [pitcherTeam]: 'home',
      [pitcherTeam === 0 ? 1 : 0]: 'away',
    };
  }

  // Decoded MSB sheets put the home club on Team 0; Team 1 bats in the top of the first.
  return { 0: 'home', 1: 'away' };
}

function parseCharacter(row, catalog) {
  const teamIndex = asNonNegativeInteger(row.Team, 'Team');
  if (teamIndex !== 0 && teamIndex !== 1) {
    throw new BoxScoreError('Each character must belong to Team 0 or Team 1.');
  }

  const rosterId = asNonNegativeInteger(row.RosterID, 'Roster ID');
  if (rosterId >= LINEUP_SIZE) {
    throw new BoxScoreError('Each team needs roster spots 0 through 8.');
  }

  if (row.CharID == null || String(row.CharID).trim() === '') {
    throw new BoxScoreError('Each character needs a CharID.');
  }

  const rawCharId = String(row.CharID).trim();
  const player = lookupPlayer(catalog, row.CharID);
  if (!player) {
    throw new BoxScoreError(`Unknown character "${rawCharId}" on the stat sheet.`);
  }

  const charId = player.code;
  const offense = asObject(row['Offensive Stats'], `${charId} offensive stats`);
  const defense = asObject(row['Defensive Stats'], `${charId} defensive stats`);

  return {
    teamIndex,
    rosterId,
    charId,
    playerId: player.id,
    playerName: player.name,
    playerImage: player.image || '',
    isCaptain: Boolean(asFlag(row.Captain)),
    atBats: readStat(offense, 'At Bats', `${charId} at bats`),
    hits: readStat(offense, 'Hits', `${charId} hits`),
    singles: readStat(offense, 'Singles', `${charId} singles`),
    doubles: readStat(offense, 'Doubles', `${charId} doubles`),
    triples: readStat(offense, 'Triples', `${charId} triples`),
    homeruns: readStat(offense, 'Homeruns', `${charId} home runs`),
    bunts: readStat(offense, 'Successful Bunts', `${charId} bunts`),
    sacFlys: readStat(offense, 'Sac Flys', `${charId} sac flies`),
    strikeouts: readStat(offense, 'Strikeouts', `${charId} strikeouts`),
    walks: readStat(offense, 'Walks (4 Balls)', `${charId} walks`),
    hitByPitch: readStat(offense, 'Walks (Hit)', `${charId} hit by pitch`),
    rbi: readStat(offense, 'RBI', `${charId} RBI`),
    stolenBases: readStat(offense, 'Bases Stolen', `${charId} stolen bases`),
    starHits: readStat(offense, 'Star Hits', `${charId} star hits`),
    wasPitcher: Boolean(asFlag(defense['Was Pitcher'])),
    battersFaced: readStat(defense, 'Batters Faced', `${charId} batters faced`),
    runsAllowed: readStat(defense, 'Runs Allowed', `${charId} runs allowed`),
    earnedRuns: readStat(defense, 'Earned Runs', `${charId} earned runs`),
    walksAllowed: readStat(defense, 'Batters Walked', `${charId} walks allowed`),
    hitsAllowed: readStat(defense, 'Hits Allowed', `${charId} hits allowed`),
    hrsAllowed: readStat(defense, 'HRs Allowed', `${charId} home runs allowed`),
    pitchesThrown: readStat(defense, 'Pitches Thrown', `${charId} pitches thrown`),
    stamina: readStat(defense, 'Stamina', `${charId} stamina`),
    strikeoutsPitched: readStat(defense, 'Strikeouts', `${charId} pitching strikeouts`),
    starPitches: readStat(defense, 'Star Pitches Thrown', `${charId} star pitches`),
    bigPlays: readStat(defense, 'Big Plays', `${charId} big plays`),
    outsPitched: readStat(defense, 'Outs Pitched', `${charId} outs pitched`),
  };
}

function emptyTotals() {
  return {
    at_bats: 0,
    hits: 0,
    doubles: 0,
    triples: 0,
    homeruns: 0,
    rbi: 0,
    walks: 0,
    strikeouts: 0,
    stolen_bases: 0,
    star_hits: 0,
  };
}

function addBattingTotals(totals, line) {
  totals.at_bats += line.at_bats;
  totals.hits += line.hits;
  totals.doubles += line.doubles;
  totals.triples += line.triples;
  totals.homeruns += line.homeruns;
  totals.rbi += line.rbi;
  totals.walks += line.walks;
  totals.strikeouts += line.strikeouts;
  totals.stolen_bases += line.stolen_bases;
  totals.star_hits += line.star_hits;
  return totals;
}

function battingAverage(hits, atBats) {
  if (!atBats) {
    return null;
  }
  return hits / atBats;
}

function formatBattingAverage(hits, atBats) {
  const average = battingAverage(hits, atBats);
  if (average == null) {
    return '—';
  }
  return average.toFixed(3).replace(/^0/, '');
}

function formatInningsPitched(outs) {
  const total = Number(outs) || 0;
  return `${Math.floor(total / 3)}.${total % 3}`;
}

function formatRate(value) {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(3).replace(/^0/, '');
}

function formatEra(value) {
  if (value == null || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(2);
}

function onBasePercentage(line) {
  const plateAppearances = line.at_bats + line.walks + line.hit_by_pitch + line.sac_flys;
  if (!plateAppearances) {
    return null;
  }
  return (line.hits + line.walks + line.hit_by_pitch) / plateAppearances;
}

function sluggingPercentage(line) {
  if (!line.at_bats) {
    return null;
  }
  const totalBases = line.singles + (line.doubles * 2) + (line.triples * 3) + (line.homeruns * 4);
  return totalBases / line.at_bats;
}

function earnedRunAverage(earnedRuns, outsPitched) {
  if (!outsPitched) {
    return null;
  }
  return (earnedRuns * 27) / outsPitched;
}

function walksHitsPerInning(walksAllowed, hitsAllowed, outsPitched) {
  if (!outsPitched) {
    return null;
  }
  return ((walksAllowed + hitsAllowed) * 3) / outsPitched;
}

function emptySeasonStats(player = {}) {
  return {
    player_id: player.player_id || player.id || '',
    player_name: player.player_name || player.name || '',
    player_image: player.player_image || player.image || '',
    char_id: player.char_id || player.code || '',
    games: 0,
    at_bats: 0,
    hits: 0,
    singles: 0,
    doubles: 0,
    triples: 0,
    homeruns: 0,
    bunts: 0,
    sac_flys: 0,
    strikeouts: 0,
    walks: 0,
    hit_by_pitch: 0,
    rbi: 0,
    stolen_bases: 0,
    star_hits: 0,
    pitching_games: 0,
    batters_faced: 0,
    runs_allowed: 0,
    earned_runs: 0,
    walks_allowed: 0,
    hits_allowed: 0,
    hrs_allowed: 0,
    pitches_thrown: 0,
    strikeouts_pitched: 0,
    star_pitches: 0,
    outs_pitched: 0,
  };
}

function addSeasonLine(stats, line) {
  const presented = presentLine(line);
  stats.player_id = stats.player_id || presented.player_id;
  stats.player_name = stats.player_name || presented.player_name;
  stats.player_image = stats.player_image || presented.player_image;
  stats.char_id = stats.char_id || presented.char_id;
  stats.games += 1;
  stats.at_bats += presented.at_bats;
  stats.hits += presented.hits;
  stats.singles += presented.singles;
  stats.doubles += presented.doubles;
  stats.triples += presented.triples;
  stats.homeruns += presented.homeruns;
  stats.bunts += presented.bunts;
  stats.sac_flys += presented.sac_flys;
  stats.strikeouts += presented.strikeouts;
  stats.walks += presented.walks;
  stats.hit_by_pitch += presented.hit_by_pitch;
  stats.rbi += presented.rbi;
  stats.stolen_bases += presented.stolen_bases;
  stats.star_hits += presented.star_hits;
  if (presented.was_pitcher) {
    stats.pitching_games += 1;
    stats.batters_faced += presented.batters_faced;
    stats.runs_allowed += presented.runs_allowed;
    stats.earned_runs += presented.earned_runs;
    stats.walks_allowed += presented.walks_allowed;
    stats.hits_allowed += presented.hits_allowed;
    stats.hrs_allowed += presented.hrs_allowed;
    stats.pitches_thrown += presented.pitches_thrown;
    stats.strikeouts_pitched += presented.strikeouts_pitched;
    stats.star_pitches += presented.star_pitches;
    stats.outs_pitched += presented.outs_pitched;
  }
  return stats;
}

function presentSeasonStats(stats) {
  const onBase = onBasePercentage(stats);
  const slugging = sluggingPercentage(stats);
  const ops = onBase == null || slugging == null ? null : onBase + slugging;
  const era = earnedRunAverage(stats.earned_runs, stats.outs_pitched);
  const whip = walksHitsPerInning(stats.walks_allowed, stats.hits_allowed, stats.outs_pitched);
  return {
    ...stats,
    batting_average: formatBattingAverage(stats.hits, stats.at_bats),
    on_base: formatRate(onBase),
    slugging: formatRate(slugging),
    ops: formatRate(ops),
    batting_average_value: battingAverage(stats.hits, stats.at_bats),
    on_base_value: onBase,
    slugging_value: slugging,
    ops_value: ops,
    innings_pitched: formatInningsPitched(stats.outs_pitched),
    era: formatEra(era),
    whip: formatEra(whip),
    era_value: era,
    whip_value: whip,
  };
}

function aggregatePlayerStats(lines) {
  const byPlayer = new Map();
  for (const line of lines || []) {
    const presented = presentLine(line);
    if (!presented.player_id) {
      continue;
    }
    if (!byPlayer.has(presented.player_id)) {
      byPlayer.set(presented.player_id, emptySeasonStats(presented));
    }
    addSeasonLine(byPlayer.get(presented.player_id), presented);
  }
  return [...byPlayer.values()]
    .map(presentSeasonStats)
    .sort((left, right) => left.player_name.localeCompare(right.player_name));
}

function presentLine(line) {
  return {
    roster_id: line.rosterId ?? line.roster_id,
    char_id: line.charId ?? line.char_id,
    player_id: line.playerId ?? line.player_id,
    player_name: line.playerName ?? line.player_name,
    player_image: line.playerImage ?? line.player_image ?? '',
    is_captain: Boolean(line.isCaptain ?? line.is_captain),
    at_bats: line.atBats ?? line.at_bats,
    hits: line.hits,
    singles: line.singles,
    doubles: line.doubles,
    triples: line.triples,
    homeruns: line.homeruns,
    bunts: line.bunts,
    sac_flys: line.sacFlys ?? line.sac_flys,
    strikeouts: line.strikeouts,
    walks: line.walks,
    hit_by_pitch: line.hitByPitch ?? line.hit_by_pitch,
    rbi: line.rbi,
    stolen_bases: line.stolenBases ?? line.stolen_bases,
    star_hits: line.starHits ?? line.star_hits,
    batting_average: formatBattingAverage(line.hits, line.atBats ?? line.at_bats),
    was_pitcher: Boolean(line.wasPitcher ?? line.was_pitcher),
    batters_faced: line.battersFaced ?? line.batters_faced,
    runs_allowed: line.runsAllowed ?? line.runs_allowed,
    earned_runs: line.earnedRuns ?? line.earned_runs,
    walks_allowed: line.walksAllowed ?? line.walks_allowed,
    hits_allowed: line.hitsAllowed ?? line.hits_allowed,
    hrs_allowed: line.hrsAllowed ?? line.hrs_allowed,
    pitches_thrown: line.pitchesThrown ?? line.pitches_thrown,
    stamina: line.stamina,
    strikeouts_pitched: line.strikeoutsPitched ?? line.strikeouts_pitched,
    star_pitches: line.starPitches ?? line.star_pitches,
    big_plays: line.bigPlays ?? line.big_plays,
    outs_pitched: line.outsPitched ?? line.outs_pitched,
    innings_pitched: formatInningsPitched(line.outsPitched ?? line.outs_pitched),
  };
}

function sideFromLines(lines) {
  const batting = [...lines]
    .sort((left, right) => left.roster_id - right.roster_id)
    .map((line) => presentLine(line));
  const pitching = batting.filter((line) => line.was_pitcher);
  const totals = batting.reduce((sum, line) => addBattingTotals(sum, line), emptyTotals());
  totals.batting_average = formatBattingAverage(totals.hits, totals.at_bats);
  return { batting, pitching, totals };
}

function parseGameStats(payload, players) {
  const game = asObject(payload, 'Stat sheet');
  const catalog = players instanceof Map ? players : playersByCode(players);
  const characters = characterEntries(game).map(({ row }) => parseCharacter(row, catalog));

  if (characters.length !== LINEUP_SIZE * 2) {
    throw new BoxScoreError('A stat sheet needs 9 characters for each team.');
  }

  const seen = new Set();
  for (const character of characters) {
    const key = `${character.teamIndex}:${character.rosterId}`;
    if (seen.has(key)) {
      throw new BoxScoreError('The stat sheet has a duplicate roster spot.');
    }
    seen.add(key);
  }

  for (const teamIndex of [0, 1]) {
    const rosterIds = characters
      .filter((character) => character.teamIndex === teamIndex)
      .map((character) => character.rosterId)
      .sort((left, right) => left - right);
    if (rosterIds.length !== LINEUP_SIZE || rosterIds.some((rosterId, index) => rosterId !== index)) {
      throw new BoxScoreError('Each team needs roster spots 0 through 8.');
    }
  }

  const sides = inferTeamSides(game, characters, catalog);
  const lines = characters.map((character) => ({
    ...character,
    side: sides[character.teamIndex],
  }));

  return {
    rioGameId: game.GameID == null ? null : String(game.GameID),
    startedAt: game['Date - Start'] == null ? null : String(game['Date - Start']),
    endedAt: game['Date - End'] == null ? null : String(game['Date - End']),
    stadium: game.StadiumID == null ? null : String(game.StadiumID),
    awayPlayerName: game['Away Player'] == null ? null : String(game['Away Player']),
    homePlayerName: game['Home Player'] == null ? null : String(game['Home Player']),
    awayScore: asNonNegativeInteger(game['Away Score'], 'Away score'),
    homeScore: asNonNegativeInteger(game['Home Score'], 'Home score'),
    inningsSelected: game['Innings Selected'] == null ? null : asNonNegativeInteger(game['Innings Selected'], 'Innings selected'),
    inningsPlayed: game['Innings Played'] == null ? null : asNonNegativeInteger(game['Innings Played'], 'Innings played'),
    lines,
    away: sideFromLines(lines.filter((line) => line.side === 'away')),
    home: sideFromLines(lines.filter((line) => line.side === 'home')),
  };
}

module.exports = {
  LINEUP_SIZE,
  BoxScoreError,
  RIO_CHARACTER_CODES,
  playersByCode,
  lookupPlayer,
  parseGameStats,
  presentLine,
  sideFromLines,
  formatBattingAverage,
  formatInningsPitched,
  formatRate,
  formatEra,
  emptySeasonStats,
  presentSeasonStats,
  aggregatePlayerStats,
};
