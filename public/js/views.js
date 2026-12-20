// BPL Turf Cricket Tournament - Public View Panel (Players & Spectators)
import {
  computePointsTable,
  computeTournamentStats,
  formatNRR,
  formatRate,
  getMatchSummary,
  getTeamById,
  getTeamShort
} from './engine.js';

export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function teamAvatar(team, size = '') {
  const bg = team?.color || '#10b981';
  const short = getTeamShort(team);
  return `<span class="team-avatar ${size}" style="background:${esc(bg)}">${esc(short)}</span>`;
}

function statusBadge(match) {
  if (match.status === 'live') return `<span class="badge badge-live">Live</span>`;
  if (match.status === 'completed') return `<span class="badge badge-completed">Completed</span>`;
  if ((match.stage || '').toLowerCase() === 'final') return `<span class="badge badge-final">Final</span>`;
  return `<span class="badge badge-upcoming">Upcoming</span>`;
}

function renderBallPills(balls) {
  if (!balls || !balls.length) {
    return `<span style="color:var(--text-3);font-size:0.8rem;">No deliveries bowled yet.</span>`;
  }
  return balls
    .map((b) => `<span class="ball-pill ${esc(b.kind)}" title="${esc(b.commentary || b.label)}">${esc(b.label)}</span>`)
    .join('');
}

function renderMatchCard(match, state) {
  const summary = getMatchSummary(match, state);
  const { teamA, teamB, inn1, inn2, statusLine } = summary;

  // Map scores to Team A / Team B visually
  const scoreFor = (teamId) => {
    if (inn1 && inn1.battingTeamId === teamId) {
      return `${inn1.totalRuns}/${inn1.wickets}<small>(${inn1.oversText})</small>`;
    }
    if (inn2 && inn2.battingTeamId === teamId) {
      return `${inn2.totalRuns}/${inn2.wickets}<small>(${inn2.oversText})</small>`;
    }
    return `<small style="color:var(--text-3);">${match.status === 'upcoming' ? 'Yet to bat' : '—'}</small>`;
  };

  return `
    <article class="match-card ${match.status === 'live' ? 'live' : ''}" data-open-match="${esc(match.id)}">
      <div class="match-card-head">
        <span><strong>M${esc(match.matchNumber)}</strong> · ${esc(match.label || match.stage || 'League')} · ${esc(match.overs)} ov</span>
        ${statusBadge(match)}
      </div>
      <div class="match-card-row">
        <div class="match-card-team">
          ${teamAvatar(teamA, 'sm')}
          <span>${esc(teamA?.name || 'Team A')}</span>
        </div>
        <div class="match-card-score">${scoreFor(match.teamAId)}</div>
      </div>
      <div class="match-card-row">
        <div class="match-card-team">
          ${teamAvatar(teamB, 'sm')}
          <span>${esc(teamB?.name || 'Team B')}</span>
        </div>
        <div class="match-card-score">${scoreFor(match.teamBId)}</div>
      </div>
      <div class="match-card-foot">
        <span>${esc(statusLine)}</span>
        <span style="color:var(--text-2);font-weight:500;">Scorecard →</span>
      </div>
    </article>
  `;
}

