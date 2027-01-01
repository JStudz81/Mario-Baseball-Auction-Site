// database.js
const sqlite3 = require('sqlite3').verbose();
const { PLAYERS: players, STADIUMS: stadiums, BUDGET: budget, PATCHES: patches, LEAGUES: leagues } = require('./data.js');
const {
  TEAM_COUNT,
  PLAYOFF_TEAMS,
  regularSeasonGames,
  generateRegularSeasonSchedule,
  currentWeekFromSchedule,
  standingsFromSchedule,
  regularSeasonComplete,
  scheduleHasScores,
} = require('./schedule');
const {
  parseNonNegativeInteger,
  seedsFromStandings,
  createPlayoffGames,
  propagatePlayoffs,
  applyPlayoffScore,
  championFromGames,
  currentPlayoffRound,
  SLOT_LABELS,
} = require('./playoffs');
const {
  NOMINATION_SECONDS,
  nextNominationEndsAt,
  isBidLockedOut,
  bidCooldownRemainingMs,
} = require('./auction-timer');
const {
  MAX_CHARACTER_ROSTER,
  isCharacterRosterFull,
  nextNominatorId,
} = require('./auction-roster');
const {
  BoxScoreError,
  parseGameStats,
  presentLine,
  sideFromLines,
  aggregatePlayerStats,
  emptySeasonStats,
  presentSeasonStats,
} = require('./box-score');
const {
  SeasonArchiveError,
  parseSeasonArchivePayload,
  splitArchiveFantasyTeams,
  clubKey,
  parseIngameClub,
  slugName,
} = require('./season-archive');
const {
  parseStandingsArchivePayload,
  looksLikeStandingsPayload,
} = require('./standings-archive');

const DEFAULT_SEASON_ID = '2027';

let db;

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

