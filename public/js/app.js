// BPL Turf Cricket Tournament - App Controller, Router & Interactive Modals
import {
  computeInnings,
  computePlayerOfTheMatch,
  computePlayerProfile,
  computeResultText,
  createNewInnings,
  formatOvers,
  generateFixtures,
  getMatchSummary,
  getMaxWickets,
  getPlayerName,
  getTeamById,
  recordBall,
  syncPlayoffMatches,
  uid,
  undoLastBall
} from './engine.js';
import { store } from './store.js';
import {
  esc,
  renderFullScorecard,
  renderPlayerProfileModal,
  renderViewLive,
  renderViewMatches,
  renderViewPoints,
  renderViewStats
} from './views.js';
import {
  renderAdminLogin,
  renderAdminMatches,
  renderAdminScorer,
  renderAdminSettings,
  renderAdminTeams
} from './admin.js';

const TEAM_COLORS = [
  '#10b981', '#f59e0b', '#38bdf8', '#f43f5e',
  '#a78bfa', '#fb923c', '#2dd4bf', '#e879f9',
  '#84cc16', '#facc15'
];

const ui = {
  panel: 'view',         // 'view' | 'admin'
  section: 'live',       // view: live|points|matches|stats|scorecard ; admin: scorer|teams|matches|settings
  selectedMatchId: null,
  matchTab: null,        // null (auto) | 'live' | 'scorecard' | 'squads' | 'overs'
  showAllCommentary: false,
  scorecardInnings: null,
  matchFilter: 'all',
  pointsGroup: 'ALL',
  pointsIncludePlayoffs: false,
  scorerMatchId: null
};

function toast(msg, type = 'ok') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(18px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2900);
}

function compressImageFile(file, size = 112) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        // Prefer WebP when supported for ~30% smaller payloads over mobile data
        const webp = canvas.toDataURL('image/webp', 0.72);
        if (webp.startsWith('data:image/webp')) {
          resolve(webp);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

let pendingRenderFromSync = false;

function isUserEditingIn(container) {
  const active = document.activeElement;
  if (!active || !container || !container.contains(active)) return false;
  const tag = active.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (active.type || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(type);
  }
  return Boolean(active.isContentEditable);
}

function openModal(title, bodyHtml, onBind = null) {
  const backdrop = document.getElementById('modalBackdrop');
  const dialog = document.getElementById('modalDialog');
  dialog.innerHTML = `
    <div class="modal-header">
      <h2 class="modal-title">${esc(title)}</h2>
      <button type="button" class="modal-close" id="modalCloseBtn" aria-label="Close">×</button>
    </div>
    <div>${bodyHtml}</div>
  `;
  backdrop.classList.remove('hidden');
  backdrop.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  dialog.querySelector('#modalCloseBtn')?.addEventListener('click', closeModal);
  if (typeof onBind === 'function') onBind(dialog);
}

function closeModal() {
  const backdrop = document.getElementById('modalBackdrop');
  backdrop.classList.add('hidden');
  backdrop.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (pendingRenderFromSync) {
    pendingRenderFromSync = false;
    render();
  }
}

function isAdminPath() {
  const p = (location.pathname || '/').replace(/\/+$/, '') || '/';
  return p === '/admin' || p.startsWith('/admin/');
}

function parseHash() {
  const raw = (location.hash || '').replace(/^#/, '');
  const parts = raw.split('/').filter(Boolean);

  if (isAdminPath()) {
    ui.panel = 'admin';
    if (parts[0] === 'admin') {
      ui.section = ['scorer', 'teams', 'matches', 'settings'].includes(parts[1]) ? parts[1] : 'scorer';
    } else if (['scorer', 'teams', 'matches', 'settings'].includes(parts[0])) {
      ui.section = parts[0];
    } else {
      ui.section = 'scorer';
    }
    return;
  }

  // Root URL (/) is always View-only — never enter Admin panel from /
  ui.panel = 'view';
  if (parts[0] === 'view' && parts[1] === 'scorecard' && parts[2]) {
    ui.section = 'scorecard';
    ui.selectedMatchId = parts[2];
    ui.matchTab = ['live', 'scorecard', 'squads', 'overs'].includes(parts[3]) ? parts[3] : null;
  } else {
    const viewSec = parts[0] === 'view' ? parts[1] : parts[0];
    ui.section = ['live', 'points', 'matches', 'stats'].includes(viewSec) ? viewSec : 'live';
    if (ui.section === 'live') {
      ui.selectedMatchId = null;
      ui.matchTab = null;
      ui.scorecardInnings = null;
    }
  }
}

function navigate(route) {
  const clean = route.replace(/^#/, '');
  const wantsAdmin = clean.startsWith('admin');
  const targetPath = wantsAdmin ? '/admin' : '/';
  const targetHash = `#${clean}`;
  const currentPath = (location.pathname || '/').replace(/\/+$/, '') || '/';

  if (currentPath !== targetPath) {
    history.pushState(null, '', `${targetPath}${targetHash}`);
    parseHash();
    render();
  } else if (location.hash !== targetHash) {
    location.hash = targetHash;
  } else {
    parseHash();
    render();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateChrome() {
  const st = store.state;
  if (!st) return;

  document.title = `${st.tournament?.shortName || 'BPL'} — Live Scores & Admin`;
  document.getElementById('headerTournamentName').textContent = st.tournament?.shortName || 'BPL 2026';
  document.getElementById('headerTournamentSub').textContent = st.tournament?.venue || 'Turf Cricket Arena';
  document.getElementById('footerInfo').textContent = `${st.tournament?.name || 'BPL Turf Cricket Tournament'} · ${st.teams?.length || 0} Teams · ${st.matches?.length || 0} Matches`;

  const syncPill = document.getElementById('syncPill');
  if (store.mode === 'server' && store.connected) {
    syncPill.classList.remove('offline');
    syncPill.querySelector('.sync-label').textContent = 'Live';
    syncPill.title = store.storage === 'mongodb' ? 'Connected live (MongoDB Atlas)' : 'Connected live';
  } else if (store.mode === 'server') {
    syncPill.classList.add('offline');
    syncPill.querySelector('.sync-label').textContent = 'Syncing';
    syncPill.title = 'Reconnecting — polling every 5s';
  } else {
    syncPill.classList.add('offline');
    syncPill.querySelector('.sync-label').textContent = 'Local';
    syncPill.title = 'Running locally in browser storage';
  }

  const panelSwitcher = document.getElementById('panelSwitcher');
  if (panelSwitcher) {
    panelSwitcher.classList.toggle('hidden', ui.panel !== 'admin');
  }
  const viewBtn = document.getElementById('switchViewBtn');
  if (viewBtn) {
    viewBtn.classList.toggle('active', ui.panel === 'admin');
  }

  const liveCount = (st.matches || []).filter((m) => m.status === 'live').length;
  const viewTabs = [
    { key: 'live', label: 'Live', ico: '📺', badge: liveCount || 0 },
    { key: 'points', label: 'Points Table', ico: '🏆' },
    { key: 'matches', label: 'Matches', ico: '📅' },
    { key: 'stats', label: 'Stats & Teams', ico: '⭐' }
  ];
  const adminTabs = [
    { key: 'scorer', label: 'Live Scorer', ico: '🏏', badge: liveCount || 0 },
    { key: 'matches', label: 'Matches', ico: '📅' },
    { key: 'teams', label: 'Teams', ico: '👥' },
    { key: 'settings', label: 'Settings', ico: '⚙️' }
  ];

  const activeTabs = ui.panel === 'admin' ? adminTabs : viewTabs;
  const activeKey = ui.section === 'scorecard' ? 'matches' : ui.section;

  const subnavEl = document.getElementById('subnav');
  subnavEl.innerHTML = activeTabs
    .map(
      (t) => `<button type="button" class="subnav-tab ${activeKey === t.key ? 'active' : ''}" data-nav="${ui.panel}/${t.key}">
        <span>${t.ico}</span><span>${esc(t.label)}</span>
        ${t.badge ? `<span class="tab-badge">${t.badge}</span>` : ''}
      </button>`
    )
    .join('');
  bindCommonNav(subnavEl);

  const mobileNavEl = document.getElementById('mobileBottomNav');
  mobileNavEl.innerHTML = activeTabs
    .map(
      (t) => `<button type="button" class="mnav-btn ${activeKey === t.key ? 'active' : ''}" data-nav="${ui.panel}/${t.key}">
        <span class="mnav-ico">${t.ico}</span>
        <span>${esc(t.label.split(' ')[0])}</span>
      </button>`
    )
    .join('');
  bindCommonNav(mobileNavEl);
}

// Set true to show ONLY /home-notice.jpg on the public URL (/); /admin stays fully accessible
const SHOW_PUBLIC_PHOTO_ONLY = true;

function renderPublicPhotoOnly(root) {
  document.body.classList.add('home-locked');
  document.title = 'BPL 2027';
  root.innerHTML = `
    <div class="home-only-screen">
      <img class="home-only-img" src="/home-notice.jpg?v=1" alt="Notice to all BPL players" />
    </div>
  `;
}

function render() {
  const root = document.getElementById('appRoot');
  if (SHOW_PUBLIC_PHOTO_ONLY && ui.panel !== 'admin') {
    renderPublicPhotoOnly(root);
    return;
  }
  document.body.classList.remove('home-locked');

  const st = store.state;
  if (!st) return;

  // Preserve horizontal scroll positions on tables & filter bars across live SSE updates
  const tableScrolls = Array.from(root.querySelectorAll('.table-wrap')).map((el) => el.scrollLeft);
  const pillScrolls = Array.from(root.querySelectorAll('.filter-pills')).map((el) => el.scrollLeft);

  updateChrome();

  if (ui.panel === 'view') {
    if (ui.section === 'scorecard') {
      const m = (st.matches || []).find((x) => x.id === ui.selectedMatchId);
      root.innerHTML = m ? renderFullScorecard(m, st, ui) : renderViewMatches(st, ui);
    } else if (ui.section === 'points') {
      root.innerHTML = renderViewPoints(st, ui);
    } else if (ui.section === 'matches') {
      root.innerHTML = renderViewMatches(st, ui);
    } else if (ui.section === 'stats') {
      root.innerHTML = renderViewStats(st, ui);
    } else {
      root.innerHTML = renderViewLive(st, ui);
    }
    bindViewEvents(root);
  } else {
    if (!store.isAdmin) {
      root.innerHTML = renderAdminLogin(store);
      bindLoginEvents(root);
      return;
    }
    if (ui.section === 'teams') {
      root.innerHTML = renderAdminTeams(st);
    } else if (ui.section === 'matches') {
      root.innerHTML = renderAdminMatches(st);
    } else if (ui.section === 'settings') {
      root.innerHTML = renderAdminSettings(st, store);
    } else {
      root.innerHTML = renderAdminScorer(st, ui);
    }
    bindAdminEvents(root);
  }

  root.querySelectorAll('.table-wrap').forEach((el, idx) => {
    if (tableScrolls[idx]) el.scrollLeft = tableScrolls[idx];
  });
  root.querySelectorAll('.filter-pills').forEach((el, idx) => {
    if (pillScrolls[idx]) el.scrollLeft = pillScrolls[idx];
  });

  // Always keep the admin scorer over bar scrolled to the current / latest ball
  const scorerStrip = root.querySelector('#scorerBallStrip');
  if (scorerStrip) {
    scorerStrip.scrollLeft = scorerStrip.scrollWidth;
    requestAnimationFrame(() => {
      scorerStrip.scrollLeft = scorerStrip.scrollWidth;
    });
  }
}

async function mutateState(fn, successMsg = null) {
  const snapshot = store.state ? JSON.parse(JSON.stringify(store.state)) : null;
  try {
    const next = JSON.parse(JSON.stringify(store.state));
    fn(next);
    // Keep upcoming playoff fixtures (Q1, Eliminator, Q2, FINAL) synced with Points Table & results
    syncPlayoffMatches(next);
    await store.saveState(next);
    if (successMsg) toast(successMsg);
  } catch (err) {
    // On 409 version conflict, store.state already holds the latest server state — do not roll it back
    if (!err.isConflict && snapshot) {
      store.state = snapshot;
      store.emit();
    }
    toast(err.message || 'Could not save changes', 'error');
  }
}

/* ================= EVENT BINDINGS ================= */
function bindCommonNav(container) {
  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => navigate(el.dataset.nav));
  });
  container.querySelectorAll('[data-open-match]').forEach((el) => {
    const openIt = () => {
      ui.selectedMatchId = el.dataset.openMatch;
      ui.matchTab = null;
      ui.showAllCommentary = false;
      ui.scorecardInnings = null;
      navigate(`view/scorecard/${el.dataset.openMatch}`);
    };
    el.addEventListener('click', openIt);
    if (el.getAttribute('role') === 'button') {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openIt();
        }
      });
    }
  });
}

