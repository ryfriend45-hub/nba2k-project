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
