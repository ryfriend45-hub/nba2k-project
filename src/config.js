// Generation config: API key, model choice, and (for the dev server / service.js)
// where the exports and archive live. Ported from PressBox's src/config.js.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setApiKey } from './gen/claude.js';

const DEFAULTS = {
  dataDir: null,       // null: ~/.courtside/league (or $COURTSIDE_HOME)
  exportsDir: null,     // the folder Sigil writes its CSV/JSON exports to
  team: 'CHA',
  focusPlayer: 'Ryan Friend', // HANDOFF.md section 1: the owner's own tracker
  port: 4832,
  watch: true,          // service.js: sync again when the exports folder changes

  models: {
    main: 'claude-sonnet-5',   // every desk (sharing one cached FACTS is cheaper than a second model's cache)
    fast: 'claude-haiku-5-5',  // only if a desk is set to the fast model
  },
  cache: { ttl: '1h', responses: true },
};

export function loadConfig(cliArgs = {}) {
  const file = path.resolve(cliArgs.config ?? 'courtside.config.json');
  let fromFile = {};
  if (fs.existsSync(file)) fromFile = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cfg = {
    ...DEFAULTS, ...fromFile, ...clean(cliArgs),
    models: { ...DEFAULTS.models, ...fromFile.models },
  };
  cfg.dataDir = cfg.dataDir ?? process.env.COURTSIDE_HOME ?? path.join(os.homedir(), '.courtside', 'league');
  setApiKey(process.env.COURTSIDE_API_KEY || process.env.ANTHROPIC_API_KEY || fromFile.apiKey || null);
  return cfg;
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'config' && k !== '_'));