function openPlayerProfileModal(playerId) {
  const profile = computePlayerProfile(store.state, playerId);
  if (!profile) {
    toast('Player stats not found', 'warn');
    return;
  }
  openModal('Player Profile', renderPlayerProfileModal(profile), (dialog) => {
    dialog.querySelectorAll('[data-profile-match]').forEach((row) => {
      const goMatch = () => {
        const matchId = row.dataset.profileMatch;
        closeModal();
        ui.selectedMatchId = matchId;
        ui.matchTab = null;
        ui.showAllCommentary = false;
        ui.scorecardInnings = null;
        navigate(`view/scorecard/${matchId}`);
      };
      row.addEventListener('click', goMatch);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goMatch();
        }
      });
    });
  });
}

function bindViewEvents(root) {
  bindCommonNav(root);
  root.querySelectorAll('[data-open-player]').forEach((el) => {
    const openIt = () => openPlayerProfileModal(el.dataset.openPlayer);
    el.addEventListener('click', openIt);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openIt();
      }
    });
  });
  root.querySelectorAll('[data-match-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.dataset.matchTab;
      ui.matchTab = nextTab;
      if (ui.selectedMatchId) {
        const nextHash = `#view/scorecard/${ui.selectedMatchId}/${nextTab}`;
        if (location.hash !== nextHash) {
          history.replaceState(null, '', nextHash);
        }
      }
      render();
    });
  });
  root.querySelectorAll('[data-toggle-commentary]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.showAllCommentary = !ui.showAllCommentary;
      render();
    });
  });
  root.querySelectorAll('[data-sc-inn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.scorecardInnings = Number(btn.dataset.scInn);
      render();
    });
  });
  root.querySelectorAll('[data-match-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.matchFilter = btn.dataset.matchFilter;
      render();
    });
  });
  root.querySelectorAll('[data-pts-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.pointsGroup = btn.dataset.ptsGroup;
      render();
    });
  });
  root.querySelectorAll('[data-pts-playoffs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.pointsIncludePlayoffs = !ui.pointsIncludePlayoffs;
      render();
    });
  });
}

function bindLoginEvents(root) {
  bindCommonNav(root);
  const form = root.querySelector('#adminLoginForm');
  const errEl = root.querySelector('#adminLoginError');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = root.querySelector('#adminPinInput').value;
    try {
      await store.login(pin);
      toast('Admin Panel unlocked!');
      render();
    } catch (err) {
      errEl.textContent = err.message || 'Incorrect PIN';
      errEl.style.display = 'block';
    }
  });
}

function getActiveScorerMatch() {
  const matches = store.state.matches || [];
  if (ui.scorerMatchId) {
    const found = matches.find((m) => m.id === ui.scorerMatchId);
    if (found) return found;
  }
  return matches.find((m) => m.status === 'live') || null;
}

