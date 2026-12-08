#!/usr/bin/env python3
"""
Calibrate the Dixon-Coles low-score correction ρ (rho).

Background
----------
The app models home and away goals as two independent Poisson variables.
Real football has more 0:0 / 1:1 results (and fewer 1:0 / 0:1) than that
model predicts. Dixon & Coles (1997) fix this with a factor τ on the four
low-score cells:

    τ(0,0) = 1 − λ·μ·ρ      τ(0,1) = 1 + λ·ρ
    τ(1,0) = 1 + μ·ρ        τ(1,1) = 1 − ρ

(λ = expected home goals, μ = expected away goals). ρ < 0 raises the draw
probability.

Method
------
For every season we fit simple per-team attack/defense ratings and a home
advantage (same formulas as calibrate.py), compute λ/μ per match and then
pick ρ by maximum likelihood (grid search) over all seasons pooled.

Usage
-----
python3 research/calibrate-rho.py [first_year] [last_year]
  default: 2015 … 2025, leagues bl1 + bl2

The resulting value is used as DEFAULT_RHO in src/maths/probabilities.js.
"""

import sys, json, math
import urllib.request

FIRST = int(sys.argv[1]) if len(sys.argv) > 1 else 2015
LAST = int(sys.argv[2]) if len(sys.argv) > 2 else 2025
LEAGUES = ['bl1', 'bl2']
API = 'https://api.openligadb.de'


def fetch(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.loads(r.read())


def full_time(match):
    for r in match.get('matchResults', []):
        if r.get('resultTypeID') == 2:
            return r['pointsTeam1'], r['pointsTeam2']
    return None


def poisson(lam, k):
    return lam ** k * math.exp(-lam) / math.factorial(k)


def tau(x, y, lam, mu, rho):
    if x == 0 and y == 0:
        return 1 - lam * mu * rho
    if x == 0 and y == 1:
        return 1 + lam * rho
    if x == 1 and y == 0:
        return 1 + mu * rho
    if x == 1 and y == 1:
        return 1 - rho
    return 1.0


def season_samples(league, year):
    matches = fetch(f'{API}/getmatchdata/{league}/{year}')
    played = []
    for m in matches:
        ft = full_time(m) if m.get('matchIsFinished') else None
        if ft:
            played.append((m['team1']['teamId'], m['team2']['teamId'], ft[0], ft[1]))
    if len(played) < 100:
        return []

    n = len(played)
    league_avg = sum(h + a for _, _, h, a in played) / (2 * n)
    home_goals = sum(h for _, _, h, _ in played)
    away_goals = sum(a for _, _, _, a in played)
    ha = math.sqrt(home_goals / away_goals)

    s = {}
    for t1, t2, h, a in played:
        for t in (t1, t2):
            s.setdefault(t, [0, 0, 0])  # scored, conceded, games
        s[t1][0] += h; s[t1][1] += a; s[t1][2] += 1
        s[t2][0] += a; s[t2][1] += h; s[t2][2] += 1
    atk = {t: (v[0] / v[2]) / league_avg for t, v in s.items()}
    dfn = {t: (v[1] / v[2]) / league_avg for t, v in s.items()}

    out = []
    for t1, t2, h, a in played:
        lam = atk[t1] * dfn[t2] * league_avg * ha
        mu = atk[t2] * dfn[t1] * league_avg / ha
        out.append((lam, mu, h, a))
    return out


samples = []
for league in LEAGUES:
    for year in range(FIRST, LAST + 1):
        try:
            ss = season_samples(league, year)
            print(f'{league} {year}: {len(ss)} matches')
            samples.extend(ss)
        except Exception as e:
            print(f'{league} {year}: skipped ({e})')

base = [math.log(poisson(l, h) * poisson(m, a)) for l, m, h, a in samples]


def loglik(rho):
    ll = 0.0
    for (l, m, h, a), b in zip(samples, base):
        t = tau(h, a, l, m, rho)
        if t <= 0:
            return -math.inf
        ll += b + math.log(t)
    return ll


best = max((r / 1000 for r in range(-300, 101)), key=loglik)
observed_draws = sum(1 for _, _, h, a in samples if h == a) / len(samples)


def draw_prob(rho):
    tot = 0.0
    for l, m, _, _ in samples:
        tot += sum(poisson(l, k) * poisson(m, k) * tau(k, k, l, m, rho) for k in range(11))
    return tot / len(samples)


print()
print(f'Matches        : {len(samples)}')
print(f'Best rho       : {best:.3f}')
print(f'Draws observed : {observed_draws:.4f}')
print(f'Draws rho=0    : {draw_prob(0.0):.4f}')
print(f'Draws rho=best : {draw_prob(best):.4f}')
print(f'Log-lik gain   : {loglik(best) - loglik(0.0):.1f}')
