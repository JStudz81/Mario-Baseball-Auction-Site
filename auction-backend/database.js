// database.js
const sqlite3 = require('sqlite3').verbose();
const { PLAYERS: players, BUDGET: budget, PATCHES: patches, LEAGUES: leagues  } = require('./data.js');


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

async function initDB() {
  db = new sqlite3.Database('sqlite.db');

  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    team TEXT NOT NULL,
    league_id TEXT NOT NULL DEFAULT 'main',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);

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
  await ensureColumn('bids', 'league_id', "TEXT NOT NULL DEFAULT 'main'");

  await run('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, code TEXT, name TEXT, image TEXT)');
  await run('CREATE TABLE IF NOT EXISTS patches (player_id TEXT, patch_description TEXT)');
  await run('CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY, label TEXT)');
  await run('CREATE TABLE IF NOT EXISTS managers (id TEXT PRIMARY KEY, name TEXT, team TEXT, color TEXT, league_id TEXT)');
  await ensureColumn('managers', 'user_id', 'INTEGER REFERENCES users(id)');
  await run('CREATE TABLE IF NOT EXISTS budget (amount REAL, manager_id TEXT)');

  // Earlier boots inserted budget and patch rows on every start because those
  // tables had no unique key, so ON CONFLICT never fired.
  await run(`DELETE FROM budget WHERE rowid NOT IN (
    SELECT MIN(rowid) FROM budget GROUP BY manager_id
  )`);
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_manager ON budget(manager_id)');

  // Initialize budgets for all managers that don't have one yet
  const existingManagers = await all('SELECT id FROM managers WHERE id NOT IN (SELECT manager_id FROM budget)');
  for (const manager of existingManagers) {
    await run('INSERT OR IGNORE INTO budget (amount, manager_id) VALUES (?, ?)', [200, manager.id]);
  }
  await run(`DELETE FROM patches WHERE rowid NOT IN (
    SELECT MIN(rowid) FROM patches GROUP BY player_id
  )`);
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_patches_player ON patches(player_id)');

  for (const player of players) {
    await run(
      'INSERT INTO players (id, code, name, image) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      [player.id, player.code, player.name, player.image]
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
        'INSERT INTO budget (amount, manager_id) VALUES (?, ?) ON CONFLICT(manager_id) DO NOTHING',
        [budget, manager.id]
      );
    }
  }

  // Link any registered users that don't have a manager row yet (accounts
  // created before the link existed, or a registration that crashed between
  // inserting the user and the manager). Registered-user managers get an
  // id of 'user-<users.id>', which cannot collide with the seeded ids.
  await run(`
    INSERT INTO managers (id, name, team, league_id, user_id)
    SELECT 'user-' || u.id, u.username, u.team, u.league_id, u.id
    FROM users u
    WHERE NOT EXISTS (SELECT 1 FROM managers m WHERE m.user_id = u.id)
  `);
  // Enforce at most one manager per linked user; seeded managers keep user_id NULL.
  await run('CREATE UNIQUE INDEX IF NOT EXISTS idx_managers_user ON managers(user_id)');
}

async function queryDB(sql, params) {
  return all(sql, params);
}

