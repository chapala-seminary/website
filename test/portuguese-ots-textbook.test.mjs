import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {parse} from 'node-html-parser';
const book = JSON.parse(fs.readFileSync('src/content/textbooks/oldtestament.json'));

test('all assigned OTS excerpts have fresh draft Portuguese with source structure retained', () => {
  for (const key of ['title', 'subtitle', 'credits', 'body']) {
    assert.ok(book[key].pt?.trim(), key);
    assert.equal(book.tr[key].pt.status, 'machine');
    assert.equal(book.tr[key].pt.from, createHash('sha1').update(book[key].en).digest('hex').slice(0, 12), key + ' source changed; review PT');
  }
  const en = parse(book.body.en), pt = parse(book.body.pt);
  assert.deepEqual(pt.querySelectorAll('h2').map(n => n.id), en.querySelectorAll('h2').map(n => n.id));
  assert.equal(pt.querySelectorAll('p').length, en.querySelectorAll('p').length);
  assert.equal(pt.querySelectorAll('.small.muted').length, en.querySelectorAll('.small.muted').length);
  assert.ok(pt.querySelectorAll('p,h2').every(n => n.text.trim()));
  assert.equal(book.keys, 'private');
});
