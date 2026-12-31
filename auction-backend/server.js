const express = require('express');
const { initDB, queryDB, createAuctionItem, updateAuctionItem, deleteAuctionItem, getAuctionItems, getAuctionItemById, getBidHistory, getPlayersForLeague, placeValidatedBid, getManagersByLeague, clearBids } = require('./database');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'auction-secret-2027';

const http = require('http');
const { Server } = require('socket.io')

// Database is opened in start() before the server accepts requests.

app.use(cors({
  origin: ['http://localhost:4200', 'http://68.40.73.29:4200']
}));app.use(express.json());
app.use(session({ 
  secret: JWT_SECRET, 
  resave: false, 
  saveUninitialized: false,
  cookie: { secure: false } // Set to true in production with HTTPS
}));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ['http://localhost:4200', 'http://68.40.73.29:4200'], // Your Angular dev URL
    methods: ['GET', 'POST']
  }
});

let sharedState = { count: 0 };

io.on('connection', (socket) => {
  // Send current state immediately when a user connects or refreshes
  socket.emit('state:sync', sharedState);

  // Listen for button click events from any client
  socket.on('action:click', (payload) => {
    // 1. Validate & update server-side truth
    sharedState = { ...sharedState, ...payload };

    // 2. Broadcast updated state to everyone (including sender)
    io.emit('state:sync', sharedState);
  });
});

const db = new sqlite3.Database('sqlite.db');

// Promise wrapper around a prepared INSERT that resolves with the new row id.
function insert(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.prepare(sql).run(...params, function (err) {
      if (err) return reject(err);
      resolve(this.lastID);
    });
  });
}

// Auth routes
app.post('/auth/register', async (req, res) => {
  const { username, password, team, league } = req.body;
  
  if (!username || !password || !team || !league) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    // Check for existing account by username
    const rows = await queryDB('SELECT id FROM users WHERE username = ?', [username]);
    if (rows.length > 0) {
      return res.status(409).json({ error: 'Account with this username already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Insert new user and capture the generated id
    const userId = await insert('INSERT INTO users (username, password, team, league_id) VALUES (?, ?, ?, ?)',
      [username, hashedPassword, team, league]);

    // Create the linked manager record with the correct league_id
    const managerId = `user-${userId}`;
    await insert('INSERT INTO managers (id, name, team, league_id, user_id) VALUES (?, ?, ?, ?, ?)',
      [managerId, username, team, league, userId]);
    
    // Initialize budget for new manager - use INSERT OR IGNORE to handle unique constraint
    await insert('INSERT OR IGNORE INTO budget (amount, manager_id) VALUES (?, ?)',
      [200, managerId]);
    
    // Return user data without password for security
    const userData = await queryDB('SELECT id, username, team, league_id FROM users WHERE id = ?', [userId]);
    res.status(201).json({ message: 'Registration successful', user: userData[0] });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ error: 'Account with this username already exists' });
    }
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/auth/login', async (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }
  
  try {
    // Find user by username
    const rows = await queryDB('SELECT id, username, team, league_id, password FROM users WHERE username = ?', [username]);
    
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const user = rows[0];
    
    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);
    
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Create JWT token and session
    req.session.token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '24h' });
    req.session.username = user.username;
    req.session.team = user.team;
    req.session.league = user.league_id;
    
    res.json({
      message: 'Login successful',
      user: { id: user.id, username: user.username, team: user.team, league: user.league_id },
      token: req.session.token
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
});

app.get('/auth/me', async (req, res) => {
  if (!req.session.token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  
  // Get manager info from session - the manager name is stored in session
  const managerName = req.session.team; // team contains the manager name for lookup
  const league = req.session.league;
  
  try {
    const managers = await getManagersByLeague(league);
    const manager = managers.find(m => m.name === managerName);
    
    if (manager) {
      res.json({
        user: {
          id: manager.id,
          name: manager.name,
          team: manager.team,
          league: manager.league_id
        }
      });
    } else {
      // Manager not found in database - could be stale session
      return res.status(401).json({ error: 'Manager not found for this account' });
    }
  } catch (err) {
    console.error('Error fetching manager info:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out' });
});

// Protected data routes
app.get('/players', async (req, res) => {
  try {
    const league = typeof req.query.league === 'string' && req.query.league ? req.query.league : 'main';
    const rows = await getPlayersForLeague(league);
    res.json(rows);
  } catch (error) {
    console.error('Players GET error:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/budget', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM budget');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/leagues', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM leagues');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/leagues/:leagueId/managers', async (req, res) => {
  try {
    const leagueId = req.params.leagueId;
    console.log(`Fetching managers for leagueId: ${leagueId}`);

    const rows = await getManagersByLeague(leagueId);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching managers for leagueId:', error);
    res.status(500).json({ error: 'Database error', details: error.message });
  }
});

app.get('/managers', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM managers');
    res.json(rows);
  } catch (error) {
    console.error('Error fetching managers:', error);
    res.status(500).json({ error: 'Database error', details: error.message });
  }
});

app.get('/patches', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM patches');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Auction Items CRUD routes
app.get('/api/auction-items', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 100;
    const { items, total, page: p, limit: l } = await getAuctionItems(page, limit);
    res.json({ data: items, meta: { total, page: p, limit: l, pages: Math.ceil(total / l) } });
  } catch (error) {
    console.error('Auction items GET error:', error);
    res.status(500).json({ error: 'Server error fetching auction items' });
  }
});

app.post('/api/auction-items', async (req, res) => {
  try {
    const { player_id, current_patch_level, description, status } = req.body;
    
    if (!player_id) {
      return res.status(400).json({ error: 'player_id is required' });
    }
    
    const newItem = await createAuctionItem(player_id, current_patch_level, description, status);
    res.status(201).json(newItem);
  } catch (error) {
    console.error('Auction items POST error:', error);
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ error: 'Player ID already exists in auction_items' });
    }
    res.status(500).json({ error: 'Server error creating auction item' });
  }
});