function bindAdminEvents(root) {
  bindCommonNav(root);

  // Switch live match inside scorer
  root.querySelector('#scorerMatchPicker')?.addEventListener('change', (e) => {
    ui.scorerMatchId = e.target.value;
    render();
  });

  // Top-level admin actions
  root.querySelectorAll('[data-admin-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.adminAction;
      if (action === 'add-team') openTeamModal(null);
      else if (action === 'new-match') openMatchModal(null);
      else if (action === 'generate-fixtures') openGenerateFixturesModal();
      else if (action === 'logout') {
        store.logout().then(() => {
          toast('Logged out of Admin Panel');
          navigate('view/live');
        });
      } else if (action === 'export-json') {
        (async () => {
          let backupState = store.state;
          if (store.mode === 'server' && store.token) {
            try {
              const base = (window.BPL_CONFIG?.API_BASE || '').trim().replace(/\/+$/, '');
              const res = await fetch(`${base}/api/state/full`, {
                headers: { 'x-admin-token': store.token },
                cache: 'no-store'
              });
              if (res.ok) {
                const full = await res.json();
                if (full?.state) backupState = full.state;
              }
            } catch (_) {}
          }
          const blob = new Blob([JSON.stringify(backupState, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `bpl-tournament-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(url);
          toast('Backup downloaded!');
        })();
      } else if (action === 'clear-matches') {
        if (!confirm('Clear ALL matches and scorecards? Teams and players will be kept.')) return;
        mutateState((next) => {
          next.matches = [];
          next.settings.showDemoBanner = false;
        }, 'All matches cleared.');
      } else if (action === 'reset-demo') {
        if (!confirm('Reset everything back to demo BPL 6-team, 13-match data?')) return;
        store.resetDemoData().then(() => toast('Demo tournament data restored.'));
      }
    });
  });

  // Import JSON
  root.querySelector('#importJsonInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.teams || !parsed.matches) throw new Error('Invalid tournament JSON format');
      await store.saveState(parsed);
      toast('Tournament backup imported!');
    } catch (err) {
      toast(err.message || 'Import failed', 'error');
    }
    e.target.value = '';
  });

  // Team CRUD
  root.querySelectorAll('[data-edit-team]').forEach((btn) => {
    btn.addEventListener('click', () => openTeamModal(btn.dataset.editTeam));
  });
  root.querySelectorAll('[data-delete-team]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const team = getTeamById(store.state, btn.dataset.deleteTeam);
      if (!team || !confirm(`Delete team "${team.name}" and its players?`)) return;
      mutateState((next) => {
        next.teams = next.teams.filter((t) => t.id !== team.id);
      }, `Deleted ${team.name}`);
    });
  });

  // Quick Add Player
  root.querySelectorAll('.quick-add-player-form').forEach((form) => {
    let pendingPhoto = '';
    const fileInput = form.querySelector('input[name="playerPhotoFile"]');
    const photoLabel = form.querySelector('.quick-photo-label');
    fileInput?.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        pendingPhoto = await compressImageFile(f, 128);
        if (photoLabel) photoLabel.textContent = '✓ Photo';
      } catch (err) {
        toast(err.message || 'Could not load photo', 'error');
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const teamId = form.dataset.teamId;
      const name = form.playerName.value.trim();
      const role = form.playerRole.value;
      if (!name) return;
      const photoToSave = pendingPhoto;
      pendingPhoto = '';
      await mutateState((next) => {
        const team = next.teams.find((t) => t.id === teamId);
        if (!team) return;
        if (!Array.isArray(team.players)) team.players = [];
        team.players.push({ id: uid('p'), name, role, photo: photoToSave });
      }, `Added ${name}`);
      const nextInput = document.querySelector(`.quick-add-player-form[data-team-id="${teamId}"] input[name="playerName"]`);
      if (nextInput) {
        nextInput.value = '';
        nextInput.focus();
      }
    });
  });

  // Edit / Delete Player
  root.querySelectorAll('[data-edit-player]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [teamId, playerId] = btn.dataset.editPlayer.split(':');
      openPlayerModal(teamId, playerId);
    });
  });
  root.querySelectorAll('[data-delete-player]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [teamId, playerId] = btn.dataset.deletePlayer.split(':');
      mutateState((next) => {
        const team = next.teams.find((t) => t.id === teamId);
        if (!team) return;
        team.players = (team.players || []).filter((p) => p.id !== playerId);
      }, 'Player removed');
    });
  });

  // Match CRUD & Launchers
  root.querySelectorAll('[data-edit-match]').forEach((btn) => {
    btn.addEventListener('click', () => openMatchModal(btn.dataset.editMatch));
  });
  root.querySelectorAll('[data-delete-match]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.deleteMatch;
      if (!confirm('Delete this match permanently?')) return;
      mutateState((next) => {
        next.matches = next.matches.filter((m) => m.id !== id);
        if (ui.scorerMatchId === id) ui.scorerMatchId = null;
      }, 'Match deleted');
    });
  });
  root.querySelectorAll('[data-start-match]').forEach((btn) => {
    btn.addEventListener('click', () => openStartMatchModal(btn.dataset.startMatch));
  });
  root.querySelectorAll('[data-score-match]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.scorerMatchId = btn.dataset.scoreMatch;
      navigate('admin/scorer');
    });
  });
  root.querySelectorAll('[data-open-manual]').forEach((btn) => {
    btn.addEventListener('click', () => openManualScorecardModal(btn.dataset.openManual));
  });

  // LIVE SCORER KEYPAD
  root.querySelectorAll('[data-ball-run]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const runs = Number(btn.dataset.ballRun);
      const match = getActiveScorerMatch();
      if (!match) return;
      applyBall(match.id, { runsOffBat: runs });
    });
  });

  root.querySelectorAll('[data-ball-extra]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.ballExtra;
      const match = getActiveScorerMatch();
      if (!match) return;
      openExtraModal(match.id, type);
    });
  });

  root.querySelectorAll('[data-ball-wicket]').forEach((btn) => {
    btn.addEventListener('click', () => openWicketModal(btn.dataset.ballWicket));
  });

  root.querySelectorAll('[data-undo-ball]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.undoBall;
      mutateState((next) => {
        const idx = next.matches.findIndex((m) => m.id === id);
        if (idx >= 0) next.matches[idx] = undoLastBall(next.matches[idx]);
      }, 'Last ball undone');
    });
  });

  root.querySelectorAll('[data-swap-strike]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.swapStrike;
      mutateState((next) => {
        const m = next.matches.find((x) => x.id === id);
        const inn = m?.innings?.[m.currentInnings];
        if (!inn || !inn.nonStrikerId) return;
        [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
      }, 'Strike swapped');
    });
  });

  root.querySelectorAll('[data-pick-bowler]').forEach((btn) => {
    btn.addEventListener('click', () => openPickBowlerModal(btn.dataset.pickBowler));
  });
  root.querySelectorAll('[data-pick-batter]').forEach((btn) => {
    btn.addEventListener('click', () => openPickBatterModal(btn.dataset.pickBatter));
  });
  root.querySelectorAll('[data-start-second]').forEach((btn) => {
    btn.addEventListener('click', () => openStartSecondInningsModal(btn.dataset.startSecond));
  });
  root.querySelectorAll('[data-finish-match]').forEach((btn) => {
    btn.addEventListener('click', () => openFinishMatchModal(btn.dataset.finishMatch));
  });

  // Settings form
  root.querySelector('#settingsForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    mutateState((next) => {
      next.tournament = {
        ...next.tournament,
        name: f.name.value.trim(),
        shortName: f.shortName.value.trim(),
        venue: f.venue.value.trim()
      };
      next.settings = {
        ...next.settings,
        defaultOvers: Math.max(1, Number(f.defaultOvers.value) || 6),
        defaultMaxWickets: Math.max(1, Math.min(10, Number(f.defaultMaxWickets.value) || 6)),
        winPoints: Number(f.winPoints.value) || 2,
        tiePoints: Number(f.tiePoints.value) || 1,
        qualifyCount: Math.max(1, Number(f.qualifyCount.value) || 4),
        showDemoBanner: Boolean(f.showDemoBanner.checked)
      };
    }, 'Settings saved!');
  });

  // Change PIN form
  root.querySelector('#changePinForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await store.changePin(f.currentPin.value.trim(), f.newPin.value.trim());
      f.reset();
      toast('Admin PIN updated! Admin locked on all devices — please log in with your new PIN.');
    } catch (err) {
      toast(err.message || 'Failed to update PIN', 'error');
    }
  });
}

async function applyBall(matchId, payload) {
  // Keep scorer pinned to this match so even after the final ball completes it, Undo stays visible!
  ui.scorerMatchId = matchId;
  let postPrompt = null;
  await mutateState((next) => {
    const idx = next.matches.findIndex((m) => m.id === matchId);
    if (idx < 0) return;
    const updated = recordBall(next.matches[idx], next, payload);
    next.matches[idx] = updated;

    const inn = updated.innings[updated.currentInnings];
    const target = updated.currentInnings === 1 ? computeInnings(updated.innings[0], updated, next).totalRuns + 1 : null;
    const stats = computeInnings(inn, updated, next, target);
    if (updated.status === 'live' && !inn.isCompleted) {
      if (stats.needsNewBowler) postPrompt = 'bowler';
      else if (stats.needsNewBatter || !inn.strikerId) postPrompt = 'batter';
    } else if (updated.status === 'completed') {
      postPrompt = 'finished';
    }
  });

  if (postPrompt === 'bowler') openPickBowlerModal(matchId);
  else if (postPrompt === 'batter') openPickBatterModal(matchId);
  else if (postPrompt === 'finished') toast('Match Completed! Points table updated 🏆');
}

/* ================= MODALS ================= */
function openTeamModal(teamId) {
  const existing = teamId ? getTeamById(store.state, teamId) : null;
  const color = existing?.color || TEAM_COLORS[(store.state.teams?.length || 0) % TEAM_COLORS.length];
  let logoData = existing?.logo || '';

  openModal(
    existing ? `Edit Team — ${existing.name}` : 'Add New Team',
    `
      <form id="teamForm" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Team Name</label>
          <input class="input" name="name" value="${esc(existing?.name || '')}" placeholder="e.g. Royal Strikers" required />
        </div>
        <div class="form-group">
          <label class="form-label">Short Code (2-4 letters)</label>
          <input class="input" name="shortName" maxlength="4" value="${esc(existing?.shortName || '')}" placeholder="RS" />
        </div>
        <div class="form-group">
          <label class="form-label">Group</label>
          <select class="select" name="group">
            <option value="A" ${existing?.group === 'A' ? 'selected' : ''}>Group A</option>
            <option value="B" ${existing?.group === 'B' ? 'selected' : ''}>Group B</option>
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Captain Name (optional)</label>
          <input class="input" name="captain" value="${esc(existing?.captain || '')}" placeholder="Team Captain" />
        </div>
        <div class="form-group full">
          <label class="form-label">Team Logo (Upload or Image URL)</label>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <img id="teamLogoPreview" src="${esc(logoData)}" alt="Logo preview" class="team-avatar team-logo-img ${logoData ? '' : 'hidden'}" />
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              📁 Upload Logo
              <input type="file" id="teamLogoFile" accept="image/*" hidden />
            </label>
            <input class="input" name="logoUrl" id="teamLogoUrl" value="${esc(logoData.startsWith('data:') ? '' : logoData)}" placeholder="or paste logo URL" style="flex:1;min-width:160px;" />
            <button type="button" class="btn btn-ghost btn-sm ${logoData ? '' : 'hidden'}" id="clearTeamLogoBtn">Remove</button>
          </div>
        </div>
        <div class="form-group full">
          <label class="form-label">Team Accent Color</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
            ${TEAM_COLORS.map(
              (c) => `<label style="cursor:pointer;position:relative;display:inline-flex;">
                <input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''} style="position:absolute;opacity:0;pointer-events:none;width:1px;height:1px;" />
                <span class="color-swatch" data-swatch="${c}" style="display:inline-block;width:28px;height:28px;border-radius:8px;background:${c};border:3px solid ${c === color ? '#009270' : 'transparent'};"></span>
              </label>`
            ).join('')}
          </div>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${existing ? 'Save Changes' : 'Create Team'}</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      const preview = dialog.querySelector('#teamLogoPreview');
      const urlInput = dialog.querySelector('#teamLogoUrl');
      const fileInput = dialog.querySelector('#teamLogoFile');
      const clearBtn = dialog.querySelector('#clearTeamLogoBtn');

      const syncPreview = (src) => {
        logoData = src;
        if (src) {
          preview.src = src;
          preview.classList.remove('hidden');
          clearBtn.classList.remove('hidden');
        } else {
          preview.classList.add('hidden');
          clearBtn.classList.add('hidden');
        }
      };

      fileInput?.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        try {
          const dataUrl = await compressImageFile(f, 144);
          urlInput.value = '';
          syncPreview(dataUrl);
        } catch (err) {
          toast(err.message || 'Invalid image', 'error');
        }
      });

      urlInput?.addEventListener('input', () => {
        syncPreview(urlInput.value.trim());
      });

      clearBtn?.addEventListener('click', () => {
        urlInput.value = '';
        fileInput.value = '';
        syncPreview('');
      });

      dialog.querySelectorAll('.color-swatch').forEach((sw) => {
        sw.addEventListener('click', () => {
          dialog.querySelectorAll('.color-swatch').forEach((s) => (s.style.borderColor = 'transparent'));
          sw.style.borderColor = '#009270';
        });
      });
      dialog.querySelector('#teamForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const name = f.name.value.trim();
        if (!name) return;
        const chosenColor = dialog.querySelector('input[name="color"]:checked')?.value || color;
        const shortName = (f.shortName.value.trim() || name.split(/\s+/).map((w) => w[0]).join('')).toUpperCase().slice(0, 4);
        mutateState((next) => {
          if (existing) {
            const t = next.teams.find((x) => x.id === existing.id);
            if (t) {
              t.name = name;
              t.shortName = shortName;
              t.group = f.group.value;
              t.captain = f.captain.value.trim();
              t.color = chosenColor;
              t.logo = logoData;
            }
          } else {
            next.teams.push({
              id: uid('team'),
              name,
              shortName,
              group: f.group.value,
              captain: f.captain.value.trim(),
              color: chosenColor,
              logo: logoData,
              players: []
            });
          }
        }, existing ? 'Team updated' : `Added team ${name}`);
        closeModal();
      });
    }
  );
}

function openPlayerModal(teamId, playerId) {
  const team = getTeamById(store.state, teamId);
  const player = team?.players?.find((p) => p.id === playerId);
  if (!player) return;
  let photoData = player.photo || '';

  openModal(
    `Edit Player — ${team.name}`,
    `
      <form id="playerForm" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Player Name</label>
          <input class="input" name="name" value="${esc(player.name)}" required />
        </div>
        <div class="form-group full">
          <label class="form-label">Role</label>
          <select class="select" name="role">
            ${['All-Rounder', 'Batsman', 'Bowler', 'WK'].map((r) => `<option value="${r}" ${player.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Player Photo (Upload or Image URL)</label>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <img id="playerPhotoPreview" src="${esc(photoData)}" alt="Player photo" class="player-avatar lg ${photoData ? '' : 'hidden'}" />
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              📷 Upload Photo
              <input type="file" id="playerPhotoFile" accept="image/*" hidden />
            </label>
            <input class="input" name="photoUrl" id="playerPhotoUrl" value="${esc(photoData.startsWith('data:') ? '' : photoData)}" placeholder="or paste photo URL" style="flex:1;min-width:150px;" />
            <button type="button" class="btn btn-ghost btn-sm ${photoData ? '' : 'hidden'}" id="clearPlayerPhotoBtn">Remove</button>
          </div>
        </div>
        <div class="form-group full">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.86rem;">
            <input type="checkbox" name="isCaptain" ${team.captain === player.name ? 'checked' : ''} />
            Set as Team Captain
          </label>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Player</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      const preview = dialog.querySelector('#playerPhotoPreview');
      const urlInput = dialog.querySelector('#playerPhotoUrl');
      const fileInput = dialog.querySelector('#playerPhotoFile');
      const clearBtn = dialog.querySelector('#clearPlayerPhotoBtn');

      const syncPreview = (src) => {
        photoData = src;
        if (src) {
          preview.src = src;
          preview.classList.remove('hidden');
          clearBtn.classList.remove('hidden');
        } else {
          preview.classList.add('hidden');
          clearBtn.classList.add('hidden');
        }
      };

      fileInput?.addEventListener('change', async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        try {
          const dataUrl = await compressImageFile(f, 128);
          urlInput.value = '';
          syncPreview(dataUrl);
        } catch (err) {
          toast(err.message || 'Invalid image', 'error');
        }
      });

      urlInput?.addEventListener('input', () => {
        syncPreview(urlInput.value.trim());
      });

      clearBtn?.addEventListener('click', () => {
        urlInput.value = '';
        fileInput.value = '';
        syncPreview('');
      });

      dialog.querySelector('#playerForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        mutateState((next) => {
          const t = next.teams.find((x) => x.id === teamId);
          const p = t?.players?.find((x) => x.id === playerId);
          if (!p) return;
          p.name = f.name.value.trim();
          p.role = f.role.value;
          p.photo = photoData;
          if (f.isCaptain.checked) t.captain = p.name;
          else if (t.captain === player.name) t.captain = '';
        }, 'Player updated');
        closeModal();
      });
    }
  );
}

