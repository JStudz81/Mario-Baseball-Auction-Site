const express = require('express');
const {
  initDB, queryDB, createAuctionItem, updateAuctionItem, deleteAuctionItem, getAuctionItems, getAuctionItemById,
  getBidHistory, getPlayersForLeague, placeValidatedBid, getManagersByLeague, clearBids, getBudgetRows,
  getUserById, getManagerForUser, lockPlayer, lockDraft, unlockDraft, getRoster, setRosterRole, setRosterLineup, recordTrade,
  getTrades, getDraftResults, setNominationMode, nominatePlayer, clearNomination, getExpiredNominations,
  resolveExpiredNomination, getAuctionState, getHomeSummary, getSeasons, getCurrentSeason, ensureBudgetForManager,
  getSchedule, generateLeagueSchedule, recordScheduleScore,
  getScheduleBoxScore, uploadScheduleBoxScore, getLeaguePlayerStats, getPlayerSeasonStats,
  getPlayoffs, startPlayoffs, recordPlayoffScore, getSeasonArchive, importSeasonArchive, importSeasonWorkbook, DEFAULT_SEASON_ID,
} = require('./database');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'auction-secret-2027';

const http = require('http');
const { Server } = require('socket.io');

function isAllowedOrigin(origin) {
  if (!origin) {
    return true;
  }
  const allowed = [
    'http://localhost:4200',
    'http://127.0.0.1:4200',
    'http://68.40.73.29:4200',
  ];
  if (allowed.includes(origin)) {
    return true;
  }
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' || url.port !== '4200') {
      return false;
    }
    const host = url.hostname;
    return /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/.test(host);
  } catch {
    return false;
  }
}

app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
}));
app.use(express.json({ limit: '2mb' }));
app.use(session({
  secret: JWT_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false },
}));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
    methods: ['GET', 'POST'],
  },
});

io.on('connection', (socket) => {
  socket.emit('state:sync', { reason: 'connect' });
});

function emitSync(payload) {
  io.emit('state:sync', payload);
}

function leagueFrom(req) {
  return (typeof req.query.league === 'string' && req.query.league)
    || req.body?.league_id
    || req.body?.league
    || 'Main';
}

function seasonFrom(req) {
  return (typeof req.query.season === 'string' && req.query.season)
    || req.body?.season_id
    || req.body?.season
    || DEFAULT_SEASON_ID;
}

function publicUser(user, manager) {
  return {
    id: user.id,
    username: user.username,
    team: user.team,
    league: user.league_id,
    is_admin: Boolean(user.is_admin),
    manager_id: manager?.id || null,
  };
}

function signToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '24h' });
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.body?.token;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please login first.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please login first.' });
    }
    const manager = await getManagerForUser(user.id);
    req.user = user;
    req.manager = manager;
    req.token = token;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Authentication required. Please login first.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

function sendError(res, error, fallback) {
  const status = error.status || 500;
  if (status >= 500) {
    console.error(fallback, error);
  }
  res.status(status).json({
    error: status >= 500 ? fallback : error.message,
  });
}

