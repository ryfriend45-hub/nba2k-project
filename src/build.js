// Which build this is (written by the Windows build; "dev" when run from the repo).
// Ported near-verbatim from PressBox's src/build.js - sport-neutral.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
let info = { sha: 'dev', at: null };
try { info = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'build.json'), 'utf8')); } catch { /* dev */ }
export const BUILD = info;
export const buildLabel = () => `build ${BUILD.sha}${BUILD.at ? ` (${BUILD.at.slice(0, 16).replace('T', ' ')} UTC)` : ''}`;