function openMatchModal(matchId) {
  const teams = store.state.teams || [];
  if (teams.length < 2) {
    toast('Add at least 2 teams first!', 'warn');
    return;
  }
  const existing = matchId ? store.state.matches.find((m) => m.id === matchId) : null;
  const nextNum = (store.state.matches || []).reduce((mx, m) => Math.max(mx, Number(m.matchNumber) || 0), 0) + 1;
  const teamOpts = (selId) => teams.map((t) => `<option value="${esc(t.id)}" ${t.id === selId ? 'selected' : ''}>${esc(t.name)}</option>`).join('');

  openModal(
    existing ? `Edit Match #${existing.matchNumber}` : 'Create New Match',
    `
      <form id="matchForm" class="form-grid">
        <div class="form-group">
          <label class="form-label">Team A</label>
          <select class="select" name="teamAId" required>${teamOpts(existing?.teamAId || teams[0].id)}</select>
        </div>
        <div class="form-group">
          <label class="form-label">Team B</label>
          <select class="select" name="teamBId" required>${teamOpts(existing?.teamBId || teams[1].id)}</select>
        </div>
        <div class="form-group">
          <label class="form-label">Match #</label>
          <input class="input" type="number" min="1" name="matchNumber" value="${esc(existing?.matchNumber ?? nextNum)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Stage</label>
          <select class="select" name="stage">
            ${['League', 'Quarter-Final', 'Semi-Final', 'Qualifier', 'Eliminator', 'Final'].map((s) => `<option value="${s}" ${existing?.stage === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Overs per Side</label>
          <input class="input" type="number" min="1" max="50" name="overs" value="${esc(existing?.overs ?? store.state.settings?.defaultOvers ?? 6)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Max Wickets (Turf Rule)</label>
          <input class="input" type="number" min="1" max="10" name="maxWickets" value="${esc(existing?.maxWickets ?? store.state.settings?.defaultMaxWickets ?? 6)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Label (e.g. Group A)</label>
          <input class="input" name="label" value="${esc(existing?.label || '')}" placeholder="Group A / Grand Final" />
        </div>
        <div class="form-group">
          <label class="form-label">Date & Time</label>
          <input class="input" name="dateTime" value="${esc(existing?.dateTime || '')}" placeholder="Day 1 · 6:00 PM" />
        </div>
        <div class="form-group full">
          <label class="form-label">Venue</label>
          <input class="input" name="venue" value="${esc(existing?.venue || store.state.tournament?.venue || 'Main Floodlight Turf')}" />
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">${existing ? 'Save Match' : 'Create Match'}</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#matchForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        if (f.teamAId.value === f.teamBId.value) {
          toast('Team A and Team B must be different!', 'error');
          return;
        }
        mutateState((next) => {
          if (existing) {
            const m = next.matches.find((x) => x.id === existing.id);
            if (!m) return;
            m.teamAId = f.teamAId.value;
            m.teamBId = f.teamBId.value;
            m.matchNumber = Number(f.matchNumber.value) || 1;
            m.stage = f.stage.value;
            m.label = f.label.value.trim() || f.stage.value;
            m.overs = Number(f.overs.value) || 6;
            m.maxWickets = Number(f.maxWickets.value) || 6;
            m.dateTime = f.dateTime.value.trim();
            m.venue = f.venue.value.trim();
            // Keep active innings overs in sync if admin adjusts overs mid-tournament
            (m.innings || []).forEach((inn) => {
              inn.maxOvers = m.overs;
              inn.maxWickets = m.maxWickets;
            });
          } else {
            next.matches.push({
              id: uid('m'),
              matchNumber: Number(f.matchNumber.value) || nextNum,
              teamAId: f.teamAId.value,
              teamBId: f.teamBId.value,
              stage: f.stage.value,
              label: f.label.value.trim() || f.stage.value,
              overs: Number(f.overs.value) || 6,
              maxWickets: Number(f.maxWickets.value) || 6,
              dateTime: f.dateTime.value.trim(),
              venue: f.venue.value.trim(),
              status: 'upcoming',
              tossWinnerId: null,
              tossDecision: null,
              currentInnings: 0,
              innings: [],
              winnerTeamId: null,
              resultType: null,
              resultText: '',
              manOfTheMatch: ''
            });
          }
        }, existing ? 'Match updated' : 'Match created!');
        closeModal();
      });
    }
  );
}

