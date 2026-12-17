const express = require('express');
const { initDB, queryDB } = require('./database');
const cors = require('cors');
const app = express();
const PORT = 3000;

// Initialize database
initDB().catch(console.error);

app.use(cors({ origin: 'http://localhost:4200'}))

// Route to get auctions
app.get('/players', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM players');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Route to get budget
app.get('/budget', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM budget');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Route to get leagues
app.get('/leagues', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM leagues');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Route to get managers
app.get('/managers', async (req, res) => {
  try {
    const rows = await queryDB('SELECT * FROM managers');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Database error' });
  }
});

// Route to get patches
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