function renderInningsScorecard(inn, label, isLiveCurrent) {
  if (!inn) {
    return `<div class="empty-state"><p>This innings has not started yet.</p></div>`;
  }

  const battingRows = inn.batters.length
    ? inn.batters
        .map(
          (b) => `
          <tr>
            <td>
              <span class="batter-name ${b.isStriker ? 'striker' : ''}">
                ${esc(b.name)}${b.isStriker ? ' *' : b.isNonStriker ? '' : ''}
              </span>
              <span class="dismissal-text">${esc(b.isOut ? b.dismissal : b.onCrease ? 'batting' : 'not out')}</span>
            </td>
            <td class="num"><strong>${b.runs}</strong></td>
            <td class="num">${b.balls}</td>
            <td class="num">${b.fours}</td>
            <td class="num">${b.sixes}</td>
            <td class="num">${formatRate(b.sr)}</td>
          </tr>
        `
        )
        .join('')
    : `<tr><td colspan="6" style="color:var(--text-3);text-align:center;">No batting entries yet.</td></tr>`;

  const bowlingRows = inn.bowlers.length
    ? inn.bowlers
        .map(
          (bw) => `
          <tr>
            <td><strong>${esc(bw.name)}</strong>${bw.playerId === inn.bowlerId && isLiveCurrent ? ' <span class="badge badge-live" style="font-size:0.6rem;padding:1px 6px;">Bowling</span>' : ''}</td>
            <td class="num">${esc(bw.oversText)}</td>
            <td class="num">${bw.maidens}</td>
            <td class="num">${bw.runs}</td>
            <td class="num"><strong>${bw.wickets}</strong></td>
            <td class="num">${formatRate(bw.econ)}</td>
          </tr>
        `
        )
        .join('')
    : `<tr><td colspan="6" style="color:var(--text-3);text-align:center;">No bowling entries yet.</td></tr>`;

  const extrasDetail = inn.manualMode
    ? ''
    : ` (WD ${inn.extras.wide}, NB ${inn.extras.noball}, B ${inn.extras.bye}, LB ${inn.extras.legbye})`;

  const fowHtml = inn.fow.length
    ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">
        ${inn.fow
          .map(
            (f) => `<span class="badge badge-muted" style="text-transform:none;font-size:0.76rem;padding:5px 9px;">
              <strong>${f.wicketNo}-${f.runs}</strong>&nbsp;${esc(f.playerName)} (${esc(f.overText)})
            </span>`
          )
          .join('')}
      </div>`
    : `<span style="color:var(--text-3);font-size:0.82rem;">No wickets fallen.</span>`;

  const dnbHtml = inn.didNotBat.length
    ? `<p style="font-size:0.82rem;color:var(--text-2);margin:10px 0 0;"><strong>Yet to bat:</strong> ${inn.didNotBat.map((p) => esc(p.name)).join(', ')}</p>`
    : '';

  const oversHtml = inn.overSummaries.length
    ? inn.overSummaries
        .slice()
        .reverse()
        .map(
          (ov) => `
          <div class="over-row">
            <div class="over-num">Over ${ov.overNum}<small>${esc(ov.bowlerName || 'Bowler')}</small></div>
            <div class="ball-strip">${renderBallPills(ov.balls)}</div>
            <div class="over-runs">${ov.runs} run${ov.runs === 1 ? '' : 's'}${ov.wickets ? ` · ${ov.wickets}W` : ''}</div>
          </div>
        `
        )
        .join('')
    : '';

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-header">
        <div class="card-title">
          ${teamAvatar(inn.battingTeam, 'sm')}
          <span>${esc(inn.battingTeam?.name || label)} Innings</span>
        </div>
        <div class="tabular" style="font-family:var(--font-display);font-weight:800;font-size:1.18rem;">
          ${inn.totalRuns}/${inn.wickets}
          <span style="color:var(--text-2);font-size:0.85rem;font-weight:600;">(${esc(inn.oversText)} ov · RR ${formatRate(inn.crr)})</span>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Batter</th>
              <th class="num">R</th>
              <th class="num">B</th>
              <th class="num">4s</th>
              <th class="num">6s</th>
              <th class="num">SR</th>
            </tr>
          </thead>
          <tbody>
            ${battingRows}
            <tr>
              <td><strong>Extras</strong><span class="dismissal-text">${esc(extrasDetail)}</span></td>
              <td class="num"><strong>${inn.extras.total}</strong></td>
              <td colspan="4"></td>
            </tr>
            <tr style="background:rgba(16,185,129,0.08);">
              <td><strong>Total</strong><span class="dismissal-text">${inn.wickets} wickets · ${esc(inn.oversText)} overs</span></td>
              <td class="num" style="font-family:var(--font-display);font-weight:800;font-size:1.05rem;">${inn.totalRuns}/${inn.wickets}</td>
              <td colspan="4" class="num" style="color:var(--text-2);font-size:0.8rem;">CRR ${formatRate(inn.crr)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      ${dnbHtml}
    </div>

    <div class="grid-2" style="margin-bottom:14px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🎯 Bowling — ${esc(inn.bowlingTeam?.name || 'Bowling')}</h3>
        </div>
        <div class="table-wrap">
          <table class="data-table" style="min-width:340px;">
            <thead>
              <tr>
                <th>Bowler</th>
                <th class="num">O</th>
                <th class="num">M</th>
                <th class="num">R</th>
                <th class="num">W</th>
                <th class="num">Econ</th>
              </tr>
            </thead>
            <tbody>${bowlingRows}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📉 Fall of Wickets</h3>
        </div>
        ${fowHtml}
        ${inn.partnership.runs > 0 || inn.partnership.balls > 0 ? `<p style="margin:14px 0 0;font-size:0.82rem;color:var(--emerald-bright);"><strong>Current Partnership:</strong> ${inn.partnership.runs} runs (${inn.partnership.balls} balls)</p>` : ''}
      </div>
    </div>

    ${oversHtml ? `<div class="card"><div class="card-header"><h3 class="card-title">Over-by-Over Summary</h3></div>${oversHtml}</div>` : ''}
  `;
}

