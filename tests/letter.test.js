import assert from 'node:assert/strict';
import test from 'node:test';
import { EXAMPLE_LETTER } from '../sites/offer-check/example-letter.js';
import { readLetter, TOPICS } from '../sites/offer-check/letter.js';

const values = (text) => Object.fromEntries(Object.entries(readLetter(text).facts).map(([k, f]) => [k, f.value]));

test('reads the example letter', () => {
  assert.deepEqual(values(EXAMPLE_LETTER), { pay: 95000, signOn: 5000, relocation: 8000, bonus: 9500, employer: 'Example Robotics, Inc.', jobTitle: 'Software Developer', city: 'austin' });
  assert.deepEqual(readLetter(EXAMPLE_LETTER).topics.filter((t) => !t.quote).map((t) => t.key), ['retirement', 'timeOff', 'compete', 'visa']);
});
test('reads other wordings', () => {
  assert.deepEqual(values('We are excited to offer you a role as a Data Analyst at Acme Corp in Denver, CO. Compensation: $48.50 per hour. Bonus target of $4k. Relocation assistance up to $10,000 is available, and a sign-on bonus of $7,500 will be paid in your first paycheck.'),
    { pay: 100880, bonus: 4000, relocation: 10000, signOn: 7500, employer: 'Acme Corp', jobTitle: 'Data Analyst', city: 'denver' });
  assert.deepEqual(values('On behalf of Northwind Health LLC, I am delighted to extend this offer. Title: Registered Nurse. Your annual salary is $112,000.00. Headquarters are in New York. You will be located in Seattle.'),
    { pay: 112000, employer: 'Northwind Health LLC', jobTitle: 'Registered Nurse', city: 'seattle' });
});
test('equity is not taken for pay, and missing facts stay missing', () => {
  assert.deepEqual(values('You will receive equity of $40,000 vesting over four years. We look forward to working with you.'), {});
});
test('every quote is in the letter, and every topic has a question', () => {
  const flat = EXAMPLE_LETTER.replace(/\s+/g, ' ');
  for (const t of readLetter(EXAMPLE_LETTER).topics) { assert.ok(t.ask.length > 10); if (t.quote) assert.ok(flat.includes(t.quote), t.quote); }
  assert.equal(readLetter(EXAMPLE_LETTER).topics.length, TOPICS.length);
});
test('refuses empty and very long text, and stays fast on odd text', () => {
  assert.equal(readLetter('').ok, false);
  assert.equal(readLetter('a'.repeat(20001)).ok, false);
  const start = performance.now();
  for (const odd of ['Aa '.repeat(6600), '$1 '.repeat(6600), 'as A '.repeat(4000), 'bonus '.repeat(3300)]) readLetter(odd);
  assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`);
});
