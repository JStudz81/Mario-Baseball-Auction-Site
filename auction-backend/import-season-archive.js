#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { initDB, importSeasonWorkbook } = require('./database');

function argValue(flag, fallback = null) {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index === process.argv.length - 1) {
    return fallback;
  }
  return process.argv[index + 1];
}

async function main() {
  const file = argValue('--file');
  const league = argValue('--league', 'Fantasy');
  const season = argValue('--season', '2026');
  if (!file) {
    console.error('Usage: node import-season-archive.js --file "Fantasy MSB Season 4.xlsx" --league Fantasy --season 2026');
    console.error('   or: node import-season-archive.js --file "Standings Season 4.xlsx" --season 2026');
    process.exit(1);
  }

  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) {
    console.error(`File not found: ${resolved}`);
    process.exit(1);
  }

  await initDB();
  const payload = resolved.toLowerCase().endsWith('.json')
    ? JSON.parse(fs.readFileSync(resolved, 'utf8'))
    : fs.readFileSync(resolved);
  const result = await importSeasonWorkbook({
    leagueId: league,
    seasonId: season,
    payload,
    sourceName: path.basename(resolved),
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
