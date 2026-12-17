const express = require('express');
const { initDB, queryDB } = require('./database');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const sqlite3 = require('sqlite3').verbose();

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

const db = new sqlite3.Database('sqlite.db');

// Auth routes
app.post('/auth/register', async (req, res) => {
  const { name, email, password, team } = req.body;
  
  if (!name || !email || !password || !team) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  try {
    // Check for existing account by name or email
    const rows = await queryDB('SELECT id FROM users WHERE name = ? OR email = ?', [name, email]);
    if (rows.length > 0) {
      return res.status(409).json({ error: 'Account with this name or email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Insert new user
    const stmt = db.prepare('INSERT INTO users (name, email, password, team) VALUES (?, ?, ?, ?)');
    stmt.run(name, email, hashedPassword, team, function(err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint failed')) {
          return res.status(409).json({ error: 'Account with this name or email already exists' });
        }
        console.error('Registration error:', err);
        return res.status(500).json({ error: 'Server error during registration' });
      }
      
      // Return user data without password for security
      const userData = queryDB('SELECT id, name, email, team FROM users WHERE id = ?', [this.lastID]);
      res.status(201).json({ message: 'Registration successful', user: userData[0] });
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  
  try {
    // Find user by email
    const rows = await queryDB('SELECT id, name, team, password FROM users WHERE email = ?', [email]);
    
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
    req.session.name = user.name;
    req.session.team = user.team;
    
    res.json({ 
      message: 'Login successful',
      user: { id: user.id, name: user.name, team: user.team },
      token: req.session.token
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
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