class BidError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function ensureColumn(table, column, definition) {
  const cols = await all(`PRAGMA table_info(${table})`);
  if (!cols.some((col) => col.name === column)) {
    await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function normalizeLeagueId(leagueId) {
  return leagueId || 'Main';
}

function normalizeSeasonId(seasonId) {
  return seasonId || DEFAULT_SEASON_ID;
}

async function initDB() {
  db = new sqlite3.Database('sqlite.db');

  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    team TEXT NOT NULL,
    league_id TEXT NOT NULL DEFAULT 'Main',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await ensureColumn('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');

  await run(`CREATE TABLE IF NOT EXISTS auction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL,
    current_patch_level INTEGER DEFAULT 0,
    description TEXT,
    status TEXT DEFAULT 'available',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id TEXT NOT NULL,
    bidder TEXT NOT NULL,
    amount REAL NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await ensureColumn('bids', 'league_id', "TEXT NOT NULL DEFAULT 'Main'");
  await ensureColumn('bids', 'season_id', `TEXT NOT NULL DEFAULT '${DEFAULT_SEASON_ID}'`);

  await run('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, code TEXT, name TEXT, image TEXT)');
  await ensureColumn('players', 'kind', "TEXT NOT NULL DEFAULT 'character'");
  await run('CREATE TABLE IF NOT EXISTS patches (player_id TEXT, patch_description TEXT)');
  await run('CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY, label TEXT)');
  await run('CREATE TABLE IF NOT EXISTS seasons (id TEXT PRIMARY KEY, label TEXT NOT NULL, is_current INTEGER NOT NULL DEFAULT 0)');
  await run(`CREATE TABLE IF NOT EXISTS season_archives (
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    source_name TEXT,
    week_count INTEGER NOT NULL,
    player_count INTEGER NOT NULL,
    imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (league_id, season_id)
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_week_stats (
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    week INTEGER NOT NULL,
    player_id TEXT NOT NULL,
    char_id TEXT NOT NULL,
    team_label TEXT,
    fantasy_points REAL,
    at_bats INTEGER NOT NULL,
    hits INTEGER NOT NULL,
    singles INTEGER NOT NULL,
    doubles INTEGER NOT NULL,
    triples INTEGER NOT NULL,
    homeruns INTEGER NOT NULL,
    bunts INTEGER NOT NULL,
    sac_flys INTEGER NOT NULL,
    strikeouts INTEGER NOT NULL,
    walks INTEGER NOT NULL,
    hit_by_pitch INTEGER NOT NULL,
    rbi INTEGER NOT NULL,
    stolen_bases INTEGER NOT NULL,
    star_hits INTEGER NOT NULL,
    was_pitcher INTEGER NOT NULL DEFAULT 0,
    batters_faced INTEGER NOT NULL,
    runs_allowed INTEGER NOT NULL,
    earned_runs INTEGER NOT NULL,
    walks_allowed INTEGER NOT NULL,
    hits_allowed INTEGER NOT NULL,
    hrs_allowed INTEGER NOT NULL,
    pitches_thrown INTEGER NOT NULL,
    stamina INTEGER NOT NULL,
    strikeouts_pitched INTEGER NOT NULL,
    star_pitches INTEGER NOT NULL,
    big_plays INTEGER NOT NULL,
    outs_pitched INTEGER NOT NULL,
    errors INTEGER NOT NULL DEFAULT 0,
    UNIQUE (league_id, season_id, week, player_id)
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_teams (
    id TEXT PRIMARY KEY,
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    name TEXT NOT NULL,
    team TEXT,
    kind TEXT NOT NULL
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_rosters (
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    team_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    batting_order INTEGER,
    club TEXT,
    PRIMARY KEY (league_id, season_id, team_id, player_id)
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_archive_week_stats_league_season ON season_archive_week_stats(league_id, season_id)');
  await run('CREATE INDEX IF NOT EXISTS idx_archive_teams_league_season ON season_archive_teams(league_id, season_id, kind)');
  await run(`CREATE TABLE IF NOT EXISTS season_archive_standings (
    season_id TEXT PRIMARY KEY,
    source_name TEXT,
    imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_divisions (
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    id TEXT NOT NULL,
    label TEXT NOT NULL,
    regular_weeks INTEGER NOT NULL,
    champion_name TEXT,
    PRIMARY KEY (season_id, id)
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    division_id TEXT,
    week INTEGER NOT NULL,
    kind TEXT NOT NULL,
    slot TEXT,
    label TEXT,
    home_team_id TEXT NOT NULL,
    away_team_id TEXT NOT NULL,
    home_score REAL NOT NULL,
    away_score REAL NOT NULL
  )`);
  await run(`CREATE TABLE IF NOT EXISTS season_archive_standing_rows (
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    division_id TEXT NOT NULL,
    team_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    wins INTEGER NOT NULL,
    losses INTEGER NOT NULL,
    ties INTEGER NOT NULL,
    runs_for REAL NOT NULL,
    runs_against REAL NOT NULL,
    run_diff REAL NOT NULL,
    games_played INTEGER NOT NULL,
    win_pct REAL NOT NULL,
    streak TEXT,
    PRIMARY KEY (season_id, division_id, team_id)
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_archive_games_league_season ON season_archive_games(league_id, season_id, kind, week)');
  await run('CREATE TABLE IF NOT EXISTS managers (id TEXT PRIMARY KEY, name TEXT, team TEXT, color TEXT, league_id TEXT)');
  await ensureColumn('managers', 'user_id', 'INTEGER REFERENCES users(id)');
  await run('CREATE TABLE IF NOT EXISTS budget (amount REAL, manager_id TEXT)');
  await ensureColumn('budget', 'season_id', `TEXT NOT NULL DEFAULT '${DEFAULT_SEASON_ID}'`);

  await run(`CREATE TABLE IF NOT EXISTS auction_sessions (
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    nomination_enabled INTEGER NOT NULL DEFAULT 0,
    nominated_player_id TEXT,
    nomination_ends_at INTEGER,
    last_bid_at INTEGER,
    PRIMARY KEY (season_id, league_id)
  )`);
  await ensureColumn('auction_sessions', 'last_bid_at', 'INTEGER');
  await ensureColumn('auction_sessions', 'nominating_manager_id', 'TEXT');

  await run(`CREATE TABLE IF NOT EXISTS roster_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    manager_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    winning_amount REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'draft',
    draft_manager_id TEXT,
    position TEXT,
    is_captain INTEGER NOT NULL DEFAULT 0,
    batting_order INTEGER,
    UNIQUE (season_id, league_id, player_id)
  )`);

  await ensureColumn('roster_slots', 'draft_manager_id', 'TEXT');
  await ensureColumn('roster_slots', 'batting_order', 'INTEGER');
  await run(`
    UPDATE roster_slots
    SET draft_manager_id = COALESCE(
      (
        SELECT m.id
        FROM bids b
        JOIN managers m ON m.name = b.bidder AND lower(m.league_id) = lower(roster_slots.league_id)
        WHERE b.player_id = roster_slots.player_id
          AND b.league_id = roster_slots.league_id
          AND b.season_id = roster_slots.season_id
        ORDER BY b.id DESC
        LIMIT 1
      ),
      manager_id
    )
    WHERE draft_manager_id IS NULL OR draft_manager_id = '' OR source = 'trade'
  `);

  await run(`CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    from_manager_id TEXT NOT NULL,
    to_manager_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);

  await run(`CREATE TABLE IF NOT EXISTS schedule_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    season_id TEXT NOT NULL,
    league_id TEXT NOT NULL,
    week INTEGER NOT NULL,
    home_manager_id TEXT NOT NULL,
    away_manager_id TEXT NOT NULL,
    home_score INTEGER,
    away_score INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_schedule_league_season_week ON schedule_games(league_id, season_id, week)');

  await run(`CREATE TABLE IF NOT EXISTS game_box_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    schedule_game_id INTEGER NOT NULL UNIQUE,
    rio_game_id TEXT,
    started_at TEXT,
    ended_at TEXT,
    stadium TEXT,
    away_player_name TEXT,
    home_player_name TEXT,
    away_score INTEGER NOT NULL,
    home_score INTEGER NOT NULL,
    innings_selected INTEGER,
    innings_played INTEGER,
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_box_scores_league_season ON game_box_scores(league_id, season_id)');
  await run(`CREATE TABLE IF NOT EXISTS game_box_score_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    box_score_id INTEGER NOT NULL,
    side TEXT NOT NULL,
    team_index INTEGER NOT NULL,
    roster_id INTEGER NOT NULL,
    char_id TEXT NOT NULL,
    player_id TEXT NOT NULL,
    is_captain INTEGER NOT NULL DEFAULT 0,
    at_bats INTEGER NOT NULL,
    hits INTEGER NOT NULL,
    singles INTEGER NOT NULL,
    doubles INTEGER NOT NULL,
    triples INTEGER NOT NULL,
    homeruns INTEGER NOT NULL,
    bunts INTEGER NOT NULL,
    sac_flys INTEGER NOT NULL,
    strikeouts INTEGER NOT NULL,
    walks INTEGER NOT NULL,
    hit_by_pitch INTEGER NOT NULL,
    rbi INTEGER NOT NULL,
    stolen_bases INTEGER NOT NULL,
    star_hits INTEGER NOT NULL,
    was_pitcher INTEGER NOT NULL DEFAULT 0,
    batters_faced INTEGER NOT NULL,
    runs_allowed INTEGER NOT NULL,
    earned_runs INTEGER NOT NULL,
    walks_allowed INTEGER NOT NULL,
    hits_allowed INTEGER NOT NULL,
    hrs_allowed INTEGER NOT NULL,
    pitches_thrown INTEGER NOT NULL,
    stamina INTEGER NOT NULL,
    strikeouts_pitched INTEGER NOT NULL,
    star_pitches INTEGER NOT NULL,
    big_plays INTEGER NOT NULL,
    outs_pitched INTEGER NOT NULL,
    UNIQUE (box_score_id, side, roster_id)
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_box_score_lines_box ON game_box_score_lines(box_score_id)');

  await run(`CREATE TABLE IF NOT EXISTS playoff_brackets (
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (league_id, season_id)
  )`);
  await run(`CREATE TABLE IF NOT EXISTS playoff_seeds (
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    seed INTEGER NOT NULL,
    manager_id TEXT NOT NULL,
    PRIMARY KEY (league_id, season_id, seed)
  )`);
  await run(`CREATE TABLE IF NOT EXISTS playoff_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    league_id TEXT NOT NULL,
    season_id TEXT NOT NULL,
    slot TEXT NOT NULL,
    home_manager_id TEXT,
    away_manager_id TEXT,
    home_seed INTEGER,
    away_seed INTEGER,
    home_score INTEGER,
    away_score INTEGER,
    UNIQUE (league_id, season_id, slot)
  )`);
  await run('CREATE INDEX IF NOT EXISTS idx_playoff_games_league_season ON playoff_games(league_id, season_id)');

  await run(`INSERT INTO seasons (id, label, is_current) VALUES (?, ?, 1)
    ON CONFLICT(id) DO NOTHING`, [DEFAULT_SEASON_ID, DEFAULT_SEASON_ID]);
  await run(`INSERT INTO seasons (id, label, is_current) VALUES ('2026', '2026', 0)
    ON CONFLICT(id) DO NOTHING`);

  await run(`DELETE FROM budget WHERE rowid NOT IN (
    SELECT MIN(rowid) FROM budget GROUP BY manager_id, season_id
  )`);
  await run('DROP INDEX IF EXISTS idx_budget_manager');
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_manager_season ON budget(manager_id, season_id)');

  const existingManagers = await all(`
    SELECT m.id FROM managers m
    WHERE NOT EXISTS (
      SELECT 1 FROM budget b WHERE b.manager_id = m.id AND b.season_id = ?
    )
  `, [DEFAULT_SEASON_ID]);
  for (const manager of existingManagers) {
    await run('INSERT OR IGNORE INTO budget (amount, manager_id, season_id) VALUES (?, ?, ?)', [
      budget,
      manager.id,
      DEFAULT_SEASON_ID,
    ]);
  }

  await run(`DELETE FROM patches WHERE rowid NOT IN (
    SELECT MIN(rowid) FROM patches GROUP BY player_id
  )`);
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_patches_player ON patches(player_id)');

  for (const player of players) {
    await run(
      `INSERT INTO players (id, code, name, image, kind) VALUES (?, ?, ?, ?, 'character')
       ON CONFLICT(id) DO UPDATE SET code = excluded.code, name = excluded.name, image = excluded.image, kind = 'character'`,
      [player.id, player.code, player.name, player.image]
    );
  }

  for (const stadium of stadiums) {
    await run(
      `INSERT INTO players (id, code, name, image, kind) VALUES (?, ?, ?, ?, 'stadium')
       ON CONFLICT(id) DO UPDATE SET code = excluded.code, name = excluded.name, image = excluded.image, kind = 'stadium'`,
      [stadium.id, stadium.code, stadium.name, stadium.image]
    );
  }

  for (const [playerId, description] of Object.entries(patches)) {
    await run(
      'INSERT INTO patches (player_id, patch_description) VALUES (?, ?) ON CONFLICT(player_id) DO NOTHING',
      [playerId, description]
    );
  }

  for (const league of leagues) {
    await run(
      'INSERT INTO leagues (id, label) VALUES (?, ?) ON CONFLICT(id) DO NOTHING',
      [league.id, league.label]
    );
    for (const manager of league.managers) {
      await run(
        'INSERT INTO managers (id, name, team, color, league_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
        [manager.id, manager.name, manager.team, manager.color, league.id]
      );
      await run(
        'INSERT INTO budget (amount, manager_id, season_id) VALUES (?, ?, ?) ON CONFLICT(manager_id, season_id) DO NOTHING',
        [budget, manager.id, DEFAULT_SEASON_ID]
      );
    }
  }

  await run(`
    INSERT INTO managers (id, name, team, league_id, user_id)
    SELECT 'user-' || u.id, u.username, u.team, u.league_id, u.id
    FROM users u
    WHERE NOT EXISTS (SELECT 1 FROM managers m WHERE m.user_id = u.id)
  `);
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_managers_user ON managers(user_id)');

  const admin = await get('SELECT id FROM users WHERE is_admin = 1 LIMIT 1');
  if (!admin) {
    const firstUser = await get('SELECT id FROM users ORDER BY id ASC LIMIT 1');
    if (firstUser) {
      await run('UPDATE users SET is_admin = 1 WHERE id = ?', [firstUser.id]);
    }
  }

  const allLeagues = await all('SELECT id FROM leagues');
  const allSeasons = await all('SELECT id FROM seasons');
  for (const season of allSeasons) {
    for (const league of allLeagues) {
      await ensureAuctionSession(season.id, league.id);
    }
  }
}

async function queryDB(sql, params) {
  return all(sql, params);
}

async function ensureAuctionSession(seasonId, leagueId) {
  await run(
    `INSERT INTO auction_sessions (season_id, league_id, status, nomination_enabled)
     VALUES (?, ?, 'open', 0)
     ON CONFLICT(season_id, league_id) DO NOTHING`,
    [normalizeSeasonId(seasonId), normalizeLeagueId(leagueId)]
  );
}

async function getAuctionSession(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  await ensureAuctionSession(season, league);
  return get(
    'SELECT * FROM auction_sessions WHERE season_id = ? AND league_id = ?',
    [season, league]
  );
}

async function createAuctionItem(player_id, current_patch_level = 0, description = '', status = 'available') {
  return new Promise((resolve, reject) => {
    db.run(
      'INSERT INTO auction_items (player_id, current_patch_level, description, status) VALUES (?, ?, ?, ?)',
      [player_id, current_patch_level, description, status],
      function (err) {
        if (err) return reject(err);
        resolve({ id: this.lastID, player_id, current_patch_level, description, status });
      }
    );
  });
}

const AUCTION_ITEM_FIELDS = new Set(['player_id', 'current_patch_level', 'description', 'status']);

async function updateAuctionItem(id, updates) {
  const fields = [];
  const values = [];

  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined && value !== null && AUCTION_ITEM_FIELDS.has(key)) {
      fields.push(`${key} = ?`);
      values.push(value);
    }
  }

  if (fields.length === 0) {
    throw new Error('No fields to update');
  }

  return new Promise((resolve, reject) => {
    db.run(`UPDATE auction_items SET ${fields.join(', ')} WHERE id = ?`,
      [...values, id],
      function (err) {
        if (err) return reject(err);
        resolve(this.changes > 0 ? updates : null);
      }
    );
  });
}

async function deleteAuctionItem(id) {
  return new Promise((resolve, reject) => {
    db.run('DELETE FROM auction_items WHERE id = ?', [id], function (err) {
      if (err) return reject(err);
      resolve(this.changes > 0 ? { id } : null);
    });
  });
}

async function getAuctionItems(page = 1, limit = 100) {
  const offset = (page - 1) * limit;
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM auction_items ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [limit, offset],
      (err, rows) => {
        if (err) return reject(err);
        db.get('SELECT COUNT(*) as total FROM auction_items', [], (err, count) => {
          if (err) return reject(err);
          resolve({ items: rows, total: count.total, page, limit });
        });
      }
    );
  });
}

async function getAuctionItemById(id) {
  return new Promise((resolve, reject) => {
    db.get('SELECT * FROM auction_items WHERE id = ?', [id], (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}

async function createBid(player_id, bidder, amount, league_id = 'Main', season_id = DEFAULT_SEASON_ID) {
  const result = await run(
    'INSERT INTO bids (player_id, bidder, amount, league_id, season_id) VALUES (?, ?, ?, ?, ?)',
    [player_id, bidder, amount, league_id, season_id]
  );
  return { id: result.lastID, player_id, bidder, amount, league_id, season_id };
}

async function getBidHistory(player_id = null, league_id = null, season_id = null) {
  const clauses = [];
  const params = [];
  if (player_id) {
    clauses.push('player_id = ?');
    params.push(player_id);
  }
  if (league_id) {
    clauses.push('league_id = ?');
    params.push(normalizeLeagueId(league_id));
  }
  if (season_id) {
    clauses.push('season_id = ?');
    params.push(normalizeSeasonId(season_id));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return all(`SELECT * FROM bids ${where} ORDER BY id DESC`, params);
}

async function getLatestBid(player_id, league_id = 'Main', season_id = DEFAULT_SEASON_ID) {
  return get(
    'SELECT * FROM bids WHERE player_id = ? AND league_id = ? AND season_id = ? ORDER BY id DESC LIMIT 1',
    [player_id, normalizeLeagueId(league_id), normalizeSeasonId(season_id)]
  );
}

function mapPlayerRow(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    image: row.image,
    bidder: row.bidder || null,
    amount: Number(row.amount) || 0,
    locked: Boolean(row.locked),
    owner: row.owner || null,
    owner_id: row.owner_id || null,
    winning_amount: row.winning_amount == null ? null : Number(row.winning_amount),
    position: row.position || null,
    is_captain: Boolean(row.is_captain),
    batting_order: row.batting_order == null ? null : Number(row.batting_order),
    source: row.source || null,
    kind: row.kind === 'stadium' ? 'stadium' : 'character',
    patch_description: row.patch_description || null,
  };
}

function isStadium(player) {
  return player?.kind === 'stadium';
}

function isMainLeague(leagueId) {
  return String(leagueId || '').toLowerCase() === 'main';
}

function assertStadiumAllowed(player, league) {
  if (isStadium(player) && !isMainLeague(league)) {
    throw new BidError('Stadiums are only auctioned in Main', 400);
  }
}

const FIELD_POSITIONS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const FIELD_POSITION_ALIASES = {
  P: 'P',
  PITCHER: 'P',
  C: 'C',
  CATCHER: 'C',
  '1B': '1B',
  FIRST: '1B',
  '2B': '2B',
  SECOND: '2B',
  '3B': '3B',
  THIRD: '3B',
  SS: 'SS',
  SHORT: 'SS',
  SHORTSTOP: 'SS',
  LF: 'LF',
  CF: 'CF',
  RF: 'RF',
};

function normalizeFieldPosition(value) {
  if (value == null || value === '') {
    return null;
  }
  const key = String(value).trim().toUpperCase().replace(/\s+/g, ' ');
  return FIELD_POSITION_ALIASES[key] || (FIELD_POSITIONS.includes(key) ? key : null);
}

async function nextBattingOrder(league, season, managerId) {
  const row = await get(
    `SELECT COALESCE(MAX(r.batting_order), 0) AS max_order
     FROM roster_slots r
     JOIN players p ON p.id = r.player_id
     WHERE r.league_id = ? AND r.season_id = ? AND r.manager_id = ?
       AND COALESCE(p.kind, 'character') != 'stadium'`,
    [league, season, managerId]
  );
  return (Number(row?.max_order) || 0) + 1;
}

async function compactBattingOrders(league, season, managerId) {
  const slots = await all(
    `SELECT r.id, r.batting_order
     FROM roster_slots r
     JOIN players p ON p.id = r.player_id
     WHERE r.league_id = ? AND r.season_id = ? AND r.manager_id = ?
       AND COALESCE(p.kind, 'character') != 'stadium'
     ORDER BY CASE WHEN r.batting_order IS NULL THEN 1 ELSE 0 END, r.batting_order, r.id`,
    [league, season, managerId]
  );
  const alreadyCompact = slots.every((slot, index) => Number(slot.batting_order) === index + 1);
  if (alreadyCompact) {
    return;
  }
  for (let index = 0; index < slots.length; index += 1) {
    await run('UPDATE roster_slots SET batting_order = ? WHERE id = ?', [index + 1, slots[index].id]);
  }
}

async function getPlayersForLeague(league_id = 'Main', season_id = DEFAULT_SEASON_ID) {
  const league = normalizeLeagueId(league_id);
  const season = normalizeSeasonId(season_id);
  const rows = await all(
    `SELECT p.id, p.code, p.name, p.image, p.kind,
            b.bidder AS bidder,
            COALESCE(b.amount, 0) AS amount,
            CASE WHEN r.player_id IS NOT NULL THEN 1 ELSE 0 END AS locked,
            m.name AS owner,
            r.manager_id AS owner_id,
            r.winning_amount AS winning_amount,
            r.position AS position,
            r.is_captain AS is_captain,
            r.batting_order AS batting_order,
            r.source AS source,
            pt.patch_description AS patch_description
     FROM players p
     LEFT JOIN bids b ON b.id = (
       SELECT id FROM bids
       WHERE player_id = p.id AND league_id = ? AND season_id = ?
       ORDER BY id DESC
       LIMIT 1
     )
     LEFT JOIN roster_slots r
       ON r.player_id = p.id AND r.league_id = ? AND r.season_id = ?
     LEFT JOIN managers m ON m.id = r.manager_id
     LEFT JOIN patches pt ON pt.player_id = p.id
     WHERE COALESCE(p.kind, 'character') != 'stadium' OR lower(?) = 'main'
     ORDER BY CASE WHEN COALESCE(p.kind, 'character') = 'stadium' THEN 1 ELSE 0 END, p.name`,
    [league, season, league, season, league]
  );
  return rows.map(mapPlayerRow);
}

async function withTransaction(work) {
  await run('BEGIN IMMEDIATE');
  try {
    const result = await work();
    await run('COMMIT');
    return result;
  } catch (error) {
    await run('ROLLBACK');
    throw error;
  }
}

async function getManagerSpent(managerName, leagueId, seasonId, exceptPlayerId = null) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const locked = await get(
    `SELECT COALESCE(SUM(r.winning_amount), 0) AS spent
     FROM roster_slots r
     JOIN managers m ON m.id = COALESCE(r.draft_manager_id, r.manager_id)
     WHERE r.league_id = ? AND r.season_id = ? AND m.name = ?
       AND (? IS NULL OR r.player_id != ?)`,
    [league, season, managerName, exceptPlayerId, exceptPlayerId]
  );
  const live = await get(
    `SELECT COALESCE(SUM(b.amount), 0) AS spent
     FROM bids b
     WHERE b.league_id = ?
       AND b.season_id = ?
       AND b.bidder = ?
       AND (? IS NULL OR b.player_id != ?)
       AND b.id = (
         SELECT MAX(id) FROM bids
         WHERE league_id = b.league_id AND season_id = b.season_id AND player_id = b.player_id
       )
       AND NOT EXISTS (
         SELECT 1 FROM roster_slots r
         WHERE r.league_id = b.league_id AND r.season_id = b.season_id AND r.player_id = b.player_id
       )`,
    [league, season, managerName, exceptPlayerId, exceptPlayerId]
  );
  return (Number(locked?.spent) || 0) + (Number(live?.spent) || 0);
}

async function getManagerCharacterCount(managerId, managerName, leagueId, seasonId, exceptPlayerId = null) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const locked = await get(
    `SELECT COUNT(*) AS count
     FROM roster_slots r
     JOIN players p ON p.id = r.player_id
     WHERE r.league_id = ? AND r.season_id = ? AND r.manager_id = ?
       AND COALESCE(p.kind, 'character') != 'stadium'
       AND (? IS NULL OR r.player_id != ?)`,
    [league, season, managerId, exceptPlayerId, exceptPlayerId]
  );
  const live = await get(
    `SELECT COUNT(*) AS count
     FROM bids b
     JOIN players p ON p.id = b.player_id
     WHERE b.league_id = ?
       AND b.season_id = ?
       AND b.bidder = ?
       AND COALESCE(p.kind, 'character') != 'stadium'
       AND (? IS NULL OR b.player_id != ?)
       AND b.id = (
         SELECT MAX(id) FROM bids
         WHERE league_id = b.league_id AND season_id = b.season_id AND player_id = b.player_id
       )
       AND NOT EXISTS (
         SELECT 1 FROM roster_slots r
         WHERE r.league_id = b.league_id AND r.season_id = b.season_id AND r.player_id = b.player_id
       )`,
    [league, season, managerName, exceptPlayerId, exceptPlayerId]
  );
  return (Number(locked?.count) || 0) + (Number(live?.count) || 0);
}

async function eligibleNominatorIds(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const managers = await getManagersByLeague(league);
  const eligible = [];
  for (const manager of managers) {
    const count = await getManagerCharacterCount(manager.id, manager.name, league, season);
    if (!isCharacterRosterFull(count)) {
      eligible.push(manager.id);
    }
  }
  return eligible;
}

async function setNominatingManager(leagueId, seasonId, managerId) {
  await run(
    `UPDATE auction_sessions
     SET nominating_manager_id = ?
     WHERE season_id = ? AND league_id = ?`,
    [managerId || null, normalizeSeasonId(seasonId), normalizeLeagueId(leagueId)]
  );
}

async function ensureNominatingManager(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  if (!session.nomination_enabled) {
    return null;
  }
  const managers = await getManagersByLeague(league);
  const eligible = await eligibleNominatorIds(league, season);
  if (session.nominating_manager_id && eligible.some((id) => String(id) === String(session.nominating_manager_id))) {
    return session.nominating_manager_id;
  }
  const nextId = nextNominatorId(managers, session.nominating_manager_id, eligible);
  await setNominatingManager(league, season, nextId);
  return nextId;
}

async function advanceNominatingManager(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  if (!session.nomination_enabled) {
    await setNominatingManager(league, season, null);
    return null;
  }
  const managers = await getManagersByLeague(league);
  const eligible = await eligibleNominatorIds(league, season);
  const nextId = nextNominatorId(managers, session.nominating_manager_id, eligible);
  await setNominatingManager(league, season, nextId);
  return nextId;
}

async function placeValidatedBid({ playerId, bidder, amount, leagueId = 'Main', seasonId = DEFAULT_SEASON_ID }) {
  return withTransaction(() => placeValidatedBidUnlocked({ playerId, bidder, amount, leagueId, seasonId }));
}

async function placeValidatedBidUnlocked({ playerId, bidder, amount, leagueId = 'Main', seasonId = DEFAULT_SEASON_ID }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);

  if (session.status === 'locked') {
    throw new BidError('This draft is locked', 400);
  }

  const player = await get('SELECT * FROM players WHERE id = ?', [playerId]);
  if (!player) {
    throw new BidError('Player not found', 404);
  }
  assertStadiumAllowed(player, league);

  if (isBidLockedOut(session.last_bid_at)) {
    throw new BidError('Wait 1 second before placing another bid', 429);
  }

  const locked = await get(
    'SELECT player_id FROM roster_slots WHERE player_id = ? AND league_id = ? AND season_id = ?',
    [playerId, league, season]
  );
  if (locked) {
    throw new BidError(`${player.name} is locked`, 400);
  }

  if (session.nomination_enabled) {
    if (!session.nominated_player_id) {
      throw new BidError('No player is currently on the block', 400);
    }
    if (session.nominated_player_id !== playerId) {
      throw new BidError('Only the nominated player can be bid on', 400);
    }
    if (session.nomination_ends_at && Date.now() >= Number(session.nomination_ends_at)) {
      throw new BidError('Bidding for this player has ended', 400);
    }
  }

  const manager = await get(
    'SELECT * FROM managers WHERE name = ? AND lower(league_id) = lower(?)',
    [bidder, league]
  );
  if (!manager) {
    throw new BidError('That manager is not in this league', 400);
  }

  const current = await getLatestBid(playerId, league, season);
  const currentAmount = current ? Number(current.amount) : 0;
  const currentBidder = current ? current.bidder : null;

  if (currentBidder && currentBidder === bidder) {
    throw new BidError(`${bidder} already holds ${player.name}`, 400);
  }
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= currentAmount) {
    const minimum = currentAmount + 1;
    throw new BidError(`Bid must be a whole dollar amount of at least $${minimum}`, 400);
  }

  const budgetRow = await get(
    'SELECT amount FROM budget WHERE manager_id = ? AND season_id = ?',
    [manager.id, season]
  );
  const cap = Number(budgetRow?.amount) || 0;
  const spent = await getManagerSpent(bidder, league, season, playerId);
  if (spent + amount > cap) {
    const remaining = Math.max(0, cap - spent);
    throw new BidError(`${bidder} has $${remaining} left. This bid does not fit.`, 400);
  }

  if (!isStadium(player)) {
    const rosterCount = await getManagerCharacterCount(manager.id, bidder, league, season, playerId);
    if (isCharacterRosterFull(rosterCount)) {
      throw new BidError(
        `${bidder} already has a full roster of ${MAX_CHARACTER_ROSTER} characters (lineup plus bench).`,
        400
      );
    }
  }

  const bid = await createBid(playerId, bidder, amount, league, season);
  const now = Date.now();
  const nextEndsAt = session.nomination_enabled && session.nominated_player_id === playerId
    ? nextNominationEndsAt(session.nomination_ends_at, now)
    : session.nomination_ends_at;

  await run(
    `UPDATE auction_sessions
     SET last_bid_at = ?, nomination_ends_at = ?
     WHERE season_id = ? AND league_id = ?`,
    [now, nextEndsAt, season, league]
  );

  return {
    bid,
    player: {
      id: player.id,
      code: player.code,
      name: player.name,
      image: player.image,
      bidder,
      amount,
      locked: false,
    },
    remaining: cap - spent - amount,
    budget: cap,
  };
}

async function getArchiveTeams(league, season, kind = 'fantasy') {
  return all(
    `SELECT id, name, team, league_id, season_id, kind
     FROM season_archive_teams
     WHERE league_id = ? AND season_id = ? AND kind = ?
     ORDER BY name`,
    [league, season, kind]
  );
}

async function getArchiveLeagueTeams(league, season) {
  if (await hasStandingsArchive(season)) {
    const standingTeams = await all(
      `SELECT DISTINCT t.id, t.name, t.team, t.league_id, t.season_id, t.kind
       FROM season_archive_standing_rows r
       JOIN season_archive_teams t ON t.id = r.team_id
       WHERE r.league_id = ? AND r.season_id = ?
       ORDER BY t.name`,
      [league, season]
    );
    if (standingTeams.length) {
      return standingTeams;
    }
  }
  return all(
    `SELECT id, name, team, league_id, season_id, kind
     FROM season_archive_teams
     WHERE league_id = ? AND season_id = ? AND kind IN ('fantasy', 'manager')
     ORDER BY name`,
    [league, season]
  );
}

async function hasStandingsArchive(season) {
  const row = await get(
    'SELECT season_id FROM season_archive_standings WHERE season_id = ?',
    [season]
  );
  return Boolean(row);
}

async function hasSeasonArchive(league, season) {
  const row = await get(
    'SELECT league_id FROM season_archives WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  return Boolean(row);
}

async function getManagersByLeague(league_id = 'Main', season_id = null) {
  const league = normalizeLeagueId(league_id);
  if (season_id) {
    const season = normalizeSeasonId(season_id);
    const archived = await getArchiveLeagueTeams(league, season);
    if (archived.length) {
      return archived.map((team) => ({
        id: team.id,
        name: team.name,
        team: team.team || team.name,
        color: null,
        league_id: team.league_id,
      }));
    }
  }
  return all(
    `SELECT id, name, team, color, league_id
     FROM managers
     WHERE lower(league_id) = lower(?)
     ORDER BY name`,
    [league]
  );
}

async function getBudgetRows(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  return all(
    `SELECT b.amount, b.manager_id, b.season_id, m.name AS manager_name, m.team AS team_name, m.league_id
     FROM budget b
     JOIN managers m ON m.id = b.manager_id
     WHERE lower(m.league_id) = lower(?) AND b.season_id = ?`,
    [league, season]
  );
}

async function getUserById(userId) {
  return get(
    'SELECT id, username, team, league_id, is_admin FROM users WHERE id = ?',
    [userId]
  );
}

async function getManagerForUser(userId) {
  return get('SELECT * FROM managers WHERE user_id = ?', [userId]);
}

async function lockPlayer({ playerId, leagueId, seasonId }) {
  return withTransaction(async () => {
    const league = normalizeLeagueId(leagueId);
    const season = normalizeSeasonId(seasonId);
    const player = await get('SELECT * FROM players WHERE id = ?', [playerId]);
    if (!player) {
      throw new BidError('Player not found', 404);
    }
    assertStadiumAllowed(player, league);

    const existing = await get(
      'SELECT * FROM roster_slots WHERE player_id = ? AND league_id = ? AND season_id = ?',
      [playerId, league, season]
    );
    if (existing) {
      return { alreadyLocked: true, slot: existing };
    }

    const current = await getLatestBid(playerId, league, season);
    if (!current) {
      throw new BidError(`${player.name} has no winning bid to lock`, 400);
    }

    const manager = await get(
      'SELECT * FROM managers WHERE name = ? AND lower(league_id) = lower(?)',
      [current.bidder, league]
    );
    if (!manager) {
      throw new BidError('Winning manager was not found', 400);
    }

    const battingOrder = isStadium(player) ? null : await nextBattingOrder(league, season, manager.id);
    await run(
      `INSERT INTO roster_slots (season_id, league_id, manager_id, draft_manager_id, player_id, winning_amount, source, batting_order)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?)`,
      [season, league, manager.id, manager.id, playerId, Number(current.amount), battingOrder]
    );

    const session = await getAuctionSession(league, season);
    if (session.nominated_player_id === playerId) {
      await run(
        `UPDATE auction_sessions
         SET nominated_player_id = NULL, nomination_ends_at = NULL
         WHERE season_id = ? AND league_id = ?`,
        [season, league]
      );
      await advanceNominatingManager(league, season);
    }

    return {
      alreadyLocked: false,
      slot: {
        player_id: playerId,
        manager_id: manager.id,
        manager_name: manager.name,
        winning_amount: Number(current.amount),
      },
    };
  });
}

async function lockDraft({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const playersForLeague = await getPlayersForLeague(league, season);
  const locked = [];
  for (const player of playersForLeague) {
    if (!player.locked && player.bidder) {
      const result = await lockPlayer({ playerId: player.id, leagueId: league, seasonId: season });
      locked.push(result.slot);
    }
  }
  await run(
    `UPDATE auction_sessions
     SET status = 'locked', nomination_enabled = 0, nominated_player_id = NULL, nomination_ends_at = NULL,
         last_bid_at = NULL, nominating_manager_id = NULL
     WHERE season_id = ? AND league_id = ?`,
    [season, league]
  );
  return { lockedCount: locked.length, locked };
}

async function unlockDraft({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  await run(
    `UPDATE auction_sessions SET status = 'open' WHERE season_id = ? AND league_id = ?`,
    [season, league]
  );
  return getAuctionSession(league, season);
}

async function getArchiveRoster({ league, season, managerId = null, managerName = null }) {
  let team = null;
  if (managerId) {
    team = await get(
      `SELECT * FROM season_archive_teams
       WHERE id = ? AND league_id = ? AND season_id = ?`,
      [managerId, league, season]
    );
  } else if (managerName) {
    team = await get(
      `SELECT * FROM season_archive_teams
       WHERE league_id = ? AND season_id = ? AND kind IN ('fantasy', 'manager')
         AND (lower(name) = lower(?) OR lower(team) = lower(?))`,
      [league, season, managerName, managerName]
    );
  }
  if (!team) {
    return { manager: null, players: [] };
  }

  const rows = await all(
    `SELECT p.id, p.code, p.name, p.image, p.kind,
            r.batting_order, r.club, t.id AS owner_id, t.name AS owner
     FROM season_archive_rosters r
     JOIN season_archive_teams t ON t.id = r.team_id
     JOIN players p ON p.id = r.player_id
     WHERE r.league_id = ? AND r.season_id = ? AND r.team_id = ?
     ORDER BY CASE WHEN r.batting_order IS NULL THEN 1 ELSE 0 END, r.batting_order, p.name`,
    [league, season, team.id]
  );

  return {
    manager: {
      id: team.id,
      name: team.name,
      team: team.team || team.name,
      color: null,
      league_id: team.league_id,
    },
    players: rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      image: row.image || '',
      kind: row.kind || 'character',
      bidder: null,
      amount: 0,
      locked: true,
      owner: row.owner,
      owner_id: row.owner_id,
      winning_amount: null,
      position: null,
      is_captain: false,
      batting_order: row.batting_order == null ? null : Number(row.batting_order),
      source: 'archive',
      holder: row.owner,
      club: row.club || null,
      patch_description: null,
    })),
  };
}

async function getRoster({ leagueId, seasonId, managerId = null, managerName = null }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasSeasonArchive(league, season)) {
    return getArchiveRoster({ league, season, managerId, managerName });
  }
  let manager = null;
  if (managerId) {
    manager = await get('SELECT * FROM managers WHERE id = ?', [managerId]);
  } else if (managerName) {
    manager = await get(
      'SELECT * FROM managers WHERE name = ? AND lower(league_id) = lower(?)',
      [managerName, league]
    );
  }

  if (manager) {
    await compactBattingOrders(league, season, manager.id);
  }

  const playersForLeague = await getPlayersForLeague(league, season);
  const roster = playersForLeague.filter((player) => {
    if (player.locked) {
      if (!manager) return true;
      return player.owner_id === manager.id || player.owner === manager.name;
    }
    if (!player.bidder) return false;
    if (!manager) return true;
    return player.bidder === manager.name;
  }).map((player) => ({
    ...player,
    amount: player.locked ? Number(player.winning_amount) || 0 : player.amount,
    holder: player.locked ? player.owner : player.bidder,
    position: player.locked ? (normalizeFieldPosition(player.position) || player.position || null) : player.position,
  })).sort((a, b) => {
    if (a.locked !== b.locked) {
      return Number(b.locked) - Number(a.locked);
    }
    const orderA = a.batting_order == null ? Number.MAX_SAFE_INTEGER : a.batting_order;
    const orderB = b.batting_order == null ? Number.MAX_SAFE_INTEGER : b.batting_order;
    return orderA - orderB || String(a.name).localeCompare(String(b.name));
  });

  return { manager, players: roster };
}

async function setRosterRole({ leagueId, seasonId, playerId, position, isCaptain, actorManagerId, isAdmin }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const slot = await get(
    'SELECT * FROM roster_slots WHERE player_id = ? AND league_id = ? AND season_id = ?',
    [playerId, league, season]
  );
  if (!slot) {
    throw new BidError('That player is not on a locked roster yet', 400);
  }
  const player = await get('SELECT * FROM players WHERE id = ?', [playerId]);
  if (isStadium(player)) {
    throw new BidError('Stadiums cannot be assigned a position or captain role', 400);
  }
  if (!isAdmin && slot.manager_id !== actorManagerId) {
    throw new BidError('You can only edit your own roster roles', 403);
  }

  await withTransaction(async () => {
    if (isCaptain) {
      await run(
        `UPDATE roster_slots SET is_captain = 0
         WHERE league_id = ? AND season_id = ? AND manager_id = ?`,
        [league, season, slot.manager_id]
      );
    }
    await run(
      `UPDATE roster_slots
       SET position = COALESCE(?, position),
           is_captain = COALESCE(?, is_captain)
       WHERE id = ?`,
      [
        position === undefined ? null : position,
        isCaptain === undefined ? null : (isCaptain ? 1 : 0),
        slot.id,
      ]
    );
  });

  return get(
    `SELECT r.*, m.name AS owner, p.name AS player_name
     FROM roster_slots r
     JOIN managers m ON m.id = r.manager_id
     JOIN players p ON p.id = r.player_id
     WHERE r.id = ?`,
    [slot.id]
  );
}

async function setRosterLineup({
  leagueId,
  seasonId,
  managerId = null,
  managerName = null,
  battingOrder,
  positions,
  actorManagerId,
  isAdmin,
}) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  let manager = null;
  if (managerId) {
    manager = await get('SELECT * FROM managers WHERE id = ?', [managerId]);
  } else if (managerName) {
    manager = await get(
      'SELECT * FROM managers WHERE name = ? AND lower(league_id) = lower(?)',
      [managerName, league]
    );
  }
  if (!manager) {
    throw new BidError('Team not found', 404);
  }
  if (!isAdmin && manager.id !== actorManagerId) {
    throw new BidError('You can only edit your own roster lineup', 403);
  }
  if (!Array.isArray(battingOrder)) {
    throw new BidError('Batting order must be a list of player ids', 400);
  }

  const slots = await all(
    `SELECT r.*
     FROM roster_slots r
     JOIN players p ON p.id = r.player_id
     WHERE r.league_id = ? AND r.season_id = ? AND r.manager_id = ?
       AND COALESCE(p.kind, 'character') != 'stadium'`,
    [league, season, manager.id]
  );
  const slotIds = new Set(slots.map((slot) => String(slot.player_id)));
  const orderedIds = battingOrder.map((id) => String(id));
  if (orderedIds.length !== slotIds.size || orderedIds.some((id) => !slotIds.has(id)) || new Set(orderedIds).size !== orderedIds.length) {
    throw new BidError('Batting order must include each locked character once', 400);
  }

  const assignment = positions && typeof positions === 'object' ? positions : {};
  const usedSpots = new Set();
  const nextPositions = {};
  for (const playerId of orderedIds) {
    const raw = Object.prototype.hasOwnProperty.call(assignment, playerId) ? assignment[playerId] : undefined;
    const position = raw === undefined ? undefined : normalizeFieldPosition(raw);
    if (raw != null && raw !== '' && !position) {
      throw new BidError('Use a standard field position: P, C, 1B, 2B, 3B, SS, LF, CF, or RF', 400);
    }
    if (position) {
      if (usedSpots.has(position)) {
        throw new BidError(`${position} can only be assigned to one player`, 400);
      }
      usedSpots.add(position);
    }
    nextPositions[playerId] = position === undefined ? undefined : position;
  }

  await withTransaction(async () => {
    for (let index = 0; index < orderedIds.length; index += 1) {
      const playerId = orderedIds[index];
      const slot = slots.find((item) => String(item.player_id) === playerId);
      const position = nextPositions[playerId];
      if (position === undefined) {
        await run('UPDATE roster_slots SET batting_order = ? WHERE id = ?', [index + 1, slot.id]);
      } else {
        await run(
          'UPDATE roster_slots SET batting_order = ?, position = ? WHERE id = ?',
          [index + 1, position, slot.id]
        );
      }
    }
  });

  return getRoster({ leagueId: league, seasonId: season, managerId: manager.id });
}

async function recordTrade({ leagueId, seasonId, fromManagerId, toManagerId, playerId, note }) {
  return withTransaction(async () => {
    const league = normalizeLeagueId(leagueId);
    const season = normalizeSeasonId(seasonId);
    if (fromManagerId === toManagerId) {
      throw new BidError('Choose two different teams', 400);
    }

    const slot = await get(
      'SELECT * FROM roster_slots WHERE player_id = ? AND league_id = ? AND season_id = ?',
      [playerId, league, season]
    );
    if (!slot) {
      throw new BidError('That player is not on a locked roster', 400);
    }
    if (slot.manager_id !== fromManagerId) {
      throw new BidError('That player is not on the selected team', 400);
    }

    const toManager = await get(
      'SELECT * FROM managers WHERE id = ? AND lower(league_id) = lower(?)',
      [toManagerId, league]
    );
    if (!toManager) {
      throw new BidError('Receiving manager is not in this league', 400);
    }

    await run(
      `UPDATE roster_slots
       SET manager_id = ?, source = 'trade', is_captain = 0, position = NULL, batting_order = NULL
       WHERE id = ?`,
      [toManagerId, slot.id]
    );
    await compactBattingOrders(league, season, fromManagerId);
    await compactBattingOrders(league, season, toManagerId);
    const result = await run(
      `INSERT INTO trades (season_id, league_id, from_manager_id, to_manager_id, player_id, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [season, league, fromManagerId, toManagerId, playerId, note || null]
    );
    return { id: result.lastID, player_id: playerId, from_manager_id: fromManagerId, to_manager_id: toManagerId };
  });
}

async function getTrades(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  return all(
    `SELECT t.*,
            p.name AS player_name,
            p.image AS player_image,
            fm.name AS from_manager_name,
            fm.team AS from_team,
            tm.name AS to_manager_name,
            tm.team AS to_team
     FROM trades t
     JOIN players p ON p.id = t.player_id
     JOIN managers fm ON fm.id = t.from_manager_id
     JOIN managers tm ON tm.id = t.to_manager_id
     WHERE t.league_id = ? AND t.season_id = ?
     ORDER BY t.id DESC`,
    [league, season]
  );
}

async function getDraftResults(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const playersForLeague = await getPlayersForLeague(league, season);
  const results = [];
  for (const player of playersForLeague) {
    const history = await getBidHistory(player.id, league, season);
    if (!player.locked && history.length === 0) {
      continue;
    }
    results.push({
      ...player,
      history,
    });
  }
  return results.sort((a, b) => Number(b.locked) - Number(a.locked) || (b.winning_amount || b.amount) - (a.winning_amount || a.amount));
}

async function setNominationMode({ leagueId, seasonId, enabled }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  if (session.status === 'locked') {
    throw new BidError('This draft is locked', 400);
  }
  await run(
    `UPDATE auction_sessions
     SET nomination_enabled = ?,
         nominated_player_id = CASE WHEN ? = 1 THEN nominated_player_id ELSE NULL END,
         nomination_ends_at = CASE WHEN ? = 1 THEN nomination_ends_at ELSE NULL END,
         nominating_manager_id = CASE WHEN ? = 1 THEN nominating_manager_id ELSE NULL END
     WHERE season_id = ? AND league_id = ?`,
    [enabled ? 1 : 0, enabled ? 1 : 0, enabled ? 1 : 0, enabled ? 1 : 0, season, league]
  );
  if (enabled) {
    await ensureNominatingManager(league, season);
  }
  return getAuctionSession(league, season);
}

async function nominatePlayer({
  leagueId,
  seasonId,
  playerId,
  seconds = NOMINATION_SECONDS,
  actorManagerId = null,
  isAdmin = false,
}) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  if (session.status === 'locked') {
    throw new BidError('This draft is locked', 400);
  }
  if (session.nomination_enabled || !isAdmin) {
    if (!isAdmin && !session.nomination_enabled) {
      throw new BidError('Nomination mode is off', 400);
    }
    const turnId = await ensureNominatingManager(league, season);
    if (!isAdmin) {
      if (!actorManagerId) {
        throw new BidError('No manager is linked to this account', 403);
      }
      if (!turnId) {
        throw new BidError('Every manager already has a full roster', 400);
      }
      if (String(turnId) !== String(actorManagerId)) {
        throw new BidError('It is not your turn to nominate', 403);
      }
    }
  }
  if (session.nominated_player_id) {
    throw new BidError('A player is already on the block', 400);
  }
  const player = await get('SELECT * FROM players WHERE id = ?', [playerId]);
  if (!player) {
    throw new BidError('Player not found', 404);
  }
  assertStadiumAllowed(player, league);
  const locked = await get(
    'SELECT player_id FROM roster_slots WHERE player_id = ? AND league_id = ? AND season_id = ?',
    [playerId, league, season]
  );
  if (locked) {
    throw new BidError(`${player.name} is already locked`, 400);
  }

  const duration = Number(seconds) > 0 ? Number(seconds) : NOMINATION_SECONDS;
  await run(
    `UPDATE auction_sessions
     SET nomination_enabled = 1,
         nominated_player_id = ?,
         nomination_ends_at = ?
     WHERE season_id = ? AND league_id = ?`,
    [playerId, Date.now() + duration * 1000, season, league]
  );
  await ensureNominatingManager(league, season);
  return getAuctionState(league, season);
}

async function clearNomination({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  await run(
    `UPDATE auction_sessions
     SET nominated_player_id = NULL, nomination_ends_at = NULL
     WHERE season_id = ? AND league_id = ?`,
    [season, league]
  );
  if (session.nominated_player_id) {
    await advanceNominatingManager(league, season);
  }
  return getAuctionState(league, season);
}

async function getExpiredNominations() {
  return all(
    `SELECT * FROM auction_sessions
     WHERE nominated_player_id IS NOT NULL
       AND nomination_ends_at IS NOT NULL
       AND nomination_ends_at <= ?`,
    [Date.now()]
  );
}

async function resolveExpiredNomination(session) {
  const league = session.league_id;
  const season = session.season_id;
  const playerId = session.nominated_player_id;
  const current = await getLatestBid(playerId, league, season);
  if (current) {
    await lockPlayer({ playerId, leagueId: league, seasonId: season });
    return { locked: true, playerId };
  }
  await clearNomination({ leagueId: league, seasonId: season });
  return { locked: false, playerId };
}

async function getAuctionState(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const session = await getAuctionSession(league, season);
  const playersForLeague = await getPlayersForLeague(league, season);
  const nominated = session.nominated_player_id
    ? playersForLeague.find((player) => String(player.id) === String(session.nominated_player_id)) || null
    : null;
  const remainingMs = session.nomination_ends_at
    ? Math.max(0, Number(session.nomination_ends_at) - Date.now())
    : 0;
  const nominatingManagerId = session.nomination_enabled
    ? await ensureNominatingManager(league, season)
    : null;
  const nominatingManager = nominatingManagerId
    ? await get('SELECT id, name, team FROM managers WHERE id = ?', [nominatingManagerId])
    : null;
  const managers = await getManagersByLeague(league);
  const rosterCounts = {};
  for (const manager of managers) {
    rosterCounts[manager.id] = await getManagerCharacterCount(manager.id, manager.name, league, season);
  }
  return {
    season_id: season,
    league_id: league,
    status: session.status,
    nomination_enabled: Boolean(session.nomination_enabled),
    nominated_player_id: session.nominated_player_id,
    nomination_ends_at: session.nomination_ends_at,
    remaining_ms: remainingMs,
    nominated_player: nominated,
    last_bid_at: session.last_bid_at == null ? null : Number(session.last_bid_at),
    bid_cooldown_remaining_ms: bidCooldownRemainingMs(session.last_bid_at),
    sold_count: playersForLeague.filter((player) => player.locked).length,
    remaining_count: playersForLeague.filter((player) => !player.locked).length,
    player_count: playersForLeague.length,
    max_character_roster: MAX_CHARACTER_ROSTER,
    nominating_manager_id: nominatingManager?.id || null,
    nominating_manager_name: nominatingManager?.name || null,
    roster_counts: rosterCounts,
  };
}

async function getHomeSummary({ leagueId, seasonId, managerName }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const state = await getAuctionState(league, season);
  const trades = await getTrades(league, season);
  let managerSummary = null;
  if (managerName) {
    const manager = await get(
      'SELECT * FROM managers WHERE name = ? AND lower(league_id) = lower(?)',
      [managerName, league]
    );
    if (manager) {
      const budgetRow = await get(
        'SELECT amount FROM budget WHERE manager_id = ? AND season_id = ?',
        [manager.id, season]
      );
      const cap = Number(budgetRow?.amount) || 0;
      const spent = await getManagerSpent(manager.name, league, season);
      const roster = await getRoster({ leagueId: league, seasonId: season, managerId: manager.id });
      managerSummary = {
        manager_id: manager.id,
        manager_name: manager.name,
        team: manager.team,
        budget: cap,
        spent,
        remaining: cap - spent,
        roster_count: roster.players.filter((player) => player.kind !== 'stadium').length,
      };
    }
  }
  const schedule = await getSchedule({ leagueId: league, seasonId: season });
  const managers = await getManagersByLeague(league, season);
  const currentWeek = schedule.weeks.find((week) => week.week === schedule.current_week) || null;
  const archiveStandings = await getArchiveStandings({ leagueId: league, seasonId: season });
  return {
    auction: state,
    trades: trades.slice(0, 8),
    manager: managerSummary,
    schedule: {
      generated: schedule.generated,
      current_week: schedule.current_week,
      games: currentWeek?.games || [],
    },
    standings: archiveStandings?.standings || standingsFromSchedule(managers, schedule.weeks),
    standings_divisions: archiveStandings?.divisions || [],
    archived: Boolean(archiveStandings),
  };
}

async function clearBids(leagueId, seasonId) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  await withTransaction(async () => {
    await run('DELETE FROM bids WHERE league_id = ? AND season_id = ?', [league, season]);
    await run('DELETE FROM roster_slots WHERE league_id = ? AND season_id = ?', [league, season]);
    await run('DELETE FROM trades WHERE league_id = ? AND season_id = ?', [league, season]);
    await run(
      `UPDATE auction_sessions
       SET status = 'open', nomination_enabled = 0, nominated_player_id = NULL, nomination_ends_at = NULL,
           last_bid_at = NULL, nominating_manager_id = NULL
       WHERE season_id = ? AND league_id = ?`,
      [season, league]
    );
  });
  return { message: 'League draft has been reset' };
}

async function getSeasons() {
  return all('SELECT id, label, is_current FROM seasons ORDER BY id DESC');
}

async function getCurrentSeason() {
  return get('SELECT id, label, is_current FROM seasons WHERE is_current = 1 LIMIT 1')
    || get('SELECT id, label, is_current FROM seasons ORDER BY id DESC LIMIT 1');
}

async function ensureBudgetForManager(managerId, seasonId = DEFAULT_SEASON_ID) {
  await run(
    'INSERT OR IGNORE INTO budget (amount, manager_id, season_id) VALUES (?, ?, ?)',
    [budget, managerId, normalizeSeasonId(seasonId)]
  );
}

function mapScheduleTeam(row, prefix) {
  return {
    id: row[`${prefix}_manager_id`],
    name: row[`${prefix}_name`] || row[`${prefix}_manager_id`],
    team: row[`${prefix}_team`] || null,
    color: row[`${prefix}_color`] || null,
  };
}

async function getArchiveSchedule({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const managers = await getManagersByLeague(league, season);
  const leagueTeamIds = new Set(managers.map((manager) => manager.id));
  if (!leagueTeamIds.size) {
    return null;
  }
  const seasonTeams = await all(
    `SELECT id, name, team, league_id, season_id, kind
     FROM season_archive_teams
     WHERE season_id = ?`,
    [season]
  );
  const managerById = new Map(seasonTeams.map((team) => [team.id, team]));
  const rows = (await all(
    `SELECT * FROM season_archive_games
     WHERE season_id = ? AND kind = 'regular'
     ORDER BY week, id`,
    [season]
  )).filter((row) => leagueTeamIds.has(row.home_team_id) || leagueTeamIds.has(row.away_team_id));
  if (!rows.length) {
    return null;
  }

  const weeksByNumber = new Map();
  for (const row of rows) {
    if (!weeksByNumber.has(row.week)) {
      weeksByNumber.set(row.week, []);
    }
    const home = managerById.get(row.home_team_id) || { id: row.home_team_id, name: row.home_team_id, team: row.home_team_id };
    const away = managerById.get(row.away_team_id) || { id: row.away_team_id, name: row.away_team_id, team: row.away_team_id };
    weeksByNumber.get(row.week).push({
      id: row.id,
      week: row.week,
      home: { id: home.id, name: home.name, team: home.team || home.name, color: home.color || null },
      away: { id: away.id, name: away.name, team: away.team || away.name, color: away.color || null },
      home_score: Number(row.home_score),
      away_score: Number(row.away_score),
      has_box_score: false,
      division_id: row.division_id,
    });
  }

  const weeks = [...weeksByNumber.entries()].map(([week, games]) => ({ week, games }));
  const divisions = await all(
    'SELECT id, label, regular_weeks FROM season_archive_divisions WHERE league_id = ? AND season_id = ? ORDER BY label',
    [league, season]
  );
  return {
    league_id: league,
    season_id: season,
    regular_season_games: weeks.length,
    playoff_teams: PLAYOFF_TEAMS,
    team_count: managers.length,
    manager_count: managers.length,
    generated: true,
    current_week: currentWeekFromSchedule(weeks),
    regular_season_complete: regularSeasonComplete(weeks),
    has_scores: true,
    scores_locked: true,
    archived: true,
    divisions: divisions.map((division) => ({
      id: division.id,
      label: division.label,
      regular_weeks: Number(division.regular_weeks) || weeks.length,
    })),
    weeks,
  };
}

async function getSchedule({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const archived = await getArchiveSchedule({ leagueId: league, seasonId: season });
  if (archived) {
    return archived;
  }
  const managers = await getManagersByLeague(league, season);
  const rows = await all(
    `SELECT g.*,
            hm.name AS home_name, hm.team AS home_team, hm.color AS home_color,
            am.name AS away_name, am.team AS away_team, am.color AS away_color,
            b.id AS box_score_id
     FROM schedule_games g
     LEFT JOIN managers hm ON hm.id = g.home_manager_id
     LEFT JOIN managers am ON am.id = g.away_manager_id
     LEFT JOIN game_box_scores b ON b.schedule_game_id = g.id
     WHERE g.league_id = ? AND g.season_id = ?
     ORDER BY g.week, g.id`,
    [league, season]
  );

  const weeksByNumber = new Map();
  for (const row of rows) {
    if (!weeksByNumber.has(row.week)) {
      weeksByNumber.set(row.week, []);
    }
    weeksByNumber.get(row.week).push({
      id: row.id,
      week: row.week,
      home: mapScheduleTeam(row, 'home'),
      away: mapScheduleTeam(row, 'away'),
      home_score: row.home_score == null ? null : Number(row.home_score),
      away_score: row.away_score == null ? null : Number(row.away_score),
      has_box_score: Boolean(row.box_score_id),
    });
  }

  const weeks = [...weeksByNumber.entries()].map(([week, games]) => ({ week, games }));
  const playoffsStarted = await hasPlayoffBracket(league, season);
  return {
    league_id: league,
    season_id: season,
    regular_season_games: regularSeasonGames(league),
    playoff_teams: PLAYOFF_TEAMS,
    team_count: TEAM_COUNT,
    manager_count: managers.length,
    generated: weeks.length > 0,
    current_week: currentWeekFromSchedule(weeks),
    regular_season_complete: regularSeasonComplete(weeks),
    has_scores: scheduleHasScores(weeks),
    scores_locked: playoffsStarted,
    weeks,
  };
}

async function hasPlayoffBracket(leagueId, seasonId) {
  const row = await get(
    'SELECT league_id FROM playoff_brackets WHERE league_id = ? AND season_id = ?',
    [leagueId, seasonId]
  );
  return Boolean(row);
}

function wrapPlayoffError(error) {
  if (error instanceof BidError) {
    return error;
  }
  if (error?.status) {
    return new BidError(error.message, error.status);
  }
  return error;
}

function wrapBoxScoreError(error) {
  if (error instanceof BidError) {
    return error;
  }
  if (error instanceof BoxScoreError || error?.status) {
    return new BidError(error.message, error.status || 400);
  }
  return error;
}

async function deleteBoxScoresForLeague(league, season) {
  const boxes = await all(
    'SELECT id FROM game_box_scores WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  for (const box of boxes) {
    await run('DELETE FROM game_box_score_lines WHERE box_score_id = ?', [box.id]);
  }
  await run('DELETE FROM game_box_scores WHERE league_id = ? AND season_id = ?', [league, season]);
}

async function loadScheduleGame(league, season, gameId) {
  return get(
    `SELECT g.*,
            hm.name AS home_name, hm.team AS home_team, hm.color AS home_color,
            am.name AS away_name, am.team AS away_team, am.color AS away_color
     FROM schedule_games g
     LEFT JOIN managers hm ON hm.id = g.home_manager_id
     LEFT JOIN managers am ON am.id = g.away_manager_id
     WHERE g.id = ? AND g.league_id = ? AND g.season_id = ?`,
    [gameId, league, season]
  );
}

function mapBoxScoreLine(row) {
  return presentLine({
    roster_id: Number(row.roster_id),
    char_id: row.char_id,
    player_id: row.player_id,
    player_name: row.player_name || row.char_id,
    player_image: row.player_image || '',
    is_captain: Boolean(row.is_captain),
    at_bats: Number(row.at_bats),
    hits: Number(row.hits),
    singles: Number(row.singles),
    doubles: Number(row.doubles),
    triples: Number(row.triples),
    homeruns: Number(row.homeruns),
    bunts: Number(row.bunts),
    sac_flys: Number(row.sac_flys),
    strikeouts: Number(row.strikeouts),
    walks: Number(row.walks),
    hit_by_pitch: Number(row.hit_by_pitch),
    rbi: Number(row.rbi),
    stolen_bases: Number(row.stolen_bases),
    star_hits: Number(row.star_hits),
    was_pitcher: Boolean(row.was_pitcher),
    batters_faced: Number(row.batters_faced),
    runs_allowed: Number(row.runs_allowed),
    earned_runs: Number(row.earned_runs),
    walks_allowed: Number(row.walks_allowed),
    hits_allowed: Number(row.hits_allowed),
    hrs_allowed: Number(row.hrs_allowed),
    pitches_thrown: Number(row.pitches_thrown),
    stamina: Number(row.stamina),
    strikeouts_pitched: Number(row.strikeouts_pitched),
    star_pitches: Number(row.star_pitches),
    big_plays: Number(row.big_plays),
    outs_pitched: Number(row.outs_pitched),
  });
}

async function getScheduleBoxScore({ leagueId, seasonId, gameId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const game = await loadScheduleGame(league, season, gameId);
  if (!game) {
    throw new BidError('That schedule game was not found.', 404);
  }

  const box = await get(
    'SELECT * FROM game_box_scores WHERE schedule_game_id = ? AND league_id = ? AND season_id = ?',
    [gameId, league, season]
  );
  if (!box) {
    throw new BidError('No box score has been uploaded for that game.', 404);
  }

  const lines = await all(
    `SELECT l.*, p.name AS player_name, p.image AS player_image
     FROM game_box_score_lines l
     LEFT JOIN players p ON p.id = l.player_id
     WHERE l.box_score_id = ?
     ORDER BY l.side, l.roster_id`,
    [box.id]
  );

  const mapped = lines.map(mapBoxScoreLine);
  const awayLines = lines
    .map((row, index) => ({ ...mapped[index], side: row.side }))
    .filter((line) => line.side === 'away');
  const homeLines = lines
    .map((row, index) => ({ ...mapped[index], side: row.side }))
    .filter((line) => line.side === 'home');

  return {
    league_id: league,
    season_id: season,
    game: {
      id: game.id,
      week: game.week,
      home: mapScheduleTeam(game, 'home'),
      away: mapScheduleTeam(game, 'away'),
      home_score: game.home_score == null ? null : Number(game.home_score),
      away_score: game.away_score == null ? null : Number(game.away_score),
      has_box_score: true,
    },
    rio_game_id: box.rio_game_id,
    started_at: box.started_at,
    ended_at: box.ended_at,
    stadium: box.stadium,
    away_player_name: box.away_player_name,
    home_player_name: box.home_player_name,
    innings_selected: box.innings_selected == null ? null : Number(box.innings_selected),
    innings_played: box.innings_played == null ? null : Number(box.innings_played),
    uploaded_at: box.uploaded_at,
    away: sideFromLines(awayLines),
    home: sideFromLines(homeLines),
  };
}

async function uploadScheduleBoxScore({ leagueId, seasonId, gameId, stats }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasPlayoffBracket(league, season)) {
    throw new BidError('Regular-season scores are locked because the playoffs have started.', 400);
  }

  const game = await loadScheduleGame(league, season, gameId);
  if (!game) {
    throw new BidError('That schedule game was not found.', 404);
  }

  let parsed;
  try {
    const catalog = await all("SELECT id, code, name, image FROM players WHERE COALESCE(kind, 'character') != 'stadium'");
    parsed = parseGameStats(stats, catalog);
  } catch (error) {
    throw wrapBoxScoreError(error);
  }

  await withTransaction(async () => {
    await run(
      'UPDATE schedule_games SET home_score = ?, away_score = ? WHERE id = ?',
      [parsed.homeScore, parsed.awayScore, gameId]
    );

    const existing = await get(
      'SELECT id FROM game_box_scores WHERE schedule_game_id = ?',
      [gameId]
    );
    if (existing) {
      await run('DELETE FROM game_box_score_lines WHERE box_score_id = ?', [existing.id]);
      await run('DELETE FROM game_box_scores WHERE id = ?', [existing.id]);
    }

    const inserted = await run(
      `INSERT INTO game_box_scores (
         league_id, season_id, schedule_game_id, rio_game_id, started_at, ended_at, stadium,
         away_player_name, home_player_name, away_score, home_score, innings_selected, innings_played
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        league,
        season,
        gameId,
        parsed.rioGameId,
        parsed.startedAt,
        parsed.endedAt,
        parsed.stadium,
        parsed.awayPlayerName,
        parsed.homePlayerName,
        parsed.awayScore,
        parsed.homeScore,
        parsed.inningsSelected,
        parsed.inningsPlayed,
      ]
    );

    for (const line of parsed.lines) {
      await run(
        `INSERT INTO game_box_score_lines (
           box_score_id, side, team_index, roster_id, char_id, player_id, is_captain,
           at_bats, hits, singles, doubles, triples, homeruns, bunts, sac_flys, strikeouts,
           walks, hit_by_pitch, rbi, stolen_bases, star_hits, was_pitcher, batters_faced,
           runs_allowed, earned_runs, walks_allowed, hits_allowed, hrs_allowed, pitches_thrown,
           stamina, strikeouts_pitched, star_pitches, big_plays, outs_pitched
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          inserted.lastID,
          line.side,
          line.teamIndex,
          line.rosterId,
          line.charId,
          line.playerId,
          line.isCaptain ? 1 : 0,
          line.atBats,
          line.hits,
          line.singles,
          line.doubles,
          line.triples,
          line.homeruns,
          line.bunts,
          line.sacFlys,
          line.strikeouts,
          line.walks,
          line.hitByPitch,
          line.rbi,
          line.stolenBases,
          line.starHits,
          line.wasPitcher ? 1 : 0,
          line.battersFaced,
          line.runsAllowed,
          line.earnedRuns,
          line.walksAllowed,
          line.hitsAllowed,
          line.hrsAllowed,
          line.pitchesThrown,
          line.stamina,
          line.strikeoutsPitched,
          line.starPitches,
          line.bigPlays,
          line.outsPitched,
        ]
      );
    }
  });

  return {
    schedule: await getSchedule({ leagueId: league, seasonId: season }),
    box_score: await getScheduleBoxScore({ leagueId: league, seasonId: season, gameId }),
  };
}

async function loadSeasonStatLines(league, season, playerId = null) {
  const params = [league, season];
  let playerFilter = '';
  if (playerId) {
    playerFilter = ' AND l.player_id = ?';
    params.push(playerId);
  }

  return all(
    `SELECT l.*,
            p.name AS player_name, p.image AS player_image, p.code AS player_code,
            b.schedule_game_id, b.stadium, b.rio_game_id,
            g.week,
            hm.name AS home_name, hm.team AS home_team,
            am.name AS away_name, am.team AS away_team
     FROM game_box_score_lines l
     JOIN game_box_scores b ON b.id = l.box_score_id
     JOIN schedule_games g ON g.id = b.schedule_game_id
     LEFT JOIN players p ON p.id = l.player_id
     LEFT JOIN managers hm ON hm.id = g.home_manager_id
     LEFT JOIN managers am ON am.id = g.away_manager_id
     WHERE b.league_id = ? AND b.season_id = ?${playerFilter}
     ORDER BY g.week, g.id, l.roster_id`,
    params
  );
}

function teamLabelFromRow(row, side) {
  if (side === 'home') {
    return row.home_team || row.home_name || 'Home';
  }
  return row.away_team || row.away_name || 'Away';
}

async function loadArchiveStatLines(league, season, playerId = null) {
  const params = [league, season];
  let playerFilter = '';
  if (playerId) {
    playerFilter = ' AND s.player_id = ?';
    params.push(playerId);
  }
  return all(
    `SELECT s.*,
            p.name AS player_name, p.image AS player_image, p.code AS player_code
     FROM season_archive_week_stats s
     LEFT JOIN players p ON p.id = s.player_id
     WHERE s.league_id = ? AND s.season_id = ?${playerFilter}
     ORDER BY s.week, s.player_id`,
    params
  );
}

async function getLeaguePlayerStats({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const boxLines = await loadSeasonStatLines(league, season);
  const games = await get(
    'SELECT COUNT(*) AS n FROM game_box_scores WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  if ((Number(games?.n) || 0) > 0) {
    return {
      league_id: league,
      season_id: season,
      source: 'box_scores',
      games_uploaded: Number(games?.n) || 0,
      players: aggregatePlayerStats(boxLines),
    };
  }

  const archive = await get(
    'SELECT week_count FROM season_archives WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  const archiveLines = archive ? await loadArchiveStatLines(league, season) : [];
  return {
    league_id: league,
    season_id: season,
    source: archive ? 'archive' : 'box_scores',
    games_uploaded: archive ? Number(archive.week_count) || 0 : 0,
    players: aggregatePlayerStats(archiveLines),
  };
}

async function getPlayerSeasonStats({ leagueId, seasonId, playerId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const player = await get(
    "SELECT id, code, name, image, kind FROM players WHERE id = ?",
    [playerId]
  );
  if (!player || player.kind === 'stadium') {
    throw new BidError('That player was not found.', 404);
  }

  const boxGames = await get(
    'SELECT COUNT(*) AS n FROM game_box_scores WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  const useArchive = !(Number(boxGames?.n) || 0) && await hasSeasonArchive(league, season);
  const lines = useArchive
    ? await loadArchiveStatLines(league, season, player.id)
    : await loadSeasonStatLines(league, season, player.id);
  const totals = lines.length
    ? aggregatePlayerStats(lines)[0]
    : presentSeasonStats(emptySeasonStats({
      id: player.id,
      name: player.name,
      image: player.image,
      code: player.code,
    }));

  return {
    league_id: league,
    season_id: season,
    source: useArchive ? 'archive' : 'box_scores',
    player: {
      id: player.id,
      name: player.name,
      code: player.code,
      image: player.image || '',
    },
    totals,
    games: lines.map((row) => {
      const line = presentLine({
        ...mapBoxScoreLine({ ...row, roster_id: row.roster_id || 0, is_captain: row.is_captain || 0 }),
        roster_id: Number(row.roster_id) || 0,
      });
      if (useArchive) {
        return {
          game_id: null,
          week: row.week,
          side: '',
          team: row.team_label || '',
          opponent: '',
          stadium: null,
          batting: line,
          pitching: line.was_pitcher ? line : null,
        };
      }
      const opponentSide = row.side === 'away' ? 'home' : 'away';
      return {
        game_id: row.schedule_game_id,
        week: row.week,
        side: row.side,
        team: teamLabelFromRow(row, row.side),
        opponent: teamLabelFromRow(row, opponentSide),
        stadium: row.stadium,
        batting: line,
        pitching: line.was_pitcher ? line : null,
      };
    }),
  };
}

function mapPlayoffTeam(manager, seed) {
  if (!manager) {
    return null;
  }
  return {
    id: manager.id,
    name: manager.name,
    team: manager.team || null,
    color: manager.color || null,
    seed: seed == null ? null : Number(seed),
  };
}

async function savePlayoffGames(league, season, games) {
  for (const game of games) {
    await run(
      `UPDATE playoff_games
       SET home_manager_id = ?, away_manager_id = ?, home_seed = ?, away_seed = ?, home_score = ?, away_score = ?
       WHERE league_id = ? AND season_id = ? AND slot = ?`,
      [
        game.home_manager_id,
        game.away_manager_id,
        game.home_seed,
        game.away_seed,
        game.home_score,
        game.away_score,
        league,
        season,
        game.slot,
      ]
    );
  }
}

async function loadPlayoffGames(league, season) {
  return all(
    `SELECT id, slot, home_manager_id, away_manager_id, home_seed, away_seed, home_score, away_score
     FROM playoff_games
     WHERE league_id = ? AND season_id = ?
     ORDER BY id`,
    [league, season]
  );
}

async function getArchiveStandings({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (!(await hasStandingsArchive(season))) {
    return null;
  }
  const schedule = await getArchiveSchedule({ leagueId: league, seasonId: season });
  if (!schedule) {
    return null;
  }
  const managers = await getManagersByLeague(league, season);
  const divisions = await all(
    'SELECT * FROM season_archive_divisions WHERE league_id = ? AND season_id = ? ORDER BY label',
    [league, season]
  );
  const managerById = new Map(managers.map((manager) => [manager.id, manager]));
  const managerByName = new Map(managers.map((manager) => [String(manager.name).toLowerCase(), manager]));
  const storedRows = await all(
    `SELECT * FROM season_archive_standing_rows
     WHERE league_id = ? AND season_id = ?
     ORDER BY division_id, rank`,
    [league, season]
  );
  const divisionPayloads = [];
  for (const division of divisions) {
    const standings = storedRows
      .filter((row) => row.division_id === division.id)
      .map((row) => {
        const manager = managerById.get(row.team_id) || { id: row.team_id, name: row.team_id, team: row.team_id };
        return {
          rank: Number(row.rank),
          manager_id: manager.id,
          name: manager.name,
          team: manager.team || manager.name,
          wins: Number(row.wins),
          losses: Number(row.losses),
          ties: Number(row.ties),
          runs_for: Number(row.runs_for),
          runs_against: Number(row.runs_against),
          run_diff: Number(row.run_diff),
          games_played: Number(row.games_played),
          win_pct: Number(row.win_pct),
          streak: row.streak || null,
          color: null,
        };
      });
    const championManager = division.champion_name
      ? managerByName.get(String(division.champion_name).toLowerCase())
      : null;
    divisionPayloads.push({
      id: division.id,
      label: division.label,
      standings,
      champion: championManager
        ? { id: championManager.id, manager_id: championManager.id, name: championManager.name, team: championManager.team || championManager.name }
        : (division.champion_name ? { id: division.champion_name, name: division.champion_name, team: division.champion_name } : null),
    });
  }

  const standings = divisionPayloads.length === 1
    ? divisionPayloads[0].standings
    : standingsFromSchedule(managers, schedule.weeks);
  return {
    standings,
    divisions: divisionPayloads,
  };
}

async function getArchivePlayoffs({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const archiveStandings = await getArchiveStandings({ leagueId: league, seasonId: season });
  if (!archiveStandings) {
    return null;
  }
  const managers = await getManagersByLeague(league, season);
  const managerById = new Map(managers.map((manager) => [manager.id, manager]));
  const rows = await all(
    `SELECT * FROM season_archive_games
     WHERE league_id = ? AND season_id = ? AND kind = 'playoff'
     ORDER BY week, id`,
    [league, season]
  );
  const games = rows.map((row) => {
    const home = managerById.get(row.home_team_id);
    const away = managerById.get(row.away_team_id);
    const homeScore = Number(row.home_score);
    const awayScore = Number(row.away_score);
    return {
      id: row.id,
      slot: row.slot || `playoff-${row.id}`,
      label: row.label || 'Playoff',
      home_seed: null,
      away_seed: null,
      home: home ? { id: home.id, name: home.name, team: home.team || home.name, color: null } : null,
      away: away ? { id: away.id, name: away.name, team: away.team || away.name, color: null } : null,
      home_score: homeScore,
      away_score: awayScore,
      ready: true,
      winner_id: homeScore === awayScore ? null : (homeScore > awayScore ? row.home_team_id : row.away_team_id),
      division_id: row.division_id,
    };
  });
  const champions = archiveStandings.divisions.map((division) => division.champion).filter(Boolean);
  return {
    league_id: league,
    season_id: season,
    started: games.length > 0 || champions.length > 0,
    regular_season_generated: true,
    regular_season_complete: true,
    playoff_teams: PLAYOFF_TEAMS,
    archived: true,
    standings: archiveStandings.standings,
    standings_divisions: archiveStandings.divisions,
    seeds: [],
    missed: null,
    games,
    champion: champions.length === 1 ? champions[0] : null,
    champions,
    current_round: games.length ? 'archived' : (champions.length ? 'complete' : null),
  };
}

async function getPlayoffs({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const archived = await getArchivePlayoffs({ leagueId: league, seasonId: season });
  if (archived) {
    return archived;
  }
  const managers = await getManagersByLeague(league, season);
  const managerById = new Map(managers.map((manager) => [manager.id, manager]));
  const schedule = await getSchedule({ leagueId: league, seasonId: season });
  const standings = standingsFromSchedule(managers, schedule.weeks).map((row) => ({
    ...row,
    color: managerById.get(row.manager_id)?.color || null,
  }));
  const started = await hasPlayoffBracket(league, season);
  const missed = standings.find((row) => row.rank === PLAYOFF_TEAMS + 1) || null;

  let seeds = [];
  let games = [];
  if (started) {
    const seedRows = await all(
      `SELECT seed, manager_id FROM playoff_seeds
       WHERE league_id = ? AND season_id = ?
       ORDER BY seed`,
      [league, season]
    );
    seeds = seedRows.map((row) => ({
      seed: Number(row.seed),
      ...mapPlayoffTeam(managerById.get(row.manager_id) || { id: row.manager_id, name: row.manager_id }, row.seed),
      manager_id: row.manager_id,
    }));
    const storedGames = propagatePlayoffs(await loadPlayoffGames(league, season));
    games = storedGames.map((game) => ({
      id: game.id,
      slot: game.slot,
      label: game.label || SLOT_LABELS[game.slot],
      home_seed: game.home_seed == null ? null : Number(game.home_seed),
      away_seed: game.away_seed == null ? null : Number(game.away_seed),
      home: mapPlayoffTeam(managerById.get(game.home_manager_id), game.home_seed),
      away: mapPlayoffTeam(managerById.get(game.away_manager_id), game.away_seed),
      home_score: game.home_score == null ? null : Number(game.home_score),
      away_score: game.away_score == null ? null : Number(game.away_score),
      ready: Boolean(game.home_manager_id && game.away_manager_id),
      winner_id: (() => {
        if (game.home_score == null || game.away_score == null || game.home_score === game.away_score) {
          return null;
        }
        return game.home_score > game.away_score ? game.home_manager_id : game.away_manager_id;
      })(),
    }));
  } else if (standings.length >= PLAYOFF_TEAMS) {
    seeds = standings.slice(0, PLAYOFF_TEAMS).map((row) => ({
      seed: row.rank,
      manager_id: row.manager_id,
      id: row.manager_id,
      name: row.name,
      team: row.team || null,
      color: row.color || null,
    }));
  }

  const championWinner = started ? championFromGames(await loadPlayoffGames(league, season)) : null;
  const championManager = championWinner ? managerById.get(championWinner.manager_id) : null;

  return {
    league_id: league,
    season_id: season,
    started,
    regular_season_generated: schedule.generated,
    regular_season_complete: schedule.regular_season_complete,
    playoff_teams: PLAYOFF_TEAMS,
    standings,
    seeds,
    missed: missed
      ? {
          seed: missed.rank,
          manager_id: missed.manager_id,
          id: missed.manager_id,
          name: missed.name,
          team: missed.team || null,
          color: missed.color || null,
        }
      : null,
    games,
    champion: championManager
      ? {
          ...mapPlayoffTeam(championManager, championWinner.seed),
          manager_id: championManager.id,
        }
      : null,
    current_round: currentPlayoffRound(games.length ? await loadPlayoffGames(league, season) : [], started),
  };
}

async function startPlayoffs({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasStandingsArchive(season)) {
    throw new BidError('Archived seasons keep the imported playoff results.', 400);
  }
  if (await hasPlayoffBracket(league, season)) {
    throw new BidError('Playoffs have already started for this league and season.', 400);
  }

  const schedule = await getSchedule({ leagueId: league, seasonId: season });
  if (!schedule.generated) {
    throw new BidError('Generate and complete the regular-season schedule before starting the playoffs.', 400);
  }
  if (!schedule.regular_season_complete) {
    throw new BidError('Every regular-season game needs a score before the playoffs can start.', 400);
  }

  const managers = await getManagersByLeague(league);
  let seeds;
  try {
    seeds = seedsFromStandings(standingsFromSchedule(managers, schedule.weeks));
  } catch (error) {
    throw wrapPlayoffError(error);
  }
  const games = createPlayoffGames(seeds);

  await withTransaction(async () => {
    await run(
      'INSERT INTO playoff_brackets (league_id, season_id) VALUES (?, ?)',
      [league, season]
    );
    for (const seed of seeds) {
      await run(
        'INSERT INTO playoff_seeds (league_id, season_id, seed, manager_id) VALUES (?, ?, ?, ?)',
        [league, season, seed.seed, seed.manager_id]
      );
    }
    for (const game of games) {
      await run(
        `INSERT INTO playoff_games (
           league_id, season_id, slot, home_manager_id, away_manager_id, home_seed, away_seed
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [league, season, game.slot, game.home_manager_id, game.away_manager_id, game.home_seed, game.away_seed]
      );
    }
  });

  return getPlayoffs({ leagueId: league, seasonId: season });
}

async function recordScheduleScore({ leagueId, seasonId, gameId, homeScore, awayScore }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasStandingsArchive(season)) {
    throw new BidError('Archived seasons keep the imported scores.', 400);
  }
  if (await hasPlayoffBracket(league, season)) {
    throw new BidError('Regular-season scores are locked because the playoffs have started.', 400);
  }

  let home;
  let away;
  try {
    home = parseNonNegativeInteger(homeScore, 'Home score');
    away = parseNonNegativeInteger(awayScore, 'Away score');
  } catch (error) {
    throw wrapPlayoffError(error);
  }

  const game = await get(
    'SELECT id FROM schedule_games WHERE id = ? AND league_id = ? AND season_id = ?',
    [gameId, league, season]
  );
  if (!game) {
    throw new BidError('That schedule game was not found.', 404);
  }

  await run(
    'UPDATE schedule_games SET home_score = ?, away_score = ? WHERE id = ?',
    [home, away, gameId]
  );
  return getSchedule({ leagueId: league, seasonId: season });
}

async function recordPlayoffScore({ leagueId, seasonId, gameId, homeScore, awayScore }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasStandingsArchive(season)) {
    throw new BidError('Archived seasons keep the imported playoff results.', 400);
  }
  if (!(await hasPlayoffBracket(league, season))) {
    throw new BidError('Start the playoffs before recording playoff scores.', 400);
  }

  const stored = await loadPlayoffGames(league, season);
  const target = stored.find((game) => Number(game.id) === Number(gameId));
  if (!target) {
    throw new BidError('That playoff game was not found.', 404);
  }

  let nextGames;
  try {
    nextGames = applyPlayoffScore(stored, target.slot, homeScore, awayScore);
  } catch (error) {
    throw wrapPlayoffError(error);
  }

  const idBySlot = new Map(stored.map((game) => [game.slot, game.id]));
  await withTransaction(async () => {
    await savePlayoffGames(
      league,
      season,
      nextGames.map((game) => ({ ...game, id: idBySlot.get(game.slot) }))
    );
  });

  return getPlayoffs({ leagueId: league, seasonId: season });
}

async function generateLeagueSchedule({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  if (await hasStandingsArchive(season)) {
    throw new BidError('Archived seasons keep the imported schedule.', 400);
  }
  const managers = await getManagersByLeague(league, season);
  if (managers.length !== TEAM_COUNT) {
    throw new BidError(`This league needs exactly ${TEAM_COUNT} managers before a schedule can be generated. It currently has ${managers.length}.`, 400);
  }

  const existing = await getSchedule({ leagueId: league, seasonId: season });
  if (existing.has_scores) {
    throw new BidError('This schedule already has recorded scores and cannot be regenerated.', 400);
  }
  if (await hasPlayoffBracket(league, season)) {
    throw new BidError('The playoffs have started, so the regular-season schedule cannot be regenerated.', 400);
  }

  const gameCount = regularSeasonGames(league);
  const weeks = generateRegularSeasonSchedule(managers, gameCount);

  await withTransaction(async () => {
    await deleteBoxScoresForLeague(league, season);
    await run('DELETE FROM schedule_games WHERE league_id = ? AND season_id = ?', [league, season]);
    for (const week of weeks) {
      for (const game of week.games) {
        await run(
          `INSERT INTO schedule_games (season_id, league_id, week, home_manager_id, away_manager_id)
           VALUES (?, ?, ?, ?, ?)`,
          [season, league, week.week, game.home_manager_id, game.away_manager_id]
        );
      }
    }
  });

  return getSchedule({ leagueId: league, seasonId: season });
}

function wrapArchiveError(error) {
  if (error instanceof BidError) {
    return error;
  }
  if (error instanceof SeasonArchiveError || error?.status) {
    return new BidError(error.message, error.status || 400);
  }
  return error;
}

async function getSeasonArchive({ leagueId, seasonId }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const archive = await get(
    'SELECT * FROM season_archives WHERE league_id = ? AND season_id = ?',
    [league, season]
  );
  const standings = await get(
    'SELECT * FROM season_archive_standings WHERE season_id = ?',
    [season]
  );
  if (!archive) {
    return {
      league_id: league,
      season_id: season,
      imported: false,
      standings_imported: Boolean(standings),
      standings_source_name: standings?.source_name || null,
    };
  }
  const leagueTeams = await getArchiveLeagueTeams(league, season);
  return {
    league_id: league,
    season_id: season,
    imported: true,
    source_name: archive.source_name,
    week_count: Number(archive.week_count) || 0,
    player_count: Number(archive.player_count) || 0,
    fantasy_team_count: leagueTeams.length,
    imported_at: archive.imported_at,
    standings_imported: Boolean(standings),
    standings_source_name: standings?.source_name || null,
  };
}

async function importSeasonArchive({ leagueId, seasonId, payload, sourceName = null }) {
  const league = normalizeLeagueId(leagueId);
  const season = normalizeSeasonId(seasonId);
  const current = await getCurrentSeason();
  if (current?.id === season && Number(current.is_current)) {
    throw new BidError(`${season} is the current season. Switch to a past season such as 2026 before importing an archive.`);
  }

  let parsed;
  try {
    parsed = parseSeasonArchivePayload(payload, players);
  } catch (error) {
    throw wrapArchiveError(error);
  }

  await run(
    `INSERT INTO seasons (id, label, is_current) VALUES (?, ?, 0)
     ON CONFLICT(id) DO NOTHING`,
    [season, season]
  );

  const split = splitArchiveFantasyTeams(parsed.fantasy_teams);
  const groups = split
    ? [
      ...split,
      { league_id: 'Main', fantasy_teams: [], ingame_teams: parsed.ingame_teams },
    ]
    : [{ league_id: league, fantasy_teams: parsed.fantasy_teams, ingame_teams: parsed.ingame_teams }];

  await withTransaction(async () => {
    for (const group of groups) {
      const groupLeague = group.league_id;
      await writeLeagueStatArchive({
        league: groupLeague,
        season,
        parsed,
        sourceName,
      });

      if (groupLeague === 'Main' && split) {
        await writeMainClubRosters({ season, ingameTeams: group.ingame_teams || [] });
        continue;
      }

      await replaceLeagueTeamRosters({
        league: groupLeague,
        season,
        teams: group.fantasy_teams.map((team) => ({ ...team, kind: 'fantasy' })),
        kind: 'fantasy',
      });
      if (!split && (group.ingame_teams || []).length) {
        await replaceLeagueTeamRosters({
          league: groupLeague,
          season,
          teams: group.ingame_teams.map((team) => ({ ...team, kind: 'ingame' })),
          kind: 'ingame',
        });
      }
    }

    if (split) {
      await run(
        `DELETE FROM season_archive_rosters
         WHERE league_id = 'Fantasy' AND season_id = ?
           AND team_id IN (SELECT id FROM season_archive_teams WHERE league_id = 'Fantasy' AND season_id = ? AND kind = 'ingame')`,
        [season, season]
      );
      await run(
        `DELETE FROM season_archive_teams WHERE league_id = 'Fantasy' AND season_id = ? AND kind = 'ingame'`,
        [season]
      );
      await reconcileMainClubRosters(season);
    }
  });

  const responseLeague = split && ['Main', 'Fantasy', 'Noob'].includes(league) ? league : (split ? 'Fantasy' : league);
  return getSeasonArchive({ leagueId: responseLeague, seasonId: season });
}

async function writeLeagueStatArchive({ league, season, parsed, sourceName }) {
  await run('DELETE FROM season_archive_week_stats WHERE league_id = ? AND season_id = ?', [league, season]);
  await run('DELETE FROM season_archives WHERE league_id = ? AND season_id = ?', [league, season]);
  await run(
    `INSERT INTO season_archives (league_id, season_id, source_name, week_count, player_count)
     VALUES (?, ?, ?, ?, ?)`,
    [league, season, sourceName, parsed.week_count, parsed.player_count]
  );

  for (const week of parsed.weeks) {
    for (const line of week.lines) {
      await run(
        `INSERT INTO season_archive_week_stats (
          league_id, season_id, week, player_id, char_id, team_label, fantasy_points,
          at_bats, hits, singles, doubles, triples, homeruns, bunts, sac_flys, strikeouts,
          walks, hit_by_pitch, rbi, stolen_bases, star_hits, was_pitcher, batters_faced,
          runs_allowed, earned_runs, walks_allowed, hits_allowed, hrs_allowed, pitches_thrown,
          stamina, strikeouts_pitched, star_pitches, big_plays, outs_pitched, errors
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          league, season, week.week, line.player_id, line.char_id, line.team_label, line.fantasy_points,
          line.at_bats, line.hits, line.singles, line.doubles, line.triples, line.homeruns, line.bunts,
          line.sac_flys, line.strikeouts, line.walks, line.hit_by_pitch, line.rbi, line.stolen_bases,
          line.star_hits, line.was_pitcher, line.batters_faced, line.runs_allowed, line.earned_runs,
          line.walks_allowed, line.hits_allowed, line.hrs_allowed, line.pitches_thrown, line.stamina,
          line.strikeouts_pitched, line.star_pitches, line.big_plays, line.outs_pitched, line.errors,
        ]
      );
    }
  }
}

async function replaceLeagueTeamRosters({ league, season, teams, kind }) {
  const keepNames = new Set(teams.map((team) => String(team.name).toLowerCase()));
  const existing = await all(
    `SELECT id, name FROM season_archive_teams WHERE league_id = ? AND season_id = ? AND kind = ?`,
    [league, season, kind]
  );
  const standingIds = new Set(
    (await all(
      'SELECT team_id FROM season_archive_standing_rows WHERE league_id = ? AND season_id = ?',
      [league, season]
    )).map((row) => row.team_id)
  );

  for (const team of existing) {
    if (keepNames.has(String(team.name).toLowerCase()) || standingIds.has(team.id)) {
      continue;
    }
    await run('DELETE FROM season_archive_rosters WHERE league_id = ? AND season_id = ? AND team_id = ?', [league, season, team.id]);
    await run('DELETE FROM season_archive_teams WHERE id = ?', [team.id]);
  }

  await run(
    `DELETE FROM season_archive_rosters
     WHERE league_id = ? AND season_id = ?
       AND team_id IN (SELECT id FROM season_archive_teams WHERE league_id = ? AND season_id = ? AND kind = ?)`,
    [league, season, league, season, kind]
  );

  for (const team of teams) {
    const teamId = await ensureArchiveTeam({
      league,
      season,
      name: team.name,
      team: team.team || team.name,
      kind,
    });
    for (const player of team.players) {
      await run(
        `INSERT INTO season_archive_rosters (league_id, season_id, team_id, player_id, batting_order, club)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [league, season, teamId, player.player_id, player.batting_order, player.club || team.name]
      );
    }
  }
}

async function writeMainClubRosters({ season, ingameTeams }) {
  const existing = await all(
    `SELECT id, name, team, kind FROM season_archive_teams
     WHERE league_id = 'Main' AND season_id = ? AND kind = 'manager'`,
    [season]
  );
  await run(
    `DELETE FROM season_archive_rosters
     WHERE league_id = 'Main' AND season_id = ?
       AND team_id IN (SELECT id FROM season_archive_teams WHERE league_id = 'Main' AND season_id = ?)`,
    [season, season]
  );

  for (const ingame of ingameTeams) {
    const club = parseIngameClub(ingame.name);
    const match = existing.find((team) => clubKey(team.team) === club.key || clubKey(team.name) === club.key);
    const teamId = await ensureArchiveTeam({
      league: 'Main',
      season,
      name: match ? match.name : club.owner,
      team: match ? match.team : club.label,
      kind: 'manager',
    });
    for (const player of ingame.players) {
      await run(
        `INSERT INTO season_archive_rosters (league_id, season_id, team_id, player_id, batting_order, club)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['Main', season, teamId, player.player_id, player.batting_order, club.label]
      );
    }
  }
}

async function reconcileMainClubRosters(season) {
  const teams = await all(
    `SELECT id, name, team, kind FROM season_archive_teams
     WHERE league_id = 'Main' AND season_id = ?`,
    [season]
  );
  const standingIds = new Set(
    (await all(
      `SELECT team_id FROM season_archive_standing_rows WHERE league_id = 'Main' AND season_id = ?`,
      [season]
    )).map((row) => row.team_id)
  );
  const targets = standingIds.size
    ? teams.filter((team) => standingIds.has(team.id))
    : teams.filter((team) => team.kind === 'manager');
  const rosterRows = await all(
    `SELECT team_id, COUNT(*) AS n FROM season_archive_rosters
     WHERE league_id = 'Main' AND season_id = ?
     GROUP BY team_id`,
    [season]
  );
  const rosterCounts = new Map(rosterRows.map((row) => [row.team_id, Number(row.n) || 0]));

  for (const source of teams) {
    const key = clubKey(source.team) || clubKey(source.name);
    if (!key || !(rosterCounts.get(source.id) || 0)) {
      continue;
    }
    const target = targets.find((team) => clubKey(team.team) === key || clubKey(team.name) === key);
    if (!target || target.id === source.id) {
      continue;
    }
    await run(
      'DELETE FROM season_archive_rosters WHERE league_id = ? AND season_id = ? AND team_id = ?',
      ['Main', season, target.id]
    );
    await run(
      'UPDATE season_archive_rosters SET team_id = ? WHERE league_id = ? AND season_id = ? AND team_id = ?',
      [target.id, 'Main', season, source.id]
    );
    if (!standingIds.has(source.id)) {
      await run('DELETE FROM season_archive_teams WHERE id = ?', [source.id]);
    }
  }
}

async function ensureArchiveTeam({ league, season, name, team, kind }) {
  const existing = await get(
    `SELECT id, name, team, kind FROM season_archive_teams
     WHERE league_id = ? AND season_id = ? AND lower(name) = lower(?)
     ORDER BY CASE kind WHEN 'fantasy' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END
     LIMIT 1`,
    [league, season, name]
  );
  if (existing) {
    if (team && existing.team !== team) {
      await run('UPDATE season_archive_teams SET team = ? WHERE id = ?', [team, existing.id]);
    }
    return existing.id;
  }
  const teamId = `archive-${season}-${slugName(league)}-${kind}-${slugName(name)}`;
  await run(
    `INSERT INTO season_archive_teams (id, league_id, season_id, name, team, kind)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [teamId, league, season, name, team || name, kind]
  );
  return teamId;
}

async function importStandingsArchive({ seasonId, payload, sourceName = null }) {
  const season = normalizeSeasonId(seasonId);
  const current = await getCurrentSeason();
  if (current?.id === season && Number(current.is_current)) {
    throw new BidError(`${season} is the current season. Switch to a past season such as 2026 before importing standings.`);
  }

  let parsed;
  try {
    parsed = parseStandingsArchivePayload(payload);
  } catch (error) {
    throw wrapArchiveError(error);
  }

  await run(
    `INSERT INTO seasons (id, label, is_current) VALUES (?, ?, 0)
     ON CONFLICT(id) DO NOTHING`,
    [season, season]
  );

  await withTransaction(async () => {
    await run('DELETE FROM season_archive_standing_rows WHERE season_id = ?', [season]);
    await run('DELETE FROM season_archive_games WHERE season_id = ?', [season]);
    await run('DELETE FROM season_archive_divisions WHERE season_id = ?', [season]);
    await run('DELETE FROM season_archive_standings WHERE season_id = ?', [season]);
    await run(
      'INSERT INTO season_archive_standings (season_id, source_name) VALUES (?, ?)',
      [season, sourceName]
    );

    const teamIds = new Map();
    for (const division of parsed.divisions) {
      await run(
        `INSERT INTO season_archive_divisions (season_id, league_id, id, label, regular_weeks, champion_name)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [season, division.league_id, division.id, division.label, division.regular_weeks, division.champion_name]
      );
      const kind = division.league_id === 'Main' ? 'manager' : 'fantasy';
      for (const team of division.teams) {
        const teamId = await ensureArchiveTeam({
          league: division.league_id,
          season,
          name: team.name,
          team: team.team,
          kind,
        });
        teamIds.set(`${division.league_id}:${team.name.toLowerCase()}`, teamId);
      }
      for (const row of division.standings) {
        const teamId = teamIds.get(`${division.league_id}:${String(row.name).toLowerCase()}`);
        await run(
          `INSERT INTO season_archive_standing_rows (
             season_id, league_id, division_id, team_id, rank, wins, losses, ties,
             runs_for, runs_against, run_diff, games_played, win_pct, streak
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            season, division.league_id, division.id, teamId, row.rank, row.wins, row.losses, row.ties,
            row.runs_for, row.runs_against, row.run_diff, row.games_played, row.win_pct, row.streak,
          ]
        );
      }
    }

    for (const game of parsed.games) {
      const homeLeague = game.home_league_id || game.league_id;
      const awayLeague = game.away_league_id || game.league_id;
      const homeId = teamIds.get(`${homeLeague}:${game.home_name.toLowerCase()}`);
      const awayId = teamIds.get(`${awayLeague}:${game.away_name.toLowerCase()}`);
      if (!homeId || !awayId) {
        throw new BidError(`Could not match archive teams for ${game.label}.`);
      }
      await run(
        `INSERT INTO season_archive_games (
           season_id, league_id, division_id, week, kind, slot, label,
           home_team_id, away_team_id, home_score, away_score
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          season, game.league_id, game.division_id, game.week, game.kind, game.slot, game.label,
          homeId, awayId, game.home_score, game.away_score,
        ]
      );
    }
    await reconcileMainClubRosters(season);
  });

  return {
    season_id: season,
    imported: true,
    standings_imported: true,
    source_name: sourceName,
    division_count: parsed.divisions.length,
    regular_game_count: parsed.regular_game_count,
    playoff_game_count: parsed.playoff_game_count,
  };
}

async function importSeasonWorkbook({ leagueId, seasonId, payload, sourceName = null }) {
  if (looksLikeStandingsPayload(payload)) {
    return importStandingsArchive({ seasonId, payload, sourceName });
  }
  return importSeasonArchive({ leagueId, seasonId, payload, sourceName });
}

module.exports = {
  initDB, queryDB, createAuctionItem, updateAuctionItem, deleteAuctionItem, getAuctionItems, getAuctionItemById,
  createBid, getBidHistory, getLatestBid, getPlayersForLeague, placeValidatedBid, BidError, getManagersByLeague,
  clearBids, getBudgetRows, getUserById, getManagerForUser, lockPlayer, lockDraft, unlockDraft, getRoster,
  setRosterRole, setRosterLineup, recordTrade, getTrades, getDraftResults, setNominationMode, nominatePlayer, clearNomination,
  getExpiredNominations, resolveExpiredNomination, getAuctionState, getHomeSummary, getSeasons, getCurrentSeason,
  ensureBudgetForManager, getAuctionSession, getSchedule, generateLeagueSchedule, recordScheduleScore,
  getScheduleBoxScore, uploadScheduleBoxScore, getLeaguePlayerStats, getPlayerSeasonStats,
  getPlayoffs, startPlayoffs, recordPlayoffScore, getSeasonArchive, importSeasonArchive,
  importStandingsArchive, importSeasonWorkbook,
  DEFAULT_SEASON_ID, NOMINATION_SECONDS, MAX_CHARACTER_ROSTER,
};
