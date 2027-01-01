// BPL Turf Cricket Tournament - Admin Panel (Teams, Players, Schedule, Live Ball-by-Ball Scorer & Manual Scorecard)
import {
  formatRate,
  getMatchSlotLabel,
  getMatchSummary,
  getTeamById,
  getTeamShort
} from './engine.js';
import { esc, playerAvatar, renderBallPills, teamAvatar } from './views.js';

export function renderAdminLogin(store) {
  return `
    <div class="login-wrap">
      <div class="card" style="text-align:center;padding:30px 24px;">
        <div class="login-icon">🔐</div>
        <h1 class="section-title" style="font-size:1.35rem;margin-bottom:6px;">Admin Control Panel</h1>
        <p style="color:var(--text-2);font-size:0.86rem;margin:0 0 20px;">
          Enter the organizer PIN to manage teams, add players, start matches, set overs, and update live scorecards.
        </p>
        <form id="adminLoginForm" style="text-align:left;">
          <div class="form-group" style="margin-bottom:14px;">
            <label class="form-label" for="adminPinInput">Admin PIN</label>
            <input type="password" id="adminPinInput" class="input" placeholder="Enter PIN" autocomplete="current-password" required autofocus />
          </div>
          <div id="adminLoginError" style="color:#fca5a5;font-size:0.82rem;margin-bottom:12px;display:none;"></div>
          <button type="submit" class="btn btn-gold" style="width:100%;padding:11px;">Unlock Admin Panel</button>
        </form>
        ${
          store.isDefaultPin
            ? `<div class="alert-banner alert-warn" style="margin:16px 0 0;text-align:left;font-size:0.78rem;">
                 <span>Default PIN is <code>bpl2026</code>. You can change it anytime inside <strong>Settings</strong>.</span>
               </div>`
            : ''
        }
        <button type="button" class="btn btn-ghost btn-sm" style="margin-top:16px;" data-nav="view/live">← Back to View Panel</button>
      </div>
    </div>
  `;
}