export function renderFullScorecard(match, state, ui) {
  const summary = getMatchSummary(match, state);
  const { teamA, teamB, inn1, inn2, target, rrr, statusLine } = summary;
  const activeInnIdx = ui.scorecardInnings === 1 && inn2 ? 1 : inn2 && match.status === 'live' && ui.scorecardInnings === null ? 1 : 0;
  const activeInn = activeInnIdx === 1 ? inn2 : inn1;
  const currentLiveInn = match.status === 'live' ? (match.currentInnings === 1 ? inn2 : inn1) : null;

  const sideScore = (teamId, alignRight = false) => {
    const team = getTeamById(state, teamId);
    const inn = inn1?.battingTeamId === teamId ? inn1 : inn2?.battingTeamId === teamId ? inn2 : null;
    const isBatting = match.status === 'live' && currentLiveInn?.battingTeamId === teamId;
    return `
      <div class="hero-team ${alignRight ? 'right' : ''}">
        ${teamAvatar(team, 'lg')}
        <div class="hero-team-info">
          <span class="hero-team-name ${isBatting ? 'batting' : ''}">${esc(team?.name || 'TBD')}${isBatting ? ' 🏏' : ''}</span>
          <div class="hero-score-group">
            ${
              inn
                ? `<span class="hero-score ${isBatting || !currentLiveInn ? '' : 'inactive'}">${inn.totalRuns}/${inn.wickets}</span>
                   <span class="hero-overs">${esc(inn.oversText)} / ${esc(inn.maxOvers)} ov</span>`
                : `<span class="hero-score inactive">Yet to bat</span>`
            }
          </div>
        </div>
      </div>
    `;
  };

  const recentBalls = currentLiveInn?.recentBalls || inn2?.recentBalls || inn1?.recentBalls || [];

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
      <button type="button" class="btn btn-ghost btn-sm" data-nav="view/matches">← All Matches</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${match.status !== 'upcoming' ? `<span class="badge badge-muted">Match #${esc(match.matchNumber)} · ${esc(match.overs)} Overs</span>` : ''}
        ${currentLiveInn?.freeHitNext ? `<span class="badge badge-freehit">⚡ FREE HIT</span>` : ''}
      </div>
    </div>

    <section class="hero-scoreboard">
      <div class="hero-top">
        <div class="hero-match-meta">
          ${statusBadge(match)}
          <span><strong>Match ${esc(match.matchNumber)}</strong> · ${esc(match.label || match.stage)}</span>
          <span>· ${esc(match.venue || 'Main Turf')}</span>
          ${match.dateTime ? `<span>· ${esc(match.dateTime)}</span>` : ''}
        </div>
        ${match.manOfTheMatch ? `<span class="badge badge-final">🏅 POTM: ${esc(match.manOfTheMatch)}</span>` : ''}
      </div>

      <div class="hero-teams">
        ${sideScore(match.teamAId, false)}
        <div class="hero-vs">VS</div>
        ${sideScore(match.teamBId, true)}
      </div>

      <div class="hero-status-bar">
        <span class="hero-status-text">${esc(statusLine)}</span>
        <div class="hero-rates">
          ${target !== null && inn2 ? `<span>Target <strong>${target}</strong></span>` : ''}
          ${currentLiveInn ? `<span>CRR <strong>${formatRate(currentLiveInn.crr)}</strong></span>` : ''}
          ${rrr !== null ? `<span>RRR <strong>${formatRate(rrr)}</strong></span>` : ''}
        </div>
      </div>

      ${
        recentBalls.length
          ? `<div style="margin-top:14px;">
               <div style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em;color:var(--text-2);font-weight:700;margin-bottom:6px;">Recent Balls</div>
               <div class="ball-strip">${renderBallPills(recentBalls)}</div>
             </div>`
          : ''
      }
    </section>

    ${
      match.status === 'upcoming'
        ? `<div class="empty-state">
             <div style="font-size:2rem;">🏏</div>
             <h3>Match Not Started Yet</h3>
             <p>${esc(teamA?.name || 'Team A')} vs ${esc(teamB?.name || 'Team B')} · ${esc(match.overs)} overs match scheduled for ${esc(match.dateTime || 'soon')}.</p>
           </div>`
        : `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
            <div class="filter-pills">
              ${
                inn1
                  ? `<button type="button" class="filter-pill ${activeInnIdx === 0 ? 'active' : ''}" data-sc-inn="0">
                      1st Inn · ${esc(inn1.battingTeam?.shortName || inn1.battingTeam?.name || 'Team')} (${inn1.totalRuns}/${inn1.wickets})
                    </button>`
                  : ''
              }
              ${
                inn2
                  ? `<button type="button" class="filter-pill ${activeInnIdx === 1 ? 'active' : ''}" data-sc-inn="1">
                      2nd Inn · ${esc(inn2.battingTeam?.shortName || inn2.battingTeam?.name || 'Team')} (${inn2.totalRuns}/${inn2.wickets})
                    </button>`
                  : ''
              }
            </div>
          </div>
          ${renderInningsScorecard(activeInn, activeInnIdx === 1 ? '2nd Innings' : '1st Innings', match.status === 'live' && match.currentInnings === activeInnIdx)}
        `
    }
  `;
}

export function renderViewLive(state, ui) {
  const matches = state.matches || [];
  const liveMatches = matches.filter((m) => m.status === 'live');
  const completedMatches = matches.filter((m) => m.status === 'completed').sort((a, b) => (b.matchNumber || 0) - (a.matchNumber || 0));
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming').sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  let featured = null;
  if (ui.selectedMatchId) {
    featured = matches.find((m) => m.id === ui.selectedMatchId) || null;
  }
  if (!featured) {
    featured = liveMatches[0] || completedMatches[0] || upcomingMatches[0] || null;
  }

  const pts = computePointsTable(state, { includePlayoffs: false }).slice(0, 6);

  return `
    ${
      state.settings?.showDemoBanner
        ? `<div class="alert-banner alert-info">
             <span>👋 <strong>Welcome to ${esc(state.tournament?.name || 'BPL')}!</strong> Sample data is pre-loaded so you can explore live scorecards, points table & match history. Open <strong>Admin</strong> (default PIN: <code>bpl2026</code>) to edit teams, players, or start your real tournament.</span>
           </div>`
        : ''
    }

    <div class="grid-4" style="margin-bottom:18px;">
      <div class="stat-tile">
        <div class="stat-label">Teams</div>
        <div class="stat-value">${(state.teams || []).length}</div>
        <div class="stat-sub">Competing squads</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Matches</div>
        <div class="stat-value">${completedMatches.length}<span style="color:var(--text-3);font-size:1rem;"> / ${matches.length}</span></div>
        <div class="stat-sub">Completed · ${upcomingMatches.length} upcoming</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Live Now</div>
        <div class="stat-value" style="color:${liveMatches.length ? '#fca5a5' : 'var(--text-2)'};">${liveMatches.length}</div>
        <div class="stat-sub">${liveMatches.length ? 'Real-time updates on' : 'No live match'}</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Table Leader</div>
        <div class="stat-value" style="font-size:1.18rem;color:var(--gold-bright);">${pts[0] ? esc(pts[0].team?.name) : '—'}</div>
        <div class="stat-sub">${pts[0] ? `${pts[0].points} pts · NRR ${formatNRR(pts[0].nrr)}` : 'No results yet'}</div>
      </div>
    </div>

    ${
      liveMatches.length > 1
        ? `<div class="filter-pills" style="margin-bottom:12px;">
             ${liveMatches
               .map(
                 (m) => `<button type="button" class="filter-pill ${featured?.id === m.id ? 'active' : ''}" data-open-match="${esc(m.id)}">
                   🔴 M${esc(m.matchNumber)}: ${esc(getTeamShort(getTeamById(state, m.teamAId)))} vs ${esc(getTeamShort(getTeamById(state, m.teamBId)))}
                 </button>`
               )
               .join('')}
           </div>`
        : ''
    }

    ${featured ? renderFullScorecard(featured, state, ui) : `<div class="empty-state"><h3>No Matches Scheduled Yet</h3><p>Head to the Admin Panel to add teams and generate your 13-match schedule.</p></div>`}

    <div class="grid-2" style="margin-top:20px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🏆 Points Table Snapshot</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="view/points">Full Table →</button>
        </div>
        <div class="table-wrap">
          <table class="data-table" style="min-width:340px;">
            <thead>
              <tr>
                <th>#</th>
                <th>Team</th>
                <th class="num">P</th>
                <th class="num">W</th>
                <th class="num">Pts</th>
                <th class="num">NRR</th>
              </tr>
            </thead>
            <tbody>
              ${pts
                .map(
                  (r) => `
                  <tr class="${r.rank <= (state.settings?.qualifyCount || 4) ? 'qualify-row' : ''}">
                    <td><strong>${r.rank}</strong></td>
                    <td><div style="display:flex;align-items:center;gap:8px;">${teamAvatar(r.team, 'sm')}<strong>${esc(r.team?.name)}</strong></div></td>
                    <td class="num">${r.played}</td>
                    <td class="num">${r.won}</td>
                    <td class="num pts-cell">${r.points}</td>
                    <td class="num ${r.nrr >= 0 ? 'nrr-pos' : 'nrr-neg'}">${formatNRR(r.nrr)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📅 Next & Recent Matches</h3>
          <button type="button" class="btn btn-ghost btn-sm" data-nav="view/matches">All Matches →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${[...upcomingMatches.slice(0, 2), ...completedMatches.slice(0, 2)]
            .map((m) => renderMatchCard(m, state))
            .join('') || `<p style="color:var(--text-3);">No matches yet.</p>`}
        </div>
      </div>
    </div>
  `;
}

export function renderViewPoints(state, ui) {
  const groupFilter = ui.pointsGroup || 'ALL';
  const includePlayoffs = Boolean(ui.pointsIncludePlayoffs);
  const rows = computePointsTable(state, { group: groupFilter, includePlayoffs });
  const groups = Array.from(new Set((state.teams || []).map((t) => t.group).filter(Boolean))).sort();
  const qualifyCount = groupFilter === 'ALL' ? Number(state.settings?.qualifyCount || 4) : 2;

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Points Table & NRR</h1>
        <p class="section-sub">Standings update automatically after every completed match · Win ${state.settings?.winPoints ?? 2} pts · Tie/NR ${state.settings?.tiePoints ?? 1} pt</p>
      </div>
      <div class="filter-pills">
        <button type="button" class="filter-pill ${groupFilter === 'ALL' ? 'active' : ''}" data-pts-group="ALL">All Teams</button>
        ${groups.map((g) => `<button type="button" class="filter-pill ${groupFilter === g ? 'active' : ''}" data-pts-group="${esc(g)}">Group ${esc(g)}</button>`).join('')}
        <button type="button" class="filter-pill ${includePlayoffs ? 'active' : ''}" data-pts-playoffs="toggle">${includePlayoffs ? '✓ Playoffs Included' : 'League Only'}</button>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Pos</th>
              <th>Team</th>
              <th class="num">P</th>
              <th class="num">W</th>
              <th class="num">L</th>
              <th class="num">T/NR</th>
              <th class="num">Pts</th>
              <th class="num">NRR</th>
              <th>Runs For / Agst</th>
              <th>Form</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
                <tr class="${r.rank <= qualifyCount ? 'qualify-row' : ''} ${r.rank === qualifyCount ? 'qualify-cut' : ''}">
                  <td><strong>${r.rank}</strong></td>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      ${teamAvatar(r.team, 'sm')}
                      <div>
                        <strong>${esc(r.team?.name)}</strong>
                        ${r.team?.group ? `<span style="display:block;font-size:0.72rem;color:var(--text-3);">Group ${esc(r.team.group)}</span>` : ''}
                      </div>
                    </div>
                  </td>
                  <td class="num">${r.played}</td>
                  <td class="num" style="color:var(--emerald-bright);font-weight:700;">${r.won}</td>
                  <td class="num">${r.lost}</td>
                  <td class="num">${r.tied + r.nr}</td>
                  <td class="num pts-cell">${r.points}</td>
                  <td class="num ${r.nrr >= 0 ? 'nrr-pos' : 'nrr-neg'}">${formatNRR(r.nrr)}</td>
                  <td style="font-size:0.8rem;color:var(--text-2);font-variant-numeric:tabular-nums;">
                    ${r.runsFor}/${r.oversFor.toFixed(1)} · ${r.runsAgainst}/${r.oversAgainst.toFixed(1)}
                  </td>
                  <td>
                    <div class="form-dots">
                      ${r.form.length ? r.form.map((f) => `<span class="form-dot ${f}">${f}</span>`).join('') : `<span style="color:var(--text-3);font-size:0.78rem;">—</span>`}
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div style="margin-top:12px;font-size:0.78rem;color:var(--text-3);display:flex;flex-wrap:wrap;gap:16px;">
        <span>🟢 Green bar indicates top ${qualifyCount} qualification zone</span>
        <span>ℹ️ NRR counts full quota overs whenever a team is bowled out (standard ICC rule).</span>
      </div>
    </div>
  `;
}

export function renderViewMatches(state, ui) {
  const filter = ui.matchFilter || 'all';
  const all = [...(state.matches || [])].sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));
  const filtered = all.filter((m) => (filter === 'all' ? true : m.status === filter));

  const counts = {
    all: all.length,
    live: all.filter((m) => m.status === 'live').length,
    upcoming: all.filter((m) => m.status === 'upcoming').length,
    completed: all.filter((m) => m.status === 'completed').length
  };

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Matches & History</h1>
        <p class="section-sub">Tap any match card to inspect full batting & bowling scorecards, fall of wickets, and over-by-over summary.</p>
      </div>
      <div class="filter-pills">
        <button type="button" class="filter-pill ${filter === 'all' ? 'active' : ''}" data-match-filter="all">All (${counts.all})</button>
        <button type="button" class="filter-pill ${filter === 'live' ? 'active' : ''}" data-match-filter="live">🔴 Live (${counts.live})</button>
        <button type="button" class="filter-pill ${filter === 'upcoming' ? 'active' : ''}" data-match-filter="upcoming">Upcoming (${counts.upcoming})</button>
        <button type="button" class="filter-pill ${filter === 'completed' ? 'active' : ''}" data-match-filter="completed">Completed (${counts.completed})</button>
      </div>
    </div>

    ${
      filtered.length
        ? `<div class="grid-2">${filtered.map((m) => renderMatchCard(m, state)).join('')}</div>`
        : `<div class="empty-state"><h3>No ${esc(filter)} matches</h3><p>Check another filter or create fixtures from the Admin Panel.</p></div>`
    }
  `;
}

export function renderViewStats(state) {
  const { batters, bowlers, mostSixes } = computeTournamentStats(state);
  const orange = batters[0];
  const purple = bowlers[0];
  const sixKing = mostSixes[0];

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Teams & Top Performers</h1>
        <p class="section-sub">Orange Cap, Purple Cap, Sixes King & full squad rosters for all ${(state.teams || []).length} teams.</p>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:18px;">
      <div class="cap-card cap-orange">
        <div>
          <span class="badge" style="background:rgba(245,158,11,0.22);color:var(--gold-bright);">🧢 Orange Cap</span>
          <h3 style="margin:8px 0 2px;font-family:var(--font-display);">${orange ? esc(orange.name) : '—'}</h3>
          <span style="font-size:0.8rem;color:var(--text-2);">${orange ? `${esc(orange.team?.name)} · SR ${formatRate(orange.sr)}` : 'No runs yet'}</span>
        </div>
        <div class="cap-big" style="color:var(--gold-bright);">${orange ? orange.runs : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">RUNS</small></div>
      </div>

      <div class="cap-card cap-purple">
        <div>
          <span class="badge" style="background:rgba(167,139,250,0.25);color:#ddd6fe;">🎯 Purple Cap</span>
          <h3 style="margin:8px 0 2px;font-family:var(--font-display);">${purple ? esc(purple.name) : '—'}</h3>
          <span style="font-size:0.8rem;color:var(--text-2);">${purple ? `${esc(purple.team?.name)} · Econ ${formatRate(purple.econ)}` : 'No wickets yet'}</span>
        </div>
        <div class="cap-big" style="color:#c4b5fd;">${purple ? purple.wickets : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">WKTS</small></div>
      </div>

      <div class="cap-card cap-six">
        <div>
          <span class="badge" style="background:rgba(56,189,248,0.22);color:#7dd3fc;">💥 Sixes King</span>
          <h3 style="margin:8px 0 2px;font-family:var(--font-display);">${sixKing ? esc(sixKing.name) : '—'}</h3>
          <span style="font-size:0.8rem;color:var(--text-2);">${sixKing ? `${esc(sixKing.team?.name)} · ${sixKing.fours} fours` : 'No sixes yet'}</span>
        </div>
        <div class="cap-big" style="color:#7dd3fc;">${sixKing ? sixKing.sixes : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">SIXES</small></div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:22px;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">🏏 Top Run Scorers</h3></div>
        <div class="table-wrap">
          <table class="data-table" style="min-width:340px;">
            <thead>
              <tr><th>Player</th><th class="num">Inn</th><th class="num">Runs</th><th class="num">4s/6s</th><th class="num">SR</th></tr>
            </thead>
            <tbody>
              ${
                batters.slice(0, 8).length
                  ? batters
                      .slice(0, 8)
                      .map(
                        (b) => `<tr>
                          <td><strong>${esc(b.name)}</strong><span class="dismissal-text">${esc(b.team?.name)}</span></td>
                          <td class="num">${b.innings}</td>
                          <td class="num"><strong>${b.runs}</strong></td>
                          <td class="num">${b.fours}/${b.sixes}</td>
                          <td class="num">${formatRate(b.sr)}</td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="5" style="text-align:center;color:var(--text-3);">No stats recorded yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">🔥 Top Wicket Takers</h3></div>
        <div class="table-wrap">
          <table class="data-table" style="min-width:340px;">
            <thead>
              <tr><th>Bowler</th><th class="num">Ov</th><th class="num">Wkts</th><th class="num">Best</th><th class="num">Econ</th></tr>
            </thead>
            <tbody>
              ${
                bowlers.slice(0, 8).length
                  ? bowlers
                      .slice(0, 8)
                      .map(
                        (bw) => `<tr>
                          <td><strong>${esc(bw.name)}</strong><span class="dismissal-text">${esc(bw.team?.name)}</span></td>
                          <td class="num">${esc(bw.oversText)}</td>
                          <td class="num"><strong>${bw.wickets}</strong></td>
                          <td class="num">${esc(bw.bestText)}</td>
                          <td class="num">${formatRate(bw.econ)}</td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="5" style="text-align:center;color:var(--text-3);">No bowling stats recorded yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="section-header">
      <div>
        <h2 class="section-title" style="font-size:1.2rem;">Tournament Squads</h2>
        <p class="section-sub">All registered teams and player rosters</p>
      </div>
    </div>

    <div class="grid-3">
      ${(state.teams || [])
        .map(
          (t) => `
          <div class="card">
            <div class="card-header">
              <div style="display:flex;align-items:center;gap:10px;">
                ${teamAvatar(t)}
                <div>
                  <h3 class="card-title" style="font-size:1rem;">${esc(t.name)}</h3>
                  <span style="font-size:0.74rem;color:var(--text-2);">Group ${esc(t.group || 'A')} · ${(t.players || []).length} players</span>
                </div>
              </div>
            </div>
            <div>
              ${
                (t.players || []).length
                  ? t.players
                      .map(
                        (p) => `<div class="player-chip">
                          <span><strong>${esc(p.name)}</strong>${t.captain === p.name ? ' <span style="color:var(--gold-bright);font-size:0.72rem;">(C)</span>' : ''}</span>
                          <span style="font-size:0.72rem;color:var(--text-2);">${esc(p.role || 'Player')}</span>
                        </div>`
                      )
                      .join('')
                  : `<p style="color:var(--text-3);font-size:0.84rem;">No players added yet.</p>`
              }
            </div>
          </div>
        `
        )
        .join('')}
    </div>
  `;
}
