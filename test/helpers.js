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
