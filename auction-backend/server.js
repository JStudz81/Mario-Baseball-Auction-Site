const express = require('express');
const { initDB, queryDB } = require('./database');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'auction-secret-2027';

// Initialize database
initDB().catch(console.error);

app.use(cors({ origin: 'http://localhost:4200' }));
app.use(express.json());
app.use(session({ 
  secret: JWT_SECRET, 
  resave: false, 
  saveUninitialized: false,
  cookie: { secure: false } // Set to true in production with HTTPS
}));

// Auth routes
app.post('/auth/register', async (req, res) => {
  const { name, email, password, team } = req.body;
  
  if (!name || !email || !password || !team) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // In a real app, you'd use a proper database with user management
    // For now, we'll use in-memory storage for demonstration
    return res.json({ message: 'Register endpoint - requires DB setup', data: { email, team } });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  
  // For demo purposes - accept any credentials for login
  req.session.token = jwt.sign({ userId: Date.now() }, JWT_SECRET, { expiresIn: '24h' });
  req.session.name = email ? email.split('@')[0] : 'Player';
  
  res.json({ 
    message: 'Login successful',
    user: { id: Date.now(), name: req.session.name, team: 'Team A' },
    token: req.session.token
  });
});

app.get('/auth/me', (req, res) => {
  if (!req.session.token) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  
  res.json({ 
    user: { id: Date.now(), name: req.session.name } 
  });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out' });
});

// Protected data routes
app.get('/players', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM players');
    res.json(rows);
  } catch (error) {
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

app.get('/managers', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM managers');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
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

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
