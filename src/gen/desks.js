// Each "desk" is one piece of the paper: an assignment (task) plus the exact
// JSON shape it must return (schema), fed to src/gen/claude.js's generate().
// Ported from PressBox's gen/desks.js pattern (CFB); the desks themselves are
// our own, scoped to what docs/STYLE-GUIDE.md section 2 and
// docs/MEDIA-RESEARCH.md actually call for, and shaped to match what
// www/app.js already renders (the edition-001.js object built by hand).
import { CRAFT } from './craft.js';

const str = (description) => ({ type: 'string', ...(description && { description }) });
const int = (description) => ({ type: 'integer', ...(description && { description }) });
const arr = (items, description, bounds = {}) => ({ type: 'array', items, ...(description && { description }), ...(bounds.min != null && { minItems: bounds.min }), ...(bounds.max != null && { maxItems: bounds.max }), ...(bounds.lenient && { lenient: true }) });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (...values) => ({ type: 'string', enum: values });

const lineSchema = () => obj({ speaker: str('who says this line - a cast member\'s name, or a real player/coach'), text: str() });
const qa = () => obj({ label: str('a short tag for this question, e.g. "The matchup"'), q: str('Jace\'s question'), a: str('Ryan\'s real answer, verbatim or shortened - never invented') });

export const DESKS = {
  // Front-page game story. marquee: ~500-700 words, full box-score treatment.
  // routine: ~250-350 words, folded into the edition.
  gameStory: {
    tier: 'main',
    task: (tier) => `Write the front-page game story, as Priya Sandoval (lead beat writer). ${tier === 'marquee' ? CRAFT.recap : `${CRAFT.recap}\n\nThis is a routine-game treatment: keep it tight, 250-350 words - the result and what it means, not a full box-score walk.`}

Use only GAME FACTS below. The box score, final, and quarter line are exactly as given there. Quote Ryan Friend only from his own words in FACTS, if any are given for this game; other real players and coaches may be quoted freely, invented in character.`,
    schema: () => obj({
      kicker: str('a short label above the headline, e.g. a team/stretch tag'),
      headline: str('under 90 characters'),
      dek: str('one-sentence subhead'),
      byline: str('"Priya Sandoval"'),
      body: arr(str(), 'paragraphs'),
    }),
    maxTokens: 3000,
  },

  // Notebook: rotation/injury notes plus one feature angle.
  notebook: {
    tier: 'main',
    task: `Write the Notebook, as Theo Whitfield (second beat writer). ${CRAFT.notebook}\n\nUse only GAME FACTS / STRETCH FACTS below for any number. Injuries and rotation notes only as the archive actually gives them - if none are given, skip that item rather than inventing one. A closing "what's next" line may name the team's next scheduled game from NEXT UP below (date and opponent only - it's a schedule, not a result, so never guess who wins).`,
    schema: () => obj({ byline: str('"Theo Whitfield"'), body: arr(str(), 'short paragraphs/items, 200-300 words total') }),
    maxTokens: 2000,
  },

  // Column: the week's big opinion piece, Dorian Fairbanks.
  // The Press Room (PressBox's presser desk): the questions Ryan Friend faces.
  // The owner plays him and answers in his own words; the choices are only
  // suggestions he can pick or rewrite. kind: postgame | pregame | sitdown.
  presser: {
    tier: 'main',
    task: (kind, n) => `Write ${kind === 'pregame' ? 'the pregame media availability before the Hornets\' next game' : kind === 'sitdown' ? 'a long-form sit-down interview, one reporter and Ryan Friend, about where his rookie season is' : 'the postgame media availability after the Hornets\' latest game'} for Ryan Friend (rookie point guard, Charlotte Hornets, pick 18). The owner plays Ryan and answers in his own words.

First a one-sentence setting (where, when, the mood). Then exactly ${n} questions${kind === 'sitdown' ? ', all from Nadia Brightwater, The Box Score, building on each other' : ' from named reporters: The Box Score\'s own (Priya Sandoval, Theo Whitfield, Dorian Fairbanks) and local and national outlets (invent names and outlets freely)'}. Every question is specific and grounded in FACTS: a play, a number, a matchup, a storyline, something he said before (RYAN FRIEND'S OWN WORDS, if given; follow up on it). At least one question is pointed. For each question write three answer choices in Ryan's voice, in different tones (e.g. confident, deflecting, candid), each one or two sentences. Never write his answer itself: the choices are suggestions he may pick or rewrite.

Use only FACTS for any number, record, rank, streak or result.`,
    schema: (n) => obj({
      setting: str('one sentence'),
      questions: arr(obj({
        reporter: str('full name'), outlet: str('outlet name'), question: str('the question, as asked'),
        options: arr(obj({ tone: str('one word, e.g. confident'), text: str("an answer in Ryan's voice, 1-2 sentences") }), 'exactly three', { min: 3, max: 3 }),
      }), `exactly ${n}`, { min: n, max: n }),
    }),
    maxTokens: 3500,
  },
  // The media's grade of his answers (PressBox's gradePresser).
  presserGrade: {
    tier: 'main',
    task: (transcript) => `Ryan Friend (played by the owner) just answered these questions. Grade the availability the way the media would: was he composed, was he honest, did he dodge well or badly, did he say anything that will be a headline? Quote his actual words where useful; never put words in his mouth. A skipped question ("(no answer)") counts as a dodge.\n\n${transcript}`,
    schema: () => obj({
      overall: str('a letter grade, A+ to F'), headline: str('the headline that comes out of it, under 90 characters'),
      summary: str('2-3 sentences, the media room\'s read'),
      answers: arr(obj({ question: int('the question number, from 1'), grade: str('letter grade'), note: str('one sentence') }), 'one per question'),
    }),
    maxTokens: 1500,
  },
  // The Locker Room (PressBox's scenes desk): stories inside the Hornets, from
  // Ryan Friend's side. n: how many open stories need their next chapter.
  lockerRoom: {
    tier: 'main',
    task: (n, canStart) => `Write this paper's Locker Room for Ryan Friend (rookie point guard, Charlotte Hornets; the owner plays him and makes his decisions). Private, in-the-building fiction: teammates, the coaching staff (head coach Charles Lee), the training room, the team plane, the city. Present tense, second person ("you"), 120-220 words a scene, concrete and human, never a box score recital.

${n ? `First, the next chapter of each of the ${n} OPEN STORIES below, in the same order: it follows from what Ryan decided last chapter (RYAN DECIDED) and from what really happened since (FACTS). A story marked LAST CHAPTER ends here: write how it resolves, set ending to one sentence, and give no choices. Otherwise ending is empty and there are exactly four choices.` : 'There are no open stories.'}
${canStart ? 'Then start one new story from STARTERS (pick the strongest, give its number): a title, the first chapter, and four choices.' : 'Do not start a new story: set newStory.start to "no" and leave its fields empty.'}

Choices are what Ryan does or says, four genuinely different ways (e.g. talk to him privately, say it in front of the team, go to the coach, let it go); label is 2-5 words, text is one sentence. public is "yes" only when reporters would plainly see it. Never decide for him. Use only FACTS for any number, record or result; invented dialogue for teammates and coaches is fine, in character (HORNETS VOICES); Ryan himself is quoted only from RYAN FRIEND'S OWN WORDS.`,
    schema: (n) => {
      const choice = obj({ label: str('2-5 words'), text: str('one sentence: what Ryan does or says'), public: oneOf('no', 'yes') });
      return obj({
        chapters: arr(obj({ heading: str('a short chapter heading'), scene: str('the scene, 120-220 words, paragraphs separated by a blank line'), ending: str('one sentence if this is the last chapter, else empty'), choices: arr(choice, 'four, or none on a last chapter', { max: 4, lenient: true }) }), `exactly ${n}`, { min: n, max: n }),
        newStory: obj({ start: oneOf('yes', 'no'), starter: int('the number of the STARTER used, from 1'), title: str('the story title, under 60 characters'), heading: str('chapter heading'), scene: str('the first scene, 120-220 words'), choices: arr(choice, 'exactly four', { min: 4, max: 4 }) }),
      });
    },
    maxTokens: 5000,
  },
  // Ryan asks a question inside a scene; someone in the room answers.
  lockerAsk: {
    tier: 'main',
    task: (story, q) => `In the Locker Room story "${story.title}", Ryan Friend (the owner) asks: "${q}". The person it's put to answers in character, 1-3 sentences, from what the scene and FACTS support; he can dodge. Never decide for Ryan.\n\nTHE SCENE SO FAR\n${story.chapters?.at(-1)?.scene ?? story.why ?? "(the story has just opened)"}`,
    schema: () => obj({ who: str("who answers, name and role"), a: str('the answer, 1-3 sentences') }),
    maxTokens: 600,
  },
  // The players-only meeting (PressBox's team meeting): three teammates speak up.
  meeting: {
    tier: 'main',
    task: `Ryan Friend (rookie point guard, the owner) has called a players-only meeting after the Hornets' latest stretch. Write the setting (one sentence), the room's mood (one or two words), Ryan's opening line is HIS to say so leave it out, and three teammates who speak up: each with his role (starter, sixth man, veteran, rookie...), the topic, what he says to Ryan and the room (1-3 sentences, in his voice from HORNETS VOICES, about something real in FACTS), and three ways Ryan could answer him, in different tones. Use only FACTS for any number or result.`,
    schema: () => obj({
      setting: str('one sentence'), mood: str('one or two words'),
      points: arr(obj({ player: str('a real Hornets teammate from FACTS'), role: str('his role'), topic: str('two to four words'), said: str('what he says, 1-3 sentences'),
        options: arr(obj({ tone: str('one word'), text: str("Ryan's answer, one or two sentences") }), 'exactly three', { min: 3, max: 3 }) }), 'exactly three', { min: 3, max: 3 }),
    }),
    maxTokens: 2500,
  },
  meetingReact: {
    tier: 'main',
    task: (transcript) => `The players-only meeting below just ended. For each teammate, how he took Ryan's answer: one sentence, and a confidence change from -10 to +10 (honest, specific answers help; dodging or talking down hurts; letting it pass is usually small). Then the room's temperature shift, -6 to +6, and one sentence on how the room broke up.\n\n${transcript}`,
    schema: () => obj({ reactions: arr(obj({ player: str('his name'), reaction: str('one sentence'), confidence: int('-10 to 10') }), 'one per teammate'), shift: int('-6 to 6'), note: str('one sentence') }),
    maxTokens: 1200,
  },

  // The League section's featured pages (PressBox's featured desk): three teams a paper.
  featured: {
    tier: 'main',
    task: `Write the LEAGUE SECTION's featured pages, one per team in THIS PAPER'S FEATURED TEAMS, in that order, from SPOTLIGHT TEAMS and the rest of FACTS. For each:
- team (the abbreviation as given), headline (the team's stretch in one idea), dek.
- story: 3-5 paragraphs, 250-400 words: the stretch the way a national writer files it (the games that mattered, by date and opponent; who carried it, with his numbers from SPOTLIGHT TEAMS; what it means for the standings and the Fairbanks 30), then the season so far in a sentence or two.
- next: its next game: opponent (as in FACTS) and 2-3 sentences on the matchup and why it matters; nothing about it the facts don't hold.
- keyNumber: one number from FACTS that explains its stretch, with a short label.
Every fact from FACTS; a stat you can't find there doesn't go in. Rank and record exactly as FACTS gives them. No quotes from anyone: players and coaches are real people.`,
    schema: () => obj({
      teams: arr(obj({
        team: str(), headline: str(), dek: str(),
        story: arr(str(), '3-5 paragraphs', { min: 2, max: 6, lenient: true }),
        next: obj({ opponent: str(), blurb: str() }),
        keyNumber: obj({ value: str(), label: str('what it counts, a few words; never empty') }),
      }), 'one per featured team, in order', { min: 1, max: 3 }),
    }),
    maxTokens: 6000,
  },

  // The season in review (PressBox's review desk): the beat writer's long read.
  seasonReview: {
    tier: 'main',
    task: (complete) => `Write Priya Sandoval's SEASON IN REVIEW for the Charlotte Hornets from THE SEASON below${complete ? '' : ": the season isn't over, so it's the season so far, and says so"}.
- headline and dek: the verdict on the year.
- paragraphs: 6-9 paragraphs, the long read: the verdict, how it went (the stretches, the streaks, the defining games by date and opponent), who carried it, Ryan Friend's year in his numbers (quote him only from RYAN FRIEND'S OWN WORDS, word for word, or not at all), what it means.
- grades: five units, each a letter grade (A+ to F) and one sentence why from the numbers: Offense, Defense, The bench, The rotation and coaching, Ryan Friend.
- turningPoint: one game (its date and opponent, as in RESULTS) and why the season turned there.
- mvp: the Hornets' most valuable player by the numbers, and why.
- lookAhead: two or three sentences on what next season needs (never predict results).
- storylineEndings: one per storyline in THE STORYLINES, how it ended (or where it stands), from the numbers.
- carryForward: 2-4 storylines that aren't finished and should open next season: title (the question, under 70 characters), why (1-2 sentences from THE SEASON), watch (what will answer it).
Every number, date, opponent and name exactly as THE SEASON gives it; leave a detail out rather than guess.`,
    schema: () => obj({
      headline: str(), dek: str(), byline: str('"Priya Sandoval"'),
      paragraphs: arr(str(), '6-9 paragraphs', { min: 3, max: 10, lenient: true }),
      grades: arr(obj({ unit: str(), grade: str('A+ to F'), why: str('one sentence') }), 'five units', { min: 1, max: 6, lenient: true }),
      turningPoint: obj({ date: str('YYYY-MM-DD'), opponent: str(), why: str() }),
      mvp: obj({ name: str(), why: str() }),
      lookAhead: str(),
      storylineEndings: arr(obj({ title: str(), ending: str() }), 'one per storyline', { min: 0, max: 8, lenient: true }),
      carryForward: arr(obj({ title: str(), why: str(), watch: str() }), '2-4 storylines', { min: 1, max: 4, lenient: true }),
    }),
    maxTokens: 6000,
  },
  // The paper's own awards night (PressBox's awardsNight): the twelve-voter panel.
  awardsNight: {
    tier: 'main',
    task: `Run THE BOX SCORE'S AWARDS below: the panel votes and the paper hands out its own awards for the season. These are the paper's awards, not the game's; never mention the game's awards or their winners.
- intro: two or three sentences opening the night (the season in a line, what the panel weighed).
- awards: one per award, in that order, each with: award (its id, in brackets), picks (all 12 voters, one each: voter id and choice, the finalist number he or she puts first; each votes by his or her own lens in THE PANEL; the votes don't have to be unanimous and a close race should look close), presentation (two sentences on why the winner won, the numbers from the finalist line; the winner is whoever gets the most first-place picks: say the name), voice (one voter's line on the race: speaker id and text, an argument, not a summary).
Facts only from the finalist lines: names, teams, positions and every number exactly. Players and coaches are never quoted.`,
    schema: () => obj({
      intro: str('two or three sentences'),
      awards: arr(obj({
        award: str('the award id'),
        picks: arr(obj({ voter: oneOf('beat', 'notebook', 'column', 'nadia', 'dana', 'rodney', 'simone', 'gil', 'tmab', 'benny', 'lukas', 'jace'), choice: int('finalist number') }), 'all 12 voters', { lenient: true, max: 12 }),
        presentation: str('two sentences'),
        voice: obj({ speaker: oneOf('beat', 'notebook', 'column', 'nadia', 'dana', 'rodney', 'simone', 'gil', 'tmab', 'benny', 'lukas', 'jace'), text: str('one line') }),
      }), 'one per award', { min: 1, max: 6 }),
    }),
    maxTokens: 9000,
  },
  // The team's awards banquet (PressBox's banquet): the owner picked the winners.
  banquet: {
    tier: 'fast',
    task: `Write Priya Sandoval's story on the Hornets' end-of-season team awards, from THE TEAM AWARDS below: the winners were picked by the room. For each award: the winner and why, from his numbers in THE SEASON. Where a line of Ryan Friend's is given, quote it word for word as his and nothing else from him; nobody else is quoted. headline, dek, then 4-7 short paragraphs.`,
    schema: () => obj({ headline: str(), dek: str(), paragraphs: arr(str(), '4-7 paragraphs', { min: 2, max: 8, lenient: true }) }),
    maxTokens: 3000,
  },
  // Headed into next season (PressBox's nextSeason): the storylines to open.
  nextSeason: {
    tier: 'main',
    task: `The season is over. As the paper's storyline editor, propose the MAJOR STORYLINES HEADED INTO NEXT SEASON from THE SEASON and THE LEAGUE below: 6-10 in all, about half the Hornets' and half the league's.
- The Hornets' (scope "team"): start from the season in review's carry-over picks when they still hold, then the roster (who carried it, who's young, Ryan Friend's second year), the conference, the expectations.
- The league's (scope "league"): the champion's title defense, the contenders, the teams due a step back or a jump, a star's season. Each is about one team (teams[0] is that team).
Each: title (the question, under 70 characters), why (1-2 sentences, every fact from THE SEASON or THE LEAGUE), watch (what will answer it during the season), teams (abbreviations as in the facts; the team it's about first), players (spelled as in the facts).
Never predict results; no contracts, trades or money the facts don't show.`,
    schema: () => obj({
      storylines: arr(obj({ scope: oneOf('team', 'league'), title: str(), why: str(), watch: str(), teams: arr(str()), players: arr(str()) }), '6-10 storylines', { min: 1, max: 10 }),
    }),
    maxTokens: 4000,
  },

  // Lore picks (PressBox's loreCandidates): what a paper created worth keeping.
  lorePicks: {
    tier: 'fast',
    task: `THIS PAPER below is everything the paper, the shows, the press room and the locker room produced this edition. Pick the things worth making CANON for this league: what the save can't know and the writers should remember from now on. Good picks: a nickname that stuck, a feud or grudge (a player answering a columnist, a host's shot at a team), a promise or guarantee someone made (Ryan Friend's own words included), a running bit or catchphrase, a tradition, a player's story beat, a memorable quote, a relationship (who respects or can't stand whom). NOT picks: stats, scores, records and rankings (the save already has them), or anything already in CANON.
- 4-8 candidates, the best first. Each: kind (Fact, Event, Person, Relationship or Storyline), text (one plain sentence, past tense, stating it as established and saying when: "In edition 3 of 2026-27, ..."; a quote is attributed and word for word from THIS PAPER), from (where it came from, e.g. "The Rebuttal", "The Ten-Day", "The press room"), and why (a few words on why it matters later).
Only what THIS PAPER says; invent nothing.`,
    schema: () => obj({
      candidates: arr(obj({ kind: oneOf('Fact', 'Event', 'Person', 'Relationship', 'Storyline'), text: str('one plain sentence'), from: str('the piece it came from'), why: str('a few words') }), '4-8 picks', { min: 1, max: 8, lenient: true }),
    }),
    maxTokens: 1500,
  },
  // The owner's account, brought up to date (PressBox's loreNarrative).
  loreNarrative: {
    tier: 'main',
    task: `Redraft THE OWNER'S ACCOUNT: the backstory the writers read for tone. Keep his voice (the same register, sentence rhythm and feel as his current account, if he has one), but bring it up to today from THE CAREER below and the ESTABLISHED CANON.
- The whole arc, in order: who Ryan Friend was before the league (only what the background and canon say), the draft (pick 18, Charlotte), and every stretch of his career so far: the defining games, teammates and rivals named in canon or THE CAREER.
- End in the present: where he and the Hornets are now. Never predict results or invent his plans or reasons.
- Every fact (score, record, name, season, number) from THE CAREER or canon exactly; when the two disagree, canon wins. Leave out a detail rather than guess. No quotes from Ryan except his own words in canon.
- 5-10 paragraphs of plain prose (blank line between), no headings or lists.`,
    schema: () => obj({ narrative: str('the redrafted account, paragraphs separated by a blank line') }),
    maxTokens: 3500,
  },

  // The mailbag (PressBox's mailbag desk): fan letters to Ryan Friend.
  mailbag: {
    tier: 'main',
    task: `Open Ryan Friend's mailbag in The Box Score: four letters from Hornets fans (and maybe one rival fan), each with a first name and a town, each about something real in FACTS (a game, a play, a number, a storyline, the rookie race), some warm, one skeptical, one funny. For each letter, three short answer choices in Ryan's voice in different tones; never his answer itself. Use only FACTS for any number or result.`,
    schema: () => obj({
      intro: str("one sentence introducing this week's mailbag"),
      letters: arr(obj({
        from: str('first name and last initial'), where: str('town, state'), letter: str('the letter, 2-4 sentences'),
        options: arr(obj({ tone: str('one word'), text: str("an answer in Ryan's voice, 1-2 sentences") }), 'exactly three', { min: 3, max: 3 }),
      }), 'exactly four', { min: 4, max: 4 }),
    }),
    maxTokens: 3000,
  },

  // The Preview (PressBox's preview desk): the next game, by the beat writer.
  preview: {
    tier: 'main',
    task: `Write The Preview of the Hornets' next game, as Priya Sandoval (lead beat writer): what this game is about, where it will be decided, and what each side has to do. 300-450 words of story, then two or three matchups (a player against a player, or a unit against a unit), three keys to the game for each side, and one X-factor.\n\nUse only PREVIEW FACTS / STRETCH FACTS / LEAGUE FACTS below for any number, record, rank, streak, injury or result. Never predict a final score. Quote Ryan Friend only from his own words in FACTS, if any; other real players and coaches may be quoted freely, invented in character, but never about an injury FACTS doesn't list.`,
    schema: () => obj({
      headline: str('under 90 characters'), dek: str('one-sentence subhead'), byline: str('"Priya Sandoval"'),
      paragraphs: arr(str(), 'the story, 300-450 words in total'),
      matchups: arr(obj({ title: str('e.g. "Ryan Friend vs. Tyrese Maxey"'), body: str('2-3 sentences') }), 'two or three', { min: 2, max: 3 }),
      keys: obj({ us: arr(str(), "three keys for the Hornets", { min: 3, max: 3 }), them: arr(str(), "three keys for the opponent", { min: 3, max: 3 }) }),
      xFactor: str('one sentence: the player or thing that swings it'),
    }),
    maxTokens: 2500,
  },

  column: {
    tier: 'main',
    task: `Write the Column, as Dorian Fairbanks (national columnist). ${CRAFT.column}\n\nUse only STRETCH FACTS / LEAGUE FACTS below for any number, record or result. May look ahead to the team's next scheduled game from NEXT UP (date and opponent only, never a predicted score).`,
    schema: () => obj({ headline: str('under 90 characters'), byline: str('"Dorian Fairbanks"'), body: arr(str(), 'paragraphs, 400-600 words total') }),
    maxTokens: 2500,
  },

  // The Fairbanks 30: power rankings, all 30 teams.
  fairbanks30: {
    tier: 'main',
    task: `Write The Fairbanks 30, as Dorian Fairbanks. ${CRAFT.rankings}\n\nEvery team's record and last-edition rank must come from STANDINGS / LAST EDITION'S RANKS below. Every specific score or stat line mentioned in a blurb must come from LEAGUE FACTS. Rank all 30 teams, 1 to 30, no ties, no duplicates.`,
    schema: () => obj({
      byline: str('"Dorian Fairbanks"'),
      note: str('one sentence framing this edition\'s board'),
      teams: arr(obj({
        rank: int('1-30'), team: str('full team name'), abbr: str('3-letter abbreviation as in FACTS'),
        record: str('W-L'), lastRank: int('rank last edition, or the same number if this is the first edition'),
        blurb: str('1-2 sentences, about something that actually happened this stretch for this team'),
      }), 'exactly 30, ranks 1-30 with no repeats', { min: 30, max: 30 }),
    }),
    maxTokens: 6000,
  },

  // MVP/Rookie Ladder, Nadia Brightwater. kind: 'mvp' | 'rookie'. Starts every
  // edition from the 3rd on (docs/STYLE-GUIDE.md section 2); pipeline.js gates it.
  ladder: {
    tier: 'main',
    task: (kind) => `Write the ${kind === 'rookie' ? 'Rookie Ladder' : 'MVP Ladder'}, as Nadia Brightwater (analytics writer). ${CRAFT.ladder}\n\n${kind === 'rookie' ? 'Only players on the ROOKIES list below are eligible - do not rank anyone not on that list.' : 'Any player in LEAGUE FACTS / STRETCH FACTS is eligible.'} Every number in every entry\'s case must come from LEAGUE FACTS / STRETCH FACTS below. Rank exactly 10, 1 to 10, no ties, no duplicates.`,
    schema: () => obj({
      byline: str('"Nadia Brightwater"'),
      kind: oneOf('MVP', 'Rookie'),
      note: str('one sentence framing this edition\'s board'),
      entries: arr(obj({
        rank: int('1-10'), name: str(), team: str('3-letter abbreviation as in FACTS'),
        blurb: str('one sentence: the case, anchored in a real number from this stretch'),
      }), 'exactly 10, ranks 1-10 with no repeats', { min: 10, max: 10 }),
    }),
    maxTokens: 2000,
  },

  // The Rebuttal: morning debate show.
  rebuttal: {
    tier: 'main',
    task: `Write this edition's episode of The Rebuttal (the morning debate show). Cast: Dana Whitlock (moderator), Rodney Albrecht, Simone Batiste, Nadia Brightwater (analytics/fact-checker). ${CRAFT.rebuttal}\n\nEvery number spoken by any cast member must come from STRETCH FACTS / LEAGUE FACTS.`,
    schema: () => obj({
      title: str('"The Rebuttal"'), cast: str('the four names, comma-separated'),
      subtitle: str('this edition\'s yes-or-no question'),
      lines: arr(lineSchema(), '40-70 lines of dialogue', { min: 20 }),
      takes: arr(obj({ by: str('the cast member who said it, full name'), claim: str('the take, as said on air, one sentence'), kind: oneOf('game_winner', 'team_wins', 'player_avg'),
        team: str('3-letter abbreviation (game_winner, team_wins), else empty'), opponent: str('3-letter abbreviation (game_winner), else empty'), player: str('full name (player_avg), else empty'),
        stat: oneOf('pts', 'reb', 'ast'), value: int('wins (team_wins) or the per-game number (player_avg); 0 for game_winner'), games: int('how many upcoming games it covers (team_wins, player_avg), 1-10; 0 for game_winner') }),
        "2-4 checkable takes the cast actually made on air in this episode about the next stretch: who wins a game on the NEXT STRETCH slate, how many of its next games a team wins, or a player's per-game average over his next games. The receipts settle them by the numbers.", { min: 2, max: 4 }),
    }),
    maxTokens: 6000,
  },

  // The Night Shift: late-night studio show.
  nightShift: {
    tier: 'main',
    task: `Write this edition's episode of The Night Shift (the late-night studio show). Cast: Gil Ferraro (host), Terrance "T-Mab" Mabry, Benny Okonkwo, Lukas Sorensen (invented former players). ${CRAFT.nightShift}\n\nEvery number spoken, including in the Graveyard Shift segment, must come from STRETCH FACTS / LEAGUE FACTS.`,
    schema: () => obj({
      title: str('"The Night Shift"'), cast: str('the four names, comma-separated'),
      subtitle: str('one line framing this edition\'s best-nights/Graveyard Shift/bet'),
      lines: arr(lineSchema(), '40-70 lines of dialogue', { min: 20 }),
      takes: arr(obj({ by: str('the cast member who said it, full name'), claim: str('the take, as said on air, one sentence'), kind: oneOf('game_winner', 'team_wins', 'player_avg'),
        team: str('3-letter abbreviation (game_winner, team_wins), else empty'), opponent: str('3-letter abbreviation (game_winner), else empty'), player: str('full name (player_avg), else empty'),
        stat: oneOf('pts', 'reb', 'ast'), value: int('wins (team_wins) or the per-game number (player_avg); 0 for game_winner'), games: int('how many upcoming games it covers (team_wins, player_avg), 1-10; 0 for game_winner') }),
        "2-4 checkable takes the cast actually made on air in this episode about the next stretch: who wins a game on the NEXT STRETCH slate, how many of its next games a team wins, or a player's per-game average over his next games. The receipts settle them by the numbers.", { min: 2, max: 4 }),
    }),
    maxTokens: 6000,
  },

  // The Ten-Day: streaming guest show, the league episode (not Ryan's segment).
  tenDay: {
    tier: 'main',
    task: `Write this edition's episode of The Ten-Day, hosted by Jace Rudd. ${CRAFT.tenDay}\n\nFull structure (docs/MEDIA-RESEARCH.md section 8): a title, an open (4-8 lines), 3 league guest segments (10-14 lines each) plus 1 short program segment (4-6 lines, never Charles Lee), clips (5 moments, 2-5 lines each), locks (5 picks against the next stretch), calls (3-4 fan callers, 3-6 lines each), and a signoff. Every number any guest, caller or Jace himself states must come from LEAGUE FACTS / STRETCH FACTS - including anything Jace exaggerates for a bit, which a guest or the crew must correct with the real number on the next line. The locks must pick against real games on NEXT STRETCH'S LEAGUE SLATE below - every matchup named is one that's actually scheduled, never invented.`,
    schema: () => obj({
      title: str(), host: str('"Jace Rudd"'),
      open: arr(lineSchema(), '4-8 lines'),
      guests: arr(obj({
        name: str(), nickname: str(), team: str(),
        lines: arr(lineSchema(), '10-14 lines'),
        chat: arr(str(), '4-6 live-chat reaction lines'),
      }), 'exactly 3 league guests', { min: 3, max: 3 }),
      programSegment: obj({
        name: str('who/what this segment is about'),
        lines: arr(lineSchema(), '4-6 lines'),
        chat: arr(str(), '2-4 live-chat reaction lines'),
      }),
      clips: arr(obj({ title: str(), desc: str(), views: str('e.g. "2.1M"') }), '5 clips', { min: 5, max: 5 }),
      locks: obj({ note: str('the 5 picks against the next stretch\'s slate, max 1 on the Hornets, one sentence each with a score and the gut reason') }),
      calls: arr(obj({
        caller: str('e.g. "Dave, Charlotte, Hornets fan"'),
        lines: arr(lineSchema(), '3-6 lines'),
        outcome: oneOf('hungup', 'happy', 'polite'),
      }), '3-4 callers', { min: 3, max: 4 }),
      signoff: lineSchema(),
    }),
    maxTokens: 7000,
  },

  // Ryan Friend's guest appearance on The Ten-Day: built separately, offered
  // only at big moments. His answers are never invented.
  tenDayRyan: {
    tier: 'main',
    task: `Write Ryan Friend's guest segment on The Ten-Day, hosted by Jace Rudd. ${CRAFT.ryanSegment}\n\nUse RYAN'S INTERVIEW ANSWERS below for every line attributed to Ryan - shortened if needed, never paraphrased into a new claim, never invented. Everything else (Jace's questions, the wrap, the chat) is invented freely, grounded in GAME FACTS / STRETCH FACTS for any number.`,
    schema: () => obj({
      title: str('clip-style title for this segment'),
      intro: lineSchema(),
      qas: arr(qa(), 'exactly 6 questions', { min: 6, max: 6 }),
      rapidFireNote: str('one sentence on how the rapid-fire round went'),
      reaction: arr(lineSchema(), '2-4 lines of host/crew reaction'),
      chat: arr(str(), '6-10 live-chat messages'),
      clip: str('which answer gets clipped, quoted'),
      outro: lineSchema(),
    }),
    maxTokens: 3000,
  },
};