function openGenerateFixturesModal() {
  const teams = store.state.teams || [];
  if (teams.length < 2) {
    toast('Add teams first before generating schedule!', 'warn');
    return;
  }
  openModal(
    'Auto-Generate Tournament Schedule',
    `
      <form id="genForm" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Select Tournament Format</label>
          <select class="select" name="preset">
            <option value="bpl_2027" selected>BPL 2027 Official — 9 League + 4 Playoffs (Q1, Eliminator, Q2, FINAL) ⭐</option>
            <option value="13_groups">13 Matches — 2 Groups of 3 (Double Round-Robin + Final)</option>
            <option value="13_playoffs">13 Matches — 10 League + Semi-Final 1, Semi-Final 2 & Final</option>
            <option value="15_roundrobin">15 Matches — Full Round-Robin (Everyone plays everyone once)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Overs per Side</label>
          <input class="input" type="number" min="1" max="50" name="overs" value="${esc(store.state.settings?.defaultOvers ?? 6)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Max Wickets / Side</label>
          <input class="input" type="number" min="1" max="10" name="maxWickets" value="${esc(store.state.settings?.defaultMaxWickets ?? 6)}" />
        </div>
        <div class="form-group full">
          <div class="alert-banner alert-warn" style="margin:0;font-size:0.8rem;">
            ⚠️ Generating a new schedule replaces existing matches with fresh upcoming fixtures. Your teams and players stay untouched.
          </div>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Generate Fixtures</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#genForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const fixtures = generateFixtures(teams, f.preset.value, Number(f.overs.value) || 6, Number(f.maxWickets.value) || 6);
        mutateState((next) => {
          next.matches = fixtures;
          next.settings.showDemoBanner = false;
          ui.scorerMatchId = null;
        }, `Generated ${fixtures.length} matches!`);
        closeModal();
      });
    }
  );
}

function openStartMatchModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  if (!match) return;
  const teamA = getTeamById(store.state, match.teamAId);
  const teamB = getTeamById(store.state, match.teamBId);
  if (!teamA || !teamB) {
    toast('Waiting for league / playoff results to decide both teams.', 'warn');
    return;
  }

  const buildPlayerOpts = (team) =>
    (team.players || []).length
      ? team.players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.role || 'Player')})</option>`).join('')
      : `<option value="">Add players in Teams tab first</option>`;

  openModal(
    `Start Match #${match.matchNumber}: ${teamA.name} vs ${teamB.name}`,
    `
      <form id="startMatchForm" class="form-grid">
        <div class="form-group">
          <label class="form-label">Overs per Side</label>
          <input class="input" type="number" min="1" max="50" name="overs" value="${esc(match.overs || 6)}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Max Wickets</label>
          <input class="input" type="number" min="1" max="10" name="maxWickets" value="${esc(match.maxWickets || getMaxWickets(match, teamA))}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Toss Won By</label>
          <select class="select" name="tossWinnerId" id="smTossWinner">
            <option value="${esc(teamA.id)}">${esc(teamA.name)}</option>
            <option value="${esc(teamB.id)}">${esc(teamB.name)}</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Decision</label>
          <select class="select" name="tossDecision" id="smTossDecision">
            <option value="bat">Elected to Bat First</option>
            <option value="bowl">Elected to Bowl First</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Opening Striker *</label>
          <select class="select" name="strikerId" id="smStriker" required></select>
        </div>
        <div class="form-group">
          <label class="form-label">Opening Non-Striker</label>
          <select class="select" name="nonStrikerId" id="smNonStriker" required></select>
        </div>
        <div class="form-group full">
          <label class="form-label">Opening Bowler</label>
          <select class="select" name="bowlerId" id="smBowler" required></select>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">🏏 Start Live Scoring</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      const syncSelects = () => {
        const tossWin = dialog.querySelector('#smTossWinner').value;
        const dec = dialog.querySelector('#smTossDecision').value;
        const batId = dec === 'bat' ? tossWin : (tossWin === teamA.id ? teamB.id : teamA.id);
        const bowlId = batId === teamA.id ? teamB.id : teamA.id;
        const batTeam = batId === teamA.id ? teamA : teamB;
        const bowlTeam = bowlId === teamA.id ? teamA : teamB;
        dialog.querySelector('#smStriker').innerHTML = buildPlayerOpts(batTeam);
        dialog.querySelector('#smNonStriker').innerHTML = buildPlayerOpts(batTeam);
        if ((batTeam.players || []).length > 1) {
          dialog.querySelector('#smNonStriker').selectedIndex = 1;
        }
        dialog.querySelector('#smBowler').innerHTML = buildPlayerOpts(bowlTeam);
      };
      dialog.querySelector('#smTossWinner').addEventListener('change', syncSelects);
      dialog.querySelector('#smTossDecision').addEventListener('change', syncSelects);
      syncSelects();

      dialog.querySelector('#startMatchForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const strikerId = f.strikerId.value;
        const nonStrikerId = f.nonStrikerId.value;
        const bowlerId = f.bowlerId.value;
        if (!strikerId || !nonStrikerId || !bowlerId) {
          toast('Please add players to both teams first!', 'warn');
          return;
        }
        if (strikerId === nonStrikerId) {
          toast('Striker and Non-Striker must be different players!', 'error');
          return;
        }
        const tossWin = f.tossWinnerId.value;
        const dec = f.tossDecision.value;
        const batId = dec === 'bat' ? tossWin : (tossWin === teamA.id ? teamB.id : teamA.id);
        const bowlId = batId === teamA.id ? teamB.id : teamA.id;
        const overs = Number(f.overs.value) || 6;
        const maxWickets = Number(f.maxWickets.value) || 6;

        mutateState((next) => {
          const m = next.matches.find((x) => x.id === matchId);
          if (!m) return;
          m.overs = overs;
          m.maxWickets = maxWickets;
          m.tossWinnerId = tossWin;
          m.tossDecision = dec;
          m.status = 'live';
          m.currentInnings = 0;
          m.winnerTeamId = null;
          m.resultType = null;
          m.resultText = '';
          m.innings = [createNewInnings(batId, bowlId, overs, maxWickets, strikerId, nonStrikerId, bowlerId)];
          ui.scorerMatchId = m.id;
        }, 'Match is LIVE!');
        closeModal();
        navigate('admin/scorer');
      });
    }
  );
}

function openStartSecondInningsModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  if (!match || !match.innings?.[0]) return;
  const inn1 = match.innings[0];
  const chasingTeam = getTeamById(store.state, inn1.bowlingTeamId);
  const bowlingTeam = getTeamById(store.state, inn1.battingTeamId);
  const opts = (team) => (team?.players || []).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  const inn1Stats = computeInnings(inn1, match, store.state, null);

  openModal(
    `Start 2nd Innings — Target ${inn1Stats.totalRuns + 1}`,
    `
      <div class="alert-banner alert-emerald" style="margin-bottom:14px;">
        <span><strong>${esc(chasingTeam?.name)}</strong> need <strong>${inn1Stats.totalRuns + 1} runs</strong> in <strong>${esc(match.overs)} overs</strong> to win.</span>
      </div>
      <form id="secondInnForm" class="form-grid">
        <div class="form-group">
          <label class="form-label">Opening Striker (${esc(chasingTeam?.name || 'Batting Team')}) *</label>
          <select class="select" name="strikerId" required>${opts(chasingTeam)}</select>
        </div>
        <div class="form-group">
          <label class="form-label">Opening Non-Striker (${esc(chasingTeam?.name || 'Batting Team')})</label>
          <select class="select" name="nonStrikerId" id="s2NonStriker" required>${opts(chasingTeam)}</select>
        </div>
        <div class="form-group full">
          <label class="form-label">Opening Bowler (${esc(bowlingTeam?.name || 'Bowling Team')})</label>
          <select class="select" name="bowlerId" required>${opts(bowlingTeam)}</select>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">▶ Begin 2nd Innings</button>
        </div>
      </form>
    `,
    (dialog) => {
      if ((chasingTeam?.players || []).length > 1) dialog.querySelector('#s2NonStriker').selectedIndex = 1;
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#secondInnForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        if (f.strikerId.value === f.nonStrikerId.value) {
          toast('Pick two different openers!', 'error');
          return;
        }
        mutateState((next) => {
          const m = next.matches.find((x) => x.id === matchId);
          if (!m) return;
          m.innings[0].isCompleted = true;
          m.currentInnings = 1;
          m.innings[1] = createNewInnings(chasingTeam.id, bowlingTeam.id, m.overs, m.maxWickets, f.strikerId.value, f.nonStrikerId.value, f.bowlerId.value);
        }, '2nd Innings started!');
        closeModal();
      });
    }
  );
}

function openExtraModal(matchId, extraType) {
  const titles = {
    wide: 'Wide Ball (WD)',
    noball: 'No Ball (NB) — Triggers Free Hit!',
    bye: 'Bye (B)',
    legbye: 'Leg Bye (LB)'
  };
  const runBtns = extraType === 'wide'
    ? [0, 1, 2, 3, 4].map((n) => `<button type="button" class="key-btn" data-extra-val="${n}">${n === 0 ? 'WD' : `WD+${n}`}<small>${1 + n} total</small></button>`).join('')
    : extraType === 'noball'
    ? [0, 1, 2, 3, 4, 6].map((n) => `<button type="button" class="key-btn ${n === 4 ? 'k-four' : n === 6 ? 'k-six' : ''}" data-extra-val="${n}">${n === 0 ? 'NB' : `NB+${n}`}<small>${1 + n} total</small></button>`).join('')
    : [1, 2, 3, 4].map((n) => `<button type="button" class="key-btn" data-extra-val="${n}">${n}<small>${extraType === 'bye' ? 'Bye' : 'Leg Bye'}</small></button>`).join('');

  openModal(
    titles[extraType] || 'Extra Delivery',
    `
      <p style="font-size:0.85rem;color:var(--text-2);margin-top:0;">
        ${extraType === 'wide' ? 'Select additional runs taken on this wide:' : extraType === 'noball' ? 'Select runs scored off the bat on this no ball (next ball is a Free Hit):' : 'Select runs taken:'}
      </p>
      <div class="keypad-grid" style="grid-template-columns:repeat(3,1fr);">
        ${runBtns}
      </div>
    `,
    (dialog) => {
      dialog.querySelectorAll('[data-extra-val]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.extraVal);
          closeModal();
          if (extraType === 'noball') {
            applyBall(matchId, { extraType: 'noball', runsOffBat: val, extraRuns: 0 });
          } else {
            applyBall(matchId, { extraType, extraRuns: val, runsOffBat: 0 });
          }
        });
      });
    }
  );
}

function openWicketModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  const inn = match?.innings?.[match.currentInnings];
  if (!inn) return;
  const stats = computeInnings(inn, match, store.state, null);
  const battingTeam = stats.battingTeam;
  const bowlingTeam = stats.bowlingTeam;

  const strikerName = getPlayerName(store.state, inn.strikerId);
  const nonStrikerName = getPlayerName(store.state, inn.nonStrikerId);
  const availableNext = (battingTeam?.players || []).filter(
    (p) => !stats.batters.some((b) => b.playerId === p.id && (b.isOut || b.onCrease))
  );

  openModal(
    stats.freeHitNext ? 'Wicket on FREE HIT (Run Out Only!)' : 'Record Wicket / Dismissal',
    `
      <form id="wicketForm" class="form-grid">
        ${stats.freeHitNext ? `<div class="form-group full"><div class="alert-banner alert-warn" style="margin:0;">⚡ This ball is a Free Hit — only <strong>Run Out</strong> is allowed.</div></div>` : ''}
        <div class="form-group">
          <label class="form-label">Dismissal Type</label>
          <select class="select" name="wicketType" id="wkTypeSelect">
            ${
              stats.freeHitNext
                ? `<option value="runout">Run Out</option>`
                : `<option value="caught">Caught</option>
                   <option value="bowled">Bowled</option>
                   <option value="runout">Run Out</option>
                   <option value="lbw">LBW</option>
                   <option value="stumped">Stumped</option>
                   <option value="hitwicket">Hit Wicket</option>
                   <option value="retired">Retired Hurt</option>`
            }
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Who is Out?</label>
          <select class="select" name="outPlayerId">
            <option value="${esc(inn.strikerId)}">${esc(strikerName)} (Striker *)</option>
            ${inn.nonStrikerId ? `<option value="${esc(inn.nonStrikerId)}">${esc(nonStrikerName)} (Non-Striker)</option>` : ''}
          </select>
        </div>
        <div class="form-group" id="wkFielderGroup">
          <label class="form-label" id="wkFielderLabel">${stats.freeHitNext ? `Run Out By (${esc(bowlingTeam?.name || 'Fielding Team')})` : `Caught By (${esc(bowlingTeam?.name || 'Fielding Team')})`}</label>
          <select class="select" name="fielderName" id="wkFielderSelect">
            <option value="">— Select Player (optional) —</option>
            ${(bowlingTeam?.players || [])
              .map(
                (p) => `<option value="${esc(p.name)}">${esc(p.name)}${p.role ? ` (${esc(p.role)})` : ''}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Runs Completed on Ball</label>
          <input class="input" type="number" min="0" max="4" name="runsOffBat" value="0" />
        </div>
        <div class="form-group full">
          <label class="form-label">Next Batter In</label>
          <select class="select" name="nextBatterId">
            ${
              availableNext.length
                ? availableNext.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.role || 'Player')})</option>`).join('')
                : stats.wickets + 1 < stats.maxWickets && inn.nonStrikerId
                ? `<option value="">No remaining batters (Last batter continues)</option>`
                : `<option value="">No remaining batters (All Out)</option>`
            }
          </select>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-danger">Confirm Wicket</button>
        </div>
      </form>
    `,
    (dialog) => {
      const wkTypeSelect = dialog.querySelector('#wkTypeSelect');
      const fielderGroup = dialog.querySelector('#wkFielderGroup');
      const fielderLabel = dialog.querySelector('#wkFielderLabel');
      const fielderSelect = dialog.querySelector('#wkFielderSelect');
      const fieldingTeamName = bowlingTeam?.name || 'Fielding Team';

      const syncFielderUI = () => {
        if (!wkTypeSelect || !fielderGroup || !fielderLabel || !fielderSelect) return;
        const type = wkTypeSelect.value;
        if (type === 'caught') {
          fielderGroup.classList.remove('hidden');
          fielderLabel.textContent = `Caught By (${fieldingTeamName})`;
        } else if (type === 'runout') {
          fielderGroup.classList.remove('hidden');
          fielderLabel.textContent = `Run Out By (${fieldingTeamName})`;
        } else if (type === 'stumped') {
          fielderGroup.classList.remove('hidden');
          fielderLabel.textContent = `Stumped By (${fieldingTeamName})`;
        } else {
          fielderGroup.classList.add('hidden');
          fielderSelect.value = '';
        }
      };

      wkTypeSelect?.addEventListener('change', syncFielderUI);
      syncFielderUI();

      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#wicketForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        closeModal();
        applyBall(matchId, {
          isWicket: true,
          wicketType: f.wicketType.value,
          outPlayerId: f.outPlayerId.value,
          fielderName: f.fielderName.value.trim(),
          runsOffBat: Number(f.runsOffBat.value) || 0,
          nextBatterId: f.nextBatterId.value || null
        });
      });
    }
  );
}

function openPickBowlerModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  const inn = match?.innings?.[match.currentInnings];
  if (!inn) return;
  const stats = computeInnings(inn, match, store.state, null);
  const bowlTeam = stats.bowlingTeam;

  openModal(
    'Select Bowler',
    `
      <p style="font-size:0.84rem;color:var(--text-2);margin-top:0;">Choose who bowls the next over for <strong>${esc(bowlTeam?.name)}</strong>:</p>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${(bowlTeam?.players || [])
          .map((p) => {
            const bw = stats.bowlers.find((b) => b.playerId === p.id);
            const isPrev = p.id === stats.previousOverBowlerId;
            return `<button type="button" class="player-chip" data-choose-bowler="${esc(p.id)}" style="cursor:pointer;width:100%;text-align:left;${isPrev ? 'opacity:0.62;' : ''}">
              <span><strong>${esc(p.name)}</strong> ${isPrev ? '<span class="badge badge-muted">Just bowled</span>' : ''}</span>
              <span style="color:var(--sky);font-size:0.8rem;font-weight:700;">${bw ? `${esc(bw.oversText)} ov · ${bw.wickets}/${bw.runs}` : '0.0 ov'}</span>
            </button>`;
          })
          .join('')}
      </div>
    `,
    (dialog) => {
      dialog.querySelectorAll('[data-choose-bowler]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.chooseBowler;
          mutateState((next) => {
            const m = next.matches.find((x) => x.id === matchId);
            if (m?.innings?.[m.currentInnings]) m.innings[m.currentInnings].bowlerId = id;
          }, `Bowler: ${getPlayerName(store.state, id)}`);
          closeModal();
        });
      });
    }
  );
}

function openPickBatterModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  const inn = match?.innings?.[match.currentInnings];
  if (!inn) return;
  const stats = computeInnings(inn, match, store.state, null);
  const batTeam = stats.battingTeam;
  const avail = (batTeam?.players || []).filter((p) => !stats.batters.some((b) => b.playerId === p.id && b.isOut));

  openModal(
    'Change / Select Batters on Crease',
    `
      <form id="creaseForm" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Striker *</label>
          <select class="select" name="strikerId" required>
            ${avail.map((p) => `<option value="${esc(p.id)}" ${p.id === inn.strikerId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Non-Striker ${avail.length <= 1 ? '(optional — last batter standing)' : ''}</label>
          <select class="select" name="nonStrikerId" ${avail.length > 1 ? 'required' : ''}>
            ${avail.length <= 1 ? `<option value="">— None (Last batter standing) —</option>` : ''}
            ${avail.map((p) => `<option value="${esc(p.id)}" ${p.id === inn.nonStrikerId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Batters</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#creaseForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const nextNonStriker = f.nonStrikerId.value || null;
        if (nextNonStriker && f.strikerId.value === nextNonStriker) {
          toast('Striker and Non-Striker must be different!', 'error');
          return;
        }
        mutateState((next) => {
          const m = next.matches.find((x) => x.id === matchId);
          const ci = m?.innings?.[m.currentInnings];
          if (!ci) return;
          ci.strikerId = f.strikerId.value;
          ci.nonStrikerId = nextNonStriker;
        }, 'Batters updated');
        closeModal();
      });
    }
  );
}

function openFinishMatchModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  if (!match) return;
  const teamA = getTeamById(store.state, match.teamAId);
  const teamB = getTeamById(store.state, match.teamBId);
  const allPlayers = [...(teamA?.players || []), ...(teamB?.players || [])];
  const s1Pre = match.innings?.[0] ? computeInnings(match.innings[0], match, store.state, null) : null;
  const s2Pre = match.innings?.[1] ? computeInnings(match.innings[1], match, store.state, s1Pre ? s1Pre.totalRuns + 1 : null) : null;
  const autoPotmPre = computePlayerOfTheMatch(match, s1Pre, s2Pre, store.state);
  const defaultPotm = match.manOfTheMatch || autoPotmPre?.name || '';

  openModal(
    `Finalize Match #${match.matchNumber}`,
    `
      <form id="finishForm" class="form-grid">
        <div class="form-group">
          <label class="form-label">Match Outcome</label>
          <select class="select" name="resultType">
            <option value="win" ${match.resultType === 'win' || !match.resultType ? 'selected' : ''}>Win / Loss</option>
            <option value="tie" ${match.resultType === 'tie' ? 'selected' : ''}>Match Tied</option>
            <option value="noresult" ${match.resultType === 'noresult' ? 'selected' : ''}>No Result / Abandoned</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Winner (auto if blank)</label>
          <select class="select" name="winnerTeamId">
            <option value="">Auto-detect from score</option>
            <option value="${esc(teamA?.id)}" ${match.winnerTeamId === teamA?.id ? 'selected' : ''}>${esc(teamA?.name)}</option>
            <option value="${esc(teamB?.id)}" ${match.winnerTeamId === teamB?.id ? 'selected' : ''}>${esc(teamB?.name)}</option>
          </select>
        </div>
        <div class="form-group full">
          <label class="form-label">Player of the Match${autoPotmPre ? ` (Auto-picked: ${esc(autoPotmPre.name)}${autoPotmPre.summary ? ` · ${esc(autoPotmPre.summary)}` : ''})` : ''}</label>
          <input class="input" name="manOfTheMatch" list="potmList" value="${esc(defaultPotm)}" placeholder="Auto-selected from performance" />
          <datalist id="potmList">
            ${allPlayers.map((p) => `<option value="${esc(p.name)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="form-group full">
          <label class="form-label">Custom Result Text (optional)</label>
          <input class="input" name="resultText" value="${esc(match.resultText || '')}" placeholder="Leave blank to auto-calculate" />
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-gold">Save & Complete Match</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#finishForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        mutateState((next) => {
          const m = next.matches.find((x) => x.id === matchId);
          if (!m) return;
          m.status = 'completed';
          m.completedAt = new Date().toISOString();
          m.resultType = f.resultType.value;
          (m.innings || []).forEach((inn) => (inn.isCompleted = true));

          const s1 = m.innings?.[0] ? computeInnings(m.innings[0], m, next, null) : null;
          const s2 = m.innings?.[1] ? computeInnings(m.innings[1], m, next, s1 ? s1.totalRuns + 1 : null) : null;

          if (m.resultType === 'win') {
            if (f.winnerTeamId.value) m.winnerTeamId = f.winnerTeamId.value;
            else if (s1 && s2) {
              m.winnerTeamId = s2.totalRuns > s1.totalRuns ? s2.battingTeamId : s1.totalRuns > s2.totalRuns ? s1.battingTeamId : null;
              if (!m.winnerTeamId) m.resultType = 'tie';
            }
          } else {
            m.winnerTeamId = null;
          }
          const autoPotm = computePlayerOfTheMatch(m, s1, s2, next);
          const chosenPotm = f.manOfTheMatch.value.trim() || autoPotm?.name || '';
          m.manOfTheMatch = chosenPotm;
          if (autoPotm && autoPotm.name === chosenPotm) {
            m.manOfTheMatchId = autoPotm.playerId;
            m.manOfTheMatchSummary = autoPotm.summary;
          } else {
            m.manOfTheMatchId = null;
            m.manOfTheMatchSummary = '';
          }
          m.resultText = f.resultText.value.trim() || computeResultText(m, s1, s2, next);
        }, 'Match completed & Points Table updated!');
        closeModal();
      });
    }
  );
}

