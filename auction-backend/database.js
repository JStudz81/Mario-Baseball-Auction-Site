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
      
      // Create tables
      await db.run('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY,code TEXT,name TEXT,image TEXT)');
      
      await db.run('CREATE TABLE IF NOT EXISTS patches (player_id TEXT,patch_description TEXT)');
      
      await db.run('CREATE TABLE IF NOT EXISTS leagues (id TEXT PRIMARY KEY,label TEXT)');
      
      await db.run('CREATE TABLE IF NOT EXISTS managers (id TEXT PRIMARY KEY,name TEXT,team TEXT,color TEXT,league_id TEXT)');
      
      await db.run('CREATE TABLE IF NOT EXISTS budget (amount REAL, manager_id TEXT)');
      
      // Insert players
      //const players = require('./data.js').PLAYERS;
      players.forEach(player => {
        db.run('INSERT INTO players (id, code, name, image) VALUES (?, ?, ?, ?) on conflict do nothing', [
          player.id, player.code, player.name, player.image
        ]);
      });
      
      // Insert patches
      // const patches = require('./data.js').PATCHES;
      Object.entries(patches).forEach(([playerId, description]) => {
        db.run('INSERT INTO patches (player_id, patch_description) VALUES (?, ?) on conflict do nothing', [
          playerId, description
        ]);
      });
      
      // Insert leagues
      // const leagues = require('./data.js').LEAGUES;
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
          // const budget = require('./data.js').BUDGET;
          db.run('INSERT INTO budget (amount, manager_id) VALUES (?, ?) on conflict do nothing', 200, manager.id);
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

module.exports = { initDB, queryDB };