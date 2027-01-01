// BPL Turf Cricket Tournament - Public View Panel (Players & Spectators)
import {
  computePlayerOfTheMatch,
  computePointsTable,
  computeTournamentStats,
  formatNRR,
  formatRate,
  getMatchSlotLabel,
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

export function resolveMediaUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/media/')) {
    const base = (window.BPL_CONFIG?.API_BASE || '').trim().replace(/\/+$/, '');
    return `${base}${trimmed}`;
  }
  return trimmed;
}

export function isSafeImageUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed) ||
    /^https:\/\//i.test(trimmed) ||
    /^http:\/\//i.test(trimmed) ||
    trimmed.startsWith('/')
  );
}

export function teamAvatar(team, size = '') {
  if (isSafeImageUrl(team?.logo)) {
    return `<img class="team-avatar team-logo-img ${size}" src="${esc(resolveMediaUrl(team.logo))}" alt="${esc(team.name || 'Team')}" loading="lazy" decoding="async" />`;
  }
  const bg = team?.color || '#009270';
  const short = getTeamShort(team);
  return `<span class="team-avatar ${size}" style="background:${esc(bg)}">${esc(short)}</span>`;
}

export function playerAvatar(photo, name, size = 'sm') {
  if (isSafeImageUrl(photo)) {
    return `<img class="player-avatar ${size}" src="${esc(resolveMediaUrl(photo))}" alt="${esc(name || 'Player')}" loading="lazy" decoding="async" />`;
  }
  const initials = String(name || 'P')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'P';
  return `<span class="player-avatar player-avatar-fallback ${size}">${esc(initials)}</span>`;
}

function statusBadge(match) {
  if (match.status === 'live') return `<span class="badge badge-live">Live</span>`;
  if (match.status === 'completed') return `<span class="badge badge-completed">Completed</span>`;
  if ((match.stage || '').toLowerCase() === 'final') return `<span class="badge badge-final">Final</span>`;
  return `<span class="badge badge-upcoming">Upcoming</span>`;
}

