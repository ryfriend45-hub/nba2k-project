// Every factual claim published in edition 001 ("The Box Score," December 2026),
// grouped by piece. Run `node src/gen/verify-edition-001.js` to check them all
// against the real ./data archive before anything here gets published - per the
// fact gate rule (HANDOFF.md rule 7 / docs/STYLE-GUIDE.md section 3): every
// published number traces to a check or it's cut.

const RECORD_ASOF = '2026-10-23';
const SEASON = '2026-27';
const record = (team, wins, losses) => ({ type: 'record', season: SEASON, team, asOf: RECORD_ASOF, wins, losses });

export const claimsByPiece = {
  gameStoryRoutine: [
    { type: 'final', gameId: '202610210BKN', away: 'CHA', home: 'BKN', awayPts: 108, homePts: 115, overtimes: 0 },
    { type: 'statline', gameId: '202610210BKN', playerId: 7826, min: 31, pts: 25, reb: 0, ast: 2 }, // Coby White
    { type: 'shootingSplit', gameId: '202610210BKN', playerId: 7826, kind: 'fg', makes: 9, attempts: 16 },
    { type: 'statline', gameId: '202610210BKN', playerId: 10275, min: 31, pts: 18, reb: 3, ast: 2 }, // Brandon Miller
    { type: 'shootingSplit', gameId: '202610210BKN', playerId: 10275, kind: 'fg', makes: 7, attempts: 17 },
    { type: 'statline', gameId: '202610210BKN', playerId: 10103, min: 21, pts: 14, reb: 10, ast: 0 }, // Moussa Diabaté
    { type: 'shootingSplit', gameId: '202610210BKN', playerId: 10103, kind: 'fg', makes: 7, attempts: 8 },
    { type: 'statline', gameId: '202610210BKN', playerId: 7720, min: 18, pts: 13, reb: 2, ast: 2 }, // Grayson Allen
    { type: 'statline', gameId: '202610210BKN', playerId: 7713, min: 29, pts: 32, reb: 4, ast: 2 }, // Michael Porter Jr.
    { type: 'shootingSplit', gameId: '202610210BKN', playerId: 7713, kind: 'fg', makes: 13, attempts: 26 },
    { type: 'statline', gameId: '202610210BKN', playerId: 10610, min: 31, pts: 13, reb: 3, ast: 7 }, // Mikel Brown Jr.
    { type: 'quarterScore', gameId: '202610210BKN', side: 'home', quarter: 1, points: 37 },
    { type: 'teamStat', gameId: '202610210BKN', side: 'home', stat: 'Bench points', value: 49 },
    { type: 'teamStat', gameId: '202610210BKN', side: 'away', stat: 'Bench points', value: 40 },
  ],

  gameStoryMarquee: [
    { type: 'final', gameId: '202610230CHA', away: 'ATL', home: 'CHA', awayPts: 113, homePts: 118, overtimes: 1 },
    { type: 'statline', gameId: '202610230CHA', playerId: 10622, min: 37, pts: 40, reb: 7, ast: 8, tov: 6 }, // Ryan Friend
    { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: 'fg', makes: 17, attempts: 31 },
    { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: '3p', makes: 3, attempts: 6 },
    { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: 'ft', makes: 3, attempts: 4 },
    { type: 'statline', gameId: '202610230CHA', playerId: 10612, min: 17, pts: 7, reb: 8 }, // Kingston Flemings
    record('CHA', 1, 1),
    { type: 'streak', season: SEASON, team: 'CHA', asOf: RECORD_ASOF, kind: 'win', length: 1 },
    { type: 'gamesBack', season: SEASON, team: 'CHA', asOf: RECORD_ASOF, value: 1 },
    { type: 'quarterScore', gameId: '202610230CHA', side: 'away', quarter: 4, points: 34 },
    { type: 'quarterScore', gameId: '202610230CHA', side: 'home', quarter: 4, points: 20 },
    { type: 'teamStat', gameId: '202610230CHA', side: 'away', stat: 'Defensive rebounds', value: 44 },
    { type: 'teamStat', gameId: '202610230CHA', side: 'home', stat: 'Defensive rebounds', value: 51 },
  ],

  // Ryan Friend's own tracker (HANDOFF.md section 1): the same single game as
  // gameStoryMarquee above, checked again on its own so the tracker stays
  // correct even if that piece's claims ever change.
  playerTracker: [
    { type: 'statline', gameId: '202610230CHA', playerId: 10622, min: 37, pts: 40, reb: 7, ast: 8, tov: 6 }, // Ryan Friend
  ],

  fairbanks30: [
    record('NY', 2, 0), record('WAS', 2, 0), record('GS', 2, 0), record('MIN', 2, 0),
    record('NO', 2, 0), record('SA', 2, 0), record('SAC', 2, 0),
    record('BKN', 1, 0), record('DEN', 1, 0),
    record('ATL', 1, 1), record('BOS', 1, 1), record('CHA', 1, 1), record('CHI', 1, 1),
    record('DET', 1, 1), record('PHI', 1, 1), record('TOR', 1, 1),
    record('DAL', 1, 1), record('HOU', 1, 1), record('LAL', 1, 1), record('POR', 1, 1), record('UTA', 1, 1),
    record('CLE', 0, 1), record('PHX', 0, 1),
    record('IND', 0, 2), record('MIA', 0, 2), record('MIL', 0, 2), record('ORL', 0, 2),
    record('LAC', 0, 2), record('MEM', 0, 2), record('OKC', 0, 2),
    { type: 'final', gameId: '202610210ORL', away: 'ATL', home: 'ORL', awayPts: 140, homePts: 99, overtimes: 0 },
    { type: 'final', gameId: '202610210TOR', away: 'CHI', home: 'TOR', awayPts: 113, homePts: 131, overtimes: 0 },
    { type: 'final', gameId: '202610230MIL', away: 'CHI', home: 'MIL', awayPts: 127, homePts: 104, overtimes: 0 },
    { type: 'final', gameId: '202610230WAS', away: 'TOR', home: 'WAS', awayPts: 107, homePts: 111, overtimes: 0 },
    { type: 'statline', gameId: '202610230WAS', playerId: 2342, pts: 40 },
    { type: 'final', gameId: '202610210WAS', away: 'MIL', home: 'WAS', awayPts: 104, homePts: 113, overtimes: 0 },
    { type: 'final', gameId: '202610200DET', away: 'BOS', home: 'DET', awayPts: 139, homePts: 109, overtimes: 0 },
    { type: 'final', gameId: '202610230BOS', away: 'NY', home: 'BOS', awayPts: 118, homePts: 104, overtimes: 0 },
    { type: 'final', gameId: '202610220PHI', away: 'CLE', home: 'PHI', awayPts: 114, homePts: 131, overtimes: 0 },
    { type: 'final', gameId: '202610200NY', away: 'PHI', home: 'NY', awayPts: 95, homePts: 113, overtimes: 0 },
    { type: 'final', gameId: '202610210POR', away: 'PHX', home: 'POR', awayPts: 107, homePts: 118, overtimes: 0 },
    { type: 'final', gameId: '202610230SAC', away: 'POR', home: 'SAC', awayPts: 107, homePts: 113, overtimes: 0 },
    { type: 'final', gameId: '202610210LAC', away: 'SAC', home: 'LAC', awayPts: 127, homePts: 101, overtimes: 0 },
    { type: 'final', gameId: '202610210LAL', away: 'GS', home: 'LAL', awayPts: 101, homePts: 89, overtimes: 0 },
    { type: 'final', gameId: '202610230GS', away: 'MEM', home: 'GS', awayPts: 87, homePts: 107, overtimes: 0 },
    { type: 'final', gameId: '202610210MEM', away: 'UTA', home: 'MEM', awayPts: 125, homePts: 114, overtimes: 0 },
    { type: 'final', gameId: '202610230UTA', away: 'NO', home: 'UTA', awayPts: 133, homePts: 94, overtimes: 0 },
    { type: 'final', gameId: '202610210NO', away: 'IND', home: 'NO', awayPts: 106, homePts: 109, overtimes: 0 },
    { type: 'final', gameId: '202610230IND', away: 'DAL', home: 'IND', awayPts: 113, homePts: 105, overtimes: 0 },
    { type: 'final', gameId: '202610210HOU', away: 'DAL', home: 'HOU', awayPts: 114, homePts: 117, overtimes: 0 },
    { type: 'final', gameId: '202610230SA', away: 'HOU', home: 'SA', awayPts: 102, homePts: 103, overtimes: 0 },
    { type: 'final', gameId: '202610200SA', away: 'OKC', home: 'SA', awayPts: 101, homePts: 140, overtimes: 0 },
    { type: 'final', gameId: '202610220OKC', away: 'DEN', home: 'OKC', awayPts: 123, homePts: 115, overtimes: 0 },
  ],

  theRebuttal: [
    { type: 'statline', gameId: '202610200SA', playerId: 7710, pts: 48 }, // Shai Gilgeous-Alexander
    { type: 'statline', gameId: '202610220PHI', playerId: 4090, pts: 41, reb: 10, ast: 7 }, // Joel Embiid
    { type: 'statline', gameId: '202610230CHA', playerId: 10622, pts: 40, tov: 6 }, // Ryan Friend
    { type: 'statline', gameId: '202610230CHA', playerId: 10612, pts: 7, reb: 8 }, // Kingston Flemings
    record('CHA', 1, 1),
  ],

  theNightShift: [
    { type: 'final', gameId: '202610230CHA', away: 'ATL', home: 'CHA', awayPts: 113, homePts: 118, overtimes: 1 },
    { type: 'statline', gameId: '202610230SAC', playerId: 9808, pts: 45, reb: 6, min: 32 }, // Deni Avdija
    { type: 'statline', gameId: '202610230UTA', playerId: 7820, pts: 44, reb: 9, ast: 3, min: 34 }, // Zion Williamson
    { type: 'statline', gameId: '202610230ORL', playerId: 9800, pts: 42, min: 34 }, // Anthony Edwards
    { type: 'statline', gameId: '202610230MIA', playerId: 9893, pts: 38, ast: 8, min: 33 }, // Cade Cunningham
    { type: 'final', gameId: '202610230MIA', away: 'DET', home: 'MIA', awayPts: 132, homePts: 129, overtimes: 0 },
    { type: 'final', gameId: '202610230LAL', away: 'LAC', home: 'LAL', awayPts: 130, homePts: 144, overtimes: 0 },
    // Graveyard Shift: the night's ugliest line.
    { type: 'statline', gameId: '202610230SAC', playerId: 7821, min: 28, pts: 10, reb: 2, ast: 7, tov: 4 }, // Ja Morant
    { type: 'shootingSplit', gameId: '202610230SAC', playerId: 7821, kind: 'fg', makes: 1, attempts: 11 },
    { type: 'shootingSplit', gameId: '202610230SAC', playerId: 7821, kind: 'ft', makes: 8, attempts: 8 },
  ],

  theTenDay: [
    { type: 'statline', gameId: '202610200SA', playerId: 7710, pts: 48 }, // SGA
    { type: 'statline', gameId: '202610200SA', playerId: 10155, pts: 42, reb: 8, ast: 5 }, // Wembanyama
    { type: 'statline', gameId: '202610220PHI', playerId: 4090, pts: 41 }, // Embiid
    { type: 'statline', gameId: '202610230CHA', playerId: 10622, pts: 40 }, // Ryan Friend
    { type: 'statline', gameId: '202610210BKN', playerId: 10103, pts: 14, reb: 10 }, // Moussa Diabaté (program segment)
    record('SA', 2, 0), record('MIN', 2, 0), record('CHA', 1, 1),
  ],
};
