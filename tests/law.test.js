// node --test "tests/*.test.js"
const test = require('node:test'), assert = require('node:assert/strict');
const Law = require('../docs/audit/law.js'), R = require('../docs/audit/law.json');
const top = (q, n = 3) => Law.suggest(q, R, n).map(Law.cite);

test('the usual audit defects find their provision in the first three', () => {
  const want = [
    ['The books of account and registers were not maintained by the society', 'Rule 59, APCS Rules 1964'],
    ['The general body meeting was not convened during the year', 'Section 32, APCS Act 1964'],
    ['Net profit was distributed without creating the reserve fund', 'Section 45, APCS Act 1964'],
    ['Funds of the society were invested in an unapproved institution', 'Section 46, APCS Act 1964'],
    ['Defects pointed out in the previous audit were not rectified', 'Section 54, APCS Act 1964'],
    ['Loss caused to the society by the Secretary; surcharge proceedings to be initiated', 'Section 60, APCS Act 1964'],
  ];
  for (const [q, c] of want) assert.ok(top(q).includes(c), `${q} -> ${top(q)}`);
});
test('nothing is suggested for text without legal words', () => assert.deepEqual(top('xyz 123'), []));
test('a section typed by hand that does not exist is reported', () => {
  assert.deepEqual(Law.unknown('Violates Section 999 of the Act and Rule 59 of the APCS Rules 1964', R), ['Section 999']);
  assert.deepEqual(Law.unknown('Section 45(1), APCS Act 1964', R), []);
  assert.deepEqual(Law.unknown('Section 55-A of the Act', R), []);
});
test('a citation is added once', () => {
  const t = Law.add('Cash book not written.', R.find(r => r.r && r.n === '59'));
  assert.equal(t, 'Cash book not written. [Rule 59, APCS Rules 1964]');
  assert.equal(Law.add(t, R.find(r => r.r && r.n === '59')), t);
});