function openManualScorecardModal(matchId) {
  const match = store.state.matches.find((m) => m.id === matchId);
  if (!match) return;
  const teamA = getTeamById(store.state, match.teamAId);
  const teamB = getTeamById(store.state, match.teamBId);
  const sum = getMatchSummary(match, store.state);

  const i1Bat = sum.inn1?.battingTeamId || match.teamAId;
  const i1Runs = sum.inn1?.totalRuns ?? 0;
  const i1Wkts = sum.inn1?.wickets ?? 0;
  const i1Ov = sum.inn1?.oversText ?? `${match.overs}.0`;

  const i2Runs = sum.inn2?.totalRuns ?? 0;
  const i2Wkts = sum.inn2?.wickets ?? 0;
  const i2Ov = sum.inn2?.oversText ?? `${match.overs}.0`;

  const hasBallByBall = (match.innings || []).some((inn) => !inn.manualMode && (inn.balls || []).length > 0);
  const parseOvToBalls = (str, maxOvers) => {
    const [oStr, bStr] = String(str || '0').split('.');
    const raw = (Math.max(0, Number(oStr) || 0) * 6) + Math.min(5, Math.max(0, Number(bStr) || 0));
    return Math.min(raw, Math.max(1, Number(maxOvers) || 6) * 6);
  };

  openModal(
    `Manual Scorecard — M${match.matchNumber}`,
    `
      <p style="font-size:0.82rem;color:var(--text-2);margin-top:0;">
        Quickly set match scorecard totals (great for entering offline scores or correcting totals). This updates the Points Table & NRR automatically.
      </p>
      ${
        hasBallByBall
          ? `<div class="alert-banner alert-warn" style="margin-bottom:12px;font-size:0.8rem;">
               <span>⚠️ This match already has ball-by-ball records. Saving manual totals will replace individual batter/bowler ball logs with summary totals.</span>
             </div>`
          : ''
      }
      <form id="manualForm" class="form-grid">
        <div class="form-group full">
          <label class="form-label">Team Batting First</label>
          <select class="select" name="firstBatId">
            <option value="${esc(teamA.id)}" ${i1Bat === teamA.id ? 'selected' : ''}>${esc(teamA.name)}</option>
            <option value="${esc(teamB.id)}" ${i1Bat === teamB.id ? 'selected' : ''}>${esc(teamB.name)}</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">1st Inn Runs / Wkts</label>
          <div style="display:flex;gap:6px;">
            <input class="input" type="number" min="0" name="i1Runs" value="${i1Runs}" placeholder="Runs" />
            <input class="input" type="number" min="0" max="10" name="i1Wkts" value="${i1Wkts}" placeholder="Wkts" style="width:76px;" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">1st Inn Overs (e.g. 5.4)</label>
          <input class="input" name="i1Overs" value="${esc(i1Ov)}" />
        </div>
        <div class="form-group">
          <label class="form-label">2nd Inn Runs / Wkts</label>
          <div style="display:flex;gap:6px;">
            <input class="input" type="number" min="0" name="i2Runs" value="${i2Runs}" placeholder="Runs" />
            <input class="input" type="number" min="0" max="10" name="i2Wkts" value="${i2Wkts}" placeholder="Wkts" style="width:76px;" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">2nd Inn Overs (e.g. 6.0)</label>
          <input class="input" name="i2Overs" value="${esc(i2Ov)}" />
        </div>
        <div class="form-group">
          <label class="form-label">Match Status</label>
          <select class="select" name="status">
            <option value="completed" ${match.status === 'completed' ? 'selected' : ''}>Completed</option>
            <option value="live" ${match.status === 'live' ? 'selected' : ''}>Live</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Player of the Match</label>
          <input class="input" name="potm" value="${esc(match.manOfTheMatch || '')}" placeholder="Optional" />
        </div>
        <div class="modal-actions" style="grid-column:1 / -1;">
          <button type="button" class="btn btn-ghost" id="cancelModalBtn">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Scorecard</button>
        </div>
      </form>
    `,
    (dialog) => {
      dialog.querySelector('#cancelModalBtn').addEventListener('click', closeModal);
      dialog.querySelector('#manualForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        const firstBatId = f.firstBatId.value;
        const secondBatId = firstBatId === teamA.id ? teamB.id : teamA.id;
        const r1 = Number(f.i1Runs.value) || 0;
        const w1 = Number(f.i1Wkts.value) || 0;
        const b1 = parseOvToBalls(f.i1Overs.value, match.overs);
        const r2 = Number(f.i2Runs.value) || 0;
        const w2 = Number(f.i2Wkts.value) || 0;
        const b2 = parseOvToBalls(f.i2Overs.value, match.overs);

        mutateState((next) => {
          const m = next.matches.find((x) => x.id === matchId);
          if (!m) return;
          m.status = f.status.value;
          m.manOfTheMatch = f.potm.value.trim();
          m.innings = [
            {
              battingTeamId: firstBatId,
              bowlingTeamId: secondBatId,
              maxOvers: m.overs,
              maxWickets: m.maxWickets || 6,
              manualMode: true,
              manualTotalRuns: r1,
              manualWickets: w1,
              manualLegalBalls: b1,
              manualExtras: 0,
              manualBatters: [],
              manualBowlers: [],
              balls: [],
              isCompleted: true
            },
            {
              battingTeamId: secondBatId,
              bowlingTeamId: firstBatId,
              maxOvers: m.overs,
              maxWickets: m.maxWickets || 6,
              manualMode: true,
              manualTotalRuns: r2,
              manualWickets: w2,
              manualLegalBalls: b2,
              manualExtras: 0,
              manualBatters: [],
              manualBowlers: [],
              balls: [],
              isCompleted: f.status.value === 'completed'
            }
          ];
          m.currentInnings = 1;
          const s1 = computeInnings(m.innings[0], m, next, null);
          const s2 = computeInnings(m.innings[1], m, next, r1 + 1);
          if (m.status === 'completed') {
            if (r2 > r1) {
              m.winnerTeamId = secondBatId;
              m.resultType = 'win';
            } else if (r1 > r2) {
              m.winnerTeamId = firstBatId;
              m.resultType = 'win';
            } else {
              m.winnerTeamId = null;
              m.resultType = 'tie';
            }
            m.resultText = computeResultText(m, s1, s2, next);
          } else {
            m.winnerTeamId = null;
            m.resultType = null;
            m.resultText = '';
          }
        }, 'Scorecard saved & Points Table updated!');
        closeModal();
      });
    }
  );
}

