/* No note to the writer may reach a student: "[CHECK ...]", its translations
 * ("[VÉRIFIER ...]", "[HAKIKI ...]" and so on), TODO:, TBD or FIXME. In
 * December 2026 seventeen such notes were found on Anglican lessons and
 * master's pages, in all seven languages.
 *
 *   node --test test/no-writer-notes.test.mjs            the sources
 *   node test/no-writer-notes.test.mjs --built           the sources and dist/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src/content', 'src/data', 'src/body', 'public'];
if (process.argv.includes('--built')) ROOTS.push('dist');

/* Upper case only: "[CTS check]" or a Spanish "TODO" in capitals is not a
   note. Roman numerals such as "XXX" are chapter numbers, not placeholders. */
const NOTES = [
  /\[\s*(?:À\s+)?(?:CHECK|VERIFY|VERIFIER|VÉRIFIER|VERIFICAR|VERIFYE|HAKIKI|COMPROBAR|REVISAR|TODO|TBD|FIXME)(?![\p{L}\p{N}_])[^\]]{0,80}/u,
  /\[\s*(?:verify|check|to be (?:added|checked|confirmed)|citation needed|source needed)\s*[\]:]/i,
  /\[[^[\]]{0,200}சரிபாருங்கள்\.?\s*\]/u,
  /(?<![\p{L}\p{N}_])(?:TBD|FIXME|TODO:)(?![\p{L}\p{N}_])/u,
  /lorem ipsum/i,
];
export const writerNote = (text) => {
  for (const re of NOTES) { const m = text.match(re); if (m) return m[0]; }
  return null;
};

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(?:json|html|md|txt)$/.test(e.name)) yield p;
  }
}

test('the guard knows a note from ordinary text', () => {
  for (const bad of ['lost [CHECK the exact figure]', '[CHECK: free copies.]', '[VÉRIFIER les dates]', '[À VÉRIFIER : lien]',
    '[VERIFICAR: cópias]', '[VERIFYE lyen an]', '[HAKIKI kiungo]', '[இணைப்பைச் சரிபாருங்கள்]', 'Author: TBD', '[verify]', 'TODO: add link']) {
    assert.ok(writerNote(bad), bad);
  }
  for (const good of ['DIOS ERA TODO — Aquel', 'DIA DE TODOS OS SANTOS', 'CHAPTER XXX.', '["Check", "சரிபார்"]', 'Submit Exam & Check Pass', 'no XXX Cânone']) {
    assert.equal(writerNote(good), null, good);
  }
});

for (const root of ROOTS) {
  test(`no writer's note in ${root}`, () => {
    const found = []; let n = 0;
    for (const f of files(root)) {
      n++;
      const note = writerNote(fs.readFileSync(f, 'utf8'));
      if (note) found.push(`${f}: ${note}`);
    }
    assert.ok(n > 0, `${root} has no files to check`);
    assert.deepEqual(found, []);
  });
}
