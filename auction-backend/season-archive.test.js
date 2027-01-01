const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { parseWorkbookSheets, buildStoredZip } = require('./xlsx-reader');
const { parseSeasonArchiveWorkbook, splitArchiveFantasyTeams, SeasonArchiveError } = require('./season-archive');

function inline(ref, value) {
  return `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
}

function num(ref, value) {
  return `<c r="${ref}"><v>${value}</v></c>`;
}

function sheetXml(rows) {
  const body = rows.map((cells, index) => `<row r="${index + 1}">${cells.join('')}</row>`).join('');
  return `<?xml version="1.0"?><worksheet><sheetData>${body}</sheetData></worksheet>`;
}

function workbookFromSheets(sheets) {
  const workbookSheets = sheets.map((sheet, index) => (
    `<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  )).join('');
  const rels = sheets.map((sheet, index) => (
    `<Relationship Id="rId${index + 1}" Target="worksheets/sheet${index + 1}.xml"/>`
  )).join('');
  const files = [
    { name: 'xl/workbook.xml', data: `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<Relationships>${rels}</Relationships>` },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: sheetXml(sheet.rows),
    })),
  ];
  return buildStoredZip(files);
}

const tiny = workbookFromSheets([
  { name: 'Season Totals', rows: [[inline('B1', 'Points')]] },
]);
const parsedSheets = parseWorkbookSheets(tiny);
assert.strictEqual(parsedSheets[0].name, 'Season Totals');

assert.throws(
  () => parseSeasonArchiveWorkbook(tiny),
  (error) => error instanceof SeasonArchiveError
);

const realFile = 'C:/Users/jacks/Documents/Fantasy MSB Season 4.xlsx';
if (fs.existsSync(realFile)) {
  const parsed = parseSeasonArchiveWorkbook(fs.readFileSync(realFile));
  assert.strictEqual(parsed.week_count, 13);
  assert.strictEqual(parsed.player_count, 54);
  assert.strictEqual(parsed.fantasy_teams.length, 12);
  const split = splitArchiveFantasyTeams(parsed.fantasy_teams);
  assert.strictEqual(split[0].league_id, 'Fantasy');
  assert.strictEqual(split[1].league_id, 'Noob');
  assert.deepStrictEqual(split[0].fantasy_teams.map((team) => team.name), ['Dawsun', 'Trevor', 'Jason', 'Brandon', 'Klim', 'Ty']);
  assert.deepStrictEqual(split[1].fantasy_teams.map((team) => team.name), ['Adam', 'Cobie', 'Johnny', 'Sean', 'BJ', 'Eddie']);
  assert.strictEqual(parsed.ingame_teams.length, 6);
  assert.strictEqual(parsed.weeks[0].lines.length, 54);
  const mario = parsed.weeks[0].lines.find((line) => line.player_id === 'mario');
  assert.strictEqual(mario.hits, 0);
  assert.strictEqual(mario.was_pitcher, 1);
  const dk = parsed.season_totals.find((line) => line.player_id === 'dk');
  assert.strictEqual(dk.homeruns, 12);
  assert.strictEqual(dk.strikeouts_pitched, 63);
}

console.log('season-archive tests passed');
