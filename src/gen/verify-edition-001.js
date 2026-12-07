// Runs every claim in edition-001-claims.js through the fact gate against the
// real ./data archive. Exits non-zero if anything fails, so this can gate a
// commit the same way the tests do.
import { openArchive } from '../archive.js';
import { verifyClaims } from './verify-claims.js';
import { claimsByPiece } from './edition-001-claims.js';

const archive = await openArchive('./data');
let failures = 0;

for (const [piece, claims] of Object.entries(claimsByPiece)) {
  const { ok, results } = verifyClaims(archive, claims);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${piece} (${claims.length} claims)`);
  for (const r of results) if (!r.ok) { failures++; console.log('  FAIL', r.reason, JSON.stringify(r.claim)); }
}

archive.close();
console.log(failures === 0 ? '\nAll claims verified.' : `\n${failures} claim(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