export function renderBallPills(balls, showOverMarks = false) {
  if (!balls || !balls.length) {
    return `<span style="color:var(--text-3);font-size:0.8rem;">No deliveries bowled yet.</span>`;
  }
  return balls
    .map((b) => {
      const pill = `<span class="ball-pill ${esc(b.kind)}" title="${esc(b.commentary || b.label)}">${esc(b.label)}</span>`;
      if (showOverMarks && b.overEnded) {
        return `${pill}<span class="over-divider" title="End of Over ${esc(b.overNum)}"><span class="over-divider-line"></span><span class="over-divider-tag">Ov ${esc(b.overNum)}</span></span>`;
      }
      return pill;
    })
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
          <span>${esc(teamA?.name || getMatchSlotLabel(match, 'A'))}</span>
        </div>
        <div class="match-card-score">${scoreFor(match.teamAId)}</div>
      </div>
      <div class="match-card-row">
        <div class="match-card-team">
          ${teamAvatar(teamB, 'sm')}
          <span>${esc(teamB?.name || getMatchSlotLabel(match, 'B'))}</span>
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
              <div class="player-cell">
                ${playerAvatar(b.photo, b.name, 'sm')}
                <div>
                  <span class="batter-name ${b.isStriker ? 'striker' : ''}">
                    ${esc(b.name)}${b.isStriker ? ' *' : ''}
                  </span>
                  <span class="dismissal-text">${esc(b.isOut ? b.dismissal : b.onCrease ? 'batting' : 'not out')}</span>
                </div>
              </div>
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
            <td>
              <div class="player-cell">
                ${playerAvatar(bw.photo, bw.name, 'sm')}
                <div>
                  <strong>${esc(bw.name)}</strong>${bw.playerId === inn.bowlerId && isLiveCurrent ? ' <span class="badge badge-live" style="font-size:0.6rem;padding:1px 6px;margin-left:4px;">Bowling</span>' : ''}
                </div>
              </div>
            </td>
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
        <table class="data-table scorecard-table">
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
              <td><strong>Total</strong><span class="dismissal-text">${inn.wickets} wkts · ${esc(inn.oversText)} ov</span></td>
              <td class="num" style="font-family:var(--font-display);font-weight:800;font-size:0.98rem;white-space:nowrap;">${inn.totalRuns}/${inn.wickets}</td>
              <td colspan="4" class="num" style="color:var(--text-2);font-size:0.78rem;white-space:nowrap;">CRR ${formatRate(inn.crr)}</td>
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
          <table class="data-table scorecard-table">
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

    ${
      oversHtml
        ? `<div class="match-quick-links" style="margin-top:0;">
             <button type="button" class="btn btn-secondary btn-sm" data-match-tab="overs">⏱ View Over-by-Over Timeline →</button>
           </div>`
        : ''
    }
  `;
}

function renderLiveOverviewCard(match, state) {
  const summary = getMatchSummary(match, state);
  const { teamA, teamB, inn1, inn2, target, rrr, statusLine } = summary;
  const currentLiveInn = match.status === 'live' ? (match.currentInnings === 1 ? inn2 : inn1) : null;

  const scoreFor = (teamId) => {
    const inn = inn1?.battingTeamId === teamId ? inn1 : inn2?.battingTeamId === teamId ? inn2 : null;
    if (inn) {
      const isBat = currentLiveInn?.battingTeamId === teamId;
      return `<span class="ov-score ${isBat ? 'active' : ''}">${inn.totalRuns}/${inn.wickets} <small>(${esc(inn.oversText)})</small></span>`;
    }
    return `<span class="ov-score muted">${match.status === 'upcoming' ? 'Yet to bat' : '—'}</span>`;
  };

  return `
    <article class="live-overview-card ${match.status === 'live' ? 'is-live' : ''}" data-open-match="${esc(match.id)}" role="button" tabindex="0">
      <div class="live-ov-head">
        <div class="live-ov-meta">
          ${statusBadge(match)}
          <span><strong>Match ${esc(match.matchNumber)}</strong> · ${esc(match.label || match.stage || 'League')} · ${esc(match.overs)} ov</span>
        </div>
        ${match.venue ? `<span class="live-ov-venue">${esc(match.venue)}</span>` : ''}
      </div>

      <div class="live-ov-teams">
        <div class="live-ov-team-row">
          <div class="live-ov-team-left">
            ${teamAvatar(teamA, 'sm')}
            <span class="live-ov-team-name ${currentLiveInn?.battingTeamId === match.teamAId ? 'batting' : ''}">${esc(teamA?.name || getMatchSlotLabel(match, 'A'))}${currentLiveInn?.battingTeamId === match.teamAId ? ' *' : ''}</span>
          </div>
          ${scoreFor(match.teamAId)}
        </div>
        <div class="live-ov-team-row">
          <div class="live-ov-team-left">
            ${teamAvatar(teamB, 'sm')}
            <span class="live-ov-team-name ${currentLiveInn?.battingTeamId === match.teamBId ? 'batting' : ''}">${esc(teamB?.name || getMatchSlotLabel(match, 'B'))}${currentLiveInn?.battingTeamId === match.teamBId ? ' *' : ''}</span>
          </div>
          ${scoreFor(match.teamBId)}
        </div>
      </div>

      <div class="live-ov-status">
        <span class="live-ov-status-text">${esc(statusLine)}</span>
        <div class="live-ov-rates">
          ${target !== null && inn2 ? `<span>Target <strong>${target}</strong></span>` : ''}
          ${currentLiveInn ? `<span>CRR <strong>${formatRate(currentLiveInn.crr)}</strong></span>` : ''}
          ${rrr !== null ? `<span>RRR <strong>${formatRate(rrr)}</strong></span>` : ''}
        </div>
      </div>

      <div class="live-ov-foot">
        <span>Live · Scorecard · Squads · Overs</span>
        <span class="live-ov-cta">Open →</span>
      </div>
    </article>
  `;
}

function renderMatchTabBar(activeTab) {
  const tabs = [
    { key: 'live', label: 'Live' },
    { key: 'scorecard', label: 'Scorecard' },
    { key: 'squads', label: 'Squads' },
    { key: 'overs', label: 'Overs' }
  ];
  return `
    <div class="match-tabs" role="tablist" aria-label="Match Details">
      ${tabs
        .map(
          (t) => `<button type="button" role="tab" aria-selected="${activeTab === t.key ? 'true' : 'false'}" class="match-tab-btn ${activeTab === t.key ? 'active' : ''}" data-match-tab="${t.key}">${t.label}</button>`
        )
        .join('')}
    </div>
  `;
}

function formatCommentaryText(item) {
  if (item.commentary && item.commentary.trim()) {
    return esc(item.commentary.trim());
  }
  if (item.isWicket) {
    if (item.wicketType === 'retired') {
      return `<strong>RETIRED HURT.</strong> ${esc(item.outPlayerName || item.strikerName)} walks off.`;
    }
    return `<strong class="comm-hl-w">OUT!</strong> ${esc(item.outPlayerName || item.strikerName)} ${esc(item.dismissal || 'out')}.`;
  }
  if (item.extraType === 'wide') {
    return `<strong class="comm-hl-x">Wide.</strong> ${item.runs === 1 ? '1 extra run.' : `${item.runs} runs (wide).`}`;
  }
  if (item.extraType === 'noball') {
    return `<strong class="comm-hl-x">No ball!</strong> ${
      item.runsOffBat > 0
        ? `${item.runsOffBat} off the bat plus extra (${item.runs} total).`
        : `${item.runs} extra run${item.runs === 1 ? '' : 's'}.`
    } Free hit next!`;
  }
  if (item.extraType === 'bye' || item.extraType === 'legbye') {
    const label = item.extraType === 'bye' ? 'Bye' : 'Leg bye';
    return `<strong class="comm-hl-x">${label}.</strong> ${item.runs} run${item.runs === 1 ? '' : 's'} taken.`;
  }
  if (item.runsOffBat === 6 || item.runs === 6) {
    return `<strong class="comm-hl-6">SIX!</strong> Smashed cleanly over the ropes!`;
  }
  if (item.runsOffBat === 4 || item.runs === 4) {
    return `<strong class="comm-hl-4">FOUR!</strong> Finds the boundary for four!`;
  }
  if (item.runs === 0) {
    return `<strong>no run.</strong> Tidy dot ball.`;
  }
  return `<strong>${item.runs} run${item.runs === 1 ? '' : 's'}.</strong>`;
}

function renderCommentaryCard(currentInn, ui) {
  const feed = currentInn?.commentaryFeed || [];
  const showAll = Boolean(ui?.showAllCommentary);
  const reversed = feed.slice().reverse();
  const visible = showAll ? reversed : reversed.slice(0, 24);
  const hasMore = reversed.length > 24;

  return `
    <div class="card comm-card" style="margin-bottom:14px;">
      <div class="card-header" style="margin-bottom:8px;">
        <h3 class="card-title" style="font-size:0.94rem;">🎙️ Commentary</h3>
        <button type="button" class="btn btn-ghost btn-sm" data-match-tab="overs">Overs Tab →</button>
      </div>
      ${
        visible.length
          ? `<div class="comm-list">
               ${visible
                 .map((item) => {
                   if (item.type === 'over_end') {
                     return `
                       <div class="comm-over-end">
                         <div class="comm-over-end-left">
                           <span class="comm-over-tag">END OF OVER ${item.overNum}</span>
                           <span class="comm-over-meta">${item.runs} run${item.runs === 1 ? '' : 's'}${item.wickets ? ` · ${item.wickets} wkt${item.wickets === 1 ? '' : 's'}` : ''} · ${esc(item.bowlerName || 'Bowler')}</span>
                         </div>
                         <div class="comm-over-end-right tabular">
                           <strong>${item.scoreRuns}/${item.scoreWickets}</strong>
                           <span>CRR ${formatRate(item.crr)}</span>
                         </div>
                       </div>
                     `;
                   }
                   return `
                     <div class="comm-row">
                       <div class="comm-ov-col">
                         <span class="comm-ov-num tabular">${esc(item.overBall)}</span>
                         <span class="ball-pill comm-ball-pill ${esc(item.kind)}">${esc(item.label)}</span>
                       </div>
                       <div class="comm-body">
                         <span class="comm-matchup">${esc(item.bowlerName)} to ${esc(item.strikerName)},</span>
                         ${formatCommentaryText(item)}
                       </div>
                     </div>
                   `;
                 })
                 .join('')}
             </div>
             ${
               hasMore
                 ? `<div style="margin-top:10px;text-align:center;">
                      <button type="button" class="btn btn-secondary btn-sm" data-toggle-commentary="1">
                        ${showAll ? 'Show Latest Only' : `Load Full Commentary (${reversed.length} updates)`}
                      </button>
                    </div>`
                 : ''
             }`
          : `<p style="color:var(--text-3);font-size:0.84rem;text-align:center;margin:12px 0;">Waiting for the first ball to be bowled…</p>`
      }
    </div>
  `;
}

function renderMatchLiveTab(match, summary, ui) {
  const { teamA, teamB, inn1, inn2 } = summary;
  const currentInn = match.status === 'live' ? (match.currentInnings === 1 ? inn2 : inn1) : inn2 || inn1;

  if (match.status === 'upcoming' || !currentInn) {
    return `
      <div class="empty-state">
        <div style="font-size:2rem;">🏏</div>
        <h3>Match Not Started Yet</h3>
        <p>${esc(teamA?.name || 'Team A')} vs ${esc(teamB?.name || 'Team B')} · ${esc(match.overs)} overs${match.dateTime ? ` · ${esc(match.dateTime)}` : ''}.</p>
        <button type="button" class="btn btn-primary btn-sm" data-match-tab="squads" style="margin-top:8px;">View Squads →</button>
      </div>
    `;
  }

  if (match.status === 'completed') {
    const autoPotm = computePlayerOfTheMatch(match, inn1, inn2, null);
    const potmName = match.manOfTheMatch || autoPotm?.name || '';
    const potmId = match.manOfTheMatch ? (match.manOfTheMatchId || (autoPotm?.name === match.manOfTheMatch ? autoPotm.playerId : null)) : autoPotm?.playerId || null;
    const potmPhoto = autoPotm && autoPotm.name === potmName ? autoPotm.photo : '';
    const potmTeam = autoPotm && autoPotm.name === potmName ? autoPotm.teamName : '';
    const potmSummary = match.manOfTheMatchSummary || (autoPotm && autoPotm.name === potmName ? autoPotm.summary : '');

    const allBat = [...(inn1?.batters || []), ...(inn2?.batters || [])].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, 3);
    const allBowl = [...(inn1?.bowlers || []), ...(inn2?.bowlers || [])].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3);
    return `
      ${
        potmName
          ? `<div class="potm-card ${potmId ? 'player-clickable' : ''}" ${potmId ? `data-open-player="${esc(potmId)}" role="button" tabindex="0"` : ''}>
               <div class="potm-left">
                 ${playerAvatar(potmPhoto, potmName, 'lg')}
                 <div style="min-width:0;">
                   <span class="potm-tag">🏅 Player of the Match</span>
                   <div class="potm-name">${esc(potmName)}</div>
                   <div class="potm-sub">${potmTeam ? `${esc(potmTeam)}${potmSummary ? ' · ' : ''}` : ''}${esc(potmSummary)}</div>
                 </div>
               </div>
             </div>`
          : ''
      }
      <div class="card" style="margin-bottom:14px;">
        <div class="card-header">
          <h3 class="card-title">🏆 Match Summary</h3>
          ${potmName ? `<span class="badge badge-final">POTM: ${esc(potmName)}</span>` : ''}
        </div>
        <p style="margin:0 0 12px;font-weight:700;color:var(--cb-green-dark);">${esc(summary.statusLine)}</p>
        <div class="grid-2">
          <div>
            <div class="mini-section-label">Top Batters</div>
            ${
              allBat.length
                ? allBat
                    .map(
                      (b) => `<div class="summary-stat-row">
                        <div class="player-cell">${playerAvatar(b.photo, b.name, 'sm')}<strong>${esc(b.name)}</strong></div>
                        <span class="tabular"><strong>${b.runs}</strong> (${b.balls})</span>
                      </div>`
                    )
                    .join('')
                : `<p class="muted-small">—</p>`
            }
          </div>
          <div>
            <div class="mini-section-label">Top Bowlers</div>
            ${
              allBowl.length
                ? allBowl
                    .map(
                      (bw) => `<div class="summary-stat-row">
                        <div class="player-cell">${playerAvatar(bw.photo, bw.name, 'sm')}<strong>${esc(bw.name)}</strong></div>
                        <span class="tabular"><strong>${bw.wickets}/${bw.runs}</strong> (${esc(bw.oversText)})</span>
                      </div>`
                    )
                    .join('')
                : `<p class="muted-small">—</p>`
            }
          </div>
        </div>
        <div class="match-quick-links">
          <button type="button" class="btn btn-primary btn-sm" data-match-tab="scorecard">Full Scorecard →</button>
          <button type="button" class="btn btn-secondary btn-sm" data-match-tab="overs">Overs Timeline →</button>
        </div>
      </div>
    `;
  }

  // Live match tab: Cricbuzz-style crease batting + current bowler + last wicket + commentary
  const creaseBatters = currentInn.batters.filter((b) => b.onCrease);
  const currentBowler = currentInn.bowlers.find((bw) => bw.playerId === currentInn.bowlerId) || null;
  const prevBowler = currentInn.bowlers.find((bw) => bw.playerId === currentInn.previousOverBowlerId) || null;
  const displayBowler = currentBowler
    ? { ...currentBowler, isCurrent: true }
    : prevBowler
    ? { ...prevBowler, isCurrent: false }
    : currentInn.bowlers.length
    ? { ...currentInn.bowlers[currentInn.bowlers.length - 1], isCurrent: false }
    : null;
  const liveBowlers = displayBowler ? [displayBowler] : [];
  const lastWicket = currentInn.fow.length ? currentInn.fow[currentInn.fow.length - 1] : null;

  return `
    ${
      currentInn.freeHitNext
        ? `<div class="alert-banner alert-warn"><span>⚡ <strong>FREE HIT!</strong> Next delivery cannot dismiss the batter except by Run Out.</span></div>`
        : ''
    }

    <div class="card" style="margin-bottom:14px;">
      <div class="card-header" style="margin-bottom:8px;">
        <h3 class="card-title" style="font-size:0.94rem;">🏏 Batting — ${esc(currentInn.battingTeam?.name || 'Batting')}</h3>
        ${
          currentInn.partnership.runs > 0 || currentInn.partnership.balls > 0
            ? `<span class="badge badge-muted">P'ship ${currentInn.partnership.runs} (${currentInn.partnership.balls})</span>`
            : ''
        }
      </div>
      <div class="table-wrap">
        <table class="data-table scorecard-table">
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
            ${
              creaseBatters.length
                ? creaseBatters
                    .map(
                      (b) => `<tr class="${b.playerId ? 'player-clickable' : ''}" ${b.playerId ? `data-open-player="${esc(b.playerId)}" role="button" tabindex="0"` : ''}>
                        <td><div class="player-cell">${playerAvatar(b.photo, b.name, 'sm')}<span class="batter-name ${b.isStriker ? 'striker' : ''}">${esc(b.name)}${b.isStriker ? ' *' : ''}</span></div></td>
                        <td class="num"><strong>${b.runs}</strong></td>
                        <td class="num">${b.balls}</td>
                        <td class="num">${b.fours}</td>
                        <td class="num">${b.sixes}</td>
                        <td class="num">${formatRate(b.sr)}</td>
                      </tr>`
                    )
                    .join('')
                : `<tr><td colspan="6" style="text-align:center;color:var(--text-3);">Waiting for batters…</td></tr>`
            }
          </tbody>
        </table>
      </div>

      <div style="margin-top:12px;">
        <div class="mini-section-label">🎯 Bowler — ${esc(currentInn.bowlingTeam?.name || 'Bowling')}${!currentBowler && liveBowlers.length ? ' (Between overs)' : ''}</div>
        <div class="table-wrap">
          <table class="data-table scorecard-table">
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
            <tbody>
              ${
                liveBowlers.length
                  ? liveBowlers
                      .map(
                        (bw) => `<tr class="${bw.playerId ? 'player-clickable' : ''}" ${bw.playerId ? `data-open-player="${esc(bw.playerId)}" role="button" tabindex="0"` : ''}>
                          <td><div class="player-cell">${playerAvatar(bw.photo, bw.name, 'sm')}<span class="batter-name ${bw.isCurrent ? 'striker' : ''}">${esc(bw.name)}${bw.isCurrent ? ' *' : ''}</span></div></td>
                          <td class="num">${esc(bw.oversText)}</td>
                          <td class="num">${bw.maidens}</td>
                          <td class="num">${bw.runs}</td>
                          <td class="num"><strong>${bw.wickets}</strong></td>
                          <td class="num">${formatRate(bw.econ)}</td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="6" style="text-align:center;color:var(--text-3);">Waiting for bowler…</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>

      ${
        lastWicket
          ? `<div class="last-wicket-strip"><strong>Last Wkt:</strong> ${esc(lastWicket.playerName)} — ${lastWicket.wicketNo}-${lastWicket.runs} (${esc(lastWicket.overText)} ov)</div>`
          : ''
      }
    </div>

    ${renderCommentaryCard(currentInn, ui)}

    <div class="match-quick-links">
      <button type="button" class="btn btn-secondary btn-sm" data-match-tab="scorecard">📋 Full Scorecard</button>
      <button type="button" class="btn btn-secondary btn-sm" data-match-tab="squads">👥 Squads</button>
      <button type="button" class="btn btn-secondary btn-sm" data-match-tab="overs">⏱ Overs</button>
    </div>
  `;
}

function renderMatchSquadsTab(summary) {
  const { teamA, teamB, inn1, inn2 } = summary;
  const battedIds = new Set([...(inn1?.batters || []), ...(inn2?.batters || [])].map((b) => b.playerId));
  const bowledIds = new Set([...(inn1?.bowlers || []), ...(inn2?.bowlers || [])].map((bw) => bw.playerId));

  const renderTeamSquad = (team) => {
    const players = team?.players || [];
    return `
      <div class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${teamAvatar(team, 'sm')}
            <div style="min-width:0;">
              <h3 class="card-title" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(team?.name || 'TBD')}</h3>
              <span style="font-size:0.74rem;color:var(--text-2);">${players.length} players${team?.group ? ` · Group ${esc(team.group)}` : ''}</span>
            </div>
          </div>
        </div>
        ${
          players.length
            ? players
                .map((p) => {
                  const tags = [];
                  if (battedIds.has(p.id)) tags.push('Bat');
                  if (bowledIds.has(p.id)) tags.push('Bowl');
                  return `<div class="squad-row player-clickable" data-open-player="${esc(p.id)}" role="button" tabindex="0">
                    <div class="player-cell">
                      ${playerAvatar(p.photo, p.name, 'sm')}
                      <div style="min-width:0;">
                        <div class="squad-player-name">${esc(p.name)}${team?.captain === p.name ? ' <span class="captain-tag">(C)</span>' : ''}</div>
                        <div class="squad-player-role">${esc(p.role || 'Player')}</div>
                      </div>
                    </div>
                    ${tags.length ? `<span class="badge badge-muted" style="font-size:0.62rem;">${tags.join(' · ')}</span>` : ''}
                  </div>`;
                })
                .join('')
            : `<p style="color:var(--text-3);font-size:0.84rem;text-align:center;margin:10px 0;">No players added yet.</p>`
        }
      </div>
    `;
  };

  return `<div class="grid-2">${renderTeamSquad(teamA)}${renderTeamSquad(teamB)}</div>`;
}

function renderMatchOversTab(match, summary, ui) {
  const { inn1, inn2 } = summary;
  if (!inn1 && !inn2) {
    return `<div class="empty-state"><p>No overs bowled yet.</p></div>`;
  }

  const activeInnIdx = ui.scorecardInnings === 1 && inn2 ? 1 : inn2 && match.status === 'live' && ui.scorecardInnings === null ? 1 : 0;
  const activeInn = activeInnIdx === 1 ? inn2 : inn1;
  const overs = activeInn?.overSummaries || [];

  // Compute cumulative score after each over in chronological order, then display newest first
  let cumRuns = 0;
  let cumWkts = 0;
  const enriched = overs.map((ov) => {
    cumRuns += Number(ov.runs) || 0;
    cumWkts += Number(ov.wickets) || 0;
    return { ...ov, cumRuns, cumWkts };
  });

  return `
    ${
      inn1 || inn2
        ? `<div class="filter-pills" style="margin-bottom:12px;">
             ${
               inn1
                 ? `<button type="button" class="filter-pill ${activeInnIdx === 0 ? 'active' : ''}" data-sc-inn="0">
                      1st Inn · ${esc(inn1.battingTeam?.name || 'Team')} (${inn1.totalRuns}/${inn1.wickets})
                    </button>`
                 : ''
             }
             ${
               inn2
                 ? `<button type="button" class="filter-pill ${activeInnIdx === 1 ? 'active' : ''}" data-sc-inn="1">
                      2nd Inn · ${esc(inn2.battingTeam?.name || 'Team')} (${inn2.totalRuns}/${inn2.wickets})
                    </button>`
                 : ''
             }
           </div>`
        : ''
    }
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">⏱ Over-by-Over — ${esc(activeInn?.battingTeam?.name || 'Innings')}</h3>
        <span style="font-size:0.78rem;color:var(--text-2);">${overs.length} over${overs.length === 1 ? '' : 's'}</span>
      </div>
      ${
        enriched.length
          ? enriched
              .slice()
              .reverse()
              .map(
                (ov) => `<div class="overs-timeline-row">
                  <div class="overs-timeline-head">
                    <div>
                      <strong>Over ${ov.overNum}</strong>
                      <span style="color:var(--text-2);font-size:0.78rem;"> · ${esc(ov.bowlerName || 'Bowler')}</span>
                    </div>
                    <div class="tabular" style="font-size:0.82rem;">
                      <strong style="color:var(--cb-green-dark);">${ov.runs} run${ov.runs === 1 ? '' : 's'}${ov.wickets ? ` · ${ov.wickets}W` : ''}</strong>
                      <span style="color:var(--text-2);margin-left:6px;">${ov.cumRuns}/${ov.cumWkts}</span>
                    </div>
                  </div>
                  <div class="ball-strip">${renderBallPills(ov.balls)}</div>
                </div>`
              )
              .join('')
          : `<p style="color:var(--text-3);font-size:0.84rem;text-align:center;margin:12px 0;">No deliveries bowled yet in this innings.</p>`
      }
    </div>
  `;
}

export function renderFullScorecard(match, state, ui) {
  const summary = getMatchSummary(match, state);
  const { teamA, teamB, inn1, inn2, target, rrr, statusLine } = summary;
  const activeInnIdx = ui.scorecardInnings === 1 && inn2 ? 1 : inn2 && match.status === 'live' && ui.scorecardInnings === null ? 1 : 0;
  const activeInn = activeInnIdx === 1 ? inn2 : inn1;
  const currentLiveInn = match.status === 'live' ? (match.currentInnings === 1 ? inn2 : inn1) : null;

  const defaultTab = match.status === 'live' ? 'live' : match.status === 'upcoming' ? 'squads' : 'scorecard';
  const activeTab = ['live', 'scorecard', 'squads', 'overs'].includes(ui.matchTab) ? ui.matchTab : defaultTab;

  const sideScore = (teamId, alignRight = false, side = 'A') => {
    const team = getTeamById(state, teamId);
    const inn = inn1?.battingTeamId === teamId ? inn1 : inn2?.battingTeamId === teamId ? inn2 : null;
    const isBatting = match.status === 'live' && currentLiveInn?.battingTeamId === teamId;
    return `
      <div class="hero-team ${alignRight ? 'right' : ''}">
        ${teamAvatar(team, 'lg')}
        <div class="hero-team-info">
          <span class="hero-team-name ${isBatting ? 'batting' : ''}">${esc(team?.name || getMatchSlotLabel(match, side))}${isBatting ? ' 🏏' : ''}</span>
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

  let tabContent = '';
  if (activeTab === 'live') {
    tabContent = renderMatchLiveTab(match, summary, ui);
  } else if (activeTab === 'squads') {
    tabContent = renderMatchSquadsTab(summary);
  } else if (activeTab === 'overs') {
    tabContent = renderMatchOversTab(match, summary, ui);
  } else {
    tabContent =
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
                      1st Inn · ${esc(inn1.battingTeam?.name || 'Team')} (${inn1.totalRuns}/${inn1.wickets})
                    </button>`
                  : ''
              }
              ${
                inn2
                  ? `<button type="button" class="filter-pill ${activeInnIdx === 1 ? 'active' : ''}" data-sc-inn="1">
                      2nd Inn · ${esc(inn2.battingTeam?.name || 'Team')} (${inn2.totalRuns}/${inn2.wickets})
                    </button>`
                  : ''
              }
            </div>
          </div>
          ${renderInningsScorecard(activeInn, activeInnIdx === 1 ? '2nd Innings' : '1st Innings', match.status === 'live' && match.currentInnings === activeInnIdx)}
        `;
  }

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
      <button type="button" class="btn btn-ghost btn-sm" data-nav="view/live">← Live</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <span class="badge badge-muted">Match #${esc(match.matchNumber)} · ${esc(match.overs)} Ov</span>
        ${currentLiveInn?.freeHitNext ? `<span class="badge badge-freehit">⚡ FREE HIT</span>` : ''}
      </div>
    </div>

    <section class="hero-scoreboard match-center-hero">
      <div class="hero-top">
        <div class="hero-match-meta">
          ${statusBadge(match)}
          <span><strong>Match ${esc(match.matchNumber)}</strong> · ${esc(match.label || match.stage)}</span>
          <span>· ${esc(match.venue || 'Main Turf')}</span>
          ${match.dateTime ? `<span>· ${esc(match.dateTime)}</span>` : ''}
        </div>
        ${(() => {
          const heroPotm = match.manOfTheMatch || (match.status === 'completed' ? computePlayerOfTheMatch(match, inn1, inn2, state)?.name : '');
          return heroPotm ? `<span class="badge badge-final">🏅 POTM: ${esc(heroPotm)}</span>` : '';
        })()}
      </div>

      <div class="hero-teams">
        ${sideScore(match.teamAId, false, 'A')}
        <div class="hero-vs">VS</div>
        ${sideScore(match.teamBId, true, 'B')}
      </div>

      <div class="hero-status-bar">
        <span class="hero-status-text">${esc(statusLine)}</span>
        <div class="hero-rates">
          ${target !== null && inn2 ? `<span>Target <strong>${target}</strong></span>` : ''}
          ${currentLiveInn ? `<span>CRR <strong>${formatRate(currentLiveInn.crr)}</strong></span>` : ''}
          ${rrr !== null ? `<span>RRR <strong>${formatRate(rrr)}</strong></span>` : ''}
        </div>
      </div>

      ${renderMatchTabBar(activeTab)}
    </section>

    <div class="match-tab-panel">${tabContent}</div>
  `;
}

export function renderViewLive(state) {
  const matches = state.matches || [];
  const liveMatches = matches
    .filter((m) => m.status === 'live')
    .sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));
  const completedMatches = matches
    .filter((m) => m.status === 'completed')
    .sort((a, b) => (b.matchNumber || 0) - (a.matchNumber || 0));
  const upcomingMatches = matches
    .filter((m) => m.status === 'upcoming')
    .sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  return `
    ${
      state.settings?.showDemoBanner
        ? `<div class="alert-banner alert-info">
             <span>👋 <strong>Welcome to ${esc(state.tournament?.name || 'BPL')}!</strong> Live scores, standings, stats &amp; squads update automatically.</span>
           </div>`
        : ''
    }

    <div class="section-header" style="margin-bottom:12px;">
      <div>
        <h1 class="section-title">Live Matches</h1>
        <p class="section-sub">Tap any match for Live, Scorecard, Squads &amp; Overs.</p>
      </div>
      ${liveMatches.length ? `<span class="badge badge-live">${liveMatches.length} Live Now</span>` : ''}
    </div>

    ${
      liveMatches.length
        ? `<div class="live-ov-grid">${liveMatches.map((m) => renderLiveOverviewCard(m, state)).join('')}</div>`
        : `<div class="empty-state" style="margin-bottom:16px;">
             <div style="font-size:1.8rem;">🏏</div>
             <h3>No Live Matches Right Now</h3>
             <p>Live match overviews will appear here as soon as a match starts.</p>
             <button type="button" class="btn btn-secondary btn-sm" data-nav="view/matches" style="margin-top:8px;">View All Matches →</button>
           </div>`
    }

    ${
      !liveMatches.length && (completedMatches.length || upcomingMatches.length)
        ? `<div style="margin-top:16px;">
             <div class="mini-section-label" style="margin-bottom:8px;">${completedMatches.length ? 'Latest Result' : 'Next Match'}</div>
             <div class="live-ov-grid">
               ${completedMatches[0] ? renderLiveOverviewCard(completedMatches[0], state) : ''}
               ${!completedMatches.length && upcomingMatches[0] ? renderLiveOverviewCard(upcomingMatches[0], state) : ''}
             </div>
           </div>`
        : ''
    }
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
        <table class="data-table points-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Team</th>
              <th class="num">P</th>
              <th class="num">W</th>
              <th class="num">L</th>
              <th class="num pts-extra-col">T/NR</th>
              <th class="num">Pts</th>
              <th class="num">NRR</th>
              <th class="pts-extra-col">Runs For / Agst</th>
              <th class="pts-extra-col">Form</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
                <tr class="${r.rank <= qualifyCount ? 'qualify-row' : ''} ${r.rank === qualifyCount ? 'qualify-cut' : ''}">
                  <td class="pts-pos"><strong>${r.rank}</strong></td>
                  <td class="pts-team-cell">
                    <div class="pts-team-wrap">
                      ${teamAvatar(r.team, 'sm')}
                      <div class="pts-team-info">
                        <strong class="pts-team-name">${esc(r.team?.name)}</strong>
                        ${
                          groups.length > 1 && r.team?.group
                            ? `<span class="pts-group-sub">Group ${esc(r.team.group)}</span>`
                            : ''
                        }
                        ${
                          r.form.length
                            ? `<div class="pts-mobile-form">${r.form.slice(-5).map((f) => `<span class="form-dot ${f}">${f}</span>`).join('')}</div>`
                            : ''
                        }
                      </div>
                    </div>
                  </td>
                  <td class="num">${r.played}</td>
                  <td class="num" style="color:var(--emerald-bright);font-weight:700;">${r.won}</td>
                  <td class="num">${r.lost}</td>
                  <td class="num pts-extra-col">${r.tied + r.nr}</td>
                  <td class="num pts-cell">${r.points}</td>
                  <td class="num ${r.nrr >= 0 ? 'nrr-pos' : 'nrr-neg'}">${formatNRR(r.nrr)}</td>
                  <td class="pts-extra-col" style="font-size:0.8rem;color:var(--text-2);font-variant-numeric:tabular-nums;">
                    ${r.runsFor}/${r.oversFor.toFixed(1)} · ${r.runsAgainst}/${r.oversAgainst.toFixed(1)}
                  </td>
                  <td class="pts-extra-col">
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
        <span>ℹ️ NRR = (Total runs scored ÷ Total overs faced) − (Total runs conceded ÷ Total overs bowled). If a team is all out, full quota overs count (standard ICC rule).</span>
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
        : `<div class="empty-state"><h3>No ${esc(filter)} matches</h3><p>Check another filter to browse tournament fixtures.</p></div>`
    }
  `;
}

