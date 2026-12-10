import { useMemo } from 'react';
import { sameTeam, type TeamId } from '../model';
import type { StoredMatch } from '../data/schema.ts';
import type { Teams } from './types.ts';
import './TeamFormChart.css';

const threeLetter = (name: string | undefined) => name?.substring(0, 3).toUpperCase();

// last five finished matches of a team: W/D/L with score and opponent
const TeamFormChart = ({
  teamId,
  matches,
  teams,
}: {
  teamId: TeamId;
  matches: StoredMatch[];
  teams: Teams;
}) => {
  const formMatches = useMemo(() => {
    if (!matches || !teamId) return [];

    const teamMatches = matches
      .filter(match =>
        (sameTeam(match.teamHomeId, teamId) || sameTeam(match.teamAwayId, teamId))
      )
      .sort((a, b) => Date.parse(b.matchDateTime ?? '') - Date.parse(a.matchDateTime ?? ''))
      .slice(0, 5)
      .reverse();

    return teamMatches.map(match => {
      const isHome = sameTeam(match.teamHomeId, teamId);
      const opponentId = isHome ? match.teamAwayId : match.teamHomeId;
      const teamGoals = Number(isHome ? match.fullTimeHome : match.fullTimeAway);
      const opponentGoals = Number(isHome ? match.fullTimeAway : match.fullTimeHome);

      let result: 'W' | 'D' | 'L';
      if (teamGoals > opponentGoals) result = 'W';
      else if (teamGoals < opponentGoals) result = 'L';
      else result = 'D';

      const opponentInfo = teams[opponentId];
      return {
        matchId: match.id,
        date: new Date(match.matchDateTime ?? ''),
        isHome,
        opponent: {
          id: opponentId,
          name: opponentInfo?.name || 'Unknown',
          threeLetter: threeLetter(opponentInfo?.shortName || opponentInfo?.name) || 'UNK'
        },
        score: `${teamGoals}-${opponentGoals}`,
        result,
        competition: match.league?.toUpperCase() ?? ''
      };
    });
  }, [matches, teamId, teams]);

  if (!teamId || !matches || matches.length === 0) {
    return (
      <div className="team-form-chart-empty">
        <p>Keine Spieldaten verfügbar</p>
      </div>
    );
  }

  if (formMatches.length === 0) {
    return (
      <div className="team-form-chart-empty">
        <p>Nicht genug Spiele</p>
      </div>
    );
  }

  const winCount = formMatches.filter(m => m.result === 'W').length;
  const drawCount = formMatches.filter(m => m.result === 'D').length;
  const lossCount = formMatches.filter(m => m.result === 'L').length;

  return (
    <div className="team-form-chart-container">
      <div className="form-summary">
        <span className="form-w">{winCount}S</span>
        <span className="form-d">{drawCount}U</span>
        <span className="form-l">{lossCount}N</span>
      </div>
      <div className="form-matches">
        {formMatches.map((match, i) => (
          <div
            key={i}
            className="form-match"
            title={`${match.isHome ? 'Heim' : 'Auswärts'} vs ${match.opponent.name} | ${match.score} | ${match.date.toLocaleDateString('de-DE')} | ${match.competition}`}
          >
            <span className="form-venue">{match.isHome ? 'H' : 'A'}</span>
            <div className={`form-circle result-${match.result.toLowerCase()}`}>
              {match.result}
            </div>
            <span className="form-score">{match.score}</span>
            <span className="form-opponent">{match.opponent.threeLetter}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TeamFormChart;
