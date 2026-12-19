// Key players and their voices (PressBox's keyPlayersHtml / playerVoices).
// The paper follows the Hornets' top five scorers. Each one's voice, how he
// sounds when a writer quotes him, starts from the game's own personality
// fields (2K's Loyalty, Play For Winner, Financial Security, player type and
// play types) and the owner can rewrite it. A voice is color, never a fact.
// Ryan Friend is never given one: he is quoted only from his own words.

const BY_TYPE = {
  Offensive: 'confident about his scoring and says so',
  Outside: "a shooter's short memory; talks about rhythm and good looks",
  Athletic: 'high energy; talks about pace and getting downhill',
  Defensive: 'takes his pride from the stops, not the box score',
  Inside: 'old-school; talks about the paint and the glass',
  Post: 'old-school; talks about the paint and the glass',
};
export function defaultVoice(p) {
  const s = p?.personality ?? {};
  const bits = [BY_TYPE[s.playerType] ?? 'even-keeled; says what the game asked of him'];
  if (s.initiator && /Point/.test(s.playTypes?.[0] ?? '')) bits.push('talks like the one running the offense');
  if (s.playForWinner >= 90) bits.push('brings everything back to winning');
  if (s.loyalty >= 90) bits.push('speaks for the team and the city');
  else if (s.loyalty != null && s.loyalty <= 40) bits.push('keeps his answers about himself');
  if (s.financialSecurity >= 80) bits.push('measured and businesslike');
  const v = bits.join('; ');
  return v.charAt(0).toUpperCase() + v.slice(1) + '.';
}

export function traitsOf(p) {
  const s = p?.personality ?? {};
  return [
    s.playForWinner != null ? `Play for winner ${s.playForWinner}` : null,
    s.loyalty != null ? `Loyalty ${s.loyalty}` : null,
    s.financialSecurity != null ? `Financial security ${s.financialSecurity}` : null,
    ...(s.playTypes ?? []).slice(0, 2),
  ].filter(Boolean);
}

// keyPlayers: the team card's top scorers ({name, gp, ppg, rpg, apg}).
export function keyPlayerVoices(keyPlayers, players = [], custom = {}, { focus = 'Ryan Friend' } = {}) {
  const byName = new Map(players.map((p) => [p.name, p]));
  return (keyPlayers ?? []).map((k) => {
    const p = byName.get(k.name) ?? null;
    const own = k.name === focus;
    const c = custom?.[k.name]?.trim();
    return {
      name: k.name, position: p?.position ?? null, jersey: p?.jersey ?? null,
      line: `${k.ppg} pts, ${k.rpg} reb, ${k.apg} ast`,
      personality: p?.personality?.playerType ?? null, traits: traitsOf(p),
      ownWords: own, custom: !own && !!c,
      voice: own ? null : c || defaultVoice(p),
    };
  });
}

export function voicesFacts(list) {
  const rows = (list ?? []).filter((p) => p.voice);
  if (!rows.length) return '';
  return `HORNETS VOICES (how each sounds when quoted; color only, never a fact)\n${rows.map((p) => `${p.name}: ${p.voice}`).join('\n')}`;
}
