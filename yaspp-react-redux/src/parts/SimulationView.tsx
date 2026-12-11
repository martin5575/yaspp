import { useState, useRef, useEffect, useCallback, lazy, Suspense } from 'react';
import { Icon } from '../components/Icon'
import {
  Button, Collapse, Offcanvas, OffcanvasBody, OffcanvasHeader,
  Progress, Table, Input, Label,
} from 'reactstrap';
import { getAllMatchs, getAllTeams } from '../store/selectors.ts';
import { getSelectedLeague, getSelectedYear, getFixedResults, seasonKey } from '../store/selectors.ts';
import * as actionBuilder from '../store/actions.ts';
import { getZones } from '../services/leagues';
import { outlookColumns } from '../stats/tableInsights';
import {
  simulationStrengths, getPresetEntry, getRemainingMatches, getCurrentStandings, getSeasonTeamIds,
  isTournamentLeague, detectHostNations, deriveGroups, getTournamentConfig, orderGroupsByKickoff,
  DEFAULT_ALPHA, DEFAULT_RECENT_N, DEFAULT_GAMMA, DEFAULT_HOME_ADVANTAGE, DEFAULT_HOST_ADVANTAGE,
  rankKeyMatches, keyMatchSentence,
} from '../model'
import type {
  FixedResult, KnockoutFixture, LeagueSimulation, LeagueTeamResult, Outcome, Preset, TeamId, TeamStrength, TournamentConfig, TournamentTeamResult, Venue,
} from '../model'
import { computeKnockoutRounds } from '../stats/tournamentTable';
import type { StoredMatch } from '../data/schema.ts';
import type { AppStore } from '../store/index.ts';
import './SimulationView.css';

// season course and surprises: their own chunk
const SeasonReview = lazy(() => import('./SeasonReview'));
const TABS = [['sim', 'Simulation'], ['course', 'Verlauf'], ['surprises', 'Überraschungen']] as const;
type Tab = (typeof TABS)[number][0];

// Same defaults as the prediction model (dyn); null = take the model's value
interface GlobalParams {
  homeAdvantage: number | null
  hostAdvantage: number | null
  alpha: number
  recentN: number
  gamma: number
  leagueAvgOverride: number | null
}

const DEFAULT_GLOBAL: GlobalParams = {
  homeAdvantage: null,
  hostAdvantage: null,
  alpha: DEFAULT_ALPHA,
  recentN: DEFAULT_RECENT_N,
  gamma: DEFAULT_GAMMA,
  leagueAvgOverride: null,  // null = use computed; number = use this value
};

// Input ranges; the HTML min/max attributes are not enforced while typing,
// so the setters clamp to these too (huge λ would stall the simulation).
const LIMITS = {
  hostAdvantage:     { min: 1,   max: 2 },
  homeAdvantage:     { min: 1,   max: 2 },
  alpha:             { min: 0,   max: 1 },
  recentN:           { min: 3,   max: 34 },
  gamma:             { min: 0,   max: 0.3 },
  leagueAvgOverride: { min: 0.5, max: 3 },
  attack:            { min: 0,   max: 5 },
  defense:           { min: 0,   max: 5 },
  nPaths:            { min: 100, max: 50000 },
};

// Clamped number of an input value, or null when it is empty / not a number
type Limit = { min: number; max: number }
type LimitKey = keyof typeof LIMITS

function clampInput(raw: string | number | null | undefined, { min, max }: Limit) {
  if (raw === '' || raw == null) return null;
  const n = Number(raw);
  if (Number.isNaN(n)) return null;
  return Math.min(max, Math.max(min, n));
}

const ROUND_LABELS: Record<string, [string, string]> = {
  R64: ['1/32', 'Runde der letzten 64 erreicht'],
  R32: ['1/16', 'Sechzehntelfinale erreicht'],
  R16: ['AF', 'Achtelfinale erreicht'],
  QF: ['VF', 'Viertelfinale erreicht'],
  SF: ['HF', 'Halbfinale erreicht'],
  Final: ['Fin', 'Finale erreicht'],
};


function probBg(p: number, danger = false) {
  if (p < 0.5) return undefined;
  const intensity = Math.min(p / 60, 1);
  const alpha = 0.08 + intensity * 0.52;
  return danger
    ? `rgba(220, 53, 69, ${alpha.toFixed(2)})`
    : `rgba(25, 135, 84, ${alpha.toFixed(2)})`;
}

function fmt(n: number) { return Math.round(n * 10) / 10; }
function pct(cnt: number, n: number) { return n ? Math.round(cnt / n * 1000) / 10 : 0; }
function sumRounds(r: Record<string, number>, ...keys: string[]) { return keys.reduce((s, k) => s + (r[k] || 0), 0); }

type Results =
  | {
      isTournament: false; data: Record<string, LeagueTeamResult>; nPaths: number; cfg: TournamentConfig | null
      // key matches: outcomes of the matches of `trackDay`
      tracked: LeagueSimulation['tracked']; trackDay: number | null
    }
  | { isTournament: true; data: Record<string, TournamentTeamResult>; nPaths: number; cfg: TournamentConfig | null }
interface GroupData { teamIds: string[]; matches: StoredMatch[] }
// attack / defense typed by the user: kept as text while it is being edited
type Override = Partial<Record<'attack' | 'defense', string | number>>

