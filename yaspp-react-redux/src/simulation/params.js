export function getLeagueAvg(playedMatches) {
  if (!playedMatches.length) return 1.3;
  const total = playedMatches.reduce(
    (s, m) => s + (m.fullTimeHome || 0) + (m.fullTimeAway || 0), 0
  );
  return total / (2 * playedMatches.length);
}

// Returns { teamParams: { id: { attack, defense } }, leagueAvg }
// attack = goals scored per game / league avg  (>1 = strong attack)
// defense = goals conceded per game / league avg  (>1 = weak defense)
//
//   param = α · recent + (1 − α) · longTerm
//   recent   = last `recentN` games of this season
//   longTerm = season average, shrunk towards the preset (previous season /
//              historical national-team data) with `priorWeight` pseudo games.
//              Without a preset: the plain season average.
// Teams without a game this season start from the preset (else 1.0 / 1.0).
// `longTerm`: { [teamId]: { attack, defense } } resolved from the preset.
export function computeTeamParams(
  allMatches,
  teamIds,
  { alpha = 0.4, recentN = 10, longTerm = {}, priorWeight = 10, fallbackAvg } = {}
) {
  const played = allMatches.filter(m => m.isFinished);
  const avg = played.length ? getLeagueAvg(played) : (fallbackAvg ?? getLeagueAvg(played));
  const a = Math.min(1, Math.max(0, Number(alpha)));

  // teamIds are strings (getSeasonTeamIds), match team ids are numbers
  const isHome = (m, id) => String(m.teamHomeId) === String(id);
  const rates = (list, id) => {
    let scored = 0, conceded = 0;
    for (const m of list) {
      scored   += isHome(m, id) ? (m.fullTimeHome || 0) : (m.fullTimeAway || 0);
      conceded += isHome(m, id) ? (m.fullTimeAway || 0) : (m.fullTimeHome || 0);
    }
    return {
      attack:  avg > 0 ? (scored  / list.length) / avg : 1.0,
      defense: avg > 0 ? (conceded / list.length) / avg : 1.0,
    };
  };

  const params = {};
  for (const id of teamIds) {
    const prior = longTerm[id] || null;
    const tm = played
      .filter(m => isHome(m, id) || String(m.teamAwayId) === String(id))
      .sort((x, y) => new Date(y.matchDateTime) - new Date(x.matchDateTime));

    if (!tm.length) {
      params[id] = prior ? { attack: prior.attack, defense: prior.defense } : { attack: 1.0, defense: 1.0 };
      continue;
    }

    const season = rates(tm, id);
    const recent = rates(tm.slice(0, recentN), id);
    const n = tm.length;
    const long = prior
      ? {
          attack:  (n * season.attack  + priorWeight * prior.attack)  / (n + priorWeight),
          defense: (n * season.defense + priorWeight * prior.defense) / (n + priorWeight),
        }
      : season;

    params[id] = {
      attack:  a * recent.attack  + (1 - a) * long.attack,
      defense: a * recent.defense + (1 - a) * long.defense,
    };
  }

  return { teamParams: params, leagueAvg: avg };
}

// Preset entry for a team: tournaments key teams by FIFA code (teamIdMap or
// shortName alias), leagues by numeric team id; unknown league teams fall
// back to the promoted-team template.
export function presetEntryFor(preset, id, team) {
  if (!preset?.teams) return null;
  const code = preset.teamIdMap?.[String(id)]
    || preset.codeMap?.[team?.shortName || '']
    || team?.shortName
    || String(id);
  return preset.teams[code]
    || preset.teams[String(id)]
    || preset.promotedTeamTemplate
    || null;
}

// Leagues that are knockout/group tournaments rather than home-and-away leagues
export function isTournamentLeague(leagueId) {
  return /^(wm|wc|em|euro|copa|ucl|uel)/i.test(leagueId || '');
}

// Known host nation name fragments per tournament ID
const HOST_TERMS = {
  wm26: ['usa', 'united states', 'vereinigte staaten', 'kanada', 'canada', 'mexiko', 'mexico'],
};

export function detectHostNations(teams, teamIds, leagueId) {
  const terms = HOST_TERMS[(leagueId || '').toLowerCase()] || [];
  if (!terms.length) return [];
  return teamIds.filter(id => {
    const t = teams[id] || {};
    const haystack = `${t.name || ''} ${t.shortName || ''}`.toLowerCase();
    return terms.some(term => haystack.includes(term));
  });
}

// Returns the IDs of all teams that appear in the given season matches
export function getSeasonTeamIds(seasonMatches) {
  const ids = new Set();
  for (const m of seasonMatches) {
    if (m.teamHomeId != null) ids.add(String(m.teamHomeId));
    if (m.teamAwayId != null) ids.add(String(m.teamAwayId));
  }
  return [...ids];
}

export function getRemainingMatches(seasonMatches) {
  return seasonMatches
    .filter(m => !m.isFinished)
    .sort((a, b) => new Date(a.matchDateTime) - new Date(b.matchDateTime));
}

export function getCurrentPoints(seasonMatches, teamIds) {
  const pts = Object.fromEntries(teamIds.map(id => [id, 0]));
  for (const m of seasonMatches) {
    if (!m.isFinished) continue;
    const hg = m.fullTimeHome || 0;
    const ag = m.fullTimeAway || 0;
    if (hg > ag)       pts[m.teamHomeId] = (pts[m.teamHomeId] || 0) + 3;
    else if (hg === ag) { pts[m.teamHomeId] = (pts[m.teamHomeId] || 0) + 1; pts[m.teamAwayId] = (pts[m.teamAwayId] || 0) + 1; }
    else               pts[m.teamAwayId] = (pts[m.teamAwayId] || 0) + 3;
  }
  return pts;
}
