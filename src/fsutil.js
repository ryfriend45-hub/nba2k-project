// From PressBox (ryfriend45-hub/CFB-project src/fsutil.js).
// Atomic file replace that survives Windows (owner's screenshot, November 2026: "EPERM: operation not
// permitted, rename archive.sqlite.tmp -> archive.sqlite"). On Windows a rename over a file fails while
// anything has it open for a moment: antivirus, the search indexer, OneDrive, a backup tool. Retry with a
// short backoff, then fall back to copying over it.
import fs from 'node:fs/promises';

const BUSY = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function replaceFile(tmp, file, { tries = 8, wait = 60, rename = fs.rename, copy = fs.copyFile } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { await rename(tmp, file); return; } catch (err) {
      if (!BUSY.has(err.code)) throw err;
      last = err;
      await sleep(wait * 2 ** i);
    }
  }
  try {
    await copy(tmp, file);
    await fs.rm(tmp, { force: true });
  } catch {
    throw last;
  }
}
