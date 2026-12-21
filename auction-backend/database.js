// database.js
const sqlite3 = require('sqlite3').verbose();
const { PLAYERS: players, BUDGET: budget, PATCHES: patches, LEAGUES: leagues  } = require('./data.js');


let db;

async function initDB() {
  db = new sqlite3.Database('sqlite.db');
  return new Promise((resolve, reject) => {
    db.serialize(async () => {
      // Create users table for authentication
      await db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        team TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);

      // Create auction_items table for the auction system
      await db.run(`CREATE TABLE IF NOT EXISTS auction_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL,
        current_patch_level INTEGER DEFAULT 0,
        description TEXT,
        status TEXT DEFAULT 'available',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);

      // Create bids table for tracking bid history
      await db.run(`CREATE TABLE IF NOT EXISTS bids (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL,
        bidder TEXT NOT NULL,
        amount REAL NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);

      // Create tables
      await db.run('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY,code TEXT,name TEXT,image TEXT)');

      await db.run('CREATE TABLE IF NOT EXISTS patches (player_id TEXT,patch_description TEXT)');

      await db.run('CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY,label TEXT)');

      await db.run('CREATE TABLE IF NOT EXISTS managers (id TEXT PRIMARY KEY,name TEXT,team TEXT,color TEXT,league_id TEXT)');

      await db.run('CREATE TABLE IF NOT EXISTS budget (amount REAL, manager_id TEXT)');

      // Insert players
      players.forEach(player => {
        db.run('INSERT INTO players (id, code, name, image) VALUES (?, ?, ?, ?) on conflict do nothing', [
          player.id, player.code, player.name, player.image
        ]);
      });

      // Insert patches
      Object.entries(patches).forEach(([playerId, description]) => {
        db.run('INSERT INTO patches (player_id, patch_description) VALUES (?, ?) on conflict do nothing', [
          playerId, description
        ]);
      });

      // Insert leagues
      leagues.forEach(league => {
        db.run('INSERT INTO leagues (id, label) VALUES (?, ?) on conflict do nothing', [
          league.id, league.label
        ]);
      });

      // Insert managers
      leagues.forEach(league => {
        league.managers.forEach(manager => {
          db.run('INSERT INTO managers (id, name, team, color, league_id) VALUES (?, ?, ?, ?, ?) on conflict do nothing', [
            manager.id, manager.name, manager.team, manager.color, league.id
          ]);
          // Insert budget
          db.run('INSERT INTO budget (amount, manager_id) VALUES (?, ?) on conflict do nothing', [budget, manager.id]);
        });
      });


      resolve();
    });
  });
}

async function queryDB(sql, params) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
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

async function updateAuctionItem(id, updates) {
  const fields = [];
  const values = [];
  let hasError = false;

  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined && value !== null) {
      fields.push(`${key} = ?`);
      values.push(value);
    }
  }

  if (fields.length === 0) {
    return reject(new Error('No fields to update'));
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

async function createBid(player_id, bidder, amount) {
  return new Promise((resolve, reject) => {
    db.run('INSERT INTO bids (player_id, bidder, amount) VALUES (?, ?, ?)',
      [player_id, bidder, amount],
      function(err) {
        if (err) return reject(err);
        resolve({ id: this.lastID, player_id, bidder, amount });
      }
    );
  });
}

async function getBidHistory(player_id = null) {
  return new Promise((resolve, reject) => {
    const sql = player_id 
      ? 'SELECT * FROM bids WHERE player_id = ? ORDER BY timestamp DESC' 
      : 'SELECT * FROM bids ORDER BY timestamp DESC';
    db.all(sql, player_id || [], (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function getLatestBid(player_id) {
  return new Promise((resolve, reject) => {
    db.get('SELECT * FROM bids WHERE player_id = ? ORDER BY timestamp DESC LIMIT 1', [player_id], (err, row) => {
      if (err) return reject(err);
      resolve(row || null);
    });
  });
}

module.exports = { initDB, queryDB, createAuctionItem, updateAuctionItem, deleteAuctionItem, getAuctionItems, getAuctionItemById,
                   createBid, getBidHistory, getLatestBid };