export function renderAdminScorer(state, ui) {
  const matches = state.matches || [];
  const liveMatches = matches.filter((m) => m.status === 'live');
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming').sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  let activeMatch = null;
  if (ui.scorerMatchId) {
    activeMatch = matches.find((m) => m.id === ui.scorerMatchId) || null;
  }
  if (!activeMatch) {
    activeMatch = liveMatches[0] || null;
  }

  const recentCompleted = matches
    .filter((m) => m.status === 'completed' && m.innings?.some((i) => !i?.manualMode && (i?.balls?.length || 0) > 0))
    .sort((a, b) => (b.matchNumber || 0) - (a.matchNumber || 0));

  if (!activeMatch) {
    return `
      <div class="section-header">
        <div>
          <h1 class="section-title">Live Scorer</h1>
          <p class="section-sub">Start an upcoming match to begin ball-by-ball live scoring.</p>
        </div>
        <button type="button" class="btn btn-primary" data-admin-action="new-match">+ Create Match</button>
      </div>

      ${
        recentCompleted.length
          ? `<div class="card" style="margin-bottom:14px;">
               <div class="card-header"><h3 class="card-title">↩ Recently Completed (Undo / Edit)</h3></div>
               <div style="display:flex;flex-direction:column;gap:8px;">
                 ${recentCompleted
                   .slice(0, 3)
                   .map((m) => {
                     const a = getTeamById(state, m.teamAId);
                     const b = getTeamById(state, m.teamBId);
                     return `
                       <div class="player-chip" style="padding:10px 12px;">
                         <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;">
                           <span class="badge badge-completed">M${esc(m.matchNumber)} Done</span>
                           <strong>${esc(a?.name)}</strong>
                           <span style="color:var(--text-3);">vs</span>
                           <strong>${esc(b?.name)}</strong>
                           ${m.resultText ? `<span style="font-size:0.76rem;color:var(--cb-green-dark);">· ${esc(m.resultText)}</span>` : ''}
                         </div>
                         <button type="button" class="btn btn-secondary btn-sm" data-score-match="${esc(m.id)}">↩ Open / Undo</button>
                       </div>
                     `;
                   })
                   .join('')}
               </div>
             </div>`
          : ''
      }

      ${
        upcomingMatches.length
          ? `<div class="card">
               <div class="card-header"><h3 class="card-title">Ready to Start</h3></div>
               <div style="display:flex;flex-direction:column;gap:10px;">
                 ${upcomingMatches
                   .slice(0, 5)
                   .map((m) => {
                     const a = getTeamById(state, m.teamAId);
                     const b = getTeamById(state, m.teamBId);
                     return `
                       <div class="player-chip" style="padding:12px;">
                         <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                           <span class="badge badge-muted">M${esc(m.matchNumber)}</span>
                           ${teamAvatar(a, 'sm')} <strong>${esc(a?.name)}</strong>
                           <span style="color:var(--text-3);">vs</span>
                           ${teamAvatar(b, 'sm')} <strong>${esc(b?.name)}</strong>
                           <span style="font-size:0.78rem;color:var(--text-2);">· ${esc(m.overs)} ov · ${esc(m.label || m.stage)}</span>
                         </div>
                         <button type="button" class="btn btn-primary btn-sm" data-start-match="${esc(m.id)}">▶ Start Match</button>
                       </div>
                     `;
                   })
                   .join('')}
               </div>
             </div>`
          : `<div class="empty-state">
               <div style="font-size:2rem;">🏏</div>
               <h3>No Live or Upcoming Matches</h3>
               <p>Create a match or auto-generate the 13-match schedule in the Matches tab.</p>
               <button type="button" class="btn btn-primary" data-nav="admin/matches" style="margin-top:10px;">Go to Matches</button>
             </div>`
      }
    `;
  }

  const summary = getMatchSummary(activeMatch, state);
  const innIdx = activeMatch.currentInnings === 1 ? 1 : 0;
  const inn = innIdx === 1 ? summary.inn2 : summary.inn1;
  const inn1 = summary.inn1;

  const striker = inn?.batters.find((b) => b.playerId === inn.strikerId && b.onCrease) || null;
  const nonStriker = inn?.batters.find((b) => b.playerId === inn.nonStrikerId && b.onCrease) || null;
  const bowler = inn?.bowlers.find((bw) => bw.playerId === inn.bowlerId) || null;

  const canStart2nd = activeMatch.status === 'live' && innIdx === 0 && !summary.inn2 && (inn?.isCompleted || inn?.isAllOut || inn?.isOversComplete);
  const scoringBlocked = activeMatch.status !== 'live' || !inn || inn.isCompleted || inn.manualMode;
  const hasLastManOnly = Boolean(inn && !inn.didNotBat?.length && inn.strikerId && !inn.nonStrikerId && !inn.isAllOut);
  const needBatterOnCrease = Boolean(inn && (!inn.strikerId || (!hasLastManOnly && !inn.nonStrikerId)));
  const missingActors = !scoringBlocked && (needBatterOnCrease || !inn.bowlerId);

  const recent = inn?.recentBalls || [];
  const canUndoBall =
    !inn?.manualMode &&
    (((activeMatch.innings?.[innIdx]?.balls?.length || 0) > 0) ||
      (innIdx === 1 && !activeMatch.innings?.[0]?.manualMode && (activeMatch.innings?.[0]?.balls?.length || 0) > 0));

  return `
    <div class="section-header" style="margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <h1 class="section-title" style="font-size:1.25rem;">Live Scorer · M${esc(activeMatch.matchNumber)}</h1>
        ${activeMatch.status === 'live' ? `<span class="badge badge-live">Live</span>` : `<span class="badge badge-completed">${esc(activeMatch.status)}</span>`}
        ${
          matches.filter((m) => m.status === 'live').length > 1
            ? `<select class="select" id="scorerMatchPicker" style="width:auto;padding:5px 10px;font-size:0.8rem;">
                 ${matches
                   .filter((m) => m.status === 'live')
                   .map((m) => `<option value="${esc(m.id)}" ${m.id === activeMatch.id ? 'selected' : ''}>M${m.matchNumber}: ${esc(getTeamById(state, m.teamAId)?.name || 'Team A')} vs ${esc(getTeamById(state, m.teamBId)?.name || 'Team B')}</option>`)
                   .join('')}
               </select>`
            : ''
        }
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" data-open-manual="${esc(activeMatch.id)}">✏️ Manual Scorecard</button>
        <button type="button" class="btn btn-ghost btn-sm" data-open-match="${esc(activeMatch.id)}">👁 View Public</button>
      </div>
    </div>

    ${
      inn?.freeHitNext
        ? `<div class="alert-banner alert-warn">
             <span>⚡ <strong>FREE HIT!</strong> Next delivery cannot dismiss the batter except by Run Out.</span>
           </div>`
        : ''
    }

    ${
      inn?.isCompleted && innIdx === 0 && !summary.inn2
        ? `<div class="alert-banner alert-emerald">
             <span>✅ <strong>1st Innings Complete!</strong> ${esc(inn.battingTeam?.name)} scored <strong>${inn.totalRuns}/${inn.wickets}</strong> (${esc(inn.oversText)} ov). Target: <strong>${inn.totalRuns + 1}</strong>.</span>
             <button type="button" class="btn btn-primary btn-sm" data-start-second="${esc(activeMatch.id)}">▶ Start 2nd Innings</button>
           </div>`
        : ''
    }

    ${
      activeMatch.status === 'completed'
        ? `<div class="alert-banner alert-emerald">
             <span>🏆 <strong>Match Completed!</strong> ${esc(summary.statusLine)}</span>
               <div style="display:flex;gap:8px;flex-wrap:wrap;">
                 <button type="button" class="btn btn-gold btn-sm" data-finish-match="${esc(activeMatch.id)}">Edit Result / POTM</button>
                 <button type="button" class="btn btn-secondary btn-sm" data-undo-ball="${esc(activeMatch.id)}" ${canUndoBall ? '' : 'disabled'}>↩ Undo Last Ball</button>
               </div>
           </div>`
        : ''
    }

    ${
      hasLastManOnly && !inn?.isCompleted
        ? `<div class="alert-banner alert-info">
             <span>🏏 <strong>Last Batter Standing!</strong> ${esc(striker?.name || 'Final batter')} can continue batting alone until out or overs complete.</span>
           </div>`
        : ''
    }

    ${
      missingActors && !inn?.isCompleted
        ? `<div class="alert-banner alert-warn">
             <span>⚠️ ${!inn.bowlerId ? 'Over complete! Select the next bowler to continue scoring.' : 'Select batter(s) on crease to continue scoring.'}</span>
             <div style="display:flex;gap:8px;">
               ${!inn.bowlerId ? `<button type="button" class="btn btn-gold btn-sm" data-pick-bowler="${esc(activeMatch.id)}">Pick Next Bowler</button>` : ''}
               ${needBatterOnCrease ? `<button type="button" class="btn btn-gold btn-sm" data-pick-batter="${esc(activeMatch.id)}">Pick Next Batter</button>` : ''}
             </div>
           </div>`
        : ''
    }

    <div class="scorer-layout">
      <!-- LEFT COLUMN: Scoreboard + Keypad -->
      <div class="scorer-col">
        <div class="scorer-banner">
          <div class="scorer-banner-top">
            <div class="scorer-team-block">
              ${teamAvatar(inn?.battingTeam, 'lg')}
              <div style="min-width:0;">
                <div style="font-size:0.74rem;color:var(--emerald-bright);text-transform:uppercase;font-weight:700;letter-spacing:0.06em;">
                  ${innIdx === 0 ? '1st Innings Batting' : '2nd Innings Chase'}
                </div>
                <div class="scorer-team-name">${esc(inn?.battingTeam?.name || 'Batting Team')}</div>
              </div>
            </div>
            <div class="scorer-score-block">
              <div class="scorer-big-score">${inn ? `${inn.totalRuns}/${inn.wickets}` : '0/0'}</div>
              <div style="font-size:0.84rem;color:var(--text-2);font-weight:600;white-space:nowrap;">
                ${inn ? `${esc(inn.oversText)} / ${esc(inn.maxOvers)} ov · CRR ${formatRate(inn.crr)}` : ''}
              </div>
            </div>
          </div>

          ${
            innIdx === 1 && inn1
              ? `<div style="margin-top:12px;padding:9px 12px;border-radius:10px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.28);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:0.83rem;">
                   <span style="color:var(--gold-bright);font-weight:700;">${esc(summary.statusLine)}</span>
                   <span>Target <strong>${summary.target}</strong> · RRR <strong>${formatRate(summary.rrr || 0)}</strong></span>
                 </div>`
              : ''
          }

          <div class="crease-grid">
            <div class="crease-box striker">
              <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--emerald-bright);font-weight:700;text-transform:uppercase;">
                <span>Striker *</span>
                <span>${striker ? `${striker.fours}×4 · ${striker.sixes}×6` : ''}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:8px;">
                <div class="player-cell">
                  ${striker ? playerAvatar(striker.photo, striker.name, 'sm') : ''}
                  <strong>${striker ? esc(striker.name) : '—'}</strong>
                </div>
                <span class="tabular" style="font-family:var(--font-display);font-weight:800;">${striker ? `${striker.runs} (${striker.balls})` : '0 (0)'}</span>
              </div>
            </div>

            <div class="crease-box">
              <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--text-2);font-weight:700;text-transform:uppercase;">
                <span>Non-Striker</span>
                <span>${nonStriker ? `${nonStriker.fours}×4 · ${nonStriker.sixes}×6` : ''}</span>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:8px;">
                <div class="player-cell">
                  ${nonStriker ? playerAvatar(nonStriker.photo, nonStriker.name, 'sm') : ''}
                  <strong>${nonStriker ? esc(nonStriker.name) : '—'}</strong>
                </div>
                <span class="tabular" style="font-family:var(--font-display);font-weight:800;">${nonStriker ? `${nonStriker.runs} (${nonStriker.balls})` : '0 (0)'}</span>
              </div>
            </div>

            <div class="crease-box" style="grid-column:1 / -1;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
              <div class="player-cell">
                ${bowler ? playerAvatar(bowler.photo, bowler.name, 'sm') : ''}
                <div>
                  <div style="font-size:0.7rem;color:var(--text-2);font-weight:700;text-transform:uppercase;">Current Bowler</div>
                  <strong style="font-size:0.98rem;">${bowler ? esc(bowler.name) : 'Select bowler →'}</strong>
                </div>
              </div>
              <div class="tabular" style="font-family:var(--font-display);font-weight:700;font-size:0.95rem;color:var(--sky);">
                ${bowler ? `${esc(bowler.oversText)} - ${bowler.maidens} - ${bowler.runs} - ${bowler.wickets} (Econ ${formatRate(bowler.econ)})` : '—'}
              </div>
            </div>
          </div>

          <div style="margin-top:12px;">
            <div style="font-size:0.68rem;color:var(--text-2);text-transform:uppercase;letter-spacing:0.06em;font-weight:700;margin-bottom:5px;">This Over / Recent</div>
            <div class="ball-strip" id="scorerBallStrip">
              ${
                recent.length
                  ? renderBallPills(recent.slice(-12), true)
                  : `<span style="color:var(--text-3);font-size:0.8rem;">Tap a run button below to record the first ball.</span>`
              }
            </div>
          </div>
        </div>

        <!-- TACTILE SCORING KEYPAD -->
        <div class="card">
          <div class="card-header" style="margin-bottom:10px;">
            <h3 class="card-title">Ball-by-Ball Keypad</h3>
            <span style="font-size:0.75rem;color:var(--text-2);">Extras: ${inn?.extras?.total ?? 0} (WD ${inn?.extras?.wide ?? 0}, NB ${inn?.extras?.noball ?? 0})</span>
          </div>

          <div class="keypad-grid">
            <button type="button" class="key-btn" data-ball-run="0" ${scoringBlocked || missingActors ? 'disabled' : ''}>0<small>Dot</small></button>
            <button type="button" class="key-btn" data-ball-run="1" ${scoringBlocked || missingActors ? 'disabled' : ''}>1<small>Single</small></button>
            <button type="button" class="key-btn" data-ball-run="2" ${scoringBlocked || missingActors ? 'disabled' : ''}>2<small>Two</small></button>
            <button type="button" class="key-btn" data-ball-run="3" ${scoringBlocked || missingActors ? 'disabled' : ''}>3<small>Three</small></button>

            <button type="button" class="key-btn k-four" data-ball-run="4" ${scoringBlocked || missingActors ? 'disabled' : ''}>4<small>Four</small></button>
            <button type="button" class="key-btn k-six" data-ball-run="6" ${scoringBlocked || missingActors ? 'disabled' : ''}>6<small>Six</small></button>
            <button type="button" class="key-btn k-extra" data-ball-extra="wide" ${scoringBlocked || missingActors ? 'disabled' : ''}>WD<small>Wide</small></button>
            <button type="button" class="key-btn k-extra" data-ball-extra="noball" ${scoringBlocked || missingActors ? 'disabled' : ''}>NB<small>No Ball</small></button>

            <button type="button" class="key-btn k-extra" data-ball-extra="bye" ${scoringBlocked || missingActors ? 'disabled' : ''}>B<small>Bye</small></button>
            <button type="button" class="key-btn k-extra" data-ball-extra="legbye" ${scoringBlocked || missingActors ? 'disabled' : ''}>LB<small>Leg Bye</small></button>
            <button type="button" class="key-btn k-wicket" data-ball-wicket="${esc(activeMatch.id)}" ${scoringBlocked || missingActors ? 'disabled' : ''}>W<small>Wicket</small></button>
            <button type="button" class="key-btn k-undo" data-undo-ball="${esc(activeMatch.id)}" ${canUndoBall ? '' : 'disabled'}>↩<small>Undo</small></button>
          </div>

          <div class="scorer-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-swap-strike="${esc(activeMatch.id)}" ${scoringBlocked || !inn?.nonStrikerId ? 'disabled' : ''}>⇄ Swap Strike</button>
            <button type="button" class="btn btn-secondary btn-sm" data-pick-bowler="${esc(activeMatch.id)}" ${scoringBlocked ? 'disabled' : ''}>🎯 Change Bowler</button>
            <button type="button" class="btn btn-secondary btn-sm" data-pick-batter="${esc(activeMatch.id)}" ${scoringBlocked ? 'disabled' : ''}>🏏 Change Batter</button>
            ${innIdx === 0 && !summary.inn2 ? `<button type="button" class="btn btn-gold btn-sm" data-start-second="${esc(activeMatch.id)}">${canStart2nd ? '▶ Start 2nd Innings' : 'End 1st Innings →'}</button>` : ''}
            ${activeMatch.status === 'live' ? `<button type="button" class="btn btn-danger btn-sm" data-finish-match="${esc(activeMatch.id)}">🏁 End Match</button>` : ''}
          </div>
        </div>
      </div>

      <!-- RIGHT COLUMN: Quick Live Scorecard -->
      <div class="scorer-col" style="display:flex;flex-direction:column;gap:14px;">
        <div class="card card-compact">
          <div class="card-header" style="margin-bottom:8px;">
            <h3 class="card-title" style="font-size:0.95rem;">Batting Card</h3>
            <span style="font-size:0.74rem;color:var(--text-2);">${esc(inn?.battingTeam?.name || '')}</span>
          </div>
          <div class="table-wrap">
            <table class="data-table scorecard-table" style="font-size:0.82rem;">
              <thead>
                <tr><th>Batter</th><th class="num">R</th><th class="num">B</th><th class="num">4s</th><th class="num">6s</th><th class="num">SR</th></tr>
              </thead>
              <tbody>
                ${
                  inn?.batters?.length
                    ? inn.batters
                        .map(
                          (b) => `<tr>
                            <td><span class="batter-name ${b.isStriker ? 'striker' : ''}">${esc(b.name)}${b.isStriker ? '*' : ''}</span><span class="dismissal-text">${esc(b.isOut ? b.dismissal : 'not out')}</span></td>
                            <td class="num"><strong>${b.runs}</strong></td>
                            <td class="num">${b.balls}</td>
                            <td class="num">${b.fours}</td>
                            <td class="num">${b.sixes}</td>
                            <td class="num">${formatRate(b.sr)}</td>
                          </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="6" style="text-align:center;color:var(--text-3);">—</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card card-compact">
          <div class="card-header" style="margin-bottom:8px;">
            <h3 class="card-title" style="font-size:0.95rem;">Bowling Card</h3>
            <span style="font-size:0.74rem;color:var(--text-2);">${esc(inn?.bowlingTeam?.name || '')}</span>
          </div>
          <div class="table-wrap">
            <table class="data-table scorecard-table" style="font-size:0.82rem;">
              <thead>
                <tr><th>Bowler</th><th class="num">O</th><th class="num">R</th><th class="num">W</th><th class="num">Econ</th></tr>
              </thead>
              <tbody>
                ${
                  inn?.bowlers?.length
                    ? inn.bowlers
                        .map(
                          (bw) => `<tr>
                            <td><strong>${esc(bw.name)}</strong>${bw.playerId === inn.bowlerId ? ' <span style="color:var(--emerald-bright);">●</span>' : ''}</td>
                            <td class="num">${esc(bw.oversText)}</td>
                            <td class="num">${bw.runs}</td>
                            <td class="num"><strong>${bw.wickets}</strong></td>
                            <td class="num">${formatRate(bw.econ)}</td>
                          </tr>`
                        )
                        .join('')
                    : `<tr><td colspan="5" style="text-align:center;color:var(--text-3);">—</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderAdminTeams(state) {
  const teams = state.teams || [];
  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Manage Teams & Players</h1>
        <p class="section-sub">Add your 6 tournament teams and enter player names for each squad. All players appear instantly in the scorer and public view.</p>
      </div>
      <button type="button" class="btn btn-primary" data-admin-action="add-team">+ Add Team</button>
    </div>

    ${
      teams.length
        ? `<div class="grid-2">
             ${teams
               .map(
                 (t) => `
                 <div class="card">
                   <div class="card-header">
                     <div style="display:flex;align-items:center;gap:10px;">
                       ${teamAvatar(t)}
                       <div>
                         <h3 class="card-title">${esc(t.name)}</h3>
                         <span style="font-size:0.74rem;color:var(--text-2);">${esc(getTeamShort(t))} · Group ${esc(t.group || 'A')} · ${(t.players || []).length} players</span>
                       </div>
                     </div>
                     <div style="display:flex;gap:6px;">
                       <button type="button" class="btn btn-ghost btn-sm" data-edit-team="${esc(t.id)}" title="Edit Team">✏️</button>
                       <button type="button" class="btn btn-danger btn-sm" data-delete-team="${esc(t.id)}" title="Delete Team">🗑</button>
                     </div>
                   </div>

                   <form class="quick-add-player-form" data-team-id="${esc(t.id)}">
                     <input type="text" class="input quick-player-name" name="playerName" placeholder="Add player name…" required />
                     <select class="select quick-player-role" name="playerRole">
                       <option value="All-Rounder">All-Rounder</option>
                       <option value="Batsman">Batsman</option>
                       <option value="Bowler">Bowler</option>
                       <option value="WK">WK</option>
                     </select>
                     <label class="btn btn-secondary btn-sm quick-photo-btn" title="Optional Player Photo">
                       <span class="quick-photo-label">📷 Photo</span>
                       <input type="file" name="playerPhotoFile" accept="image/*" hidden />
                     </label>
                     <button type="submit" class="btn btn-primary btn-sm">+ Add</button>
                   </form>

                   <div style="max-height:280px;overflow-y:auto;">
                     ${
                       (t.players || []).length
                         ? t.players
                             .map(
                               (p) => `
                               <div class="player-chip">
                                 <div class="player-cell">
                                   ${playerAvatar(p.photo, p.name, 'sm')}
                                   <span><strong>${esc(p.name)}</strong>${t.captain === p.name ? ' <span style="color:var(--gold);font-size:0.72rem;">(C)</span>' : ''} <span style="color:var(--text-3);font-size:0.75rem;">· ${esc(p.role || 'Player')}</span></span>
                                 </div>
                                 <div style="display:flex;gap:5px;">
                                   <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;" data-edit-player="${esc(t.id)}:${esc(p.id)}">Edit</button>
                                   <button type="button" class="btn btn-danger btn-sm" style="padding:3px 7px;" data-delete-player="${esc(t.id)}:${esc(p.id)}">×</button>
                                 </div>
                               </div>`
                             )
                             .join('')
                         : `<p style="color:var(--text-3);font-size:0.82rem;text-align:center;margin:10px 0;">No players yet. Add player names above.</p>`
                     }
                   </div>
                 </div>`
               )
               .join('')}
           </div>`
        : `<div class="empty-state"><h3>No Teams Added Yet</h3><p>Click "Add Team" to create your first team.</p></div>`
    }
  `;
}

export function renderAdminMatches(state) {
  const matches = [...(state.matches || [])].sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  const renderActionButtons = (m, fullClass = '') => {
    const teamsReady = Boolean(m.teamAId && m.teamBId);
    return `
      ${m.status === 'upcoming' ? (teamsReady ? `<button type="button" class="btn btn-primary btn-sm ${fullClass}" data-start-match="${esc(m.id)}">▶ Start</button>` : `<button type="button" class="btn btn-ghost btn-sm ${fullClass}" disabled title="Waiting for league / playoff results">⏳ Waiting</button>`) : ''}
      ${m.status === 'live' ? `<button type="button" class="btn btn-primary btn-sm ${fullClass}" data-score-match="${esc(m.id)}">Score Live</button>` : ''}
      ${m.status === 'completed' ? `<button type="button" class="btn btn-secondary btn-sm ${fullClass}" data-score-match="${esc(m.id)}" title="Open in Scorer / Undo Last Ball">↩ Undo</button><button type="button" class="btn btn-ghost btn-sm" data-open-match="${esc(m.id)}" title="View Scorecard">👁 View</button>` : ''}
      <button type="button" class="btn btn-secondary btn-sm" data-open-manual="${esc(m.id)}" title="Manual Scorecard">Card</button>
      <button type="button" class="btn btn-ghost btn-sm" data-edit-match="${esc(m.id)}" title="Edit Match">✏️</button>
      <button type="button" class="btn btn-danger btn-sm" data-delete-match="${esc(m.id)}" title="Delete Match">🗑</button>
    `;
  };

  const matchMetaRows = matches.map((m) => {
    const sum = getMatchSummary(m, state);
    const scoreFor = (teamId) => {
      if (sum.inn1 && sum.inn1.battingTeamId === teamId) {
        return `${sum.inn1.totalRuns}/${sum.inn1.wickets} <small>(${esc(sum.inn1.oversText)})</small>`;
      }
      if (sum.inn2 && sum.inn2.battingTeamId === teamId) {
        return `${sum.inn2.totalRuns}/${sum.inn2.wickets} <small>(${esc(sum.inn2.oversText)})</small>`;
      }
      return '';
    };
    const scoreText = sum.inn1
      ? `${sum.inn1.battingTeam?.name || 'Team 1'} ${sum.inn1.totalRuns}/${sum.inn1.wickets}${sum.inn2 ? ` vs ${sum.inn2.battingTeam?.name || 'Team 2'} ${sum.inn2.totalRuns}/${sum.inn2.wickets}` : ''}`
      : m.dateTime || '—';
    const badgeHtml =
      m.status === 'live'
        ? `<span class="badge badge-live">Live</span>`
        : m.status === 'completed'
        ? `<span class="badge badge-completed">Done</span>`
        : `<span class="badge badge-upcoming">Upcoming</span>`;
    return { m, sum, scoreFor, scoreText, badgeHtml };
  });

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Schedule & Start Matches</h1>
        <p class="section-sub">Create matches, auto-generate your 13-match fixture list, set overs, start live scoring, or manually update any scorecard.</p>
      </div>
      <div class="admin-header-actions">
        <button type="button" class="btn btn-secondary" data-admin-action="generate-fixtures">⚡ Auto-Generate 13 Matches</button>
        <button type="button" class="btn btn-primary" data-admin-action="new-match">+ New Match</button>
      </div>
    </div>

    ${
      matches.length
        ? `
          <!-- Desktop Table View -->
          <div class="card admin-matches-desktop">
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Fixture</th>
                    <th>Stage / Overs</th>
                    <th>Status</th>
                    <th>Result / Score</th>
                    <th class="num">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${matchMetaRows
                    .map(
                      ({ m, sum, scoreText, badgeHtml }) => `
                        <tr>
                          <td><strong>M${esc(m.matchNumber)}</strong></td>
                          <td>
                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                              ${sum.teamA ? teamAvatar(sum.teamA, 'sm') : ''} <strong>${esc(sum.teamA?.name || getMatchSlotLabel(m, 'A'))}</strong>
                              <span style="color:var(--text-3);font-size:0.78rem;">vs</span>
                              ${sum.teamB ? teamAvatar(sum.teamB, 'sm') : ''} <strong>${esc(sum.teamB?.name || getMatchSlotLabel(m, 'B'))}</strong>
                            </div>
                          </td>
                          <td>
                            <strong>${esc(m.label || m.stage)}</strong>
                            <span class="dismissal-text">${esc(m.overs)} ov · max ${esc(m.maxWickets || 6)} wkts</span>
                          </td>
                          <td>${badgeHtml}</td>
                          <td style="font-size:0.82rem;">
                            <strong>${esc(scoreText)}</strong>
                            ${m.resultText ? `<span class="dismissal-text" style="color:var(--emerald-bright);">${esc(m.resultText)}</span>` : ''}
                          </td>
                          <td class="num">
                            <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;">
                              ${renderActionButtons(m)}
                            </div>
                          </td>
                        </tr>
                      `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Mobile Card View (no horizontal scroll or overlapping columns) -->
          <div class="admin-matches-mobile">
            ${matchMetaRows
              .map(
                ({ m, sum, scoreFor, badgeHtml }) => `
                  <article class="admin-match-card ${m.status === 'live' ? 'is-live' : ''}">
                    <div class="admin-mc-head">
                      <div class="admin-mc-meta">
                        <strong>M${esc(m.matchNumber)}</strong>
                        <span>· ${esc(m.label || m.stage || 'League')}</span>
                        <span>· ${esc(m.overs)} ov</span>
                        <span>· max ${esc(m.maxWickets || 6)} wkts</span>
                      </div>
                      ${badgeHtml}
                    </div>

                    <div class="admin-mc-teams">
                      <div class="admin-mc-team-row">
                        <div class="admin-mc-team-left">
                          ${sum.teamA ? teamAvatar(sum.teamA, 'sm') : ''}
                          <span class="admin-mc-team-name">${esc(sum.teamA?.name || getMatchSlotLabel(m, 'A'))}</span>
                        </div>
                        <span class="admin-mc-score tabular">${scoreFor(m.teamAId) || ''}</span>
                      </div>
                      <div class="admin-mc-team-row">
                        <div class="admin-mc-team-left">
                          ${sum.teamB ? teamAvatar(sum.teamB, 'sm') : ''}
                          <span class="admin-mc-team-name">${esc(sum.teamB?.name || getMatchSlotLabel(m, 'B'))}</span>
                        </div>
                        <span class="admin-mc-score tabular">${scoreFor(m.teamBId) || ''}</span>
                      </div>
                    </div>

                    ${
                      m.resultText || m.dateTime || m.venue
                        ? `<div class="admin-mc-note ${m.resultText ? 'result' : ''}">
                             ${m.resultText ? esc(m.resultText) : `${esc(m.dateTime || '')}${m.dateTime && m.venue ? ' · ' : ''}${esc(m.venue || '')}`}
                           </div>`
                        : ''
                    }

                    <div class="admin-mc-actions">
                      ${renderActionButtons(m, 'admin-mc-primary')}
                    </div>
                  </article>
                `
              )
              .join('')}
          </div>
        `
        : `<div class="empty-state"><h3>No Matches Created</h3><p>Use "Auto-Generate 13 Matches" or click "+ New Match".</p></div>`
    }
  `;
}

export function renderAdminSettings(state, store) {
  const t = state.tournament || {};
  const s = state.settings || {};

  return `
    <div class="section-header">
      <div>
        <h1 class="section-title">Tournament Settings & Backup</h1>
        <p class="section-sub">Customize tournament branding, default overs, points system, Admin PIN, and data backups.</p>
      </div>
      <button type="button" class="btn btn-danger btn-sm" data-admin-action="logout">🚪 Log Out Admin</button>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">🏆 Tournament & Rules</h3></div>
        <form id="settingsForm" class="form-grid">
          <div class="form-group full">
            <label class="form-label">Tournament Name</label>
            <input class="input" name="name" value="${esc(t.name || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Short Name (Header)</label>
            <input class="input" name="shortName" value="${esc(t.shortName || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Venue Name</label>
            <input class="input" name="venue" value="${esc(t.venue || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Default Overs / Side</label>
            <input class="input" type="number" min="1" max="50" name="defaultOvers" value="${esc(s.defaultOvers ?? 6)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Default Max Wickets</label>
            <input class="input" type="number" min="1" max="10" name="defaultMaxWickets" value="${esc(s.defaultMaxWickets ?? 6)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Points for Win</label>
            <input class="input" type="number" min="1" max="10" name="winPoints" value="${esc(s.winPoints ?? 2)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Points for Tie / NR</label>
            <input class="input" type="number" min="0" max="5" name="tiePoints" value="${esc(s.tiePoints ?? 1)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Qualification Top N</label>
            <input class="input" type="number" min="1" max="6" name="qualifyCount" value="${esc(s.qualifyCount ?? 4)}" />
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.84rem;">
              <input type="checkbox" name="showDemoBanner" ${s.showDemoBanner ? 'checked' : ''} />
              Show welcome banner on View Panel
            </label>
          </div>
          <div class="form-group full" style="margin-top:6px;">
            <button type="submit" class="btn btn-primary">Save Settings</button>
          </div>
        </form>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-header"><h3 class="card-title">🔐 Change Admin PIN</h3></div>
          <form id="changePinForm" class="form-grid">
            <div class="form-group full">
              <label class="form-label">Current PIN</label>
              <input class="input" type="password" name="currentPin" required placeholder="${store.isDefaultPin ? 'Default: bpl2026' : 'Enter current PIN'}" />
            </div>
            <div class="form-group full">
              <label class="form-label">New PIN (min 4 characters)</label>
              <input class="input" type="password" name="newPin" minlength="4" required placeholder="Choose a new PIN" />
            </div>
            <div class="form-group full">
              <button type="submit" class="btn btn-gold">Update Admin PIN</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">💾 Backup & Tournament Reset</h3></div>
          <p style="font-size:0.84rem;color:var(--text-2);margin-top:0;">
            Storage: <strong>${store.storage === 'mongodb' ? 'MongoDB Atlas (Cloud Database)' : store.mode === 'server' ? 'Local JSON File (data/tournament.json)' : 'Browser Local Storage'}</strong>
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" data-admin-action="export-json">⬇ Export Backup JSON</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              ⬆ Import JSON
              <input type="file" id="importJsonInput" accept="application/json,.json" hidden />
            </label>
            <button type="button" class="btn btn-danger btn-sm" data-admin-action="clear-matches">Clear All Matches</button>
            <button type="button" class="btn btn-danger btn-sm" data-admin-action="reset-demo">Reset Demo Data</button>
          </div>
        </div>
      </div>
    </div>
  `;
}
