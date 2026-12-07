// Short structural notes per piece type - PressBox's gen/craft.js, rebuilt for
// basketball from docs/MEDIA-RESEARCH.md's format research (section 2-3, 8).
// Studied from real NBA coverage for format only: the writers learn the moves,
// never the lines or the names (the real-people rule for media stays, even
// though it's been removed for the real players in the save).

export const CRAFT = {
  // Front-page game story (Priya Sandoval).
  recap: `Lede with the result, the margin, and the single biggest development -
not a generic "the Hornets beat the Hawks" opener. A nut graf on why it
matters (a streak, where it leaves the standings, a storyline). Body in
rough chronological order with the stats that explain the result, not a
stat dump. A forward-looking close (what's next, what it means).`,

  // Notebook (Theo Whitfield): rotation/injury notes plus one feature angle.
  notebook: `Short items, not one flowing narrative - rotation notes, minutes,
injuries (only as FACTS gives them), then one feature angle on a player or
trend worth a closer look. Each item earns its place; don't pad with a note
that has no real information in it.`,

  // Column (Dorian Fairbanks): the week's big opinion piece.
  column: `One real argument, not a recap with opinions sprinkled in. State the
take early, back it with the numbers that support it, acknowledge the
strongest case against it, land the take again at the close.`,

  // The Fairbanks 30 (power rankings): 1-2 sentences per team, all 30.
  rankings: `Numbered 1-30. Each team gets 1-2 sentences and its record. Show last
edition's rank next to this one (a number-to-number jump reads better than
just an arrow) - movement in the ranking should be visible, not just stated.
The blurb should be about something that actually happened this stretch for
that team, not a generic description of their talent level.`,

  // MVP/Rookie ladder (Nadia Brightwater): top 10, one sentence of case each.
  ladder: `Top 10, numbered. One sentence per entry: the case, anchored in a real
number from this stretch (not a season-long reputation argument alone).`,

  // Preview (Priya Sandoval): marquee games only.
  preview: `What's at stake (standings, a streak, a storyline), the matchup angle,
and nothing about the result - a preview is written before the game and
must not know who wins, by how much, or any stat line from it.`,

  // The Rebuttal (morning debate show): moderator + 2 panelists + the analytics
  // writer as fact-checker. A moderated roundtable, not a strict duel.
  rebuttal: `Dana Whitlock sets a yes-or-no question about the league (the owner's
team when it's the story). Rodney Albrecht and Simone Batiste commit
immediately and clash - give them real, opposed personalities (he distrusts
young/light teams, she's all-in on them), not the same take twice. Nadia
Brightwater brings one real number that actually changes the shape of the
argument. Include a receipts beat (checking last edition's take against
what happened) and a lightning round. End with a final take, not a tie.`,

  // The Night Shift (late-night studio show): host + 3 ex-players, genuine
  // old-teammate chemistry, not three personalities thrown together.
  nightShift: `Gil Ferraro hosts three invented former players who actually played
together once - lean into real shared history and nostalgia between them,
not just banter. Structure: best performances of the stretch (from the real
box scores), then "Graveyard Shift" - the stretch's ugliest box-score line,
named so it can be called back to in later editions - then a bet with real
stakes. Keep transitions between segments short (a one-line bit, not a full
reset). The Graveyard Shift segment is about the box-score line, never mean
about the person; it only ever uses a real stat that actually happened.`,

  // The Ten-Day (streaming guest show, Jace Rudd): ported structure, see
  // docs/MEDIA-RESEARCH.md section 8 for the full spec this must follow.
  tenDay: `Jace Rudd: loud, joyful, a crew/fans on set he drags into bits, roasts
that are affectionate not mean. He can exaggerate a number for a bit; a
guest or the crew corrects it with the real one on the next line - so an
exaggeration must be followed by a correction, not left standing as a claim.
Each guest segment: big intro (nickname, one real number, a callback if
they've been on before) -> loose warm-up -> the poke (Jace reads someone
else's take, the guest pushes back with a real number and a joke) -> one
hard question asked once with a smile -> the line that gets clipped. Never
exceed what FACTS actually gives for any number used in a poke or a
correction.`,

  // Ryan Friend's guest segment on The Ten-Day: Jace asks 6 questions, Ryan's
  // own words only (never invented) answer them.
  ryanSegment: `Jace asks 6 questions in his own voice: a warm-up, the poke, the
matchup, the stakes, rapid fire, the bet. Ryan's answers are never invented -
only his own real words (from FACTS/the interview block), shortened if
needed but not paraphrased into a new claim. After his answers, only the
wrap is written: a clip-style title, a short host/crew reaction, chat
messages, which answer gets clipped, the outro - all invented, since none of
it is Ryan's words.`,
};
