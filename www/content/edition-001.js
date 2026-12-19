// Edition 1 of The Box Score (December 2026). Every fact in here is checked by
// src/gen/verify-edition-001.js against the real ./data archive before publishing -
// see docs/SAMPLE-GAME-STORY.md and src/gen/edition-001-claims.js for how.
// This file is hand-authored for edition 1 while pipeline.js/store.js (the part of
// HANDOFF.md that would generate this automatically) are still unbuilt.
window.EDITION = {
  number: 1,
  paper: 'The Box Score',
  team: 'Charlotte Hornets',
  dateRange: 'October 20–23, 2026',
  cadenceNote: 'An edition runs every 3-4 Hornets games played, not a calendar week (docs/STYLE-GUIDE.md section 0). Edition 1 covers the Hornets’ first two games because that’s all that’s been played and synced so far.',

  // The Hornets' real 2026-27 schedule (seeds/schedule-2026-27.json), the first two
  // games joined to their real finals (the same two box scores as the ticker/hero
  // above); everything after is upcoming, not invented - this is what
  // service.getState's schedule block actually looks like, shown here for the demo.
  schedule: {
    team: 'CHA', season: '2026-27',
    games: [
      { date: '2026-10-21', away: 'CHA', home: 'BKN', awayName: 'Charlotte Hornets', homeName: 'Brooklyn Nets', tipoffUtc: '2026-10-21T23:30Z', nationalTv: [], tentative: false, result: { gameId: '202610210BKN', awayPts: 108, homePts: 115, overtimes: 0 } },
      { date: '2026-10-23', away: 'ATL', home: 'CHA', awayName: 'Atlanta Hawks', homeName: 'Charlotte Hornets', tipoffUtc: '2026-10-23T23:00Z', nationalTv: [], tentative: false, result: { gameId: '202610230CHA', awayPts: 113, homePts: 118, overtimes: 1 } },
      { date: '2026-10-24', away: 'MIA', home: 'CHA', awayName: 'Miami Heat', homeName: 'Charlotte Hornets', tipoffUtc: '2026-10-24T22:00Z', nationalTv: [], tentative: false, result: null },
      { date: '2026-10-26', away: 'WAS', home: 'CHA', awayName: 'Washington Wizards', homeName: 'Charlotte Hornets', tipoffUtc: '2026-10-26T23:00Z', nationalTv: [], tentative: false, result: null },
      { date: '2026-10-28', away: 'CHA', home: 'DET', awayName: 'Charlotte Hornets', homeName: 'Detroit Pistons', tipoffUtc: '2026-10-28T23:00Z', nationalTv: [], tentative: false, result: null },
      { date: '2026-10-30', away: 'CHA', home: 'WAS', awayName: 'Charlotte Hornets', homeName: 'Washington Wizards', tipoffUtc: '2026-10-30T23:00Z', nationalTv: [], tentative: false, result: null },
      { date: '2026-10-31', away: 'PHI', home: 'CHA', awayName: 'Philadelphia 76ers', homeName: 'Charlotte Hornets', tipoffUtc: '2026-10-31T22:00Z', nationalTv: ['NBA TV'], tentative: false, result: null },
      { date: '2026-11-02', away: 'DET', home: 'CHA', awayName: 'Detroit Pistons', homeName: 'Charlotte Hornets', tipoffUtc: '2026-11-03T00:30Z', nationalTv: [], tentative: false, result: null },
    ],
    nextDate: '2026-10-24',
    nextDaySlate: [
      { date: '2026-10-24', away: 'MIA', home: 'CHA', awayName: 'Miami Heat', homeName: 'Charlotte Hornets', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'BKN', home: 'CLE', awayName: 'Brooklyn Nets', homeName: 'Cleveland Cavaliers', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'MIL', home: 'PHI', awayName: 'Milwaukee Bucks', homeName: 'Philadelphia 76ers', nationalTv: ['NBA TV'], tentative: false },
      { date: '2026-10-24', away: 'WAS', home: 'CHI', awayName: 'Washington Wizards', homeName: 'Chicago Bulls', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'SA', home: 'DAL', awayName: 'San Antonio Spurs', homeName: 'Dallas Mavericks', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'HOU', home: 'ATL', awayName: 'Houston Rockets', homeName: 'Atlanta Hawks', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'NO', home: 'DEN', awayName: 'New Orleans Pelicans', homeName: 'Denver Nuggets', nationalTv: [], tentative: false },
      { date: '2026-10-24', away: 'GS', home: 'PHX', awayName: 'Golden State Warriors', homeName: 'Phoenix Suns', nationalTv: ['NBA TV'], tentative: false },
    ],
  },

  // Every score below is one already checked by src/gen/verify-edition-001.js.
  ticker: [
    { away: 'ATL', awayPts: 113, home: 'CHA', homePts: 118, note: 'OT' },
    { away: 'CHA', awayPts: 108, home: 'BKN', homePts: 115 },
    { away: 'OKC', awayPts: 101, home: 'SA', homePts: 140 },
    { away: 'HOU', awayPts: 102, home: 'SA', homePts: 103 },
    { away: 'NO', awayPts: 133, home: 'UTA', homePts: 94 },
    { away: 'CLE', awayPts: 114, home: 'PHI', homePts: 131 },
    { away: 'POR', awayPts: 107, home: 'SAC', homePts: 113 },
    { away: 'MIN', awayPts: 131, home: 'ORL', homePts: 118 },
  ],

  staff: [
    { initials: 'PS', name: 'Priya Sandoval', color: '#19c3c3' },
    { initials: 'TW', name: 'Theo Whitfield', color: '#9b7bff' },
    { initials: 'DF', name: 'Dorian Fairbanks', color: '#ff9f43' },
    { initials: 'JR', name: 'Jace Rudd', color: '#ff5a5f', badge: 1 },
    { initials: 'GP', name: 'Gus Pemberton', color: '#4fb8ff' },
  ],

  frontPage: {
    matchup: {
      away: { abbr: 'ATL', name: 'Atlanta Hawks', pts: 113, record: '1-1', streak: 'L1' },
      home: { abbr: 'CHA', name: 'Charlotte Hornets', pts: 118, record: '1-1', streak: 'W1' },
      overtimes: 1,
      seriesThisSeason: null,
      lastMeeting: null,
    },
    heroDetail: {
      away: { abbr: 'ATL', quarters: [27, 18, 22, 34, 12], ot: true },
      home: { abbr: 'CHA', quarters: [27, 30, 24, 20, 17], ot: true },
      stars: [
        { name: 'Ryan Friend', team: 'CHA', pts: 40, reb: 7, ast: 8, stl: 2, blk: 0 },
        { name: 'Jalen Johnson', team: 'ATL', pts: 27, reb: 8, ast: 4, stl: 0, blk: 2 },
        { name: 'Naz Reid', team: 'CHA', pts: 12, reb: 13, ast: 5, stl: 1, blk: 2 },
      ],
    },
    lead: {
      kicker: 'OVERTIME, SPECTRUM CENTER',
      headline: 'Forty in his first look: Ryan Friend arrives in overtime win over Atlanta',
      dek: 'Charlotte Hornets 118, Atlanta Hawks 113 (OT)',
      byline: 'Priya Sandoval',
      body: [
        "Ryan Friend had been an NBA player for three games and zero minutes. In his first real one, the rookie finished with 40 points, 7 rebounds and 8 assists on 17-of-31 shooting — 3-of-6 from three, 3-of-4 at the line — in 37 minutes as a starter, and the Hornets needed every bit of it, beating the Hawks 118-113 in overtime to move to 1-1.",
        "It's the kind of line that makes you forget seventeen teams passed on him in June. It also came with six turnovers, the exact habit that talked teams out of the lottery and into pick 18 in the first place — the same report scouts wrote on him for a year, playing out live in front of a sellout Spectrum Center crowd that didn't care.",
        "Charlotte still needed overtime to get there. Atlanta erased a fourth-quarter deficit by outscoring the Hornets 34-20 in the frame, tying it at the horn, before Charlotte closed it out by winning the extra five minutes and the defensive glass — out-rebounding the Hawks 51-44 on the defensive end for the game.",
        "“I knew I was supposed to be out here. Pick 18 or not,” Friend said afterward, asked what was running through his head with the ball in his hands for the first time as a pro. On the giveaways, he didn't duck it: “Yeah, some of those were on me. I'll clean it up.”",
        "Head coach Charles Lee wasn't burying him for it. “You don't get the 17-for-31 without the guy who throws the pass nobody else throws,” Lee said. “We'll fix the six. I don't want to fix the guy who takes the shot in overtime.”",
        "Buried a little further down the box score: Kingston Flemings, the rookie Atlanta took eighth overall — ten picks ahead of where Charlotte got Friend — played 17 quiet minutes off the bench, finishing with 7 points and 8 rebounds in the loss. Pick 8 and pick 18 shared a floor for the first time Friday night, and pick 18 is the one who left it with a signature performance.",
        "Asked if a night like this starts to answer the seventeen teams that looked elsewhere, Friend wasn't interested in the victory lap. “One game. Ask me again in June.”",
        "The Hornets are 1-1 now, winners of one straight and a game back in the East. For a team that just handed a rookie this much responsibility on a 37-minute, 31-shot night, the turnovers — not the 40 points — are the number worth tracking from here."
      ]
    },
    routine: {
      kicker: 'SEASON OPENER',
      headline: "Porter Jr. and a 37-point first quarter bury Charlotte in the opener",
      dek: 'Brooklyn Nets 115, Charlotte Hornets 108',
      byline: 'Priya Sandoval',
      body: [
        "Brooklyn put the Hornets' season opener away before it started. Michael Porter Jr. poured in 32 points on 13-of-26 shooting, and the Nets scored 37 in the first quarter alone — more than a third of their final total — enough cushion to hold off a Charlotte team that never got the deficit below single digits for long, winning 115-108.",
        "Coby White led the Hornets with 25 points on 9-of-16 shooting, and Brandon Miller added 18 on 7-of-17. Moussa Diabaté quietly turned in a 14-point, 10-rebound night on 7-of-8 shooting in 21 minutes off the bench, and Grayson Allen chipped in 13. Brooklyn's Mikel Brown Jr. ran the offense well enough to go with it, finishing with 13 points and 7 assists, and the Nets' bench outscored Charlotte's 49-40.",
        "Ryan Friend, the team's lottery-slide rookie, didn't play — more on that in Theo Whitfield's notebook.",
        "Charlotte heads home to open at Spectrum Center having lost the game it had the least business losing: the Nets built almost their entire margin in one quarter and coasted. Two nights later, Charlotte would answer with the kind of game that makes you forget the opener happened at all."
      ]
    }
  },

  notebook: {
    byline: 'Theo Whitfield',
    headline: "Notebook: why Ryan Friend sat the opener, and a few other things",
    body: [
      "Why didn't Ryan Friend play in the opener? Nothing dramatic — a coach's call, not a setback. Charles Lee kept his rookie in a suit for the trip to Brooklyn, by the read of people around the team, wanting Friend's first NBA minutes to come at home instead of on the road in a building that scored 37 points in a single quarter. Whatever the exact thinking, the result speaks for itself: the debut everybody's still talking about came two nights later, at Spectrum Center, instead.",
      "A few other things worth flagging. Moussa Diabaté's 14 points and 10 rebounds off the bench in the opener didn't get much attention with the Hornets losing, but it's a real box score for a 21-minute night, and a name worth tracking behind Friend and Flemings for who this roster becomes. Grayson Allen's minutes have crept up both nights; worth watching as Lee settles a rotation that's still finding its shape two games in.",
      "And the thing nobody's saying out loud yet: Charlotte's two most-watched young players so far aren't on the same team. Friend and Kingston Flemings shared a floor Friday for the first time, and it won't be the last — Atlanta's on the schedule again eventually, and so is the pick 8-versus-pick 18 story that's going to follow both of them all year."
    ]
  },

  column: {
    byline: 'Dorian Fairbanks',
    headline: "A pick-18 rookie's first box score is sitting next to Joel Embiid's",
    body: [
      "Three games into a season are not supposed to tell you anything. Everyone says that, every year, and every year the first week hands you a number that refuses to wait for the sample size to grow up. This year's number: 40.",
      "That's what Ryan Friend put up Friday in Charlotte's overtime win over Atlanta — 40 points, 7 rebounds, 8 assists, in his first NBA game that counted for anything. Line it up against the other 40-point nights the league has produced through three days of games and the company gets uncomfortable fast. Shai Gilgeous-Alexander had 48. Joel Embiid had 41, with 10 rebounds and 7 assists to go with it. Friend's 40 sits a shot behind Embiid's, ahead of nobody's rookie season you can think of off the top of your head, in a league that picked seventeen other players before Charlotte got to take him.",
      "None of that erases the six turnovers, and nobody in Charlotte is pretending it does — Friend didn't, in the locker room, and Charles Lee didn't either. But scouting reports don't usually come with an asterisk for “also might be this good,” and right now Charlotte's got both halves of the report true at the same time.",
      "Zoom out and the league's first week is mostly about who hasn't lost yet. New York, Washington, Golden State, Minnesota, New Orleans, San Antonio and Sacramento are all 2-0, which is a sentence that means nothing by Thanksgiving and everything in a league where half the standings page is still 1-1 or worse. San Antonio's half of that is obvious — Victor Wembanyama is putting up 42 and 8 and 5 a possession at a time — but New Orleans getting there behind a 44-point Zion Williamson night, healthy, three games into the job he's had his whole career, is the version of “good start” that actually means something if it lasts.",
      "Charlotte is 1-1 and a game back in the East, which is where plenty of other teams are sitting right now too. Nobody's panicking and nobody should be celebrating. What Charlotte has that most of those other .500 teams don't is a 40-point game from a teenager everybody else decided they didn't want badly enough. That's not a playoff case. It's a reason to watch the box score every single night instead of just the score, which, this early, might be the entire point of a column like this one."
    ]
  },

  fairbanks30: {
    byline: 'Dorian Fairbanks',
    note: 'Debut ranking — no movement arrows yet. Those start next edition.',
    teams: [
      { rank: 1, team: 'San Antonio Spurs', abbr: 'SA', record: '2-0', blurb: "Victor Wembanyama's 42-8-5 anchored a 140-101 blowout of Oklahoma City to open the year; three days later San Antonio needed every bit of a 103-102 escape against Houston to stay unbeaten." },
      { rank: 2, team: 'Minnesota Timberwolves', abbr: 'MIN', record: '2-0', blurb: "Anthony Edwards dropped 42 on Orlando without needing a signature fourth quarter. Scary start." },
      { rank: 3, team: 'New Orleans Pelicans', abbr: 'NO', record: '2-0', blurb: "Zion Williamson, healthy, puts up 44 points, 9 rebounds and 3 assists on the road at Utah. Everything about this season hinges on that sentence staying true past October." },
      { rank: 4, team: 'Golden State Warriors', abbr: 'GS', record: '2-0', blurb: "Beat the Lakers on the road and Memphis at home by a combined 32 points. The old formula still works against this schedule. Ask again once it gets harder." },
      { rank: 5, team: 'Sacramento Kings', abbr: 'SAC', record: '2-0', blurb: "A 26-point blowout at the Clippers, then a nervier survival of Deni Avdija's 45-point night at home. Two very different ways to get to 2-0." },
      { rank: 6, team: 'New York Knicks', abbr: 'NY', record: '2-0', blurb: "A 113-95 handling of Philadelphia at home, then a 118-104 win at Boston. Two real wins, not a fluke." },
      { rank: 7, team: 'Washington Wizards', abbr: 'WAS', record: '2-0', blurb: "Two home wins, over Milwaukee and Toronto, and nobody picked Washington to be here." },
      { rank: 8, team: 'Brooklyn Nets', abbr: 'BKN', record: '1-0', blurb: "Michael Porter Jr.'s 32 points and a 37-point first quarter buried Charlotte before the Hornets found their legs. One game, but a loud one." },
      { rank: 9, team: 'Denver Nuggets', abbr: 'DEN', record: '1-0', blurb: "A quiet 123-115 road win at Oklahoma City, filed under 1-0 while everyone talked about Ryan Friend and Shai Gilgeous-Alexander instead." },
      { rank: 10, team: 'Charlotte Hornets', abbr: 'CHA', record: '1-1', blurb: "The loss in Brooklyn is already forgotten. The 40-point, pick-18-rookie overtime win over Atlanta two nights later is the only thing anyone in the building is talking about, and it's going to carry this ranking for a while regardless of record." },
      { rank: 11, team: 'Detroit Pistons', abbr: 'DET', record: '1-1', blurb: "Cade Cunningham's 38 points and 8 assists powered a 132-129 win at Miami. The ceiling on this team is scary when he's playing like that." },
      { rank: 12, team: 'Houston Rockets', abbr: 'HOU', record: '1-1', blurb: "A one-point loss at San Antonio and a home win over Dallas. Split their first two against quality — not a bad week." },
      { rank: 13, team: 'Los Angeles Lakers', abbr: 'LAL', record: '1-1', blurb: "Lost to Golden State at home, then won a 144-130 track meet with the Clippers that nobody on either coaching staff will want to watch back." },
      { rank: 14, team: 'Philadelphia 76ers', abbr: 'PHI', record: '1-1', blurb: "Joel Embiid's 41-10-7 against Cleveland is the best reason anyone's given yet for believing in this team again, health permitting, which is always the catch." },
      { rank: 15, team: 'Chicago Bulls', abbr: 'CHI', record: '1-1', blurb: "Lost at Toronto, won at Milwaukee — split their first two, both on the road, which is its own kind of fine." },
      { rank: 16, team: 'Dallas Mavericks', abbr: 'DAL', record: '1-1', blurb: "Lost at Houston, won at Indiana. Nothing settled yet." },
      { rank: 17, team: 'Atlanta Hawks', abbr: 'ATL', record: '1-1', blurb: "A 140-99 blowout of Orlando is almost beside the point after the overtime loss in Charlotte. Kingston Flemings' quiet 7-and-8 off the bench is now part of a storyline that's going to follow him and Ryan Friend all season." },
      { rank: 18, team: 'Boston Celtics', abbr: 'BOS', record: '1-1', blurb: "A 139-109 blowout win at Detroit, then a home loss to New York two days later. Hard to get much of a read yet." },
      { rank: 19, team: 'Toronto Raptors', abbr: 'TOR', record: '1-1', blurb: "Beat Chicago at home, then lost at Washington despite Kawhi Leonard's 40 points. The supporting cast is the thing worth tracking from here." },
      { rank: 20, team: 'Utah Jazz', abbr: 'UTA', record: '1-1', blurb: "Won at Memphis, then got run over by Zion Williamson's 44-point night at home. About what you'd expect against that version of New Orleans." },
      { rank: 21, team: 'Portland Trail Blazers', abbr: 'POR', record: '1-1', blurb: "Beat Phoenix at home, then lost at Sacramento despite 45 points from Deni Avdija — the kind of line that usually wins games and didn't." },
      { rank: 22, team: 'Cleveland Cavaliers', abbr: 'CLE', record: '0-1', blurb: "One game in the books, a loss to Philadelphia's best version of Embiid. Too early to say much else." },
      { rank: 23, team: 'Phoenix Suns', abbr: 'PHX', record: '0-1', blurb: "Same read as Cleveland. One data point, not much to build a case on yet." },
      { rank: 24, team: 'Oklahoma City Thunder', abbr: 'OKC', record: '0-2', blurb: "Shai Gilgeous-Alexander's 48 points weren't enough to keep the opener within 30 — a 140-101 loss to San Antonio — and a home loss to Denver followed it. That gap between the box score and the record is the whole story here right now." },
      { rank: 25, team: 'Memphis Grizzlies', abbr: 'MEM', record: '0-2', blurb: "Lost at home to Utah, lost on the road at Golden State. A rough start for a team that's going to need every healthy week it can get." },
      { rank: 26, team: 'LA Clippers', abbr: 'LAC', record: '0-2', blurb: "Gave up 127 at home to Sacramento and 144 on the road to the Lakers. Two blowouts to open the year." },
      { rank: 27, team: 'Indiana Pacers', abbr: 'IND', record: '0-2', blurb: "Lost at New Orleans, lost at home to Dallas. Nothing flattering to point to yet." },
      { rank: 28, team: 'Miami Heat', abbr: 'MIA', record: '0-2', blurb: "Lost a 132-129 shootout to Detroit that Miami's own defense should have been the story of, for the wrong reasons." },
      { rank: 29, team: 'Milwaukee Bucks', abbr: 'MIL', record: '0-2', blurb: "Lost at Washington, lost at home to Chicago. Bigger questions here than one week of basketball is going to answer." },
      { rank: 30, team: 'Orlando Magic', abbr: 'ORL', record: '0-2', blurb: "Gave up 140 to Atlanta in the opener and 42 to Anthony Edwards two nights later. A rough welcome to the season." }
    ]
  },

  shows: {
    rebuttal: {
      title: 'The Rebuttal',
      subtitle: "Today's question: does Ryan Friend's 40-point debut change anything about the pick-18 slide?",
      cast: 'Dana Whitlock (moderator), Rodney Albrecht, Simone Batiste, Nadia Brightwater',
      lines: [
        { speaker: 'DANA', text: "Today's question, straight up, yes or no: does one 40-point night erase a draft slide that cost a kid seventeen teams? Rodney, you first." },
        { speaker: 'RODNEY', text: "No. Flat no. I don't trust a 37-minute, 31-shot rookie night with six turnovers in it. You know what else that line tells me? That nobody in that building could guard him for a half and he still coughed it up six times. One game." },
        { speaker: 'SIMONE', text: "Rodney, it's one game because it's the first game of the season — that's not a knock, that's just where we are on the calendar. Forty points, eight assists, a win in overtime over a team that's supposed to be ahead of Charlotte this year. Kingston Flemings went eighth. He had seven and eight in seventeen minutes off the bench in the same building Friday. Tell me again why the board had it right." },
        { speaker: 'RODNEY', text: "Because efficiency matters and turnovers matter, Simone, that's why. Six giveaways from a guy with the ball in his hands —" },
        { speaker: 'SIMONE', text: "He's not out there to babysit the ball, he's out there to make plays —" },
        { speaker: 'DANA', text: "— okay, okay. Nadia, give us the number before this turns into the full podcast." },
        { speaker: 'NADIA', text: "Forty points on 17-of-31 is good, not historic — Shai Gilgeous-Alexander had 48 the same week, Joel Embiid had 41 with a 10-7 next to it. What's actually notable is where Friend's name sits on that list at all for a pick that low. The six turnovers are real. So is the fact that both things are true about the same guy in the same box score." },
        { speaker: 'DANA', text: "Receipts. Rodney, you said in August this was ‘a developmental year, nothing more’ for Charlotte. Simone, you said in September Friend was ‘a top-10 pick playing at seventeen.’" },
        { speaker: 'RODNEY', text: "And I'll say both again in June if the turnovers are still six a night." },
        { speaker: 'SIMONE', text: "And I'll say I told you so if they're not." },
        { speaker: 'DANA', text: "Lightning round. One word. Is Friend's slide the story of this draft class so far?" },
        { speaker: 'RODNEY', text: "Premature." },
        { speaker: 'SIMONE', text: "Obviously." },
        { speaker: 'NADIA', text: "Incomplete." },
        { speaker: 'DANA', text: "Final take: Charlotte and Atlanta both get a fresh data point the next time these two play, and we'll have more than one game to argue about it. Dana Whitlock, that's The Rebuttal." }
      ]
    },

    nightShift: {
      title: 'The Night Shift',
      subtitle: "Best nights of the week, then Graveyard Shift.",
      cast: 'Gil Ferraro (host), Terrance "T-Mab" Mabry, Benny Okonkwo, Lukas Sorensen',
      lines: [
        { speaker: 'GIL', text: "Three days of basketball and we already have a show. Let's get into it — best nights first. T-Mab, who caught your eye?" },
        { speaker: 'MABRY', text: "Embiid. Forty-one, ten, seven against Cleveland. That's an old-man line in the best way — he didn't need to run anybody off the floor, he just stood where he wanted to stand." },
        { speaker: 'OKONKWO', text: "I've got the kid in Charlotte. Forty, seven, eight, in his first real NBA minutes, in overtime, from where everybody thought he'd be drafted. Pick 18 doesn't put up that line in year one very often." },
        { speaker: 'SORENSEN', text: "Mine's boring compared to both of those — Zion Williamson, 44 and 9 and healthy, in New Orleans' second win of the week. I don't care how it looks on a highlight, ‘healthy’ is the whole headline with that guy." },
        { speaker: 'GIL', text: "Can't argue with any of that. Deni Avdija drops 45 — forty-five! — on Sacramento and Portland still loses the game. Somebody explain that to me." },
        { speaker: 'MABRY', text: "Nobody guarded him and it still didn't matter. That's a loss you blame on the other four guys, not him." },
        { speaker: 'GIL', text: "Alright — Graveyard Shift. Time for the ugly ones. Benny, you've got the floor." },
        { speaker: 'OKONKWO', text: "Ja Morant, 1-for-11 from the field. Ten points. But stay with me — eight free throws, eight makes, and seven assists in twenty-eight minutes. That's the strangest bad shooting night I've seen in a while. The box score doesn't know whether to be mad at him or not." },
        { speaker: 'SORENSEN', text: "One-for-eleven is one-for-eleven, Benny. I don't care how many free throws bail you out." },
        { speaker: 'MABRY', text: "Seven assists while you're 1-for-11 means you know it's not your night and you're still finding people. I'll let him off easier than the rest of you." },
        { speaker: 'GIL', text: "Graveyard Shift, inducted. We'll see him again if it keeps up. Last thing — the bet. I like Charlotte to be the team nobody wants to play by Christmas if the turnovers come down even a little. T-Mab?" },
        { speaker: 'MABRY', text: "I like Oklahoma City to be a real problem the second Shai's forty-eight-point nights start showing up in the right column. Zero wins with a line like that doesn't last." },
        { speaker: 'GIL', text: "We'll hold you to both. That's the show." }
      ]
    },

    tenDay: {
      title: 'Pick 18 Problems: Charlotte’s Rookie Just Broke The Group Chat',
      host: 'Jace Rudd',
      open: [
        { speaker: 'JACE', text: "Welcome back to THE TEN-DAY, I'm Jace Rudd, I lasted ten days in this league and I've never recovered, and WE. HAVE. A SHOW. Day one of the season and a pick EIGHTEEN rookie already has the league group chat on fire. Crew, am I lying?" },
        { speaker: 'CREW', text: "You are not lying, Jace, I had to put my phone down." },
        { speaker: 'JACE', text: "Forty points! In his FIRST real game! I don't even think that's legal! We'll get to him in a minute, I promise, but first — three real league guests, one Hornets segment, and your locks against... well, we'll get to that too. Let's go." }
      ],
      guests: [
        {
          name: 'Victor Wembanyama', team: 'San Antonio Spurs', nickname: 'The Alien',
          lines: [
            { speaker: 'JACE', text: "Vic! Forty-two, eight, five, and your team just hung 140 on a good team. How you feeling?" },
            { speaker: 'WEMBY', text: "Feeling like the Alien fell asleep and woke up as six different problems at once, Jace." },
            { speaker: 'JACE', text: "You watch the Charlotte game last night?" },
            { speaker: 'WEMBY', text: "Bits of it. That kid's going to owe some people apologies in June." },
            { speaker: 'JACE', text: "Dorian Fairbanks wrote this morning that pick 18 is already sitting next to Embiid's box score. True or nah?" },
            { speaker: 'WEMBY', text: "Box score doesn't lie. Dorian's right. Doesn't mean I'm scared of him." },
            { speaker: 'JACE', text: "You almost lost to Houston by one after the OKC blowout. What happened?" },
            { speaker: 'WEMBY', text: "Houston happened. One-point games happen when you relax for a quarter. Won't happen twice." },
            { speaker: 'JACE', text: "‘The box score doesn't lie’ — VICTOR WEMBANYAMA, everybody, that's going on a shirt. Rapid fire, let's go." },
            { speaker: 'JACE', text: "Dunk or three?" }, { speaker: 'WEMBY', text: "Dunk." },
            { speaker: 'JACE', text: "Houston or Dallas, tougher building?" }, { speaker: 'WEMBY', text: "Dallas." },
            { speaker: 'JACE', text: "Embiid or Shai, tougher cover this week?" }, { speaker: 'WEMBY', text: "Shai, by a mile." },
            { speaker: 'JACE', text: "140 points again, or a boring 10-point win?" }, { speaker: 'WEMBY', text: "Boring win. I'm not greedy." }
          ],
          chat: ['LETS GOOO', 'the alien is UNDEFEATED', '140 is disrespectful lol', 'wemby for mvp already']
        },
        {
          name: 'Anthony Edwards', team: 'Minnesota Timberwolves', nickname: 'Ant',
          lines: [
            { speaker: 'JACE', text: "Ant! Forty-two on Orlando, Minnesota's 2-0, you feeling yourself right now?" },
            { speaker: 'ANT', text: "I always feel myself, Jace, that's not new information." },
            { speaker: 'JACE', text: "Early vibes on this Minnesota team?" },
            { speaker: 'ANT', text: "We're not even trying yet. That's the scary part." },
            { speaker: 'JACE', text: "Vegas still has you guys fourth in the West. You good with that?" },
            { speaker: 'ANT', text: "Vegas can watch the tape with everybody else." },
            { speaker: 'JACE', text: "You dropped 42 and didn't even need a fourth quarter — what's that tell me about this team?" },
            { speaker: 'ANT', text: "Tells you we don't need me to play four quarters to win. That's the whole point." },
            { speaker: 'JACE', text: "‘Vegas can watch the tape with everybody else’ — Ant Edwards, bar for bar. The bit — on-air bet time." },
            { speaker: 'JACE', text: "I'll bet you a signed jersey Minnesota's still undefeated in two weeks." },
            { speaker: 'ANT', text: "Bet. Make it two jerseys." },
            { speaker: 'JACE', text: "Deal." }
          ],
          chat: ['ant said what he said', 'minnesota is SCARY', 'two jerseys jace cant be broke']
        },
        {
          name: 'Zion Williamson', team: 'New Orleans Pelicans', nickname: 'Zion',
          lines: [
            { speaker: 'JACE', text: "Zion! Forty-four, nine boards, healthy, undefeated — how's the body?" },
            { speaker: 'ZION', text: "Body's great, Jace. Best shape of my life, and I know everybody's heard that before, so I'ma just keep showing up and let the games say it instead." },
            { speaker: 'JACE', text: "Forty-four points is a loud way to say it." },
            { speaker: 'ZION', text: "Figured I'd skip the press conference and let the box score do the talking." },
            { speaker: 'JACE', text: "People are already asking if this is sustainable." },
            { speaker: 'ZION', text: "People asked that in October last year too. Ask me in April." },
            { speaker: 'JACE', text: "New Orleans is 2-0. Does anybody outside that locker room believe it yet?" },
            { speaker: 'ZION', text: "Doesn't matter who believes it. We know what we're doing in that building." }
          ],
          chat: ['healthy zion is TOP 5 in the league', "lets see game 10 then we'll talk", "he's RIGHT though"]
        }
      ],
      programSegment: {
        name: 'Moussa Diabaté', team: 'Charlotte Hornets',
        lines: [
          { speaker: 'JACE', text: "Program segment time — Charlotte's own Moussa Diabaté, quietly putting up 14 and 10 off the bench in the opener while everybody was talking about a certain rookie. Moussa, you feel overlooked this week?" },
          { speaker: 'MOUSSA', text: "A little, Jace. But I'll take quiet production over loud attention every day of the week. Let the kid have the headlines, I'll keep eating boards." },
          { speaker: 'JACE', text: "You good being the ‘and also’ guy in every headline this week?" },
          { speaker: 'MOUSSA', text: "I've been the ‘and also’ guy my whole career. Box score doesn't care what order the names go in." }
        ],
        chat: ['moussa deserves more love fr', 'double double szn', 'the real mvp of that bench']
      },
      clips: [
        { title: '"FORTY."', desc: "Ryan Friend's final bucket of regulation, Spectrum Center going full volcano.", views: '2.1M' },
        { title: '"The box score doesn’t lie."', desc: "Victor Wembanyama, postgame, after a 140-101 beatdown.", views: '890K' },
        { title: 'Shai’s 48', desc: "Shai Gilgeous-Alexander's 48-point night, highlight package, somehow still a loss.", views: '1.4M' },
        { title: '"Doesn’t matter who believes it."', desc: "Zion Williamson, 44 and healthy.", views: '760K' },
        { title: 'Avdija’s 45', desc: "Deni Avdija's 45 points, Portland loses anyway — the most painful great game of the week.", views: '540K' }
      ],
      locks: {
        note: "Normally this is where we give you five locks against next week's slate — except nobody's handed us next week's slate yet. The schedule feed's still catching up. Soon as it's loaded, the Ten-Day's back in the prediction business."
      },
      calls: [
        { caller: 'Dave, Charlotte, Hornets fan', lines: [
          { speaker: 'DAVE', text: "Jace, Dave from Charlotte, lifelong Hornets fan, first time caller — man I almost had a heart attack in overtime." },
          { speaker: 'JACE', text: "Dave, my guy, breathe. What's on your mind?" },
          { speaker: 'DAVE', text: "I just want to know is the kid really for real or is this a flash in the pan." },
          { speaker: 'JACE', text: "Dave, I don't have a crystal ball, but I know a box score when I see one, and that one was real. Appreciate the call, Dave." }
        ], outcome: 'happy' },
        { caller: 'Monique, Oklahoma City, Thunder fan', lines: [
          { speaker: 'MONIQUE', text: "Monique, OKC, and look, I love Shai, but 0-2 is 0-2 Jace, somebody explain the defense to me." },
          { speaker: 'JACE', text: "Monique, I don't have a good answer for you. 48 points and a loss is about as OKC's week as it gets right now. Hang in there." }
        ], outcome: 'polite' },
        { caller: 'Terrence, Memphis', lines: [
          { speaker: 'TERRENCE', text: "Terrence from Memphis calling to say Ja Morant had a GOOD game last night, 1-for-11 don't tell the whole story—" },
          { speaker: 'JACE', text: "Terrence. Terrence. He was 1-for-11. We love Ja, but I'm not doing that with you today —" },
          { speaker: 'TERRENCE', text: "— seven assists though —" },
          { speaker: 'JACE', text: "— goodbye Terrence —" }
        ], outcome: 'hungup' }
      ],
      signoff: { speaker: 'JACE', text: "That's the show! Next time we're back once there's a real slate to pick against, and probably a new name doing something nobody expected again, because that's just how this league is in October. I'm Jace Rudd, this is THE TEN-DAY, we out!" }
    },

    ryanSegment: {
      title: 'Pick 18 Finally Gets His Ten Days',
      intro: { speaker: 'JACE', text: "We don't usually get him this early, but after a forty-point debut, you don't make Ryan Friend wait. Pick eighteen, Charlotte Hornets — Ryan Friend, welcome to THE TEN-DAY." },
      qas: [
        { label: 'warm-up — the draft moment', q: "Take us back — second round starts, Charlotte's on the clock, pick 18. What was that room like when they called your name?", a: "My agent had to tell me to smile for the cameras. Inside I was pissed. Eighteen people called before me." },
        { label: 'the poke — the doubters', q: "Forty points, six turnovers, your first real game. What was going through your head out there?", a: "I knew I was supposed to be out here. Pick 18 or not." },
        { label: 'the matchup — Kingston Flemings', q: "You shared a floor with Kingston Flemings Friday — pick 8, same draft, totally different story than yours. Does that make the slide sting more, or less?", a: "It sits with seventeen other teams more than it sits with me at this point." },
        { label: 'the stakes — the turnovers', q: "Six giveaways in your first game. What's the plan from here?", a: "Yeah, some of those were on me. I'll clean it up." },
        { label: 'rapid fire', q: "Quick one — jersey number 18. Coincidence, or did you ask for it?", a: "Ask the equipment manager, man. I just wear what they give me." },
        { label: 'the bet — closing', q: "Does a night like this start to answer the seventeen teams that passed?", a: "One game. Ask me again in June." }
      ],
      rapidFireNote: "We're out of time for the full rapid fire, so let's make this the only one.",
      reaction: [
        { speaker: 'JACE', text: "See, that's a RIVALRY right there, I didn't even have to manufacture it!" },
        { speaker: 'CREW', text: "Kingston's gonna hear about this one." }
      ],
      chat: ['pick 18 really said ask me in june', 'the equipment manager line is SENDING me', "he's NOT playing with Kingston Flemings lol", '18 teams really did that to him', 'respect the honesty tho', 'charlotte might actually have one', "'ask me in june' going on a shirt", "he's locked in fr"],
      clip: 'It sits with seventeen other teams more than it sits with me at this point.',
      outro: { speaker: 'JACE', text: "Pick eighteen, ladies and gentlemen — we'll have him back the second something else crazy happens, and with this kid, that might be Tuesday. That's THE TEN-DAY." }
    }
  },

  // Ryan Friend's own tracker (HANDOFF.md section 1): one game logged so far,
  // the same numbers checked above - no averages worth a graph yet, but the
  // shape the tracker will fill in as more games sync. MVP/Rookie ladders
  // don't start until edition 3 (docs/STYLE-GUIDE.md section 2), so there's
  // no `awards` key yet either.
  playerTracker: {
    name: 'Ryan Friend', team: 'CHA', gamesPlayed: 1, role: 'starter',
    averages: { min: 37, pts: 40, reb: 7, ast: 8, stl: null, blk: null, tov: 6 },
    latest: { date: '2026-10-23', opp: 'ATL', line: '37 min, 40 pts, 7 reb, 8 ast, 6 tov' },
    milestones: ["NBA debut: 40 points, the most by any Hornets player through the season's first two games."]
  },

  // PressBox's player card, league leaders and Home team-leader cards, exactly
  // what src/gen/players.js writes from the real archive through 2026-10-23
  // (bio fields from the roster snapshot; draft slot from HANDOFF.md section 1).
  playerCard: {"name":"Ryan Friend","team":"CHA","teamName":"Charlotte Hornets","year":"2026-27","bio":{"position":"PG / SG","jersey":18,"height":"6'3\"","weight":"186 lb","born":2005,"experience":"Rookie","overall":88,"potential":93,"draft":{"year":2026,"pick":18,"round":1},"injury":null},"gamesPlayed":1,"gamesStarted":1,"season":{"ppg":40,"rpg":7,"apg":8,"spg":2,"bpg":0,"mpg":37,"fgPct":54.8,"tpPct":50,"ftPct":75},"log":[{"date":"2026-10-23","opp":"ATL","home":true,"result":"W 118-113","starter":true,"pts":40,"line":"37 min, 40 pts, 7 reb, 8 ast, 2 stl, 17-31 FG, 3-6 3PT, 3-4 FT"}],"career":[]},
  leaders: {"categories":{"pts":{"label":"Points","unit":"PPG","leaders":[{"rank":1,"tied":false,"name":"Shai Gilgeous-Alexander","team":"OKC","position":"PG","value":39},{"rank":2,"tied":false,"name":"Nikola Jokić","team":"DEN","position":"C","value":36},{"rank":3,"tied":false,"name":"Anthony Edwards","team":"MIN","position":"SG","value":35.5},{"rank":4,"tied":false,"name":"Kyrie Irving","team":"DAL","position":"PG","value":35},{"rank":5,"tied":false,"name":"Kawhi Leonard","team":"TOR","position":"SF","value":34},{"rank":6,"tied":false,"name":"Zion Williamson","team":"NO","position":"PF","value":33},{"rank":7,"tied":true,"name":"Cade Cunningham","team":"DET","position":"PG","value":32},{"rank":7,"tied":true,"name":"Michael Porter Jr.","team":"BKN","position":"SF","value":32},{"rank":9,"tied":false,"name":"Jalen Johnson","team":"ATL","position":"PF","value":31.5},{"rank":10,"tied":true,"name":"Deni Avdija","team":"POR","position":"SF","value":31}]},"ast":{"label":"Assists","unit":"APG","leaders":[{"rank":1,"tied":false,"name":"Trae Young","team":"WAS","position":"PG","value":14},{"rank":2,"tied":false,"name":"Josh Giddey","team":"CHI","position":"PG","value":13},{"rank":3,"tied":false,"name":"Jamal Murray","team":"DEN","position":"PG","value":10},{"rank":4,"tied":true,"name":"Dyson Daniels","team":"ATL","position":"SF","value":9},{"rank":4,"tied":true,"name":"Jayson Tatum","team":"BOS","position":"PF","value":9},{"rank":4,"tied":true,"name":"Jrue Holiday","team":"POR","position":"SG","value":9},{"rank":4,"tied":true,"name":"Nikola Jokić","team":"DEN","position":"C","value":9},{"rank":8,"tied":true,"name":"Ben Simmons","team":"SAC","position":"PG","value":8.5},{"rank":8,"tied":true,"name":"Giannis Antetokounmpo","team":"MIA","position":"PF","value":8.5},{"rank":8,"tied":true,"name":"LaMelo Ball","team":"MIN","position":"PG","value":8.5}]},"tpm":{"label":"3-pointers made","unit":"3PM/G","leaders":[{"rank":1,"tied":true,"name":"Anthony Edwards","team":"MIN","position":"SG","value":6},{"rank":1,"tied":true,"name":"Luke Kennard","team":"PHX","position":"SG","value":6},{"rank":1,"tied":true,"name":"Michael Porter Jr.","team":"BKN","position":"SF","value":6},{"rank":4,"tied":true,"name":"Brandin Podziemski","team":"GS","position":"SG","value":5},{"rank":4,"tied":true,"name":"Damian Lillard","team":"POR","position":"PG","value":5},{"rank":4,"tied":true,"name":"Luka Dončić","team":"LAL","position":"PG","value":5},{"rank":4,"tied":true,"name":"Malik Monk","team":"SAC","position":"SG","value":5},{"rank":4,"tied":true,"name":"Matas Buzelis","team":"CHI","position":"SF","value":5},{"rank":4,"tied":true,"name":"Max Strus","team":"LAC","position":"SF","value":5},{"rank":4,"tied":true,"name":"Nikola Jokić","team":"DEN","position":"C","value":5}]},"min":{"label":"Minutes","unit":"MPG","leaders":[{"rank":1,"tied":false,"name":"Joel Embiid","team":"PHI","position":"C","value":38},{"rank":2,"tied":true,"name":"Jayson Tatum","team":"BOS","position":"PF","value":37.5},{"rank":2,"tied":true,"name":"Kyrie Irving","team":"DAL","position":"PG","value":37.5},{"rank":4,"tied":false,"name":"Jalen Johnson","team":"ATL","position":"PF","value":37},{"rank":5,"tied":false,"name":"Derrick White","team":"BOS","position":"PG","value":36},{"rank":6,"tied":false,"name":"Jalen Brunson","team":"NY","position":"PG","value":35.5},{"rank":7,"tied":true,"name":"Nikola Jokić","team":"DEN","position":"C","value":35},{"rank":7,"tied":true,"name":"Tyrese Maxey","team":"PHI","position":"PG","value":35},{"rank":9,"tied":true,"name":"Alperen Şengün","team":"HOU","position":"C","value":34.5},{"rank":9,"tied":true,"name":"Jalen Williams","team":"OKC","position":"SF","value":34.5}]},"fgPct":{"label":"Field goal %","unit":"FG%","leaders":[{"rank":1,"tied":false,"name":"Evan Mobley","team":"CLE","position":"PF","value":100},{"rank":2,"tied":false,"name":"Onyeka Okongwu","team":"ATL","position":"C","value":85},{"rank":3,"tied":true,"name":"Jonathan Kuminga","team":"MIN","position":"SF","value":75},{"rank":3,"tied":true,"name":"Moritz Wagner","team":"BKN","position":"C","value":75},{"rank":3,"tied":true,"name":"Rudy Gobert","team":"MIN","position":"C","value":75},{"rank":6,"tied":false,"name":"Ausar Thompson","team":"DET","position":"SF","value":73.3},{"rank":7,"tied":true,"name":"Aaron Gordon","team":"DEN","position":"PF","value":70},{"rank":7,"tied":true,"name":"Collin Murray-Boyles","team":"TOR","position":"C","value":70},{"rank":9,"tied":true,"name":"Deandre Ayton","team":"WAS","position":"C","value":69.2},{"rank":9,"tied":true,"name":"Ivica Zubac","team":"IND","position":"C","value":69.2}]},"tpPct":{"label":"3-point %","unit":"3P%","leaders":[{"rank":1,"tied":true,"name":"Baylor Scheierman","team":"BOS","position":"SG","value":100},{"rank":1,"tied":true,"name":"Evan Mobley","team":"CLE","position":"PF","value":100},{"rank":3,"tied":false,"name":"Onyeka Okongwu","team":"ATL","position":"C","value":87.5},{"rank":4,"tied":false,"name":"Karl-Anthony Towns","team":"NY","position":"C","value":77.8},{"rank":5,"tied":false,"name":"Max Christie","team":"DAL","position":"SG","value":75},{"rank":6,"tied":false,"name":"Zach LaVine","team":"SAC","position":"SG","value":69.2},{"rank":7,"tied":true,"name":"Aaron Gordon","team":"DEN","position":"PF","value":66.7},{"rank":7,"tied":true,"name":"Sam Hauser","team":"BOS","position":"SF","value":66.7},{"rank":9,"tied":true,"name":"Bogdan Bogdanović","team":"HOU","position":"SG","value":62.5},{"rank":9,"tied":true,"name":"Malik Monk","team":"SAC","position":"SG","value":62.5}]},"ftPct":{"label":"Free throw %","unit":"FT%","leaders":[{"rank":1,"tied":true,"name":"Ajay Mitchell","team":"OKC","position":"PG","value":100},{"rank":1,"tied":true,"name":"Al Horford","team":"GS","position":"C","value":100},{"rank":1,"tied":true,"name":"Austin Reaves","team":"LAL","position":"SG","value":100},{"rank":1,"tied":true,"name":"Ayo Dosunmu","team":"MIN","position":"SG","value":100},{"rank":1,"tied":true,"name":"Baylor Scheierman","team":"BOS","position":"SG","value":100},{"rank":1,"tied":true,"name":"Bennedict Mathurin","team":"NO","position":"SG","value":100},{"rank":1,"tied":true,"name":"Buddy Hield","team":"CHI","position":"SG","value":100},{"rank":1,"tied":true,"name":"Cade Cunningham","team":"DET","position":"PG","value":100},{"rank":1,"tied":true,"name":"Cameron Johnson","team":"DEN","position":"SF","value":100},{"rank":1,"tied":true,"name":"Carter Bryant","team":"SA","position":"SF","value":100}]},"reb":{"label":"Rebounds","unit":"RPG","leaders":[{"rank":1,"tied":false,"name":"Nikola Jokić","team":"DEN","position":"C","value":17},{"rank":2,"tied":false,"name":"Walker Kessler","team":"LAL","position":"C","value":14},{"rank":3,"tied":false,"name":"Domantas Sabonis","team":"SAC","position":"C","value":13.5},{"rank":4,"tied":false,"name":"Scottie Barnes","team":"TOR","position":"PF","value":13},{"rank":5,"tied":true,"name":"Deandre Ayton","team":"WAS","position":"C","value":12.5},{"rank":5,"tied":true,"name":"Jalen Duren","team":"DET","position":"C","value":12.5},{"rank":5,"tied":true,"name":"Zach Edey","team":"MEM","position":"C","value":12.5},{"rank":8,"tied":true,"name":"Jimmy Butler","team":"GS","position":"SF","value":12},{"rank":8,"tied":true,"name":"Julius Randle","team":"BKN","position":"PF","value":12},{"rank":8,"tied":true,"name":"Naz Reid","team":"CHA","position":"PF","value":12}]},"stl":{"label":"Steals","unit":"SPG","leaders":[{"rank":1,"tied":false,"name":"Caleb Wilson","team":"CHI","position":"PF","value":5},{"rank":2,"tied":false,"name":"Alex Caruso","team":"OKC","position":"SF","value":4},{"rank":3,"tied":false,"name":"Derrick White","team":"BOS","position":"PG","value":3.5},{"rank":4,"tied":true,"name":"AJ Dybantsa","team":"WAS","position":"SF","value":3},{"rank":4,"tied":true,"name":"Davion Mitchell","team":"MIA","position":"PG","value":3},{"rank":4,"tied":true,"name":"De'Anthony Melton","team":"GS","position":"SG","value":3},{"rank":4,"tied":true,"name":"Dyson Daniels","team":"ATL","position":"SF","value":3},{"rank":4,"tied":true,"name":"Jamal Shead","team":"TOR","position":"PG","value":3},{"rank":4,"tied":true,"name":"Jarrett Allen","team":"CLE","position":"C","value":3},{"rank":4,"tied":true,"name":"Kyrie Irving","team":"DAL","position":"PG","value":3}]},"blk":{"label":"Blocks","unit":"BPG","leaders":[{"rank":1,"tied":true,"name":"Anthony Davis","team":"WAS","position":"PF","value":4},{"rank":1,"tied":true,"name":"Draymond Green","team":"GS","position":"PF","value":4},{"rank":1,"tied":true,"name":"Mark Williams","team":"PHX","position":"C","value":4},{"rank":4,"tied":true,"name":"Evan Mobley","team":"CLE","position":"PF","value":3},{"rank":4,"tied":true,"name":"Jaren Jackson Jr.","team":"UTA","position":"PF","value":3},{"rank":4,"tied":true,"name":"Marvin Bagley III","team":"DEN","position":"C","value":3},{"rank":4,"tied":true,"name":"Robert Williams III","team":"POR","position":"C","value":3},{"rank":8,"tied":true,"name":"Bam Adebayo","team":"MIA","position":"C","value":2.5},{"rank":8,"tied":true,"name":"Naz Reid","team":"CHA","position":"PF","value":2.5},{"rank":8,"tied":true,"name":"Steven Adams","team":"HOU","position":"C","value":2.5}]},"orb":{"label":"Offensive rebounds","unit":"ORPG","leaders":[{"rank":1,"tied":false,"name":"Miles Bridges","team":"PHX","position":"PF","value":6},{"rank":2,"tied":true,"name":"Jakob Poeltl","team":"TOR","position":"C","value":5.5},{"rank":2,"tied":true,"name":"Robert Williams III","team":"POR","position":"C","value":5.5},{"rank":4,"tied":false,"name":"Zach Edey","team":"MEM","position":"C","value":5},{"rank":5,"tied":true,"name":"Andre Drummond","team":"NY","position":"C","value":4.5},{"rank":5,"tied":true,"name":"Caleb Wilson","team":"CHI","position":"PF","value":4.5},{"rank":5,"tied":true,"name":"Domantas Sabonis","team":"SAC","position":"C","value":4.5},{"rank":5,"tied":true,"name":"Donovan Clingan","team":"POR","position":"C","value":4.5},{"rank":9,"tied":true,"name":"Anthony Davis","team":"WAS","position":"PF","value":4},{"rank":9,"tied":true,"name":"Jabari Smith Jr.","team":"HOU","position":"PF","value":4}]}},"players":295,"ours":[{"rank":1,"tied":true,"name":"Coby White","label":"Free throw %","value":100},{"rank":1,"tied":true,"name":"Dennis Schröder","label":"Free throw %","value":100},{"rank":8,"tied":true,"name":"Naz Reid","label":"Blocks","value":2.5},{"rank":8,"tied":true,"name":"Naz Reid","label":"Rebounds","value":12},{"rank":11,"tied":true,"name":"Kon Knueppel","label":"Steals","value":2.5},{"rank":12,"tied":true,"name":"Moussa Diabaté","label":"Field goal %","value":66.7},{"rank":16,"tied":true,"name":"Grayson Allen","label":"3-point %","value":57.1},{"rank":17,"tied":true,"name":"Naz Reid","label":"Minutes","value":33},{"rank":22,"tied":true,"name":"Kon Knueppel","label":"Minutes","value":32.5},{"rank":22,"tied":true,"name":"Moussa Diabaté","label":"Offensive rebounds","value":3},{"rank":22,"tied":true,"name":"Moussa Diabaté","label":"Rebounds","value":10},{"rank":23,"tied":true,"name":"Ryan Kalkbrenner","label":"Blocks","value":1.5}]},
  teamLeaders: [{"name":"Coby White","position":"PG","gp":2,"pts":19.5,"reb":1.5,"orb":0,"drb":1.5,"ast":2.5,"tov":2,"stl":1,"blk":0,"min":29.5,"fgPct":46.4,"tpm":2},{"name":"Brandon Miller","position":"SG","gp":2,"pts":17.5,"reb":3.5,"orb":0.5,"drb":3,"ast":1.5,"tov":1.5,"stl":1.5,"blk":0,"min":30.5,"fgPct":46.7,"tpm":1},{"name":"Kon Knueppel","position":"SF","gp":2,"pts":9,"reb":6,"orb":1,"drb":5,"ast":4.5,"tov":2.5,"stl":2.5,"blk":0,"min":32.5,"fgPct":30.4,"tpm":0.5},{"name":"Naz Reid","position":"PF","gp":2,"pts":10,"reb":12,"orb":2,"drb":10,"ast":4,"tov":0.5,"stl":1,"blk":2.5,"min":33,"fgPct":37.5,"tpm":2},{"name":"Ryan Kalkbrenner","position":"C","gp":2,"pts":3.5,"reb":8.5,"orb":1.5,"drb":7,"ast":2,"tov":1.5,"stl":0,"blk":1.5,"min":31.5,"fgPct":50,"tpm":0},{"name":"Dennis Schröder","position":"PG","gp":2,"pts":12,"reb":1.5,"orb":0,"drb":1.5,"ast":3,"tov":3,"stl":1,"blk":0,"min":21,"fgPct":37.5,"tpm":1},{"name":"Moussa Diabaté","position":"C","gp":2,"pts":10.5,"reb":10,"orb":3,"drb":7,"ast":0,"tov":1.5,"stl":0.5,"blk":0.5,"min":20,"fgPct":66.7,"tpm":0},{"name":"Grayson Allen","position":"SG","gp":2,"pts":8,"reb":3.5,"orb":0,"drb":3.5,"ast":1.5,"tov":1.5,"stl":0,"blk":0,"min":17,"fgPct":55.6,"tpm":2},{"name":"Tidjane Salaün","position":"PF","gp":2,"pts":2,"reb":2,"orb":0,"drb":2,"ast":0,"tov":0,"stl":1,"blk":0,"min":13,"fgPct":33.3,"tpm":0},{"name":"Liam McNeeley","position":"SF","gp":1,"pts":2,"reb":2,"orb":0,"drb":2,"ast":1,"tov":1,"stl":0,"blk":0,"min":12,"fgPct":0,"tpm":0},{"name":"Ryan Friend","position":"PG","gp":1,"pts":40,"reb":7,"orb":2,"drb":5,"ast":8,"tov":6,"stl":2,"blk":0,"min":37,"fgPct":54.8,"tpm":3}],

  // PressBox's "Program honors" for the Hornets, exactly what src/gen/honors.js
  // writes from the record book (seeds/nba-history.json) and the save's award
  // records. No 2026-27 awards announced yet, so no "The awards" panel.
  honors: [{"season":"2025-26","award":"ALL_ROOKIE","label":"All-Rookie first team","name":"Kon Knueppel","position":"SF","onRoster":true,"big":false},{"season":"2023-24","award":"ALL_ROOKIE","label":"All-Rookie first team","name":"Brandon Miller","position":"SG","onRoster":true,"big":false},{"season":"2021-22","award":"ALL_STAR_RES","label":"All-Star reserve","name":"LaMelo Ball","position":"PG","onRoster":false,"big":false},{"season":"2020-21","award":"ROY","label":"Rookie of the Year","name":"LaMelo Ball","position":"PG","onRoster":false,"big":false},{"season":"2020-21","award":"ALL_ROOKIE","label":"All-Rookie first team","name":"LaMelo Ball","position":"PG","onRoster":false,"big":false},{"season":"2019-20","award":"ALL_ROOKIE","label":"All-Rookie second team","name":"P.J. Washington","position":"PF","onRoster":false,"big":false},{"season":"2018-19","award":"ALL_NBA","label":"All-NBA third team","name":"Kemba Walker","position":null,"onRoster":false,"big":false},{"season":"2013-14","award":"ALL_NBA","label":"All-NBA third team","name":"Al Jefferson","position":null,"onRoster":false,"big":false},{"season":"2004-05","award":"ROY","label":"Rookie of the Year","name":"Emeka Okafor","position":null,"onRoster":false,"big":false},{"season":"1999-00","award":"ALL_NBA","label":"All-NBA third team","name":"Eddie Jones","position":null,"onRoster":false,"big":false},{"season":"1997-98","award":"ALL_NBA","label":"All-NBA third team","name":"Glen Rice","position":null,"onRoster":false,"big":false},{"season":"1996-97","award":"ALL_NBA","label":"All-NBA third team","name":"Anthony Mason","position":null,"onRoster":false,"big":false},{"season":"1996-97","award":"ALL_NBA","label":"All-NBA second team","name":"Glen Rice","position":null,"onRoster":false,"big":false},{"season":"1993-94","award":"SIXMOY","label":"Sixth Man of the Year","name":"Dell Curry","position":null,"onRoster":false,"big":false},{"season":"1992-93","award":"ALL_NBA","label":"All-NBA second team","name":"Larry Johnson","position":null,"onRoster":false,"big":false},{"season":"1991-92","award":"ROY","label":"Rookie of the Year","name":"Larry Johnson","position":null,"onRoster":false,"big":false}],
  seasonAwards: null,

  // Standings and the next game (Home's standings/next-game cards, the Fairbanks
  // 30's conference place), exactly what src/pipeline.js writes through 2026-10-23.
  standings: {"East":[{"abbr":"NY","name":"New York Knicks","w":2,"l":0,"hw":1,"hl":0,"aw":1,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"WAS","name":"Washington Wizards","w":2,"l":0,"hw":2,"hl":0,"aw":0,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"BKN","name":"Brooklyn Nets","w":1,"l":0,"hw":1,"hl":0,"aw":0,"al":0,"results":["W"],"pct":1,"gb":0.5,"streak":"W1","last10":"1-0"},{"abbr":"ATL","name":"Atlanta Hawks","w":1,"l":1,"hw":0,"hl":0,"aw":1,"al":1,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"BOS","name":"Boston Celtics","w":1,"l":1,"hw":0,"hl":1,"aw":1,"al":0,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"CHA","name":"Charlotte Hornets","w":1,"l":1,"hw":1,"hl":0,"aw":0,"al":1,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"CHI","name":"Chicago Bulls","w":1,"l":1,"hw":0,"hl":0,"aw":1,"al":1,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"DET","name":"Detroit Pistons","w":1,"l":1,"hw":0,"hl":1,"aw":1,"al":0,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"PHI","name":"Philadelphia 76ers","w":1,"l":1,"hw":1,"hl":0,"aw":0,"al":1,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"TOR","name":"Toronto Raptors","w":1,"l":1,"hw":1,"hl":0,"aw":0,"al":1,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"CLE","name":"Cleveland Cavaliers","w":0,"l":1,"hw":0,"hl":0,"aw":0,"al":1,"results":["L"],"pct":0,"gb":1.5,"streak":"L1","last10":"0-1"},{"abbr":"IND","name":"Indiana Pacers","w":0,"l":2,"hw":0,"hl":1,"aw":0,"al":1,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"},{"abbr":"MIA","name":"Miami Heat","w":0,"l":2,"hw":0,"hl":2,"aw":0,"al":0,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"},{"abbr":"MIL","name":"Milwaukee Bucks","w":0,"l":2,"hw":0,"hl":1,"aw":0,"al":1,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"},{"abbr":"ORL","name":"Orlando Magic","w":0,"l":2,"hw":0,"hl":2,"aw":0,"al":0,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"}],"West":[{"abbr":"GS","name":"Golden State Warriors","w":2,"l":0,"hw":1,"hl":0,"aw":1,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"MIN","name":"Minnesota Timberwolves","w":2,"l":0,"hw":0,"hl":0,"aw":2,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"NO","name":"New Orleans Pelicans","w":2,"l":0,"hw":1,"hl":0,"aw":1,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"SA","name":"San Antonio Spurs","w":2,"l":0,"hw":2,"hl":0,"aw":0,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"SAC","name":"Sacramento Kings","w":2,"l":0,"hw":1,"hl":0,"aw":1,"al":0,"results":["W","W"],"pct":1,"gb":0,"streak":"W2","last10":"2-0"},{"abbr":"DEN","name":"Denver Nuggets","w":1,"l":0,"hw":0,"hl":0,"aw":1,"al":0,"results":["W"],"pct":1,"gb":0.5,"streak":"W1","last10":"1-0"},{"abbr":"DAL","name":"Dallas Mavericks","w":1,"l":1,"hw":0,"hl":0,"aw":1,"al":1,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"HOU","name":"Houston Rockets","w":1,"l":1,"hw":1,"hl":0,"aw":0,"al":1,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"LAL","name":"Los Angeles Lakers","w":1,"l":1,"hw":1,"hl":1,"aw":0,"al":0,"results":["L","W"],"pct":0.5,"gb":1,"streak":"W1","last10":"1-1"},{"abbr":"POR","name":"Portland Trail Blazers","w":1,"l":1,"hw":1,"hl":0,"aw":0,"al":1,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"UTA","name":"Utah Jazz","w":1,"l":1,"hw":0,"hl":1,"aw":1,"al":0,"results":["W","L"],"pct":0.5,"gb":1,"streak":"L1","last10":"1-1"},{"abbr":"PHX","name":"Phoenix Suns","w":0,"l":1,"hw":0,"hl":0,"aw":0,"al":1,"results":["L"],"pct":0,"gb":1.5,"streak":"L1","last10":"0-1"},{"abbr":"LAC","name":"Los Angeles Clippers","w":0,"l":2,"hw":0,"hl":1,"aw":0,"al":1,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"},{"abbr":"MEM","name":"Memphis Grizzlies","w":0,"l":2,"hw":0,"hl":1,"aw":0,"al":1,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"},{"abbr":"OKC","name":"Oklahoma City Thunder","w":0,"l":2,"hw":0,"hl":1,"aw":0,"al":1,"results":["L","L"],"pct":0,"gb":2,"streak":"L2","last10":"0-2"}]},
  nextGame: {"date":"2026-10-24","team":"CHA","opponent":"MIA","opponentName":"Miami Heat","home":true,"tentative":false,"seriesThisSeason":null,"lastMeeting":null},

  // Records since the archive began (Home's Record watch), exactly what
  // src/pipeline.js writes through 2026-10-23 (src/gen/records.js).
  records: {"since":"2026-27","season":"2026-27","records":[{"stat":"pts","label":"Points","scope":"game","value":40,"id":10622,"name":"Ryan Friend","current":true,"season":"2026-27","date":"2026-10-23","opponent":"ATL"},{"stat":"pts","label":"Points","scope":"season","value":40,"id":10622,"name":"Ryan Friend","current":true,"season":"2026-27","inProgress":true},{"stat":"pts","label":"Points","scope":"career","value":40,"id":10622,"name":"Ryan Friend","current":true,"season":null,"inProgress":true},{"stat":"reb","label":"Rebounds","scope":"game","value":13,"id":7884,"name":"Naz Reid","current":true,"season":"2026-27","date":"2026-10-23","opponent":"ATL"},{"stat":"reb","label":"Rebounds","scope":"season","value":24,"id":7884,"name":"Naz Reid","current":true,"season":"2026-27","inProgress":true},{"stat":"reb","label":"Rebounds","scope":"career","value":24,"id":7884,"name":"Naz Reid","current":true,"season":null,"inProgress":true},{"stat":"ast","label":"Assists","scope":"game","value":8,"id":10622,"name":"Ryan Friend","current":true,"season":"2026-27","date":"2026-10-23","opponent":"ATL"},{"stat":"ast","label":"Assists","scope":"season","value":9,"id":10497,"name":"Kon Knueppel","current":true,"season":"2026-27","inProgress":true},{"stat":"ast","label":"Assists","scope":"career","value":9,"id":10497,"name":"Kon Knueppel","current":true,"season":null,"inProgress":true},{"stat":"stl","label":"Steals","scope":"game","value":3,"id":10497,"name":"Kon Knueppel","current":true,"season":"2026-27","date":"2026-10-23","opponent":"ATL"},{"stat":"stl","label":"Steals","scope":"season","value":5,"id":10497,"name":"Kon Knueppel","current":true,"season":"2026-27","inProgress":true},{"stat":"stl","label":"Steals","scope":"career","value":5,"id":10497,"name":"Kon Knueppel","current":true,"season":null,"inProgress":true},{"stat":"blk","label":"Blocks","scope":"game","value":3,"id":7884,"name":"Naz Reid","current":true,"season":"2026-27","date":"2026-10-21","opponent":"BKN"},{"stat":"blk","label":"Blocks","scope":"season","value":5,"id":7884,"name":"Naz Reid","current":true,"season":"2026-27","inProgress":true},{"stat":"blk","label":"Blocks","scope":"career","value":5,"id":7884,"name":"Naz Reid","current":true,"season":null,"inProgress":true},{"stat":"tpm","label":"3-pointers made","scope":"game","value":3,"id":7826,"name":"Coby White","current":true,"season":"2026-27","date":"2026-10-21","opponent":"BKN"},{"stat":"tpm","label":"3-pointers made","scope":"season","value":4,"id":7826,"name":"Coby White","current":true,"season":"2026-27","inProgress":true},{"stat":"tpm","label":"3-pointers made","scope":"career","value":4,"id":7826,"name":"Coby White","current":true,"season":null,"inProgress":true}],"teamRecords":[{"key":"points","label":"Most points in a game","value":118,"season":"2026-27","date":"2026-10-23","opponent":"ATL","detail":"118-113","isNew":false},{"key":"margin","label":"Biggest win","value":5,"season":"2026-27","date":"2026-10-23","opponent":"ATL","detail":"118-113","isNew":false},{"key":"wins","label":"Most wins in a season","value":1,"season":"2026-27","detail":"1-1","inProgress":true},{"key":"seasonPoints","label":"Most points in a season","value":226,"season":"2026-27","inProgress":true},{"key":"streak","label":"Longest winning streak","value":1,"season":"2026-27","detail":"2026-10-23 to 2026-10-23","inProgress":true}],"chases":[{"id":10497,"name":"Kon Knueppel","current":5,"stat":"stl","label":"Steals","scope":"season","kind":"mark","target":100,"need":95,"pace":205},{"id":7884,"name":"Naz Reid","current":5,"stat":"blk","label":"Blocks","scope":"season","kind":"mark","target":100,"need":95,"pace":205},{"id":7884,"name":"Naz Reid","current":24,"stat":"reb","label":"Rebounds","scope":"season","kind":"mark","target":500,"need":476,"pace":984},{"id":10622,"name":"Ryan Friend","current":40,"stat":"pts","label":"Points","scope":"season","kind":"mark","target":1000,"need":960,"pace":1640},{"id":10103,"name":"Moussa Diabaté","current":20,"stat":"reb","label":"Rebounds","scope":"season","kind":"mark","target":500,"need":480,"pace":820},{"id":7720,"name":"Grayson Allen","current":4,"stat":"tpm","label":"3-pointers made","scope":"season","kind":"mark","target":100,"need":96,"pace":164},{"id":7826,"name":"Coby White","current":4,"stat":"tpm","label":"3-pointers made","scope":"season","kind":"mark","target":100,"need":96,"pace":164},{"id":7884,"name":"Naz Reid","current":4,"stat":"tpm","label":"3-pointers made","scope":"season","kind":"mark","target":100,"need":96,"pace":164},{"id":7826,"name":"Coby White","current":39,"stat":"pts","label":"Points","scope":"season","kind":"mark","target":1000,"need":961,"pace":1599},{"id":10275,"name":"Brandon Miller","current":35,"stat":"pts","label":"Points","scope":"season","kind":"mark","target":1000,"need":965,"pace":1435}],"broken":[],"current":{"streak":1},"totals":{"w":1,"l":1}},

  // The Friend/Flemings rival-rookie storyline (HANDOFF.md section 1), exactly
  // what src/pipeline.js rivalRookieStoryline() writes from the real archive:
  // Friend's debut line, Flemings' first two games (incl. the ORL blowout), the
  // one real meeting so far, and the next real meeting from the schedule seed.
  storylines: [
    {
      id: 'rival-rookies', status: 'open', heat: null,
      title: 'Pick 8 vs. pick 18: Kingston Flemings and Ryan Friend',
      summary: 'The same draft, 10 picks apart. Ryan Friend is averaging 40 points, 7 rebounds and 8 assists over 1 game; Kingston Flemings is averaging 13 points, 6 rebounds and 1 assist over 2 games.',
      next: 'CHA at ATL, 2026-11-20.',
      teams: ['CHA', 'ATL'], players: ['Ryan Friend', 'Kingston Flemings'], openedIn: '2026-10-21',
      history: [
        { label: '2026-10-23', beat: 'CHA won 118-113. Ryan Friend 40 pts, 7 reb, 8 ast; Kingston Flemings 7 pts, 8 reb, 1 ast.',
          games: [{ date: '2026-10-23', away: 'ATL', awayPts: 113, home: 'CHA', homePts: 118 }] },
      ],
    },
  ],

  // The paper's lore, exactly the seed src/lore.js starts every league with
  // (seeds/hornets.lore.json): shown read-only here, editable in the app.
  lore: {"dynasty":"CHA, Ryan Friend","note":"The paper's starting lore: only what the owner approved (docs/BACKSTORIES.md, docs/MEDIA-RESEARCH.md sections 6-7). The Lore tab owns it after the first save (data/lore.json).","canon":[{"kind":"Person","season":null,"source":"manual","text":"Ryan Friend wears #18, the draft slot that doubted him. The export shows 21; 18 is his real number."},{"kind":"Fact","season":null,"source":"manual","text":"Charlotte drafted Ryan Friend in the first round of the 2026 draft, 18th overall. Kingston Flemings went 8th to Atlanta in the same draft."},{"kind":"Person","season":null,"source":"manual","text":"Ryan Friend grew up an hour outside Charlotte and left college after one year."},{"kind":"Person","season":null,"source":"manual","text":"Charles Lee is the Hornets' head coach (the owner's in-game Coach Profile confirms it; Sigil's staff export mislabels him as general manager)."},{"kind":"Relationship","season":null,"source":"manual","text":"The Atlanta Hawks are Charlotte's rival, and Kingston Flemings is Ryan Friend's rival rookie: the paper follows the two side by side."},{"kind":"Fact","season":null,"source":"manual","text":"Charles Lee never appears in The Ten-Day's program segment."}],"background":"Grew up an hour outside Charlotte, close enough that half his high school gym showed up when the Hornets picked him. The hometown kid story wrote itself, which he's a little tired of already. Left after one year of college ball: a 30-point outburst in March that every scout clipped, next to a tendency to try the home-run pass when the simple one was sitting right there. Boards had him in the lottery on talent and outside the top 20 on \"trusts his own hands too much.\" Charlotte took him at 18 anyway, betting the turnovers coach out of him before his shot-making coaches out of him.\n\nHe plays fast and a little reckless: scouts clocked him as a blend of Russell Westbrook's live-dribble attack and Trae Young's pull-up range, which is a compliment and a warning in the same sentence. He wants the ball in crunch time already, as a rookie, and he's not shy about saying so. The slide to 18 bothers him more than he lets on; beating the teams that passed on him is the thing that gets him talking. He wears the number on his back, #18, the exact slot that doubted him, so he doesn't forget it even when the game is going well.","narrative":"","cast":[{"id":"beat","name":"Priya Sandoval","role":"lead beat writer","outlet":"The Box Score","voice":"Covers the Hornets nightly and writes the front page."},{"id":"notebook","name":"Theo Whitfield","role":"notebook beat writer","outlet":"The Box Score","voice":"The Hornets notebook: the details between games."},{"id":"columnist","name":"Dorian Fairbanks","role":"national columnist","outlet":"The Box Score","voice":"Measured, a little old-school; trusts defense and the playoffs, distrusts November. Writes the column and The Fairbanks 30."},{"id":"analytics","name":"Nadia Brightwater","role":"analytics writer","outlet":"The Box Score","voice":"Dry, exact, unbothered. The MVP Ladder and Rookie Ladder; The Rebuttal's fact-checker."},{"id":"insider","name":"Wes Calloway","role":"insider","outlet":"The Box Score","voice":"Breaks every real move first (\"Sources: ...\"), only once the data shows it; the deadline big board."},{"id":"moderator","name":"Dana Whitlock","role":"moderator","outlet":"The Rebuttal","voice":"The traffic cop; sets the yes-or-no question."},{"id":"contrarian","name":"Rodney Albrecht","role":"panelist","outlet":"The Rebuttal","voice":"Loud contrarian: \"I don't trust any team that can't rebound.\""},{"id":"believer","name":"Simone Batiste","role":"panelist","outlet":"The Rebuttal","voice":"The believer, all-in on young teams and stars."},{"id":"studio-host","name":"Gil Ferraro","role":"host","outlet":"The Night Shift","voice":"Keeps the late-night studio show moving."},{"id":"tmab","name":"Terrance \"T-Mab\" Mabry","role":"analyst, former big man","outlet":"The Night Shift","voice":"From the physical era; nothing modern impresses him. Once played with Benny and Lukas."},{"id":"benny","name":"Benny Okonkwo","role":"analyst, former 3-and-D wing","outlet":"The Night Shift","voice":"Plays it straight; the straight man to Mabry."},{"id":"lukas","name":"Lukas Sorensen","role":"analyst, former stretch big","outlet":"The Night Shift","voice":"From Europe; dry humor, loves passing."},{"id":"hype","name":"Jace Rudd","role":"host","outlet":"The Ten-Day","voice":"Lasted one ten-day contract and turned it into a show. Loud, joyful, a fan first; nicknames for everyone, affectionate roasts, short turns and interruptions. Can exaggerate a number for a bit; a guest or the crew corrects it with the real one."},{"id":"local-radio","name":"Gus Pemberton","role":"Charlotte radio host","outlet":"Local radio","voice":"The Hornets' hometown radio voice."},{"id":"rival-radio","name":"Dex Honeycutt","role":"Atlanta radio host","outlet":"Atlanta radio","voice":"The Hawks' radio voice across the rivalry."}],"conflicts":[{"id":"ryan-jersey","topic":"Ryan Friend's number: the export shows 21.","resolved":true,"resolution":"He wears #18 (the owner)."},{"id":"lee-role","topic":"Charles Lee's job: Sigil's staff export says general manager.","resolved":true,"resolution":"Head coach, per the owner's in-game Coach Profile."}]}
};