// CRUD operations for auction_items
async function createAuctionItem(player_id, current_patch_level = 0, description = '', status = 'available') {
  return new Promise((resolve, reject) => {
    db.run('INSERT INTO auction_items (player_id, current_patch_level, description, status) VALUES (?, ?, ?, ?)',
      [player_id, current_patch_level, description, status],
      function(err) {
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
      function(err) {
        if (err) return reject(err);
        resolve(this.changes > 0 ? updates : null);
      }
    );
  });
}

async function deleteAuctionItem(id) {
  return new Promise((resolve, reject) => {
    db.run('DELETE FROM auction_items WHERE id = ?', [id], function(err) {
      if (err) return reject(err);
      resolve(this.changes > 0 ? { id } : null);
    });
  });
}

// Get all auction items with pagination support
async function getAuctionItems(page = 1, limit = 100) {
  const offset = (page - 1) * limit;
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM auction_items ORDER BY created_at DESC LIMIT ? OFFSET ?', 
      [limit, offset], 
      (err, rows) => {
        if (err) return reject(err);
        
        // Get total count for pagination metadata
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

async function createBid(player_id, bidder, amount, league_id = 'main') {
  const result = await run(
    'INSERT INTO bids (player_id, bidder, amount, league_id) VALUES (?, ?, ?, ?)',
    [player_id, bidder, amount, league_id]
  );
  return { id: result.lastID, player_id, bidder, amount, league_id };
}

async function getBidHistory(player_id = null) {
  const sql = player_id
    ? 'SELECT * FROM bids WHERE player_id = ? ORDER BY id DESC'
    : 'SELECT * FROM bids ORDER BY id DESC';
  return all(sql, player_id ? [player_id] : []);
}

async function getLatestBid(player_id, league_id = 'main') {
  return get(
    'SELECT * FROM bids WHERE player_id = ? AND league_id = ? ORDER BY id DESC LIMIT 1',
    [player_id, league_id]
  );
}

async function getPlayersForLeague(league_id = 'main') {
  return all(
    `SELECT p.id, p.code, p.name, p.image,
            b.bidder AS bidder,
            COALESCE(b.amount, 0) AS amount
     FROM players p
     LEFT JOIN bids b ON b.id = (
       SELECT id FROM bids
       WHERE player_id = p.id AND league_id = ?
       ORDER BY id DESC
       LIMIT 1
     )
     ORDER BY p.name`,
    [league_id]
  );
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

async function placeValidatedBid({ playerId, bidder, amount, leagueId = 'main' }) {
  return withTransaction(() => placeValidatedBidUnlocked({ playerId, bidder, amount, leagueId }));
}

async function placeValidatedBidUnlocked({ playerId, bidder, amount, leagueId = 'main' }) {
  const player = await get('SELECT * FROM players WHERE id = ?', [playerId]);
  if (!player) {
    throw new BidError('Player not found', 404);
  }

  const manager = await get(
    'SELECT * FROM managers WHERE name = ? AND league_id = ?',
    [bidder, leagueId]
  );
  if (!manager) {
    throw new BidError('That manager is not in this league', 400);
  }

  const current = await getLatestBid(playerId, leagueId);
  const currentAmount = current ? Number(current.amount) : 0;
  const currentBidder = current ? current.bidder : null;

  if (currentBidder && currentBidder === bidder) {
    throw new BidError(`${bidder} already holds ${player.name}`, 400);
  }
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= currentAmount) {
    const minimum = currentAmount + 1;
    throw new BidError(`Bid must be a whole dollar amount of at least $${minimum}`, 400);
  }

  const budgetRow = await get('SELECT amount FROM budget WHERE manager_id = ?', [manager.id]);
  const cap = Number(budgetRow?.amount) || 0;
  const spentRow = await get(
    `SELECT COALESCE(SUM(b.amount), 0) AS spent
     FROM bids b
     WHERE b.league_id = ?
       AND b.bidder = ?
       AND b.player_id != ?
       AND b.id = (
         SELECT MAX(id) FROM bids
         WHERE league_id = b.league_id AND player_id = b.player_id
       )`,
    [leagueId, bidder, playerId]
  );
  const spent = Number(spentRow?.spent) || 0;
  if (spent + amount > cap) {
    const remaining = Math.max(0, cap - spent);
    throw new BidError(`${bidder} has $${remaining} left. This bid does not fit.`, 400);
  }

  const bid = await createBid(playerId, bidder, amount, leagueId);
  return {
    bid,
    player: {
      id: player.id,
      code: player.code,
      name: player.name,
      image: player.image,
      bidder,
      amount,
    },
    remaining: cap - spent - amount,
    budget: cap,
  };
}

async function getManagersByLeague(league_id = 'main') {
  return all(
    `SELECT id, name, team, color, league_id
     FROM managers
     WHERE lower(league_id) = lower(?)
     ORDER BY name`,
    [league_id]
  );
}

async function clearBids() {
  await run('DELETE FROM bids');
  return { message: 'All bids have been cleared from the database' };
}

module.exports = { initDB, queryDB, createAuctionItem, updateAuctionItem, deleteAuctionItem, getAuctionItems, getAuctionItemById,
                   createBid, getBidHistory, getLatestBid, getPlayersForLeague, placeValidatedBid, BidError, getManagersByLeague, clearBids };