app.put('/api/auction-items/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const updates = req.body;
    
    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'At least one field must be provided for update' });
    }
    
    // Check if item exists first
    const existingItem = await getAuctionItemById(id);
    if (!existingItem) {
      return res.status(404).json({ error: 'Auction item not found' });
    }
    
    const updatedItem = await updateAuctionItem(id, updates);
    res.json(updatedItem);
  } catch (error) {
    console.error('Auction items PUT error:', error);
    res.status(500).json({ error: 'Server error updating auction item' });
  }
});

app.delete('/api/auction-items/:id', async (req, res) => {
  try {
    const id = req.params.id;
    
    // Check if item exists first
    const existingItem = await getAuctionItemById(id);
    if (!existingItem) {
      return res.status(404).json({ error: 'Auction item not found' });
    }
    
    await deleteAuctionItem(id);
    res.json({ message: 'Auction item deleted successfully', id });
  } catch (error) {
    console.error('Auction items DELETE error:', error);
    res.status(500).json({ error: 'Server error deleting auction item' });
  }
});

// Bids endpoint - requires authentication and validates bidder matches logged-in user
app.post('/api/bids/place', async (req, res) => {
  try {
    console.log(req.body)
    // Check if user is authenticated
    if (!req.body.token) {
      return res.status(401).json({ error: 'Authentication required. Please login first.' });
    }

    // Get the authenticated user's manager info
    const { getManagersByLeague } = require('./database');
    const league = req.body.league_id;
    const managerName = req.body.bidder;
    
    let manager;
    try {
      const managers = await getManagersByLeague(league);
      manager = managers.find(m => m.name === managerName);
      
      if (!manager) {
        return res.status(403).json({ error: 'Manager not found for this account' });
      }
    } catch (err) {
      console.error('Error fetching manager info:', err);
      return res.status(500).json({ error: 'Server error' });
    }

    const { player_id, bidder, amount, league_id } = req.body;

    if (!player_id || !bidder || typeof amount !== 'number') {
      return res.status(400).json({ error: 'Missing required fields: player_id, bidder, amount' });
    }

    // Validate that the bidder matches the authenticated user's manager
    if (bidder !== manager.name) {
      return res.status(403).json({
        error: `Only ${manager.name} can place bids for this account.`,
        allowedBidder: manager.name
      });
    }

    const result = await placeValidatedBid({
      playerId: player_id,
      bidder,
      amount,
      leagueId: league_id || 'main',
    });

    io.emit('state:sync', { reason: 'bid', leagueId: league_id || 'main', playerId: player_id });

    res.status(201).json({
      message: 'Bid placed successfully',
      ...result,
    });
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) {
      console.error('Bids POST error:', error);
    }
    res.status(status).json({
      error: status >= 500 ? 'Server error placing bid' : error.message,
    });
  }
});

app.get('/api/bids/history', async (req, res) => {
  try {
    const player_id = req.query.player_id;
    const bids = await getBidHistory(player_id);
    
    res.json({ data: bids });
  } catch (error) {
    console.error('Bids GET error:', error);
    res.status(500).json({ error: 'Server error fetching bid history' });
  }
});

app.post('/api/reset-bids', async (req, res) => {
  try {
    const result = await clearBids();
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to reset bids:' + error });
  }
});

function start() {
  return initDB()
    .then(() => {
      server.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
      });
    })
    .catch((error) => {
      console.error('Failed to start auction server:', error);
      process.exit(1);
    });
}

if (require.main === module) {
  start();
}

module.exports = { app, start };
