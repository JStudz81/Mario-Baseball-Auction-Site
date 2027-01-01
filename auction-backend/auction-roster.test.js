const assert = require('assert');
const {
  LINEUP_SIZE,
  BENCH_SIZE,
  MAX_CHARACTER_ROSTER,
  isCharacterRosterFull,
  nextNominatorId,
} = require('./auction-roster');

assert.strictEqual(LINEUP_SIZE, 9);
assert.strictEqual(BENCH_SIZE, 3);
assert.strictEqual(MAX_CHARACTER_ROSTER, 12);
assert.strictEqual(isCharacterRosterFull(11), false);
assert.strictEqual(isCharacterRosterFull(12), true);

const managers = [
  { id: 'c', name: 'Cal' },
  { id: 'a', name: 'Ann' },
  { id: 'b', name: 'Bea' },
];

assert.strictEqual(nextNominatorId(managers, null, ['a', 'b', 'c']), 'a');
assert.strictEqual(nextNominatorId(managers, 'a', ['a', 'b', 'c']), 'b');
assert.strictEqual(nextNominatorId(managers, 'c', ['a', 'b', 'c']), 'a');
assert.strictEqual(nextNominatorId(managers, 'a', ['a', 'c']), 'c');
assert.strictEqual(nextNominatorId(managers, 'b', []), null);

console.log('auction roster tests passed');