/* ================= BOOTSTRAP ================= */
document.getElementById('switchViewBtn').addEventListener('click', () => navigate('view/live'));
document.getElementById('brandHomeLink').addEventListener('click', (e) => {
  e.preventDefault();
  ui.selectedMatchId = null;
  navigate('view/live');
});

document.getElementById('modalBackdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modalBackdrop') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

window.addEventListener('popstate', () => {
  parseHash();
  render();
});

window.addEventListener('hashchange', () => {
  parseHash();
  render();
});

document.addEventListener('focusout', () => {
  if (!pendingRenderFromSync) return;
  setTimeout(() => {
    const root = document.getElementById('appRoot');
    const modalOpen = document.body.classList.contains('modal-open');
    if (pendingRenderFromSync && !modalOpen && !isUserEditingIn(root)) {
      pendingRenderFromSync = false;
      render();
    }
  }, 150);
});

store.onAuthLocked((reason) => {
  toast(reason, 'warn');
});

store.subscribe(() => {
  if (!store.state) return;
  const root = document.getElementById('appRoot');
  const modalOpen = document.body.classList.contains('modal-open');
  if (modalOpen || isUserEditingIn(root)) {
    updateChrome();
    pendingRenderFromSync = true;
    return;
  }
  render();
});

parseHash();
if (SHOW_PUBLIC_PHOTO_ONLY && ui.panel !== 'admin') {
  renderPublicPhotoOnly(document.getElementById('appRoot'));
} else {
  store.init();
}
