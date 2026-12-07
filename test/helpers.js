// Invented league data in Sigil's export formats (no real files).
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export const tmpDir = (name) => fs.mkdtemp(path.join(os.tmpdir(), `courtside-${name}-`));

const TEAM_NAMES = { AAA: 'Alpha Owls', BBB: 'Beta Bears' };
const field = (key, shown, value = shown) => ({ key, mark: '00000000', value, shown });
export function player({ id, name, team = null, salary = '$10.00M', injury = 'Healthy', injuryDays = '0 days', seasons = [], draftYear = '2021' }) {
  return {
    subject: { index: id, name, first_name: name.split(' ')[0], last_name: name.split(' ')[1], player_id: id,
      ...(team ? { team: { abbrev: team, name: TEAM_NAMES[team] } } : {}), season: 2027, age_from: 2026 },
    blocks: {
      Player: { fields: [
        field('Player/Vitals/Position', 'PG'), field('Player/Vitals/Birth Year', '1999'), field('Player/Vitals/Years Pro', '5'),
        field('Player/Vitals/Draft Year', draftYear), field('Player/Vitals/Round Drafted', '1'), field('Player/Vitals/Draft Pick', '7'),
        field('Player/Vitals/Is Generated', 'no'), field('Player/Derived/Overall', '80.5'),
        field('Player/Contract/Salary year 1', salary), field('Player/Contract/Salary year 2', salary),
        field('Player/Contract/Salary year 3', '$0.00M'), field('Player/Contract/Years Left', '2'),
        field('Player/Contract/Option', 'none'), field('Player/Contract/Type', 'core'), field('Player/Contract/Bird Years', '3'),
        field('Player/Vitals/Injury 1 Type', injury), field('Player/Vitals/Injury 1 Duration', injuryDays),
        field('Player/Vitals/Injury 2 Type', 'Healthy'), field('Player/Vitals/Injury 2 Duration', '0 days'),
      ], excluded: [] },
      Appearance: { fields: [field('Appearance/Body/Height', '6\'3"')], excluded: [] },
    },
    pointers: [team ? { label: 'Roster team', names: `${TEAM_NAMES[team]} (${team})` } : { label: 'Roster team', names: null, null: true }],
    career: { slots: [], seasons, pool: { capacity: 10, in_use: 1, verified: false } },
  };
}
export const season = (label, team, values) => ({ slot: 0, row: 1, season: 126, label, digest: 'x', team, team_id: 1, values });
export const playersDoc = (players) => ({ format: 'sigil-2k27/players', version: 2, written: new Date().toISOString(), source: 'test', stamp: {}, players });

export const GAMES_HEAD = 'Game,Season,Date,Tip-off,Stage,NBA Cup,Away Tm,Away Team,Away PTS,Home Tm,Home Team,Home PTS,OT,Away Q1,Away Q2,Away Q3,Away Q4,Away OT PTS,Home Q1,Home Q2,Home Q3,Home Q4,Home OT PTS,Attendance,National TV';
export const LINES_HEAD = 'Game,Season,Date,Stage,NBA Cup,Tm,Opp,Home/Away,Result,Player,Player Id,Roster Key,GS,MP,FG,FGA,FG%,3P,3PA,3P%,FT,FTA,FT%,ORB,DRB,TRB,AST,STL,BLK,TOV,PF,PTS,+/-';

export async function writeExport(dir, { games, lines, players }) {
  await fs.mkdir(dir, { recursive: true });
  if (games) await fs.writeFile(path.join(dir, '2026-27_games.csv'), [GAMES_HEAD, ...games].join('\n') + '\n');
  if (lines) await fs.writeFile(path.join(dir, '2026-27_lines.csv'), [LINES_HEAD, ...lines].join('\n') + '\n');
  if (players) await fs.writeFile(path.join(dir, 'roster and free agents.json'), JSON.stringify(playersDoc(players)));
}

// Four AAA games so an edition is ready (prepareEdition needs 3-4): G1/G2 are
// the base two-game fixture (AAA vs BBB, split 1-1); G3/G4 add AAA vs CCC (a
// close win, then a blowout win), so there's both a marquee-eligible and a
// routine game. Used by pipeline.test.js and service.test.js.
const FX = path.join(import.meta.dirname, 'fixtures');
const G3 = 'G3,2026-27,2026-10-24,7:00 PM,Regular season,,AAA,Alpha Owls,100,CCC,Gamma Giants,95,0,25,25,25,25,0,24,24,24,23,0,15000,0';
const G4 = 'G4,2026-27,2026-10-26,7:00 PM,Regular season,,CCC,Gamma Giants,90,AAA,Alpha Owls,130,0,20,25,20,25,0,30,35,30,35,0,15000,1';
const L3 = [
  'G3,2026-27,2026-10-24,Regular season,,AAA,CCC,Away,W (+5),Ann Invented,1,ANN,1,34,8,14,.571,2,5,.400,2,3,.667,1,4,5,6,2,0,2,2,20,10',
  'G3,2026-27,2026-10-24,Regular season,,CCC,AAA,Home,L (-5),Dee Charming,4,DEE,1,36,7,15,.467,0,3,.000,4,6,.667,3,7,10,2,0,1,3,3,18,-10',
];
const L4 = [
  'G4,2026-27,2026-10-26,Regular season,,CCC,AAA,Away,L (-40),Dee Charming,4,DEE,1,28,5,13,.385,1,4,.250,3,4,.750,2,4,6,1,0,0,4,4,14,-25',
  'G4,2026-27,2026-10-26,Regular season,,AAA,CCC,Home,W (+40),Ann Invented,1,ANN,1,32,10,18,.556,3,7,.429,2,2,1.000,0,4,4,9,1,0,2,1,25,25',
];
export async function writeFourGameExport() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  const games = (await fs.readFile(path.join(FX, 'games.csv'), 'utf8')).trim() + '\n' + G3 + '\n' + G4 + '\n';
  const lines = (await fs.readFile(path.join(FX, 'lines.csv'), 'utf8')).trim() + '\n' + L3.join('\n') + '\n' + L4.join('\n') + '\n';
  await fs.mkdir(ex, { recursive: true });
  await fs.writeFile(path.join(ex, '2026-27_games.csv'), games);
  await fs.writeFile(path.join(ex, '2026-27_lines.csv'), lines);
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  return { exportsDir: ex, dataDir: data };
}

// Fills any of our desks' JSON Schemas with a minimal, generically true value
// (placeholder strings have no numbers in them, so they can never fail the
// fact gate) - lets one test exercise every desk's schema without hand-typing
// each piece type's shape.
export function fill(schema) {
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties).map(([k, s]) => [k, fill(s)]));
  if (schema.type === 'array') return Array.from({ length: schema.minItems ?? 1 }, () => fill(schema.items));
  if (schema.type === 'integer' || schema.type === 'number') return 1;
  return 'A placeholder line with no numbers in it.';
}
export function fakeGenerator() {
  return {
    messages: {
      create: async (req) => {
        const ask = req.messages[0].content;
        const schemaJson = ask.slice(ask.indexOf('{'));
        const schema = JSON.parse(schemaJson);
        return { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify(fill(schema)) }] };
      },
    },
  };
}