export default function SimulationView({ store, triggerClass }: { store: AppStore; triggerClass?: string }) {
  const [, setTick]           = useState(0);
  const [visible, setVisible] = useState(false);
  const [globalParams, setGlobalParams] = useState(DEFAULT_GLOBAL);
  const [overrides, setOverrides]       = useState<Record<string, Override>>({});
  const [nPaths, setNPaths]             = useState(10000);
  const [infoOpen, setInfoOpen]         = useState(false);
  const [simState, setSimState]         = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [progress, setProgress]         = useState(0);
  const [results, setResults]           = useState<Results | null>(null);
  const [groupsData, setGroupsData]     = useState<GroupData[] | null>(null);
  const [inputsOpen, setInputsOpen]     = useState(true);
  const [groupsOpen, setGroupsOpen]     = useState(true);
  const [computedParams, setComputedParams] = useState<Record<string, TeamStrength>>({});
  const [leagueAvg, setLeagueAvg]           = useState(1.3);
  const [venue, setVenue]                   = useState<Venue | null>(null);   // model venue (home advantage, hosts)
  const [presetsData, setPresetsData]       = useState<{ data: Preset | null; league: string; year: number | '' } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  // "what if": the last run without set results, to show the changes
  const baselineRef = useRef<{ key: string; data: Record<string, LeagueTeamResult> } | null>(null);
  const [whatIfDay, setWhatIfDay] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('sim');

  useEffect(() => {
    const unsub = store.subscribe(() => setTick(t => t + 1));
    return () => unsub();
  }, [store]);

  useEffect(() => () => { workerRef.current?.terminate(); }, []);

  const getSeasonMatches = useCallback(() => {
    const st = store.getState();
    const league = getSelectedLeague(st);
    const year   = getSelectedYear(st);
    return (getAllMatchs(st) || []).filter(m => m.league === league && m.year === year);
  }, [store]);

  // Load preset params whenever the panel opens or league/year changes
  useEffect(() => {
    if (!visible) return;
    const st     = store.getState();
    const league = getSelectedLeague(st);
    const year   = getSelectedYear(st);
    if (presetsData?.league === league && presetsData?.year === year) return;

    const url = isTournamentLeague(league)
      ? `./data/wc26-params.json`                        // tournaments: fixed file
      : `./data/${league}-${year}-params.json`;          // leagues: per season

    fetch(url)
      .then(r => r.json())
      .then(d => setPresetsData({ data: d, league, year }))
      .catch(() => setPresetsData({ data: null, league, year })); // not available — suppress button
  }, [visible, store, presetsData]);

  // Recompute params when panel is open or alpha/N changes
  useEffect(() => {
    if (!visible) return;
    const season  = getSeasonMatches();
    const teamIds = getSeasonTeamIds(season);
    if (!teamIds.length || !season.length) return;
    // Preset (previous season / historical WC data) = long-term baseline
    const st = store.getState();
    const league = getSelectedLeague(st);
    const year = getSelectedYear(st);
    const preset = presetsData?.league === league && presetsData?.year === year ? presetsData.data : null;
    // Same strengths as the dyn prediction model (src/model/strength.ts)
    const { teamParams, leagueAvg: avg, venue: v } = simulationStrengths(season, teamIds, {
      preset, alpha: globalParams.alpha, recentN: globalParams.recentN, teams: getAllTeams(st) || {},
    });
    setComputedParams(teamParams);
    setLeagueAvg(avg);
    setVenue(v);
    setOverrides({});
  }, [visible, store, getSeasonMatches, globalParams.alpha, globalParams.recentN, presetsData]);

  // Reset when league/year changes
  useEffect(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setSimState('idle'); setProgress(0); setResults(null); setGroupsData(null);
    baselineRef.current = null; setWhatIfDay(null);
  }, [getSeasonMatches]);

  const toggle = () => {
    if (visible) { workerRef.current?.terminate(); workerRef.current = null; setSimState('idle'); setProgress(0); }
    setVisible(v => !v);
  };

  function getEffectiveParams(teamIds: string[]) {
    const p: Record<string, TeamStrength> = {};
    for (const id of teamIds) {
      const base = computedParams[id] || { attack: 1.0, defense: 1.0 };
      const ov   = overrides[id] || {};
      p[id] = {
        attack:  ov.attack  !== undefined ? Number(ov.attack)  : base.attack,
        defense: ov.defense !== undefined ? Number(ov.defense) : base.defense,
      };
    }
    return p;
  }

  function resetSim() {
    workerRef.current?.terminate(); workerRef.current = null;
    setSimState('idle'); setProgress(0); setResults(null); setGroupsData(null); setInputsOpen(true);
    baselineRef.current = null;
  }

  function applyPreset() {
    const pd = presetsData?.data;
    if (!pd) return;
    const newOverrides: Record<string, Override> = {};
    for (const id of teamIds) {
      const preset = getPresetEntry(pd, id, teams[id]);
      if (preset) newOverrides[id] = { attack: preset.attack, defense: preset.defense };
    }
    setOverrides(newOverrides);
    setGlobalParams(p => ({
      ...p,
      leagueAvgOverride: pd.leagueAvg ?? p.leagueAvgOverride,
      // Also apply calibrated home advantage if present (league preset)
      homeAdvantage: pd.homeAdvantage ?? p.homeAdvantage,
    }));
  }

  const effectiveLeagueAvg = globalParams.leagueAvgOverride ?? leagueAvg;

  // keep: a "what if" re-run keeps the previous results on screen until the new ones arrive
  function runSimulation(keep = false) {
    const season          = getSeasonMatches();
    const teamIds         = getSeasonTeamIds(season);
    const effectiveParams = getEffectiveParams(teamIds);
    const tournamentCfg   = getTournamentConfig(selectedLeague);
    const settings = {
      teamParams: effectiveParams,
      leagueAvg: effectiveLeagueAvg,
      venue: effectiveVenue,
      gamma: globalParams.gamma,
      nPaths: Math.max(LIMITS.nPaths.min, nPaths),
    };

    // the baseline for "what if" must come from the same settings
    const paramsKey = JSON.stringify([season.length, settings]);

    workerRef.current?.terminate();
    const worker = new Worker(new URL('../simulation/simulationWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    setSimState('running'); setProgress(0);
    if (!keep) setResults(null);

    worker.onmessage = (e: MessageEvent) => {
      if (e.data.type === 'progress') {
        setProgress(Math.round(e.data.completed / e.data.total * 100));
      } else if (e.data.type === 'result' && e.data.tag === 'base') {
        baselineRef.current = { key: paramsKey, data: e.data.results };
      } else if (e.data.type === 'result') {
        if (e.data.isTournament) {
          setResults({ data: e.data.results, isTournament: true, nPaths: e.data.nPaths, cfg: tournamentCfg });
        } else {
          if (!Object.keys(fixed).length) baselineRef.current = { key: paramsKey, data: e.data.results };
          setResults({
            data: e.data.results, isTournament: false, nPaths: e.data.nPaths, cfg: null,
            tracked: e.data.tracked || {}, trackDay: currentWhatIfDay,
          });
        }
        setSimState('done'); setProgress(100); setInputsOpen(false);
        worker.terminate(); workerRef.current = null;
      }
    };
    worker.onerror = (err) => {
      console.error('Worker error:', err);
      setSimState('error'); worker.terminate(); workerRef.current = null;
    };

    if (isTournament && tournamentCfg) {
      // ── Tournament mode ─────────────────────────────────────────────────
      const groupStageMatches = season.filter(m => m.matchDayId <= tournamentCfg.nGroupRounds);
      const groups = orderGroupsByKickoff(deriveGroups(groupStageMatches), groupStageMatches);
      const groupsWithMatches = groups.map(ids => ({
        teamIds: ids,
        matches: groupStageMatches.filter(m =>
          ids.includes(String(m.teamHomeId)) && ids.includes(String(m.teamAwayId))
        ),
      }));
      setGroupsData(groupsWithMatches);

      if (groupStageMatches.length === 0) {
        setSimState('done'); setResults(null); worker.terminate(); return;
      }

      // Knockout rounds whose fixtures are already known (both teams are real
      // group-stage teams) are taken from the data, in bracket order, with the
      // real winner where played. Later rounds are paired from these winners.
      const groupTeamSet = new Set(groups.flat());
      const knockout: KnockoutFixture[][] = [];
      for (const r of computeKnockoutRounds(season, tournamentCfg, null)) {
        const known = r.matches.length > 0 && r.matches.every(({ match: m }) =>
          groupTeamSet.has(String(m.teamHomeId)) && groupTeamSet.has(String(m.teamAwayId)));
        if (!known) break;
        knockout.push(r.matches.map(({ match: m, winner }) => ({
          home: String(m.teamHomeId),
          away: String(m.teamAwayId),
          winner: winner != null ? String(winner) : null,
        })));
      }

      worker.postMessage({ ...settings, isTournament: true, groupsWithMatches, knockout, cfg: tournamentCfg });
    } else {
      // ── League mode ─────────────────────────────────────────────────────
      const remaining     = getRemainingMatches(season);
      const currentStandings = getCurrentStandings(season, teamIds);
      if (remaining.length === 0) {
        setSimState('done'); setResults(null); worker.terminate(); return;
      }
      const league = { ...settings, isTournament: false, remainingMatches: remaining, currentStandings };
      // without a baseline from the same settings, run one first (same worker, in order)
      if (Object.keys(fixed).length && baselineRef.current?.key !== paramsKey) {
        worker.postMessage({ ...league, tag: 'base' });
      }
      const trackMatches = remaining
        .filter(m => m.matchDayId === currentWhatIfDay && !(String(m.id) in fixed))
        .map(m => String(m.id));
      worker.postMessage({ ...league, fixedResults: fixed, trackMatches });
    }
  }

  // ── Derived render-time values ─────────────────────────────────────────────
  const state          = store.getState();
  const teams          = getAllTeams(state) || {};
  const selectedLeague = getSelectedLeague(state);
  const selectedYear   = getSelectedYear(state);
  const seasonMatches  = getSeasonMatches();
  const teamIds        = getSeasonTeamIds(seasonMatches);
  const isTournament   = isTournamentLeague(selectedLeague);
  // "what if" and key matches (leagues only)
  const fixed          = isTournament ? {} : getFixedResults(state);
  const fixedKey       = JSON.stringify(fixed);
  const nFixed         = Object.keys(fixed).length;
  const season         = seasonKey(selectedLeague, selectedYear);
  const remainingAll   = isTournament ? [] : getRemainingMatches(seasonMatches);
  const openDays       = [...new Set(remainingAll.map(m => m.matchDayId))].sort((a, b) => a - b);
  const currentWhatIfDay = whatIfDay != null && openDays.includes(whatIfDay) ? whatIfDay : (openDays[0] ?? null);
  const dayMatches     = remainingAll.filter(m => m.matchDayId === currentWhatIfDay);
  const goals          = outlookColumns(getZones(selectedLeague), teamIds.length);
  const baseline       = results && !results.isTournament && nFixed > 0 ? baselineRef.current?.data ?? null : null;
  // Hosts: from the preset (FIFA codes) or recognised by team name
  const hostNationIds  = isTournament
    ? [...new Set([...(venue?.hostIds || []), ...detectHostNations(teams, teamIds, selectedLeague)])]
    : [];
  const homeAdvantage  = globalParams.homeAdvantage ?? venue?.homeAdvantage ?? DEFAULT_HOME_ADVANTAGE;
  const hostAdvantage  = globalParams.hostAdvantage ?? venue?.hostAdvantage ?? DEFAULT_HOST_ADVANTAGE;
  const effectiveVenue = { isTournament, homeAdvantage, hostAdvantage, hostIds: hostNationIds };
  const koRounds       = results?.cfg?.knockoutRounds || [];

  function teamName(id: TeamId) {
    const t = teams[id];
    return t?.shortName || t?.name || id;
  }
  function teamLogo(id: TeamId) {
    return teams[id]?.iconUrl;
  }

  // Sort for params table: by attack desc
  const paramSortedIds = [...teamIds].sort(
    (a, b) => (computedParams[b]?.attack || 1) - (computedParams[a]?.attack || 1)
  );

  // Sort for results table
  const resultSortedIds = results
    ? results.isTournament
      ? [...teamIds].sort((a, b) => {
          const ra = results.data[a]?.rounds || {};
          const rb = results.data[b]?.rounds || {};
          // weight by round depth
          const score = (r: Record<string, number>) => koRounds.reduce((s, k, i) => s + (r[k]||0) * (i + 1), 0) +
                             (r.Champion||0) * (koRounds.length + 1);
          return score(rb) - score(ra);
        })
      : [...teamIds].sort((a, b) =>
          (results.data[b]?.avgPoints || 0) - (results.data[a]?.avgPoints || 0)
        )
    : paramSortedIds;

  const nTeams   = teamIds.length;
  const N        = results?.nPaths || nPaths;

  // While typing (onChange) only the max is enforced: clamping the min per
  // keystroke would turn the "1" of "10" into 3. The full range applies on
  // blur (final), which writes only when it changes the value, so blurring an
  // untouched field does not turn a model value into an override.
  function clampFor(key: LimitKey, val: string | number, final: boolean) {
    const n = clampInput(val, final ? LIMITS[key] : { min: -Infinity, max: LIMITS[key].max });
    return final && n === Number(val) ? null : n;
  }
  function setGlobal(key: keyof GlobalParams & LimitKey, val: string | number, final = false) {
    const n = clampFor(key, val, final);
    if (n === null) return;
    setGlobalParams(p => ({ ...p, [key]: n }));
  }
  function setOverride(id: string, key: 'attack' | 'defense', val: string | number, final = false) {
    const n = clampFor(key, val, final);
    if (n === null) return;
    // keep the raw text while in range so partial input like "1." stays editable
    const v = n === Number(val) ? val : n;
    setOverrides(o => ({ ...o, [id]: { ...(o[id]||{}), [key]: v } }));
  }
  function setPaths(val: string | number, final = false) {
    const n = clampFor('nPaths', val, final);
    if (n !== null) setNPaths(Math.round(n));
  }

  // ── What if ───────────────────────────────────────────────────────────────
  const setFixed = (matchId: string, result: FixedResult | null) =>
    store.dispatch(actionBuilder.setFixedResult({ season, matchId, result }));
  const toggleOutcome = (matchId: string, outcome: Outcome) => {
    const cur = fixed[matchId];
    setFixed(matchId, cur && 'outcome' in cur && cur.outcome === outcome ? null : { outcome });
  };
  const fixedOutcome = (f: FixedResult | undefined): Outcome | null =>
    !f ? null : 'outcome' in f ? f.outcome : f.home > f.away ? 'H' : f.home < f.away ? 'A' : 'D';
  const setScore = (matchId: string, text: string) => {
    const t = text.trim();
    const cur = fixed[matchId];
    if (!t) {
      if (cur && !('outcome' in cur)) setFixed(matchId, null);
      return;
    }
    const m = /^(\d{1,2})\s*[:\-]\s*(\d{1,2})$/.exec(t);
    if (m) setFixed(matchId, { home: Number(m[1]), away: Number(m[2]) });
  };

  // set results or another key-match day: simulate again, if there are results
  const lastRunRef = useRef('');
  useEffect(() => {
    const key = `${fixedKey}|${currentWhatIfDay}`;
    const prev = lastRunRef.current;
    lastRunRef.current = key;
    if (!prev || prev === key || isTournament || !results || simState === 'running') return;
    const t = setTimeout(() => runSimulation(true), 250);
    return () => clearTimeout(t);
    // runSimulation reads the current render's values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixedKey, currentWhatIfDay]);

  const share = (r: LeagueTeamResult | undefined, from: number, to: number, n: number) => {
    if (!r || !n) return 0;
    let k = 0;
    for (let p = from; p <= to; p++) k += r.positionCounts[p] || 0;
    return pct(k, n);
  };
  const baseN = baselineRef.current ? Math.max(1, ...Object.values(baselineRef.current.data).map(r => r.positionCounts.reduce((a, b) => a + b, 0))) : 0;
  const keyMatches = results && !results.isTournament && results.trackDay === currentWhatIfDay
    ? rankKeyMatches(results.tracked, goals) : [];
  const maxImportance = Math.max(1e-9, ...keyMatches.map(k => k.importance));
  const goalPhrase = (g: { id: string }) => goals.find(x => x.id === g.id)?.phrase ?? g.id;
  const matchById = Object.fromEntries(remainingAll.map(m => [String(m.id), m]));

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <Button className={triggerClass || 'btn btn-sm'} onClick={toggle} title="Saison-Simulation">
        <Icon icon="chart" />
      </Button>

      <Offcanvas fade isOpen={visible} toggle={toggle} direction="end" backdrop={false}
        style={{ width: '100%', maxWidth: 660, overflowY: 'auto' }}>
        <OffcanvasHeader toggle={toggle}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            Saison
            {selectedLeague && selectedYear && (
              <span className="sim-header-sub">{selectedLeague.toUpperCase()} {selectedYear}</span>
            )}
            <button
              className={`sim-info-btn${infoOpen ? ' active' : ''}`}
              onClick={e => { e.stopPropagation(); setInfoOpen(o => !o); }}
              title="Erklärung: Parameter & Simulationsmethodik"
            >
              <Icon icon="info" />
            </button>
          </span>
        </OffcanvasHeader>

        <OffcanvasBody className="sim-body">
          <div className="sim-tabs" role="tablist" aria-label="Saison-Ansicht">
            {TABS.filter(([id]) => id !== 'course' || !isTournament).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id}
                className={`sim-tab${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab !== 'sim' && (
            <Suspense fallback={<div className="sim-hint">Lade…</div>}>
              <SeasonReview store={store} mode={tab === 'course' && !isTournament ? 'course' : 'surprises'} />
            </Suspense>
          )}
          <div hidden={tab !== 'sim'}>

          {/* ── Info panel ──────────────────────────────────────── */}
          <Collapse isOpen={infoOpen}>
            <div className="sim-info-panel">

              <div className="sim-info-section">
                <div className="sim-info-title">Teamparameter</div>
                <p>Jedes Team bekommt zwei Werte, normiert auf den Liga-Durchschnitt (= 1,0):</p>
                <div className="sim-info-table">
                  <div className="sim-info-row">
                    <span className="sim-info-label">Angriff</span>
                    <span>Ø erzielte Tore / Liga-Ø &nbsp;|&nbsp; <b>&gt; 1</b> = starker Angriff</span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Abwehr</span>
                    <span>Ø kassierte Tore / Liga-Ø &nbsp;|&nbsp; <b>&gt; 1</b> = schwache Abwehr</span>
                  </div>
                </div>
                <p className="sim-info-note">
                  Berechnung wie im Prognosemodell <b>dyn</b>: Saisonschnitt plus Preset
                  (10 Pseudo-Spiele), gemischt mit der Form der letzten N Spiele (α).
                  Für ein einzelnes Spiel ergibt das dieselben erwarteten Tore wie in der Spielansicht.
                  &nbsp;<b>Preset-Knopf</b>: setzt die Teamwerte direkt auf die kalibrierten Werte der
                  Vorsaison (bzw. der historischen Länderspieldaten bei Turnieren).
                </p>
              </div>

              <div className="sim-info-section">
                <div className="sim-info-title">Globale Parameter</div>
                <div className="sim-info-table">
                  <div className="sim-info-row">
                    <span className="sim-info-label">Heimvorteil</span>
                    <span>
                      Multiplikator für den Heimvorteil.<br />
                      <code>λ_Heim = Angriff × Abwehr_Gegner × <b>Heimvorteil</b> × Liga-Ø</code><br />
                      <code>λ_Auswärts = Angriff × Abwehr_Gegner / <b>Heimvorteil</b> × Liga-Ø</code>
                    </span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Gastgebervorteil</span>
                    <span>
                      Wie Heimvorteil, aber nur für Gastgebernationen (z. B. USA/Kanada/Mexiko bei WM26).
                      Alle anderen Spiele finden auf neutralem Boden statt (Faktor = 1,0).
                    </span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Liga-Ø</span>
                    <span>Durchschnittliche Tore pro Team pro Spiel in der laufenden Saison (ohne Spiele: Preset-Wert).</span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Gewichtung α</span>
                    <span>
                      Mischung aus Langzeitwert und aktueller Form (letzte N Spiele).
                      Langzeitwert = Saisonschnitt, ergänzt um das Preset (Vorsaison bzw. historische
                      Länderspieldaten) mit dem Gewicht von 10 Spielen.<br />
                      <code>α = 0</code>: nur Langzeitwert &nbsp;|&nbsp; <code>α = 1</code>: nur die letzten N Spiele
                    </span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Letzte N Spiele</span>
                    <span>Fenster für die Formberechnung aus dem laufenden Saisonverlauf.</span>
                  </div>
                  <div className="sim-info-row">
                    <span className="sim-info-label">Lernrate γ</span>
                    <span>
                      EMA-Update der Teamstärke nach jedem simulierten Spiel innerhalb eines Pfades.
                      Ein höheres γ erzeugt stärkere Auf- und Abschwünge (Streaks).
                      <br /><code>atk_neu = (1−γ)·atk_alt + γ·(Tore / Liga-Ø)</code>
                    </span>
                  </div>
                </div>
              </div>

              <div className="sim-info-section">
                <div className="sim-info-title">Simulationsmodell</div>
                <p>
                  Für jedes Spiel werden die erwarteten Tore (λ) mit obiger Formel berechnet.
                  Das Ergebnis wird aus derselben Verteilung gezogen wie in der Spielansicht:
                  <b>Poisson</b> mit der <b>Dixon-Coles</b>-Korrektur für 0:0, 1:0, 0:1 und 1:1.
                </p>
                <p>
                  Pro <b>Simulationspfad</b> wird die gesamte verbleibende Saison einmal durchgespielt.
                  Nach jedem Spiel werden die Teamparameter per EMA (Lernrate γ) angepasst —
                  ein Team, das gut spielt, bekommt höhere Werte für die Folgesspiele desselben Pfades.
                  Das erzeugt realistische <b>Auf- und Abschwünge (Streaks)</b>.
                </p>
                <p>
                  Mit <b>10 000 Pfaden</b> entstehen stabile Wahrscheinlichkeiten (Varianz &lt; 0,5 %).
                </p>

                <div className="sim-info-title" style={{ marginTop: 10 }}>Liga (z. B. Bundesliga)</div>
                <p>
                  Alle verbleibenden Spiele werden simuliert und Punkte akkumuliert.
                  Das Ergebnis zeigt die Wahrscheinlichkeiten für jeden Tabellenplatz sowie
                  Ø-Punkte und Punktespanne (min–max).
                </p>

                <div className="sim-info-title" style={{ marginTop: 10 }}>Turnier (z. B. WM)</div>
                <p>Dreistufiger Ablauf pro Pfad:</p>
                <ol className="sim-info-ol">
                  <li>
                    <b>Gruppenphase</b>: Alle verbleibenden Gruppenspiele werden simuliert.
                    Abschlusstabellen pro Gruppe (Punkte → Tordifferenz → Tore → Zufalls-Tiebreak).
                    Je Gruppe: 1. und 2. qualifiziert, je nach Turnier auch die besten Dritten (WM26: 8).
                  </li>
                  <li>
                    <b>Bracket-Setzung</b>: Die qualifizierten Teams werden nach Leistung gereiht
                    (erst die Gruppensieger, dann die Zweiten, dann die besten Dritten) und in ein
                    Standard-K.o.-Bracket gesetzt. Rang 1 und 2 können erst im Finale aufeinandertreffen.
                    Sobald die echten K.o.-Paarungen feststehen, werden sie samt bereits gespielter
                    Ergebnisse übernommen; nur offene Spiele werden simuliert.
                  </li>
                  <li>
                    <b>K.o.-Runden</b> bis zum Finale:
                    neutraler Boden, außer für Gastgeber. Unentschieden → Verlängerung (30 min, ⅓ Rate).
                    Noch unentschieden → 50/50 Elfmeterschießen.
                  </li>
                </ol>
              </div>

            </div>
          </Collapse>

          {/* ── Collapsible parameter block ─────────────────────── */}
          <div className="sim-section">
            <div className="sim-section-title sim-collapse-toggle" onClick={() => setInputsOpen(o => !o)}>
              <Icon icon={inputsOpen ? 'chevron-down' : 'chevron-right'} className="sim-caret" />
              Parameter
              {presetsData?.data && (
                <button className="sim-preset-btn"
                  onClick={e => { e.stopPropagation(); applyPreset(); setInputsOpen(true); }}
                  title={`Kalibrierte Parameter für ${selectedLeague?.toUpperCase()} ${selectedYear} anwenden`}>
                  <Icon icon="target" /> {selectedLeague?.toUpperCase()}-Preset
                </button>
              )}
            </div>
          </div>

          <Collapse isOpen={inputsOpen}>
            {/* Global params */}
            <div className="sim-section">
              <div className="sim-section-title">Globale Parameter</div>
              <div className="sim-global-grid">
                {isTournament ? (
                  <>
                    <Label>Gastgebervorteil</Label>
                    <div className="sim-input-hint">
                      <Input type="number" bsSize="sm" min={LIMITS.hostAdvantage.min} max={LIMITS.hostAdvantage.max} step="0.02"
                        value={fmt(hostAdvantage)}
                        onChange={e => setGlobal('hostAdvantage', e.target.value)}
                        onBlur={e => setGlobal('hostAdvantage', e.target.value, true)} />
                      <span>gilt nur für Gastgeber-Nationen</span>
                    </div>
                    <Label>Gastgeber</Label>
                    <div className="sim-host-nations">
                      {hostNationIds.length > 0
                        ? hostNationIds.map(id => (
                            <span key={id} className="sim-host-tag">
                              {teamLogo(id) && <img src={teamLogo(id)} alt="" className="sim-team-logo" />}
                              {teamName(id)}
                            </span>
                          ))
                        : <span className="sim-hint">keine erkannt</span>}
                    </div>
                  </>
                ) : (
                  <>
                    <Label>Heimvorteil</Label>
                    <div className="sim-input-hint">
                      <Input type="number" bsSize="sm" min={LIMITS.homeAdvantage.min} max={LIMITS.homeAdvantage.max} step="0.05"
                        value={fmt(homeAdvantage)}
                        onChange={e => setGlobal('homeAdvantage', e.target.value)}
                        onBlur={e => setGlobal('homeAdvantage', e.target.value, true)} />
                      <span>λ_Heim = Angriff × Abwehr × <b>{fmt(homeAdvantage)}</b> × ⌀</span>
                    </div>
                  </>
                )}
                <Label>Gewichtung Formwerte (α)</Label>
                <div className="sim-input-hint">
                  <Input type="number" bsSize="sm" min={LIMITS.alpha.min} max={LIMITS.alpha.max} step="0.05"
                    value={globalParams.alpha} onChange={e => setGlobal('alpha', e.target.value)}
                    onBlur={e => setGlobal('alpha', e.target.value, true)} />
                  <span>0 = nur Langzeit, 1 = nur letzten N</span>
                </div>
                <Label>Letzte N Spiele</Label>
                <Input type="number" bsSize="sm" min={LIMITS.recentN.min} max={LIMITS.recentN.max} step="1"
                  value={globalParams.recentN} onChange={e => setGlobal('recentN', e.target.value)}
                  onBlur={e => setGlobal('recentN', e.target.value, true)} />
                <Label>Lernrate γ</Label>
                <div className="sim-input-hint">
                  <Input type="number" bsSize="sm" min={LIMITS.gamma.min} max={LIMITS.gamma.max} step="0.01"
                    value={globalParams.gamma} onChange={e => setGlobal('gamma', e.target.value)}
                    onBlur={e => setGlobal('gamma', e.target.value, true)} />
                  <span>EMA pro Spiel</span>
                </div>
              <Label>Liga-Ø (Tore/Team/Sp)</Label>
                <div className="sim-input-hint">
                  <Input type="number" bsSize="sm" min={LIMITS.leagueAvgOverride.min} max={LIMITS.leagueAvgOverride.max} step="0.05"
                    value={fmt(effectiveLeagueAvg)}
                    onChange={e => setGlobal('leagueAvgOverride', e.target.value)}
                    onBlur={e => setGlobal('leagueAvgOverride', e.target.value, true)} />
                  <span className={globalParams.leagueAvgOverride != null ? 'sim-preset-active' : ''}>
                    {globalParams.leagueAvgOverride != null ? 'überschrieben' : 'aus Saison-Daten'}
                  </span>
                </div>
              </div>
            </div>

            {/* Team params */}
            <div className="sim-section">
              <div className="sim-section-title">
                Teamparameter
                <span className="sim-hint"> — normiert auf {fmt(effectiveLeagueAvg)} T/Sp</span>
              </div>
              <Table size="sm" className="sim-params-table">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th title="Erzielte Tore / Liga-Ø">Angriff</th>
                    <th title="Kassierte Tore / Liga-Ø">Abwehr</th>
                  </tr>
                </thead>
                <tbody>
                  {paramSortedIds.map(id => {
                    const base = computedParams[id] || { attack: 1.0, defense: 1.0 };
                    const ov   = overrides[id] || {};
                    return (
                      <tr key={id}>
                        <td className="sim-team-cell">
                          {teamLogo(id) && <img src={teamLogo(id)} alt="" className="sim-team-logo" />}
                          {teamName(id)}
                        </td>
                        <td>
                          <Input type="number" bsSize="sm" className="sim-param-input"
                            min={LIMITS.attack.min} max={LIMITS.attack.max} step="0.05"
                            value={ov.attack !== undefined ? ov.attack : fmt(base.attack)}
                            onChange={e => setOverride(id, 'attack', e.target.value)}
                            onBlur={e => setOverride(id, 'attack', e.target.value, true)} />
                        </td>
                        <td>
                          <Input type="number" bsSize="sm" className="sim-param-input"
                            min={LIMITS.defense.min} max={LIMITS.defense.max} step="0.05"
                            value={ov.defense !== undefined ? ov.defense : fmt(base.defense)}
                            onChange={e => setOverride(id, 'defense', e.target.value)}
                            onBlur={e => setOverride(id, 'defense', e.target.value, true)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </Collapse>

          {/* ── Simulation controls ─────────────────────────────── */}
          <div className="sim-section">
            <div className="sim-section-title">Simulation</div>
            <div className="sim-controls-row">
              <Label className="mb-0">Pfade</Label>
              <Input type="number" bsSize="sm" min={LIMITS.nPaths.min} max={LIMITS.nPaths.max} step="500"
                value={nPaths} style={{ width: 110 }}
                disabled={simState === 'running'}
                onChange={e => setPaths(e.target.value)}
                onBlur={e => setPaths(e.target.value, true)} />
              <Button color="primary" size="sm" disabled={simState === 'running'} onClick={() => runSimulation()}>
                {simState === 'running' ? 'Läuft…' : 'Starten'}
              </Button>
              {simState !== 'idle' && (
                <Button color="secondary" size="sm" outline onClick={resetSim}>Reset</Button>
              )}
            </div>
            {simState === 'running' && (
              <Progress animated value={progress} className="sim-progress">{progress}%</Progress>
            )}
            {simState === 'error' && (
              <div className="sim-error">Simulationsfehler — bitte Konsole prüfen.</div>
            )}
          </div>

          {simState === 'done' && !results && (
            <div className="sim-complete">Keine offenen Spiele / Daten fehlen.</div>
          )}

          {/* ════════════════════════════════════════════════════════
              TOURNAMENT RESULTS
              ════════════════════════════════════════════════════════ */}
          {results?.isTournament && groupsData && (
            <>
              {/* ── Group stage standings ──────────────────────── */}
              <div className="sim-section">
                <div className="sim-section-title sim-collapse-toggle"
                  onClick={() => setGroupsOpen(o => !o)}>
                  <Icon icon={groupsOpen ? 'chevron-down' : 'chevron-right'} className="sim-caret" />
                  Gruppenphase
                  <span className="sim-hint"> — {N.toLocaleString()} Pfade</span>
                </div>
              </div>
              <Collapse isOpen={groupsOpen}>
                <div className="sim-groups-grid">
                  {groupsData.map((group, gi) => {
                    const letter = gi + 1; // same numbering as the tournament table
                    const sorted = [...group.teamIds].sort((a, b) => {
                      const ga = results.data[a]?.groupPos || [];
                      const gb = results.data[b]?.groupPos || [];
                      // by expected group position
                      const pos = (g: number[]) => g.reduce((s, c, i) => s + c * (i + 1), 0) / Math.max(1, g.reduce((s, c) => s + c, 0));
                      return pos(ga) - pos(gb);
                    });
                    return (
                      <div key={gi} className="sim-group-card">
                        <div className="sim-group-label">Gruppe {letter}</div>
                        <Table size="sm" className="sim-group-table">
                          <thead>
                            <tr>
                              <th>Team</th>
                              <th title="1. Platz">1.</th>
                              <th title="2. Platz">2.</th>
                              {(results.cfg?.nBestThirds ?? 0) > 0 && <th title="Als bester Dritter weiter">3.▲</th>}
                              <th title="Ausgeschieden">Out</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sorted.map(id => {
                              const r  = results.data[id];
                              const gp = r?.groupPos || [0, 0];
                              const ro = r?.rounds   || {};
                              const p1   = pct(gp[0], N);
                              const p2   = pct(gp[1], N);
                              const pAdv = pct(N - (ro.groupExit||0), N);
                              const p3adv = Math.max(0, Math.round((pAdv - p1 - p2) * 10) / 10);
                              const pOut = pct(ro.groupExit||0, N);
                              return (
                                <tr key={id}>
                                  <td className="sim-team-cell">
                                    {teamLogo(id) && <img src={teamLogo(id)} alt="" className="sim-team-logo" />}
                                    {teamName(id)}
                                  </td>
                                  <td className="sim-prob" style={{ background: probBg(p1) }}>{p1}%</td>
                                  <td className="sim-prob" style={{ background: probBg(p2) }}>{p2}%</td>
                                  {(results.cfg?.nBestThirds ?? 0) > 0 && <td className="sim-prob" style={{ background: probBg(p3adv) }}>{p3adv}%</td>}
                                  <td className="sim-prob" style={{ background: probBg(pOut, true) }}>{pOut}%</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </Table>
                      </div>
                    );
                  })}
                </div>
              </Collapse>

              {/* ── Knockout probabilities ─────────────────────── */}
              <div className="sim-section">
                <div className="sim-section-title">
                  KO-Wahrscheinlichkeiten
                  <span className="sim-hint"> — alle {nTeams} Teams</span>
                </div>
                <Table size="sm" className="sim-results-table" responsive>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Team</th>
                      <th title="Ausgeschieden in der Gruppenphase" className="sim-prob-col">Grp</th>
                      {koRounds.map(k => (
                        <th key={k} title={ROUND_LABELS[k]?.[1] || k} className="sim-prob-col">{ROUND_LABELS[k]?.[0] || k}</th>
                      ))}
                      <th title="Turniersieger" className="sim-prob-col"><Icon icon="trophy" title="Turniersieger" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultSortedIds.map((id, idx) => {
                      const r  = results.data[id]?.rounds || {};
                      const pGrpOut = pct(r.groupExit||0, N);
                      // reached round i = out in round i or later, or champion
                      const reached = koRounds.map((k, i) => pct(sumRounds(r, ...koRounds.slice(i), 'Champion'), N));
                      const pWin    = pct(r.Champion||0, N);
                      return (
                        <tr key={id}>
                          <td className="sim-rank">{idx + 1}</td>
                          <td className="sim-team-cell">
                            {teamLogo(id) && <img src={teamLogo(id)} alt="" className="sim-team-logo" />}
                            {teamName(id)}
                          </td>
                          <td className="sim-prob" style={{ background: probBg(pGrpOut, true) }}>{pGrpOut}%</td>
                          {reached.map((p, i) => (
                            <td key={koRounds[i]} className="sim-prob" style={{ background: probBg(p) }}>{p}%</td>
                          ))}
                          <td className="sim-prob" style={{ background: probBg(pWin) }}>{pWin}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            </>
          )}

          {/* ════════════════════════════════════════════════════════
              LEAGUE RESULTS
              ════════════════════════════════════════════════════════ */}
          {!isTournament && openDays.length > 0 && (
            <div className="sim-section sim-whatif">
              <div className="sim-section-title">
                Was-wäre-wenn
                <span className="sim-hint"> — Spiele festsetzen, die Chancen werden neu gerechnet</span>
                {nFixed > 0 && (
                  <button type="button" className="sim-whatif-clear" onClick={() => store.dispatch(actionBuilder.clearFixedResults(season))}>
                    alle freigeben ({nFixed})
                  </button>
                )}
              </div>
              <div className="sim-whatif-day" role="group" aria-label="Spieltag für Was-wäre-wenn und Schlüsselspiele">
                <button type="button" className="sim-day-btn" aria-label="Voriger Spieltag"
                  disabled={openDays.indexOf(currentWhatIfDay!) <= 0}
                  onClick={() => setWhatIfDay(openDays[openDays.indexOf(currentWhatIfDay!) - 1])}>
                  <Icon icon="chevron-left" />
                </button>
                <span className="sim-day-label">{currentWhatIfDay}. Spieltag</span>
                <button type="button" className="sim-day-btn" aria-label="Nächster Spieltag"
                  disabled={openDays.indexOf(currentWhatIfDay!) >= openDays.length - 1}
                  onClick={() => setWhatIfDay(openDays[openDays.indexOf(currentWhatIfDay!) + 1])}>
                  <Icon icon="chevron-right" />
                </button>
              </div>
              <div className="sim-whatif-list">
                {dayMatches.map(m => {
                  const id = String(m.id);
                  const f = fixed[id];
                  const o = fixedOutcome(f);
                  const hid = String(m.teamHomeId), aid = String(m.teamAwayId);
                  return (
                    <div key={id} className={`sim-whatif-row${f ? ' fixed' : ''}`}>
                      <span className="sim-wi-team home">
                        {teamName(hid)}
                        {teamLogo(hid) && <img src={teamLogo(hid)} alt="" className="sim-team-logo" />}
                      </span>
                      <span className="sim-wi-outcomes" role="group" aria-label={`${teamName(hid)} gegen ${teamName(aid)} festsetzen`}>
                        {(['H', 'D', 'A'] as const).map(oc => (
                          <button key={oc} type="button" aria-pressed={o === oc}
                            className={`sim-wi-btn${o === oc ? ' active' : ''}`}
                            title={oc === 'H' ? `Sieg ${teamName(hid)}` : oc === 'A' ? `Sieg ${teamName(aid)}` : 'Remis'}
                            onClick={() => toggleOutcome(id, oc)}>
                            {oc === 'H' ? '1' : oc === 'D' ? 'X' : '2'}
                          </button>
                        ))}
                        <input
                          key={`${id}-${f && !('outcome' in f) ? `${f.home}:${f.away}` : ''}`}
                          className="sim-wi-score" inputMode="numeric" placeholder="2:1" aria-label="Genaues Ergebnis"
                          defaultValue={f && !('outcome' in f) ? `${f.home}:${f.away}` : ''}
                          onBlur={e => setScore(id, e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                      </span>
                      <span className="sim-wi-team away">
                        {teamLogo(aid) && <img src={teamLogo(aid)} alt="" className="sim-team-logo" />}
                        {teamName(aid)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {nFixed > 0 && !results && (
                <div className="sim-hint">Starten, um die Chancen mit den festgesetzten Spielen zu sehen.</div>
              )}
            </div>
          )}

          {results && !results.isTournament && (
            <div className="sim-section">
              <div className="sim-section-title">
                Ergebnisse
                <span className="sim-hint">
                  {' '}— {N.toLocaleString()} Pfade
                  {nFixed > 0 && <> · {nFixed} {nFixed === 1 ? 'Spiel' : 'Spiele'} festgesetzt{baseline ? ', ▲▼ = Änderung in Prozentpunkten' : ''}</>}
                </span>
              </div>
              <Table size="sm" className="sim-results-table" responsive>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Team</th>
                    <th title="Ø Abschlusspunkte">Ø Pkt</th>
                    <th title="Ø Tordifferenz am Saisonende">Ø TD</th>
                    <th title="Min–Max">Spanne</th>
                    {goals.map(g => (
                      <th key={g.id} className="sim-prob-col" title={g.title}>{g.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resultSortedIds.map((id, idx) => {
                    const r = results.data[id];
                    if (!r) return null;
                    return (
                      <tr key={id}>
                        <td className="sim-rank">{idx + 1}</td>
                        <td className="sim-team-cell">
                          {teamLogo(id) && <img src={teamLogo(id)} alt="" className="sim-team-logo" />}
                          {teamName(id)}
                        </td>
                        <td className="sim-avg">{r.avgPoints}</td>
                        <td className="sim-avg">{r.avgGoalDiff > 0 ? `+${r.avgGoalDiff}` : r.avgGoalDiff}</td>
                        <td className="sim-range">{r.minPoints}–{r.maxPoints}</td>
                        {goals.map(g => {
                          const p = share(r, g.from, g.to, N);
                          const d = baseline ? Math.round(p - share(baseline[id], g.from, g.to, baseN)) : 0;
                          return (
                            <td key={g.id} className="sim-prob" style={{ background: probBg(p, g.id === 'down') }}>
                              {p}%
                              {d !== 0 && <span className={`sim-delta ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          )}

          {keyMatches.length > 0 && (
            <div className="sim-section sim-key">
              <div className="sim-section-title">
                Schlüsselspiele {currentWhatIfDay}. Spieltag
                <span className="sim-hint"> — wie stark der Ausgang die Chancen auf {goals.map(g => g.title).join(', ')} verschiebt</span>
              </div>
              <ol className="sim-key-list">
                {keyMatches.map(k => {
                  const m = matchById[k.matchId];
                  if (!m) return null;
                  const hid = String(m.teamHomeId), aid = String(m.teamAwayId);
                  return (
                    <li key={k.matchId} className="sim-key-item">
                      <div className="sim-key-head">
                        <span className="sim-key-teams">{teamName(hid)} – {teamName(aid)}</span>
                        <span className="sim-key-bar" aria-hidden="true">
                          <span style={{ width: `${(100 * k.importance) / maxImportance}%` }} />
                        </span>
                      </div>
                      <div className="sim-key-text">{keyMatchSentence(k, hid, aid, id => String(teamName(id)), goalPhrase)}</div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          </div>
        </OffcanvasBody>
      </Offcanvas>
    </>
  );
}