app.post('/auth/register', async (req, res) => {
  const { username, password, team, league } = req.body;

  if (!username || !password || !team || !league) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    const leagues = await queryDB('SELECT id, label FROM leagues');
    const matchedLeague = leagues.find((item) => item.id === league || item.label === league);
    if (!matchedLeague) {
      return res.status(400).json({ error: 'Unknown league' });
    }

    const rows = await queryDB('SELECT id FROM users WHERE username = ?', [username]);
    if (rows.length > 0) {
      return res.status(409).json({ error: 'Account with this username already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const existingAdmin = await queryDB('SELECT id FROM users WHERE is_admin = 1 LIMIT 1');
    const isAdmin = existingAdmin.length === 0 ? 1 : 0;

    await queryDB(
      'INSERT INTO users (username, password, team, league_id, is_admin) VALUES (?, ?, ?, ?, ?)',
      [username, hashedPassword, team, matchedLeague.id, isAdmin]
    );
    const created = await queryDB('SELECT id, username, team, league_id, is_admin FROM users WHERE username = ?', [username]);
    const user = created[0];
    const managerId = `user-${user.id}`;
    await queryDB(
      'INSERT INTO managers (id, name, team, league_id, user_id) VALUES (?, ?, ?, ?, ?)',
      [managerId, username, team, matchedLeague.id, user.id]
    );
    const currentSeason = await getCurrentSeason();
    await ensureBudgetForManager(managerId, currentSeason?.id || DEFAULT_SEASON_ID);

    const token = signToken(user.id);
    const manager = await getManagerForUser(user.id);
    res.status(201).json({
      message: 'Registration successful',
      user: publicUser(user, manager),
      token,
    });
  } catch (error) {
    if (String(error.message).includes('UNIQUE constraint failed')) {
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
    const rows = await queryDB(
      'SELECT id, username, team, league_id, password, is_admin FROM users WHERE username = ?',
      [username]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = signToken(user.id);
    req.session.token = token;
    req.session.username = user.username;
    req.session.team = user.team;
    req.session.league = user.league_id;

    const manager = await getManagerForUser(user.id);
    res.json({
      message: 'Login successful',
      user: publicUser(user, manager),
      token,
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
});

app.get('/auth/me', authenticate, async (req, res) => {
  res.json({ user: publicUser(req.user, req.manager) });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out' });
});

app.get('/players', async (req, res) => {
  try {
    const rows = await getPlayersForLeague(leagueFrom(req), seasonFrom(req));
    res.json(rows);
  } catch (error) {
    console.error('Players GET error:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/budget', async (req, res) => {
  try {
    const rows = await getBudgetRows(leagueFrom(req), seasonFrom(req));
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

app.get('/seasons', async (req, res) => {
  try {
    res.json(await getSeasons());
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

app.get('/leagues/:leagueId/managers', async (req, res) => {
  try {
    const season = typeof req.query.season === 'string' ? req.query.season : null;
    const rows = await getManagersByLeague(req.params.leagueId, season);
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

app.get('/api/auction-state', async (req, res) => {
  try {
    res.json(await getAuctionState(leagueFrom(req), seasonFrom(req)));
  } catch (error) {
    sendError(res, error, 'Server error fetching auction state');
  }
});

app.get('/api/home', async (req, res) => {
  try {
    const managerName = typeof req.query.manager === 'string' ? req.query.manager : null;
    res.json(await getHomeSummary({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      managerName,
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching home summary');
  }
});

app.get('/api/roster', async (req, res) => {
  try {
    const result = await getRoster({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      managerId: typeof req.query.manager_id === 'string' ? req.query.manager_id : null,
      managerName: typeof req.query.manager === 'string' ? req.query.manager : null,
    });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error fetching roster');
  }
});

app.put('/api/roster/lineup', authenticate, async (req, res) => {
  try {
    const result = await setRosterLineup({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      managerId: typeof req.body.manager_id === 'string' ? req.body.manager_id : null,
      managerName: typeof req.body.manager === 'string' ? req.body.manager : null,
      battingOrder: req.body.batting_order,
      positions: req.body.positions,
      actorManagerId: req.manager?.id,
      isAdmin: Boolean(req.user.is_admin),
    });
    emitSync({ reason: 'roster', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error updating roster lineup');
  }
});

app.patch('/api/roster/:playerId', authenticate, async (req, res) => {
  try {
    const slot = await setRosterRole({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      playerId: req.params.playerId,
      position: req.body.position,
      isCaptain: req.body.is_captain,
      actorManagerId: req.manager?.id,
      isAdmin: Boolean(req.user.is_admin),
    });
    emitSync({ reason: 'roster', leagueId: leagueFrom(req), seasonId: seasonFrom(req), playerId: req.params.playerId });
    res.json(slot);
  } catch (error) {
    sendError(res, error, 'Server error updating roster role');
  }
});

app.get('/api/draft-results', async (req, res) => {
  try {
    res.json(await getDraftResults(leagueFrom(req), seasonFrom(req)));
  } catch (error) {
    sendError(res, error, 'Server error fetching draft results');
  }
});

app.get('/api/trades', async (req, res) => {
  try {
    res.json(await getTrades(leagueFrom(req), seasonFrom(req)));
  } catch (error) {
    sendError(res, error, 'Server error fetching trades');
  }
});

app.get('/api/schedule', async (req, res) => {
  try {
    res.json(await getSchedule({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching schedule');
  }
});

app.post('/api/schedule/generate', authenticate, requireAdmin, async (req, res) => {
  try {
    const schedule = await generateLeagueSchedule({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'schedule', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(schedule);
  } catch (error) {
    sendError(res, error, 'Server error generating schedule');
  }
});

app.put('/api/schedule/games/:id/score', authenticate, requireAdmin, async (req, res) => {
  try {
    const schedule = await recordScheduleScore({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      gameId: Number(req.params.id),
      homeScore: req.body?.home_score,
      awayScore: req.body?.away_score,
    });
    emitSync({ reason: 'score', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(schedule);
  } catch (error) {
    sendError(res, error, 'Server error recording schedule score');
  }
});

app.get('/api/schedule/games/:id/box-score', async (req, res) => {
  try {
    res.json(await getScheduleBoxScore({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      gameId: Number(req.params.id),
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching box score');
  }
});

app.post('/api/schedule/games/:id/box-score', authenticate, requireAdmin, async (req, res) => {
  try {
    const result = await uploadScheduleBoxScore({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      gameId: Number(req.params.id),
      stats: req.body,
    });
    emitSync({ reason: 'score', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error uploading box score');
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    res.json(await getLeaguePlayerStats({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching player stats');
  }
});

app.get('/api/season-archive', async (req, res) => {
  try {
    res.json(await getSeasonArchive({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching season archive');
  }
});

app.post(
  '/api/season-archive',
  authenticate,
  requireAdmin,
  (req, res, next) => {
    const type = String(req.headers['content-type'] || '');
    if (type.includes('application/json')) {
      return next();
    }
    return express.raw({ type: () => true, limit: '150mb' })(req, res, next);
  },
  async (req, res) => {
    try {
      const payload = Buffer.isBuffer(req.body) ? req.body : req.body;
      if (!payload || (Buffer.isBuffer(payload) && payload.length === 0)) {
        return res.status(400).json({ error: 'Choose a season stats or standings workbook to import.' });
      }
      const result = await importSeasonWorkbook({
        leagueId: leagueFrom(req),
        seasonId: seasonFrom(req),
        payload,
        sourceName: typeof req.query.filename === 'string' ? req.query.filename : null,
      });
      emitSync({ reason: 'archive', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
      res.json(result);
    } catch (error) {
      sendError(res, error, 'Server error importing season archive');
    }
  }
);

app.get('/api/stats/:playerId', async (req, res) => {
  try {
    res.json(await getPlayerSeasonStats({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      playerId: req.params.playerId,
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching player stats');
  }
});

app.get('/api/playoffs', async (req, res) => {
  try {
    res.json(await getPlayoffs({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    }));
  } catch (error) {
    sendError(res, error, 'Server error fetching playoffs');
  }
});

app.post('/api/playoffs/start', authenticate, requireAdmin, async (req, res) => {
  try {
    const playoffs = await startPlayoffs({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'playoffs', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(playoffs);
  } catch (error) {
    sendError(res, error, 'Server error starting playoffs');
  }
});

app.put('/api/playoffs/games/:id/score', authenticate, requireAdmin, async (req, res) => {
  try {
    const playoffs = await recordPlayoffScore({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      gameId: Number(req.params.id),
      homeScore: req.body?.home_score,
      awayScore: req.body?.away_score,
    });
    emitSync({ reason: 'playoffs', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(playoffs);
  } catch (error) {
    sendError(res, error, 'Server error recording playoff score');
  }
});

app.post('/api/trades', authenticate, requireAdmin, async (req, res) => {
  try {
    const { from_manager_id, to_manager_id, player_id, note } = req.body;
    if (!from_manager_id || !to_manager_id || !player_id) {
      return res.status(400).json({ error: 'from_manager_id, to_manager_id, and player_id are required' });
    }
    const trade = await recordTrade({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      fromManagerId: from_manager_id,
      toManagerId: to_manager_id,
      playerId: player_id,
      note,
    });
    emitSync({ reason: 'trade', leagueId: leagueFrom(req), seasonId: seasonFrom(req), playerId: player_id });
    res.status(201).json(trade);
  } catch (error) {
    sendError(res, error, 'Server error recording trade');
  }
});

app.post('/api/auction/lock-player', authenticate, requireAdmin, async (req, res) => {
  try {
    const playerId = req.body.player_id;
    if (!playerId) {
      return res.status(400).json({ error: 'player_id is required' });
    }
    const result = await lockPlayer({
      playerId,
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'lock', leagueId: leagueFrom(req), seasonId: seasonFrom(req), playerId });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error locking player');
  }
});

app.post('/api/auction/lock-draft', authenticate, requireAdmin, async (req, res) => {
  try {
    const result = await lockDraft({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'lock-draft', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error locking draft');
  }
});

app.post('/api/auction/unlock-draft', authenticate, requireAdmin, async (req, res) => {
  try {
    const result = await unlockDraft({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'unlock-draft', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(result);
  } catch (error) {
    sendError(res, error, 'Server error unlocking draft');
  }
});

app.post('/api/auction/nomination-mode', authenticate, requireAdmin, async (req, res) => {
  try {
    const sessionState = await setNominationMode({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
      enabled: Boolean(req.body.enabled),
    });
    emitSync({ reason: 'nomination-mode', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(sessionState);
  } catch (error) {
    sendError(res, error, 'Server error updating nomination mode');
  }
});

app.post('/api/auction/nominate', authenticate, async (req, res) => {
  try {
    if (!req.body.player_id) {
      return res.status(400).json({ error: 'player_id is required' });
    }
    if (!req.user.is_admin && !req.manager) {
      return res.status(403).json({ error: 'No manager is linked to this account' });
    }
    const league = leagueFrom(req);
    if (!req.user.is_admin && req.manager?.league_id && req.manager.league_id.toLowerCase() !== String(league).toLowerCase()) {
      return res.status(403).json({ error: 'You can only nominate in your own league' });
    }
    const state = await nominatePlayer({
      leagueId: league,
      seasonId: seasonFrom(req),
      playerId: req.body.player_id,
      seconds: req.body.seconds,
      actorManagerId: req.manager?.id || null,
      isAdmin: Boolean(req.user.is_admin),
    });
    emitSync({ reason: 'nominate', leagueId: leagueFrom(req), seasonId: seasonFrom(req), playerId: req.body.player_id });
    res.json(state);
  } catch (error) {
    sendError(res, error, 'Server error nominating player');
  }
});

app.post('/api/auction/clear-nomination', authenticate, requireAdmin, async (req, res) => {
  try {
    const state = await clearNomination({
      leagueId: leagueFrom(req),
      seasonId: seasonFrom(req),
    });
    emitSync({ reason: 'clear-nomination', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.json(state);
  } catch (error) {
    sendError(res, error, 'Server error clearing nomination');
  }
});

app.get('/api/auction-items', async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 100;
    const { items, total, page: p, limit: l } = await getAuctionItems(page, limit);
    res.json({ data: items, meta: { total, page: p, limit: l, pages: Math.ceil(total / l) } });
  } catch (error) {
    console.error('Auction items GET error:', error);
    res.status(500).json({ error: 'Server error fetching auction items' });
  }
});

app.post('/api/auction-items', authenticate, requireAdmin, async (req, res) => {
  try {
    const { player_id, current_patch_level, description, status } = req.body;
    if (!player_id) {
      return res.status(400).json({ error: 'player_id is required' });
    }
    const item = await createAuctionItem(player_id, current_patch_level, description, status);
    res.status(201).json(item);
  } catch (error) {
    console.error('Auction items POST error:', error);
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ error: 'Player ID already exists in auction_items' });
    }
    res.status(500).json({ error: 'Server error creating auction item' });
  }
});

app.put('/api/auction-items/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const updates = req.body;
    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'At least one field must be provided for update' });
    }
    const existing = await getAuctionItemById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Auction item not found' });
    }
    const updatedItem = await updateAuctionItem(id, updates);
    res.json(updatedItem);
  } catch (error) {
    console.error('Auction items PUT error:', error);
    res.status(500).json({ error: 'Server error updating auction item' });
  }
});

app.delete('/api/auction-items/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const existing = await getAuctionItemById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Auction item not found' });
    }
    await deleteAuctionItem(id);
    res.json({ message: 'Auction item deleted successfully', id });
  } catch (error) {
    console.error('Auction items DELETE error:', error);
    res.status(500).json({ error: 'Server error deleting auction item' });
  }
});

app.post('/api/bids/place', authenticate, async (req, res) => {
  try {
    if (!req.manager) {
      return res.status(403).json({ error: 'No manager is linked to this account' });
    }

    const { player_id, amount } = req.body;
    const league = leagueFrom(req);
    const season = seasonFrom(req);

    if (!player_id || typeof amount !== 'number') {
      return res.status(400).json({ error: 'Missing required fields: player_id, amount' });
    }

    if (req.manager.league_id && req.manager.league_id.toLowerCase() !== String(league).toLowerCase()) {
      return res.status(403).json({ error: 'You can only bid in your own league' });
    }

    const result = await placeValidatedBid({
      playerId: player_id,
      bidder: req.manager.name,
      amount,
      leagueId: league,
      seasonId: season,
    });

    emitSync({ reason: 'bid', leagueId: league, seasonId: season, playerId: player_id });

    res.status(201).json({
      message: 'Bid placed successfully',
      ...result,
    });
  } catch (error) {
    sendError(res, error, 'Server error placing bid');
  }
});

app.get('/api/bids/history', async (req, res) => {
  try {
    const player_id = req.query.player_id || null;
    const bids = await getBidHistory(player_id, leagueFrom(req), seasonFrom(req));
    res.json({ data: bids });
  } catch (error) {
    console.error('Bids GET error:', error);
    res.status(500).json({ error: 'Server error fetching bid history' });
  }
});

app.post('/api/reset-bids', authenticate, requireAdmin, async (req, res) => {
  try {
    const result = await clearBids(leagueFrom(req), seasonFrom(req));
    emitSync({ reason: 'reset', leagueId: leagueFrom(req), seasonId: seasonFrom(req) });
    res.status(200).json(result);
  } catch (error) {
    sendError(res, error, 'Failed to reset bids');
  }
});

async function tickNominations() {
  try {
    const expired = await getExpiredNominations();
    for (const sessionState of expired) {
      const result = await resolveExpiredNomination(sessionState);
      emitSync({
        reason: result.locked ? 'auto-lock' : 'nomination-expired',
        leagueId: sessionState.league_id,
        seasonId: sessionState.season_id,
        playerId: result.playerId,
      });
    }
  } catch (error) {
    console.error('Nomination timer error:', error);
  }
}

function start() {
  return initDB()
    .then(() => {
      setInterval(tickNominations, 500);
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
