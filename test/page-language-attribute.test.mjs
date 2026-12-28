import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const publicDir = new URL('../public/', import.meta.url);
const googleVerificationFile = 'google10f198d823959231.html';

test('every public HTML page declares its language', () => {
  const missing = fs.readdirSync(publicDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.html$/i.test(entry.name) && entry.name !== googleVerificationFile)
    .filter((entry) => {
      const html = fs.readFileSync(new URL(entry.name, publicDir), 'utf8');
      return !/<html\b[^>]*\blang\s*=/i.test(html);
    })
    .map((entry) => entry.name);

  assert.deepEqual(missing, [], `Missing lang on <html> in: ${missing.join(', ')}`);
});