export function renderPlayerProfileModal(profile) {
  if (!profile || !profile.player) {
    return `<div class="empty-state"><p>Player not found.</p></div>`;
  }
  const { player, team, isCaptain, matchesPlayed, batting, bowling, recentMatches } = profile;
  const highestText = batting.innings > 0 ? `${batting.highest}${batting.highestNotOut ? '*' : ''}` : '—';
  const batAvgText = batting.innings > 0 ? batting.avg.toFixed(1) : '—';
  const bowlAvgText = bowling.avg !== null ? bowling.avg.toFixed(1) : '—';

  return `
    <div class="pp-header">
      ${playerAvatar(player.photo, player.name, 'xl')}
      <div class="pp-meta">
        <div class="pp-name">
          ${esc(player.name)}${isCaptain ? ' <span class="captain-tag">(C)</span>' : ''}
        </div>
        <div class="pp-team-row">
          ${team ? teamAvatar(team, 'sm') : ''}
          <span>${esc(team?.name || 'Team')}</span>
        </div>
        <div class="pp-role-row">
          <span class="badge badge-muted">${esc(player.role || 'Player')}</span>
          ${team?.group ? `<span class="badge badge-muted">Group ${esc(team.group)}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="pp-kpi-grid">
      <div class="pp-kpi">
        <span class="pp-kpi-val tabular">${matchesPlayed}</span>
        <span class="pp-kpi-lbl">Matches</span>
      </div>
      <div class="pp-kpi accent-green">
        <span class="pp-kpi-val tabular">${batting.runs}</span>
        <span class="pp-kpi-lbl">Runs</span>
      </div>
      <div class="pp-kpi accent-purple">
        <span class="pp-kpi-val tabular">${bowling.wickets}</span>
        <span class="pp-kpi-lbl">Wickets</span>
      </div>
    </div>

    <div class="pp-section">
      <div class="pp-section-title">🏏 Batting Career</div>
      <div class="table-wrap">
        <table class="data-table pp-stat-table">
          <thead>
            <tr>
              <th class="num">M</th>
              <th class="num">Inn</th>
              <th class="num">Runs</th>
              <th class="num">HS</th>
              <th class="num">Avg</th>
              <th class="num">SR</th>
              <th class="num">4s</th>
              <th class="num">6s</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="num">${matchesPlayed}</td>
              <td class="num">${batting.innings}</td>
              <td class="num"><strong>${batting.runs}</strong></td>
              <td class="num">${highestText}</td>
              <td class="num">${batAvgText}</td>
              <td class="num">${batting.balls > 0 ? formatRate(batting.sr) : '—'}</td>
              <td class="num">${batting.fours}</td>
              <td class="num">${batting.sixes}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="pp-sub-stats">
        <span>Balls Faced: <strong>${batting.balls}</strong></span>
        <span>Not Outs: <strong>${batting.notOuts}</strong></span>
        <span>30s / 50s: <strong>${batting.thirties} / ${batting.fifties}</strong></span>
      </div>
    </div>

    <div class="pp-section">
      <div class="pp-section-title">🎯 Bowling Career</div>
      <div class="table-wrap">
        <table class="data-table pp-stat-table">
          <thead>
            <tr>
              <th class="num">M</th>
              <th class="num">Inn</th>
              <th class="num">Ov</th>
              <th class="num">R</th>
              <th class="num">W</th>
              <th class="num">Best</th>
              <th class="num">Econ</th>
              <th class="num">Avg</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="num">${matchesPlayed}</td>
              <td class="num">${bowling.innings}</td>
              <td class="num">${esc(bowling.oversText)}</td>
              <td class="num">${bowling.runs}</td>
              <td class="num"><strong>${bowling.wickets}</strong></td>
              <td class="num">${esc(bowling.bestText)}</td>
              <td class="num">${bowling.legalBalls > 0 ? formatRate(bowling.econ) : '—'}</td>
              <td class="num">${bowlAvgText}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="pp-sub-stats">
        <span>Maidens: <strong>${bowling.maidens}</strong></span>
        <span>Dots: <strong>${bowling.dots}</strong></span>
        <span>Extras (WD/NB): <strong>${bowling.wides}/${bowling.noballs}</strong></span>
      </div>
    </div>

    <div class="pp-section">
      <div class="pp-section-title">📅 Match-by-Match Form</div>
      ${
        recentMatches.length
          ? `<div class="pp-match-list">
               ${recentMatches
                 .map(
                   (m) => `
                   <div class="pp-match-row" data-profile-match="${esc(m.matchId)}" role="button" tabindex="0">
                     <div class="pp-match-left">
                       <div class="pp-match-title">
                         <strong>M${esc(m.matchNumber)}</strong> vs ${esc(m.opponentName)}
                         ${m.status === 'live' ? `<span class="badge badge-live" style="font-size:0.56rem;padding:1px 5px;">Live</span>` : ''}
                       </div>
                       <div class="pp-match-sub">${esc(m.label)}${m.batDismissal ? ` · ${esc(m.batDismissal)}` : ''}</div>
                     </div>
                     <div class="pp-match-stats tabular">
                       <span class="pp-ms-bat" title="Batting">🏏 <strong>${esc(m.batText)}</strong></span>
                       <span class="pp-ms-bowl" title="Bowling">🎯 <strong>${esc(m.bowlText)}</strong></span>
                     </div>
                   </div>`
                 )
                 .join('')}
             </div>`
          : `<p style="color:var(--text-3);font-size:0.84rem;margin:6px 0 0;">No match appearances recorded yet.</p>`
      }
    </div>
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
        <p class="section-sub">Tap any player to view full career stats — matches, runs, wickets &amp; match log.</p>
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:18px;">
      <div class="cap-card cap-orange ${orange?.playerId ? 'player-clickable' : ''}" ${orange?.playerId ? `data-open-player="${esc(orange.playerId)}" role="button" tabindex="0"` : ''}>
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          ${orange ? playerAvatar(orange.photo, orange.name, 'lg') : ''}
          <div style="min-width:0;">
            <span class="badge" style="background:rgba(245,158,11,0.22);color:var(--gold-bright);">🧢 Orange Cap</span>
            <h3 style="margin:6px 0 2px;font-family:var(--font-display);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${orange ? esc(orange.name) : '—'}</h3>
            <span style="font-size:0.8rem;color:var(--text-2);">${orange ? `${esc(orange.team?.name)} · SR ${formatRate(orange.sr)}` : 'No runs yet'}</span>
          </div>
        </div>
        <div class="cap-big" style="color:var(--gold-bright);">${orange ? orange.runs : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">RUNS</small></div>
      </div>

      <div class="cap-card cap-purple ${purple?.playerId ? 'player-clickable' : ''}" ${purple?.playerId ? `data-open-player="${esc(purple.playerId)}" role="button" tabindex="0"` : ''}>
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          ${purple ? playerAvatar(purple.photo, purple.name, 'lg') : ''}
          <div style="min-width:0;">
            <span class="badge" style="background:rgba(167,139,250,0.25);color:#6d28d9;">🎯 Purple Cap</span>
            <h3 style="margin:6px 0 2px;font-family:var(--font-display);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${purple ? esc(purple.name) : '—'}</h3>
            <span style="font-size:0.8rem;color:var(--text-2);">${purple ? `${esc(purple.team?.name)} · Econ ${formatRate(purple.econ)}` : 'No wickets yet'}</span>
          </div>
        </div>
        <div class="cap-big" style="color:#6d28d9;">${purple ? purple.wickets : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">WKTS</small></div>
      </div>

      <div class="cap-card cap-six ${sixKing?.playerId ? 'player-clickable' : ''}" ${sixKing?.playerId ? `data-open-player="${esc(sixKing.playerId)}" role="button" tabindex="0"` : ''}>
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          ${sixKing ? playerAvatar(sixKing.photo, sixKing.name, 'lg') : ''}
          <div style="min-width:0;">
            <span class="badge" style="background:rgba(56,189,248,0.22);color:#0369a1;">💥 Sixes King</span>
            <h3 style="margin:6px 0 2px;font-family:var(--font-display);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${sixKing ? esc(sixKing.name) : '—'}</h3>
            <span style="font-size:0.8rem;color:var(--text-2);">${sixKing ? `${esc(sixKing.team?.name)} · ${sixKing.fours} fours` : 'No sixes yet'}</span>
          </div>
        </div>
        <div class="cap-big" style="color:#0369a1;">${sixKing ? sixKing.sixes : 0}<small style="display:block;font-size:0.7rem;color:var(--text-2);font-weight:600;text-align:right;">SIXES</small></div>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:22px;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">🏏 Top Run Scorers</h3></div>
        <div class="table-wrap">
          <table class="data-table scorecard-table">
            <thead>
              <tr><th>Player</th><th class="num">Inn</th><th class="num">Runs</th><th class="num">4s/6s</th><th class="num">SR</th></tr>
            </thead>
            <tbody>
              ${
                batters.slice(0, 8).length
                  ? batters
                      .slice(0, 8)
                      .map(
                        (b) => `<tr class="${b.playerId ? 'player-clickable' : ''}" ${b.playerId ? `data-open-player="${esc(b.playerId)}" role="button" tabindex="0"` : ''}>
                          <td><div class="player-cell">${playerAvatar(b.photo, b.name, 'sm')}<div><strong>${esc(b.name)}</strong><span class="dismissal-text">${esc(b.team?.name)}</span></div></div></td>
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
          <table class="data-table scorecard-table">
            <thead>
              <tr><th>Bowler</th><th class="num">Ov</th><th class="num">Wkts</th><th class="num">Best</th><th class="num">Econ</th></tr>
            </thead>
            <tbody>
              ${
                bowlers.slice(0, 8).length
                  ? bowlers
                      .slice(0, 8)
                      .map(
                        (bw) => `<tr class="${bw.playerId ? 'player-clickable' : ''}" ${bw.playerId ? `data-open-player="${esc(bw.playerId)}" role="button" tabindex="0"` : ''}>
                          <td><div class="player-cell">${playerAvatar(bw.photo, bw.name, 'sm')}<div><strong>${esc(bw.name)}</strong><span class="dismissal-text">${esc(bw.team?.name)}</span></div></div></td>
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
        <p class="section-sub">Tap any player for full career profile &amp; match log</p>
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
                        (p) => `<div class="player-chip player-clickable" data-open-player="${esc(p.id)}" role="button" tabindex="0">
                          <div class="player-cell">
                            ${playerAvatar(p.photo, p.name, 'sm')}
                            <span><strong>${esc(p.name)}</strong>${t.captain === p.name ? ' <span style="color:var(--gold);font-size:0.72rem;">(C)</span>' : ''}</span>
                          </div>
                          <span style="font-size:0.72rem;color:var(--text-2);white-space:nowrap;">${esc(p.role || 'Player')} ›</span>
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
