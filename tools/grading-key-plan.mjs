import {createHash} from 'node:crypto';
import {versionedReadingQid} from '../src/lib/reading-bank-scope.mjs';
export const keyDataHash = data => createHash('sha256').update(data).digest('hex').slice(0,32);
// Validate every immutable row before writing any batch. Old version scopes
// remain available to saved attempts, queue work, cached rulings and reviews.
export function planKeySync(rows, existing) {
  for(const [qid,row] of rows) if(row.immutable && existing.has(qid) && existing.get(qid)!==keyDataHash(row.data))
    throw new Error(`${qid}: immutable reading bank differs; publish a new revision`);
  const managed=['u:','tb:','rd:','sp:','fn:'];
  return {
    // Old deployed Workers already recognize versioned scopes. Make a new
    // bank discoverable only after every question has been uploaded.
    changed:[...rows.values()].filter(r=>existing.get(r.qid)!==keyDataHash(r.data))
      .sort((a,b)=>Number(a.kind==='meta'&&versionedReadingQid(a.qid))-Number(b.kind==='meta'&&versionedReadingQid(b.qid))),
    stale:[...existing.keys()].filter(q=>managed.some(p=>q.startsWith(p))&&!rows.has(q)&&!versionedReadingQid(q)),
  };
}
