// BPL Turf Cricket Tournament - Pure Scoring Engine & Statistics

export const DEFAULT_OVERS = 8;
export const DEFAULT_PLAYERS_PER_SIDE = 7;

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatOvers(legalBalls) {
  const b = Math.max(0, Math.floor(legalBalls || 0));
  const overs = Math.floor(b / 6);
  const rem = b % 6;
  return `${overs}.${rem}`;
}

export function ballsToDecimalOvers(legalBalls) {
  return Math.max(0, legalBalls || 0) / 6;
}

export function calcRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return (runs * 6) / legalBalls;
}

export function formatRate(num) {
  if (!Number.isFinite(num)) return '0.00';
  return num.toFixed(2);
}

export function formatNRR(num) {
  if (!Number.isFinite(num)) return '0.000';
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(3)}`;
}

export function getTeamById(state, teamId) {
  return (state.teams || []).find((t) => t.id === teamId) || null;
}

export function getPlayerById(state, teamId, playerId) {
  const team = getTeamById(state, teamId);
  if (!team || !playerId) return null;
  return (team.players || []).find((p) => p.id === playerId) || null;
}

export function getPlayerName(state, playerId) {
  if (!playerId) return 'TBD';
  for (const team of state.teams || []) {
    const p = (team.players || []).find((pl) => pl.id === playerId);
    if (p) return p.name;
  }
  return 'Player';
}

export function getTeamShort(team) {
  if (!team) return 'TBD';
  if (team.shortName) return team.shortName.toUpperCase().slice(0, 4);
  return team.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);
}

export function getBallTotalRuns(ball) {
  const bat = Number(ball.runsOffBat) || 0;
  const extra = Number(ball.extraRuns) || 0;
  if (ball.extraType === 'wide') return 1 + extra + bat;
  if (ball.extraType === 'noball') return 1 + extra + bat;
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') return extra || bat;
  return bat;
}

export function getBallLabel(ball) {
  if (ball.isWicket) {
    const extra = ball.extraType === 'wide' ? 'Wd+' : ball.extraType === 'noball' ? 'Nb+' : '';
    const runs = (ball.runsOffBat || 0) + (ball.extraType === 'bye' || ball.extraType === 'legbye' ? ball.extraRuns || 0 : 0);
    if (ball.wicketType === 'retired') return 'RT';
    if (runs > 0) return `${extra}W+${runs}`;
    return `${extra}W`;
  }
  if (ball.extraType === 'wide') {
    const total = 1 + (ball.extraRuns || 0);
    return total > 1 ? `${total}WD` : 'WD';
  }
  if (ball.extraType === 'noball') {
    const extra = (ball.runsOffBat || 0) + (ball.extraRuns || 0);
    return extra > 0 ? `NB+${extra}` : 'NB';
  }
  if (ball.extraType === 'bye') return `${ball.extraRuns || 0}B`;
  if (ball.extraType === 'legbye') return `${ball.extraRuns || 0}LB`;
  return String(ball.runsOffBat || 0);
}

export function getBallKind(ball) {
  if (ball.isWicket && ball.wicketType !== 'retired') return 'wicket';
  if (ball.extraType === 'wide' || ball.extraType === 'noball') return 'extra';
  if (ball.runsOffBat === 6 && !ball.extraType) return 'six';
  if (ball.runsOffBat === 4 && !ball.extraType) return 'four';
  if (getBallTotalRuns(ball) === 0) return 'dot';
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') return 'extra';
  return 'run';
}

export function isBowlerCreditWicket(wicketType) {
  return ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'].includes(wicketType);
}

export function formatDismissal(ball, state) {
  if (!ball || !ball.isWicket) return 'not out';
  const bowler = ball.bowlerId ? getPlayerName(state, ball.bowlerId) : '';
  const fielder = ball.fielderId ? (getPlayerName(state, ball.fielderId) !== 'Player' ? getPlayerName(state, ball.fielderId) : ball.fielderName || '') : (ball.fielderName || '');
  switch (ball.wicketType) {
    case 'bowled':
      return `b ${bowler}`;
    case 'caught':
      return fielder ? `c ${fielder} b ${bowler}` : `c & b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'stumped':
      return fielder ? `st ${fielder} b ${bowler}` : `st b ${bowler}`;
    case 'hitwicket':
      return `hit wkt b ${bowler}`;
    case 'runout':
      return fielder ? `run out (${fielder})` : 'run out';
    case 'retired':
      return 'retired hurt';
    default:
      return `out b ${bowler}`;
  }
}

export function getMaxWickets(match, battingTeam) {
  const configured = Number(match?.maxWickets);
  if (configured >= 1 && configured <= 10) return configured;
  const squadCount = battingTeam?.players?.length || 0;
  // Last remaining single player can also bat (turf cricket last-man rule)
  if (squadCount >= 1) return Math.min(10, Math.max(1, squadCount));
  return 10;
}

/**
 * Computes full, guaranteed-consistent innings statistics from ball-by-ball events
 * OR returns manual override stats when admin used Quick Manual Scorecard mode.
 */
export function computeInnings(innings, match, state, targetRuns = null) {
  if (!innings) return null;
  const battingTeam = getTeamById(state, innings.battingTeamId);
  const bowlingTeam = getTeamById(state, innings.bowlingTeamId);
  const maxOvers = Number(innings.maxOvers || match?.overs || DEFAULT_OVERS);
  const maxLegalBalls = maxOvers * 6;
  const squadCount = battingTeam?.players?.length || 0;
  const rawMaxWickets = Number(innings.maxWickets || getMaxWickets(match, battingTeam));
  // Cap wickets by the batting team's actual squad size (e.g. 9-player team vs 10-player team)
  const maxWickets = squadCount > 0 ? Math.min(rawMaxWickets, squadCount) : rawMaxWickets;

  // Manual override mode (for quickly entering offline scorecard totals)
  if (innings.manualMode) {
    const totalRuns = Number(innings.manualTotalRuns) || 0;
    const wickets = Number(innings.manualWickets) || 0;
    const legalBalls = Math.min(maxLegalBalls, Number(innings.manualLegalBalls) || 0);
    const isAllOut = wickets >= maxWickets;
    const batters = (innings.manualBatters || []).map((b) => ({
      playerId: b.playerId || uid('mb'),
      name: b.name || getPlayerName(state, b.playerId),
      runs: Number(b.runs) || 0,
      balls: Number(b.balls) || 0,
      fours: Number(b.fours) || 0,
      sixes: Number(b.sixes) || 0,
      sr: b.balls > 0 ? ((Number(b.runs) || 0) * 100) / Number(b.balls) : 0,
      isOut: Boolean(b.isOut),
      dismissal: b.dismissal || (b.isOut ? 'out' : 'not out'),
      onCrease: false,
      isStriker: false,
      isNonStriker: false
    }));
    const bowlers = (innings.manualBowlers || []).map((bw) => {
      const bwBalls = Number(bw.legalBalls) || 0;
      return {
        playerId: bw.playerId || uid('mbw'),
        name: bw.name || getPlayerName(state, bw.playerId),
        legalBalls: bwBalls,
        oversText: formatOvers(bwBalls),
        maidens: Number(bw.maidens) || 0,
        runs: Number(bw.runs) || 0,
        wickets: Number(bw.wickets) || 0,
        econ: bwBalls > 0 ? ((Number(bw.runs) || 0) * 6) / bwBalls : 0,
        dots: 0,
        wides: 0,
        noballs: 0
      };
    });
    const extrasTotal = Number(innings.manualExtras) || 0;
    return {
      manualMode: true,
      battingTeamId: innings.battingTeamId,
      bowlingTeamId: innings.bowlingTeamId,
      battingTeam,
      bowlingTeam,
      maxOvers,
      maxLegalBalls,
      maxWickets,
      totalRuns,
      wickets,
      legalBalls,
      oversText: formatOvers(legalBalls),
      oversDecimal: ballsToDecimalOvers(legalBalls),
      crr: calcRunRate(totalRuns, legalBalls),
      extras: { total: extrasTotal, wide: extrasTotal, noball: 0, bye: 0, legbye: 0 },
      batters,
      didNotBat: [],
      bowlers,
      fow: [],
      overSummaries: [],
      currentOverBalls: [],
      recentBalls: [],
      commentaryFeed: [],
      partnership: { runs: 0, balls: 0 },
      strikerId: null,
      nonStrikerId: null,
      bowlerId: null,
      previousOverBowlerId: null,
      freeHitNext: false,
      isAllOut,
      isOversComplete: legalBalls >= maxLegalBalls,
      isTargetReached: targetRuns !== null && totalRuns >= targetRuns,
      needsNewBatter: false,
      needsNewBowler: false,
      isCompleted: Boolean(innings.isCompleted)
    };
  }

  const balls = Array.isArray(innings.balls) ? innings.balls : [];
  const batterMap = new Map();
  const batterOrder = [];
  const bowlerMap = new Map();
  const bowlerOrder = [];

  const ensureBatter = (playerId) => {
    if (!playerId) return null;
    if (!batterMap.has(playerId)) {
      const p = getPlayerById(state, innings.battingTeamId, playerId);
      const entry = {
        playerId,
        name: p ? p.name : getPlayerName(state, playerId),
        photo: p?.photo || '',
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        sr: 0,
        isOut: false,
        dismissal: 'not out',
        onCrease: true,
        isStriker: false,
        isNonStriker: false
      };
      batterMap.set(playerId, entry);
      batterOrder.push(playerId);
    }
    return batterMap.get(playerId);
  };

  const ensureBowler = (playerId) => {
    if (!playerId) return null;
    if (!bowlerMap.has(playerId)) {
      const p = getPlayerById(state, innings.bowlingTeamId, playerId);
      const entry = {
        playerId,
        name: p ? p.name : getPlayerName(state, playerId),
        photo: p?.photo || '',
        legalBalls: 0,
        oversText: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        econ: 0,
        dots: 0,
        wides: 0,
        noballs: 0
      };
      bowlerMap.set(playerId, entry);
      bowlerOrder.push(playerId);
    }
    return bowlerMap.get(playerId);
  };

  if (innings.openingStrikerId) ensureBatter(innings.openingStrikerId);
  if (innings.openingNonStrikerId) ensureBatter(innings.openingNonStrikerId);
  if (innings.openingBowlerId) ensureBowler(innings.openingBowlerId);

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 };
  const fow = [];
  const overSummaries = [];
  const timelineBalls = [];
  const commentaryFeed = [];
  let currentOver = { overNum: 1, bowlerId: innings.openingBowlerId || null, bowlerName: getPlayerName(state, innings.openingBowlerId), runs: 0, wickets: 0, legalCount: 0, bowlerRunsThisOver: 0, balls: [] };
  let partnership = { runs: 0, balls: 0 };
  let freeHitNext = false;
  let previousOverBowlerId = null;

  for (const ball of balls) {
    const striker = ensureBatter(ball.strikerId);
    if (ball.nonStrikerId) ensureBatter(ball.nonStrikerId);
    const bowler = ensureBowler(ball.bowlerId);

    const ballTotal = getBallTotalRuns(ball);
    const runsOffBat = Number(ball.runsOffBat) || 0;
    const extraRuns = Number(ball.extraRuns) || 0;
    const isLegal = ball.extraType !== 'wide' && ball.extraType !== 'noball';

    if (currentOver.legalCount === 0 && currentOver.balls.length === 0 && ball.bowlerId) {
      currentOver.bowlerId = ball.bowlerId;
      currentOver.bowlerName = bowler ? bowler.name : getPlayerName(state, ball.bowlerId);
    }

    totalRuns += ballTotal;
    partnership.runs += ballTotal;
    currentOver.runs += ballTotal;

    // Extras & bowler runs
    let bowlerRunsThisBall = 0;
    if (ball.extraType === 'wide') {
      const wdRuns = 1 + extraRuns;
      extras.wide += wdRuns;
      extras.total += wdRuns;
      bowlerRunsThisBall = wdRuns + runsOffBat;
      if (bowler) bowler.wides += 1;
      freeHitNext = freeHitNext; // Free hit carries over after a wide!
    } else if (ball.extraType === 'noball') {
      const nbPenalty = 1 + extraRuns;
      extras.noball += nbPenalty;
      extras.total += nbPenalty;
      bowlerRunsThisBall = nbPenalty + runsOffBat;
      if (bowler) bowler.noballs += 1;
      if (striker && runsOffBat > 0) {
        striker.runs += runsOffBat;
        if (runsOffBat === 4) striker.fours += 1;
        if (runsOffBat === 6) striker.sixes += 1;
      }
      if (striker) striker.balls += 1; // Facing a no-ball counts in batter's balls? Standard ICC: yes.
      freeHitNext = true;
    } else if (ball.extraType === 'bye') {
      const bRuns = extraRuns || runsOffBat;
      extras.bye += bRuns;
      extras.total += bRuns;
      if (striker) striker.balls += 1;
      partnership.balls += 1;
      freeHitNext = false;
    } else if (ball.extraType === 'legbye') {
      const lbRuns = extraRuns || runsOffBat;
      extras.legbye += lbRuns;
      extras.total += lbRuns;
      if (striker) striker.balls += 1;
      partnership.balls += 1;
      freeHitNext = false;
    } else {
      // Normal delivery
      if (striker) {
        striker.runs += runsOffBat;
        striker.balls += 1;
        if (runsOffBat === 4) striker.fours += 1;
        if (runsOffBat === 6) striker.sixes += 1;
      }
      bowlerRunsThisBall = runsOffBat;
      partnership.balls += 1;
      freeHitNext = false;
    }

    if (bowler) {
      bowler.runs += bowlerRunsThisBall;
      currentOver.bowlerRunsThisOver += bowlerRunsThisBall;
      if (isLegal) {
        bowler.legalBalls += 1;
        if (bowlerRunsThisBall === 0 && (!ball.isWicket || ball.wicketType === 'retired')) {
          bowler.dots += 1;
        }
      }
    }

    if (isLegal) {
      legalBalls += 1;
      currentOver.legalCount += 1;
    }

    const ballDisplayNum = `${currentOver.overNum - 1}.${currentOver.legalCount}`;
    const bowlerDisplayName = bowler ? bowler.name : getPlayerName(state, ball.bowlerId) || 'Bowler';
    const strikerDisplayName = striker ? striker.name : getPlayerName(state, ball.strikerId) || 'Batter';
    let ballDismissalText = '';
    let ballOutName = '';

    const ballPill = {
      id: ball.id,
      label: getBallLabel(ball),
      kind: getBallKind(ball),
      runs: ballTotal,
      isLegal,
      overNum: currentOver.overNum,
      overEnded: isLegal && currentOver.legalCount === 6,
      bowlerId: ball.bowlerId,
      strikerId: ball.strikerId,
      commentary: ball.commentary || ''
    };
    currentOver.balls.push(ballPill);
    timelineBalls.push(ballPill);

    // Wicket handling
    if (ball.isWicket) {
      const outId = ball.outPlayerId || ball.strikerId;
      const outBatter = ensureBatter(outId);
      ballOutName = outBatter ? outBatter.name : getPlayerName(state, outId);
      if (ball.wicketType === 'retired') {
        ballDismissalText = 'retired hurt';
        if (outBatter) {
          outBatter.onCrease = false;
          outBatter.dismissal = 'retired hurt';
        }
      } else {
        wickets += 1;
        currentOver.wickets += 1;
        ballDismissalText = formatDismissal(ball, state);
        if (outBatter) {
          outBatter.isOut = true;
          outBatter.onCrease = false;
          outBatter.dismissal = ballDismissalText;
        }
        if (bowler && isBowlerCreditWicket(ball.wicketType)) {
          bowler.wickets += 1;
        }
        fow.push({
          wicketNo: wickets,
          runs: totalRuns,
          overText: formatOvers(legalBalls),
          playerId: outId,
          playerName: ballOutName,
          kind: ball.wicketType || 'out'
        });
        partnership = { runs: 0, balls: 0 };
      }
      if (ball.nextBatterId) {
        ensureBatter(ball.nextBatterId);
      }
    }

    commentaryFeed.push({
      type: 'ball',
      id: ball.id,
      overBall: ballDisplayNum,
      overNum: currentOver.overNum,
      label: ballPill.label,
      kind: ballPill.kind,
      bowlerName: bowlerDisplayName,
      strikerName: strikerDisplayName,
      runs: ballTotal,
      runsOffBat,
      extraRuns,
      extraType: ball.extraType || '',
      isLegal,
      isWicket: Boolean(ball.isWicket),
      wicketType: ball.wicketType || '',
      outPlayerName: ballOutName,
      dismissal: ballDismissalText,
      commentary: ball.commentary || '',
      scoreRuns: totalRuns,
      scoreWickets: wickets
    });

    // Over complete?
    if (currentOver.legalCount === 6) {
      if (bowler && currentOver.bowlerRunsThisOver === 0) {
        bowler.maidens += 1;
      }
      commentaryFeed.push({
        type: 'over_end',
        overNum: currentOver.overNum,
        bowlerName: currentOver.bowlerName || bowlerDisplayName,
        runs: currentOver.runs,
        wickets: currentOver.wickets,
        scoreRuns: totalRuns,
        scoreWickets: wickets,
        crr: calcRunRate(totalRuns, legalBalls),
        balls: currentOver.balls.map((b) => ({ label: b.label, kind: b.kind }))
      });
      overSummaries.push(currentOver);
      previousOverBowlerId = currentOver.bowlerId;
      currentOver = {
        overNum: overSummaries.length + 1,
        bowlerId: null,
        bowlerName: '',
        runs: 0,
        wickets: 0,
        legalCount: 0,
        bowlerRunsThisOver: 0,
        balls: []
      };
    }
  }

  // Finalize current batter / bowler rates
  const batters = batterOrder.map((id) => {
    const b = batterMap.get(id);
    b.sr = b.balls > 0 ? (b.runs * 100) / b.balls : 0;
    b.isStriker = id === innings.strikerId && b.onCrease;
    b.isNonStriker = id === innings.nonStrikerId && b.onCrease;
    return b;
  });

  // Also ensure active striker/non-striker appear even before first ball
  if (innings.strikerId && !batterMap.has(innings.strikerId)) {
    const b = ensureBatter(innings.strikerId);
    b.isStriker = true;
    batters.push(b);
  }
  if (innings.nonStrikerId && !batterMap.has(innings.nonStrikerId)) {
    const b = ensureBatter(innings.nonStrikerId);
    b.isNonStriker = true;
    batters.push(b);
  }

  const bowlers = bowlerOrder.map((id) => {
    const bw = bowlerMap.get(id);
    bw.oversText = formatOvers(bw.legalBalls);
    bw.econ = bw.legalBalls > 0 ? (bw.runs * 6) / bw.legalBalls : 0;
    return bw;
  });

  const battedIds = new Set(batters.map((b) => b.playerId));
  const didNotBat = (battingTeam?.players || []).filter((p) => !battedIds.has(p.id));

  const isAllOut = wickets >= maxWickets;
  const isOversComplete = legalBalls >= maxLegalBalls;
  const isTargetReached = targetRuns !== null && totalRuns >= targetRuns;

  const activeOnCrease = batters.filter((b) => b.onCrease);
  // Last remaining single player can bat alone once no batters remain in didNotBat
  const needsNewBatter =
    !isAllOut &&
    !isOversComplete &&
    !isTargetReached &&
    !innings.isCompleted &&
    didNotBat.length > 0 &&
    activeOnCrease.length < 2;
  const overJustEnded = currentOver.legalCount === 0 && currentOver.balls.length === 0 && overSummaries.length > 0;
  const needsNewBowler = !isAllOut && !isOversComplete && !isTargetReached && !innings.isCompleted && overJustEnded && !innings.bowlerId;

  const allOvers = currentOver.balls.length > 0 ? [...overSummaries, currentOver] : overSummaries;
  const recentBalls = timelineBalls.slice(-24);

  return {
    manualMode: false,
    battingTeamId: innings.battingTeamId,
    bowlingTeamId: innings.bowlingTeamId,
    battingTeam,
    bowlingTeam,
    maxOvers,
    maxLegalBalls,
    maxWickets,
    totalRuns,
    wickets,
    legalBalls,
    oversText: formatOvers(legalBalls),
    oversDecimal: ballsToDecimalOvers(legalBalls),
    crr: calcRunRate(totalRuns, legalBalls),
    extras,
    batters,
    didNotBat,
    bowlers,
    fow,
    overSummaries: allOvers,
    currentOverBalls: currentOver.balls,
    recentBalls,
    commentaryFeed,
    partnership,
    strikerId: innings.strikerId || null,
    nonStrikerId: innings.nonStrikerId || null,
    bowlerId: innings.bowlerId || null,
    previousOverBowlerId,
    freeHitNext,
    isAllOut,
    isOversComplete,
    isTargetReached,
    needsNewBatter,
    needsNewBowler,
    isCompleted: Boolean(innings.isCompleted)
  };
}

export function getMatchSummary(match, state) {
  const teamA = getTeamById(state, match.teamAId);
  const teamB = getTeamById(state, match.teamBId);
  const inn1Raw = match.innings?.[0] || null;
  const inn2Raw = match.innings?.[1] || null;
  const inn1 = inn1Raw ? computeInnings(inn1Raw, match, state, null) : null;
  const target = inn1 ? inn1.totalRuns + 1 : null;
  const inn2 = inn2Raw ? computeInnings(inn2Raw, match, state, target) : null;

  let rrr = null;
  let runsNeeded = null;
  let ballsRemaining = null;
  if (inn1 && inn2 && match.status === 'live') {
    runsNeeded = Math.max(0, target - inn2.totalRuns);
    ballsRemaining = Math.max(0, inn2.maxLegalBalls - inn2.legalBalls);
    rrr = ballsRemaining > 0 ? (runsNeeded * 6) / ballsRemaining : 0;
  }

  let statusLine = match.resultText || '';
  if (!statusLine) {
    if (match.status === 'upcoming') {
      statusLine = match.dateTime ? `Scheduled · ${match.dateTime}` : `${match.overs} overs match`;
    } else if (match.status === 'live') {
      if (inn2 && target !== null) {
        if (inn2.totalRuns >= target) {
          const wktsLeft = Math.max(0, inn2.maxWickets - inn2.wickets);
          statusLine = `${inn2.battingTeam?.name || 'Team'} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
        } else {
          statusLine = `${inn2.battingTeam?.name || 'Team'} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`;
        }
      } else if (inn1) {
        const tossWinner = getTeamById(state, match.tossWinnerId);
        if (tossWinner) {
          statusLine = `${tossWinner.name} opted to ${match.tossDecision || 'bat'}`;
        } else {
          statusLine = '1st Innings in progress';
        }
      }
    } else if (match.status === 'completed') {
      statusLine = computeResultText(match, inn1, inn2, state);
    }
  }

  return {
    teamA,
    teamB,
    inn1,
    inn2,
    target,
    rrr,
    runsNeeded,
    ballsRemaining,
    statusLine
  };
}

export function computePlayerOfTheMatch(match, inn1, inn2, state) {
  const inningsList = [inn1, inn2].filter(Boolean);
  if (!inningsList.length) return null;

  // Compute match average economy for fair bowling economy bonus
  let totalMatchRuns = 0;
  let totalMatchBalls = 0;
  for (const inn of inningsList) {
    totalMatchRuns += Number(inn.totalRuns) || 0;
    totalMatchBalls += Number(inn.legalBalls) || 0;
  }
  const matchAvgEcon = totalMatchBalls > 0 ? (totalMatchRuns * 6) / totalMatchBalls : 8;

  const map = new Map();
  const ensureEntry = (playerId, name, team, photo = '') => {
    const key = playerId || `${team?.id || 't'}:${name}`;
    if (!map.has(key)) {
      map.set(key, {
        playerId: playerId || null,
        name: name || 'Player',
        teamId: team?.id || null,
        teamName: team?.name || '',
        photo: photo || '',
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        didBat: false,
        wickets: 0,
        bowlRuns: 0,
        legalBalls: 0,
        maidens: 0,
        dots: 0,
        didBowl: false,
        points: 0
      });
    }
    const entry = map.get(key);
    if (!entry.photo && photo) entry.photo = photo;
    return entry;
  };

  for (const inn of inningsList) {
    for (const b of inn.batters || []) {
      const didBat = b.balls > 0 || b.runs > 0 || b.isOut;
      if (!didBat) continue;
      const e = ensureEntry(b.playerId, b.name, inn.battingTeam, b.photo);
      e.didBat = true;
      e.runs += Number(b.runs) || 0;
      e.balls += Number(b.balls) || 0;
      e.fours += Number(b.fours) || 0;
      e.sixes += Number(b.sixes) || 0;
      if (b.isOut) e.isOut = true;
    }
    for (const bw of inn.bowlers || []) {
      const didBowl = bw.legalBalls > 0 || bw.wickets > 0 || bw.runs > 0;
      if (!didBowl) continue;
      const e = ensureEntry(bw.playerId, bw.name, inn.bowlingTeam, bw.photo);
      e.didBowl = true;
      e.wickets += Number(bw.wickets) || 0;
      e.bowlRuns += Number(bw.runs) || 0;
      e.legalBalls += Number(bw.legalBalls) || 0;
      e.maidens += Number(bw.maidens) || 0;
      e.dots += Number(bw.dots) || 0;
    }
  }

  let best = null;
  for (const e of map.values()) {
    let pts = 0;

    // Batting impact points
    if (e.didBat) {
      pts += e.runs * 1.0;
      pts += e.fours * 1.5;
      pts += e.sixes * 2.5;
      if (e.runs >= 30) pts += 10;
      if (e.runs >= 50) pts += 15;
      if (e.balls >= 6) {
        const sr = (e.runs * 100) / e.balls;
        pts += Math.max(-5, Math.min(15, (sr - 100) * 0.08));
      }
    }

    // Bowling impact points
    if (e.didBowl) {
      pts += e.wickets * 25;
      if (e.wickets >= 2) pts += 10;
      if (e.wickets >= 3) pts += 15;
      pts += e.maidens * 8;
      pts += e.dots * 1.5;
      if (e.legalBalls >= 6) {
        const econ = (e.bowlRuns * 6) / e.legalBalls;
        pts += Math.max(-8, Math.min(12, (matchAvgEcon - econ) * 2));
      }
    }

    // Modest winning-team bonus (classic POTM tie-breaker)
    if (match?.winnerTeamId && e.teamId === match.winnerTeamId) {
      pts *= 1.1;
    }

    e.points = Math.round(pts * 10) / 10;
    if (e.points <= 0) continue;

    if (
      !best ||
      e.points > best.points ||
      (e.points === best.points && e.runs + e.wickets * 20 > best.runs + best.wickets * 20)
    ) {
      best = e;
    }
  }

  if (!best) return null;

  const parts = [];
  if (best.didBat && (best.runs > 0 || best.balls > 0)) {
    parts.push(`${best.runs}${best.isOut ? '' : '*'} (${best.balls})`);
  }
  if (best.didBowl && (best.wickets > 0 || best.legalBalls > 0)) {
    parts.push(`${best.wickets}/${best.bowlRuns} (${formatOvers(best.legalBalls)})`);
  }

  return {
    playerId: best.playerId,
    name: best.name,
    teamId: best.teamId,
    teamName: best.teamName,
    photo: best.photo,
    points: best.points,
    summary: parts.join(' & ')
  };
}

export function computeResultText(match, inn1, inn2, state) {
  if (match.resultType === 'noresult') return 'Match abandoned / No Result';
  if (match.resultType === 'tie') return 'Match Tied';
  if (!inn1 || !inn2) return 'Match Completed';
  if (inn2.totalRuns > inn1.totalRuns) {
    const wktsLeft = Math.max(0, inn2.maxWickets - inn2.wickets);
    return `${inn2.battingTeam?.name || 'Team'} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
  }
  if (inn1.totalRuns > inn2.totalRuns) {
    const runMargin = inn1.totalRuns - inn2.totalRuns;
    return `${inn1.battingTeam?.name || 'Team'} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
  }
  return 'Match Tied';
}

export function createNewInnings(battingTeamId, bowlingTeamId, overs, maxWickets, openingStrikerId, openingNonStrikerId, openingBowlerId) {
  return {
    battingTeamId,
    bowlingTeamId,
    maxOvers: Number(overs) || DEFAULT_OVERS,
    maxWickets: Number(maxWickets) || 6,
    openingStrikerId: openingStrikerId || null,
    openingNonStrikerId: openingNonStrikerId || null,
    openingBowlerId: openingBowlerId || null,
    strikerId: openingStrikerId || null,
    nonStrikerId: openingNonStrikerId || null,
    bowlerId: openingBowlerId || null,
    balls: [],
    isCompleted: false,
    manualMode: false
  };
}

/**
 * Records a ball delivery cleanly and updates active striker / non-striker / bowler pointers.
 * Returns a fresh cloned match object (immutable update).
 */
export function recordBall(match, state, payload) {
  const updated = JSON.parse(JSON.stringify(match));
  const innIdx = updated.currentInnings === 1 ? 1 : 0;
  const inn = updated.innings[innIdx];
  if (!inn) return updated;

  const target = innIdx === 1 ? computeInnings(updated.innings[0], updated, state).totalRuns + 1 : null;
  const preStats = computeInnings(inn, updated, state, target);

  const runsOffBat = Number(payload.runsOffBat) || 0;
  const extraType = payload.extraType || null; // null | 'wide' | 'noball' | 'bye' | 'legbye'
  const extraRuns = Number(payload.extraRuns) || 0;
  const isLegal = extraType !== 'wide' && extraType !== 'noball';
  const isWicket = Boolean(payload.isWicket);
  const wicketType = isWicket ? (payload.wicketType || 'bowled') : null;
  const outPlayerId = isWicket ? (payload.outPlayerId || inn.strikerId) : null;
  const nextBatterId = isWicket ? (payload.nextBatterId || null) : null;

  const ball = {
    id: uid('b'),
    ts: new Date().toISOString(),
    strikerId: inn.strikerId,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId,
    runsOffBat,
    extraType,
    extraRuns,
    isLegal,
    isFreeHit: preStats.freeHitNext,
    isWicket,
    wicketType,
    outPlayerId,
    fielderName: payload.fielderName || '',
    nextBatterId,
    // Store pre-ball crease snapshot for exact instant undo!
    prevStrikerId: inn.strikerId,
    prevNonStrikerId: inn.nonStrikerId,
    prevBowlerId: inn.bowlerId,
    commentary: payload.commentary || ''
  };

  inn.balls.push(ball);

  // Determine strike rotation
  let nextStriker = inn.strikerId;
  let nextNonStriker = inn.nonStrikerId;

  // Runs that cause batters to cross
  let crossRuns = 0;
  if (extraType === 'wide') crossRuns = extraRuns + runsOffBat;
  else if (extraType === 'noball') crossRuns = runsOffBat + extraRuns;
  else if (extraType === 'bye' || extraType === 'legbye') crossRuns = extraRuns;
  else crossRuns = runsOffBat;

  if (crossRuns % 2 === 1 && !(isWicket && wicketType === 'runout' && payload.swapAfterRunout === false)) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
  }

  // Handle wicket replacement
  if (isWicket && nextBatterId) {
    if (outPlayerId === nextStriker) {
      nextStriker = nextBatterId;
    } else if (outPlayerId === nextNonStriker) {
      nextNonStriker = nextBatterId;
    } else if (outPlayerId === inn.strikerId) {
      nextStriker = nextBatterId;
    } else {
      nextNonStriker = nextBatterId;
    }
  } else if (isWicket && !nextBatterId) {
    if (outPlayerId === nextStriker) nextStriker = null;
    else if (outPlayerId === nextNonStriker) nextNonStriker = null;
  }

  // Check if over completed after this ball
  const postLegalCount = preStats.legalBalls + (isLegal ? 1 : 0);
  const overCompleted = isLegal && postLegalCount % 6 === 0;
  if (overCompleted) {
    [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    inn.bowlerId = null; // Prompt admin to pick next bowler
  }

  // Last-man-standing rule: if only 1 batter remains on the crease, keep them on strike
  if (!nextStriker && nextNonStriker) {
    nextStriker = nextNonStriker;
    nextNonStriker = null;
  }

  inn.strikerId = nextStriker;
  inn.nonStrikerId = nextNonStriker;

  // Auto-mark innings complete if overs finished, all out, or target chased
  const postStats = computeInnings(inn, updated, state, target);
  if (postStats.isAllOut || postStats.isOversComplete || postStats.isTargetReached) {
    inn.isCompleted = true;
    if (innIdx === 1) {
      updated.status = 'completed';
      updated.completedAt = new Date().toISOString();
      const inn1Stats = computeInnings(updated.innings[0], updated, state, null);
      if (postStats.totalRuns > inn1Stats.totalRuns) {
        updated.winnerTeamId = inn.battingTeamId;
        updated.resultType = 'win';
      } else if (inn1Stats.totalRuns > postStats.totalRuns) {
        updated.winnerTeamId = inn.bowlingTeamId;
        updated.resultType = 'win';
      } else {
        updated.winnerTeamId = null;
        updated.resultType = 'tie';
      }
      updated.resultText = computeResultText(updated, inn1Stats, postStats, state);
      const potm = computePlayerOfTheMatch(updated, inn1Stats, postStats, state);
      if (potm) {
        updated.manOfTheMatch = potm.name;
        updated.manOfTheMatchId = potm.playerId;
        updated.manOfTheMatchSummary = potm.summary;
      }
    }
  }

  return updated;
}

export function undoLastBall(match) {
  const updated = JSON.parse(JSON.stringify(match));
  let innIdx = updated.currentInnings === 1 ? 1 : 0;
  let inn = updated.innings[innIdx];

  // If 2nd innings has no balls yet, step back into 1st innings cleanly
  if (innIdx === 1 && (!inn || !inn.balls || inn.balls.length === 0) && updated.innings[0]) {
    updated.innings.pop();
    updated.currentInnings = 0;
    innIdx = 0;
    inn = updated.innings[0];
    inn.isCompleted = false;
    updated.status = 'live';
    updated.winnerTeamId = null;
    updated.resultType = null;
    updated.resultText = '';
    updated.manOfTheMatch = '';
    updated.manOfTheMatchId = null;
    updated.manOfTheMatchSummary = '';
    updated.completedAt = null;
    return updated;
  }

  if (!inn || !inn.balls || inn.balls.length === 0) return updated;

  const popped = inn.balls.pop();
  inn.strikerId = 'prevStrikerId' in popped ? popped.prevStrikerId : (popped.strikerId ?? inn.strikerId);
  inn.nonStrikerId = 'prevNonStrikerId' in popped ? popped.prevNonStrikerId : (popped.nonStrikerId ?? inn.nonStrikerId);
  inn.bowlerId = 'prevBowlerId' in popped ? popped.prevBowlerId : (popped.bowlerId ?? inn.bowlerId);
  inn.isCompleted = false;
  if (updated.status === 'completed') {
    updated.status = 'live';
    updated.winnerTeamId = null;
    updated.resultType = null;
    updated.resultText = '';
    updated.manOfTheMatch = '';
    updated.manOfTheMatchId = null;
    updated.manOfTheMatchSummary = '';
    updated.completedAt = null;
  }
  return updated;
}

/**
 * Points Table Calculation with ICC-accurate NRR (all-out counts full quota overs!)
 */
export function computePointsTable(state, options = {}) {
  const includePlayoffs = Boolean(options.includePlayoffs);
  const groupFilter = options.group || 'ALL';
  const winPts = Number(state.settings?.winPoints ?? 2);
  const tiePts = Number(state.settings?.tiePoints ?? 1);
  const lossPts = Number(state.settings?.lossPoints ?? 0);

  const rows = new Map();
  for (const team of state.teams || []) {
    if (groupFilter !== 'ALL' && team.group !== groupFilter) continue;
    rows.set(team.id, {
      teamId: team.id,
      team,
      played: 0,
      won: 0,
      lost: 0,
      tied: 0,
      nr: 0,
      points: 0,
      runsFor: 0,
      oversFor: 0,
      runsAgainst: 0,
      oversAgainst: 0,
      nrr: 0,
      form: [] // last 5 results: 'W', 'L', 'T', 'N'
    });
  }

  const completed = (state.matches || [])
    .filter((m) => m.status === 'completed')
    .filter((m) => includePlayoffs || (m.stage || 'League').toLowerCase() === 'league')
    .sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));

  for (const match of completed) {
    const rowA = rows.get(match.teamAId);
    const rowB = rows.get(match.teamBId);
    if (!rowA && !rowB) continue;

    if (rowA) rowA.played += 1;
    if (rowB) rowB.played += 1;

    if (match.resultType === 'noresult') {
      if (rowA) {
        rowA.nr += 1;
        rowA.points += tiePts;
        rowA.form.push('N');
      }
      if (rowB) {
        rowB.nr += 1;
        rowB.points += tiePts;
        rowB.form.push('N');
      }
      continue;
    }

    const inn1Raw = match.innings?.[0];
    const inn2Raw = match.innings?.[1];
    const inn1 = inn1Raw ? computeInnings(inn1Raw, match, state, null) : null;
    const inn2 = inn2Raw ? computeInnings(inn2Raw, match, state, inn1 ? inn1.totalRuns + 1 : null) : null;

    let winnerId = match.winnerTeamId || null;
    let isTie = match.resultType === 'tie';

    if (!winnerId && !isTie && inn1 && inn2) {
      if (inn1.totalRuns > inn2.totalRuns) winnerId = inn1.battingTeamId;
      else if (inn2.totalRuns > inn1.totalRuns) winnerId = inn2.battingTeamId;
      else isTie = true;
    }

    if (isTie) {
      if (rowA) {
        rowA.tied += 1;
        rowA.points += tiePts;
        rowA.form.push('T');
      }
      if (rowB) {
        rowB.tied += 1;
        rowB.points += tiePts;
        rowB.form.push('T');
      }
    } else if (winnerId) {
      const winnerRow = rows.get(winnerId);
      const loserId = winnerId === match.teamAId ? match.teamBId : match.teamAId;
      const loserRow = rows.get(loserId);
      if (winnerRow) {
        winnerRow.won += 1;
        winnerRow.points += winPts;
        winnerRow.form.push('W');
      }
      if (loserRow) {
        loserRow.lost += 1;
        loserRow.points += lossPts;
        loserRow.form.push('L');
      }
    }

    // NRR accumulation (ICC rule: if all out, full quota of overs counts)
    // NRR = (Total runs scored / Total overs faced) - (Total runs conceded / Total overs bowled)
    if (inn1 && inn2) {
      const quotaOvers = Number(match.overs) || inn1.maxOvers || DEFAULT_OVERS;
      const inn1OversUsed = inn1.isAllOut ? quotaOvers : Math.max(0, inn1.oversDecimal);
      const inn2OversUsed = inn2.isAllOut ? quotaOvers : Math.max(0, inn2.oversDecimal);

      const bat1Row = rows.get(inn1.battingTeamId);
      const bat2Row = rows.get(inn2.battingTeamId);

      if (bat1Row) {
        bat1Row.runsFor += inn1.totalRuns;
        bat1Row.oversFor += inn1OversUsed;
        bat1Row.runsAgainst += inn2.totalRuns;
        bat1Row.oversAgainst += inn2OversUsed;
      }
      if (bat2Row) {
        bat2Row.runsFor += inn2.totalRuns;
        bat2Row.oversFor += inn2OversUsed;
        bat2Row.runsAgainst += inn1.totalRuns;
        bat2Row.oversAgainst += inn1OversUsed;
      }
    }
  }

  const list = Array.from(rows.values()).map((r) => {
    const forRate = r.oversFor > 0 ? r.runsFor / r.oversFor : 0;
    const againstRate = r.oversAgainst > 0 ? r.runsAgainst / r.oversAgainst : 0;
    r.nrr = r.oversFor > 0 && r.oversAgainst > 0 ? forRate - againstRate : 0;
    r.form = r.form.slice(-5);
    return r;
  });

  list.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    if (Math.abs(b.nrr - a.nrr) > 0.00001) return b.nrr - a.nrr;
    return b.runsFor - a.runsFor;
  });

  return list.map((row, idx) => ({ ...row, rank: idx + 1 }));
}

/**
 * Tournament Leaderboard: Orange Cap, Purple Cap, Most Sixes, Best Strike Rate
 */
export function computeTournamentStats(state) {
  const batting = new Map();
  const bowling = new Map();

  for (const match of state.matches || []) {
    if (match.status === 'upcoming') continue;
    const summary = getMatchSummary(match, state);
    for (const inn of [summary.inn1, summary.inn2]) {
      if (!inn) continue;
      for (const b of inn.batters) {
        const key = b.playerId || `${inn.battingTeamId}:${b.name}`;
        if (!batting.has(key)) {
          batting.set(key, {
            playerId: b.playerId,
            name: b.name,
            photo: b.photo || '',
            team: inn.battingTeam,
            innings: 0,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            highest: 0,
            notOuts: 0
          });
        }
        const entry = batting.get(key);
        if (b.balls > 0 || b.runs > 0 || b.isOut) {
          entry.innings += 1;
          entry.runs += b.runs;
          entry.balls += b.balls;
          entry.fours += b.fours;
          entry.sixes += b.sixes;
          if (b.runs > entry.highest) entry.highest = b.runs;
          if (!b.isOut) entry.notOuts += 1;
        }
      }
      for (const bw of inn.bowlers) {
        const key = bw.playerId || `${inn.bowlingTeamId}:${bw.name}`;
        if (!bowling.has(key)) {
          bowling.set(key, {
            playerId: bw.playerId,
            name: bw.name,
            photo: bw.photo || '',
            team: inn.bowlingTeam,
            innings: 0,
            legalBalls: 0,
            runs: 0,
            wickets: 0,
            maidens: 0,
            bestWkts: 0,
            bestRuns: 999
          });
        }
        const entry = bowling.get(key);
        if (bw.legalBalls > 0 || bw.wickets > 0) {
          entry.innings += 1;
          entry.legalBalls += bw.legalBalls;
          entry.runs += bw.runs;
          entry.wickets += bw.wickets;
          entry.maidens += bw.maidens;
          if (bw.wickets > entry.bestWkts || (bw.wickets === entry.bestWkts && bw.runs < entry.bestRuns)) {
            entry.bestWkts = bw.wickets;
            entry.bestRuns = bw.runs;
          }
        }
      }
    }
  }

  const batters = Array.from(batting.values())
    .filter((b) => b.innings > 0)
    .map((b) => ({
      ...b,
      avg: b.innings - b.notOuts > 0 ? b.runs / (b.innings - b.notOuts) : b.runs,
      sr: b.balls > 0 ? (b.runs * 100) / b.balls : 0
    }))
    .sort((a, b) => b.runs - a.runs || b.sr - a.sr);

  const bowlers = Array.from(bowling.values())
    .filter((bw) => bw.innings > 0)
    .map((bw) => ({
      ...bw,
      oversText: formatOvers(bw.legalBalls),
      econ: bw.legalBalls > 0 ? (bw.runs * 6) / bw.legalBalls : 0,
      bestText: bw.bestRuns === 999 ? '0/0' : `${bw.bestWkts}/${bw.bestRuns}`
    }))
    .sort((a, b) => b.wickets - a.wickets || a.econ - b.econ);

  const mostSixes = [...batters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);

  return { batters, bowlers, mostSixes };
}

/**
 * Full Cricbuzz-style career & match-by-match profile for a single player
 */
export function computePlayerProfile(state, playerId) {
  if (!state || !playerId) return null;

  let player = null;
  let team = null;
  for (const t of state.teams || []) {
    const found = (t.players || []).find((p) => p.id === playerId);
    if (found) {
      player = found;
      team = t;
      break;
    }
  }
  if (!player) return null;

  const batting = {
    innings: 0,
    notOuts: 0,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    highest: 0,
    highestNotOut: false,
    avg: 0,
    sr: 0,
    thirties: 0,
    fifties: 0
  };

  const bowling = {
    innings: 0,
    legalBalls: 0,
    oversText: '0.0',
    runs: 0,
    wickets: 0,
    maidens: 0,
    dots: 0,
    wides: 0,
    noballs: 0,
    econ: 0,
    avg: null,
    bestWkts: 0,
    bestRuns: 999,
    bestText: '—'
  };

  const matchIds = new Set();
  const recentMatches = [];

  for (const match of [...(state.matches || [])].sort((a, b) => (b.matchNumber || 0) - (a.matchNumber || 0))) {
    if (match.status === 'upcoming') continue;
    const summary = getMatchSummary(match, state);
    const inningsList = [summary.inn1, summary.inn2].filter(Boolean);

    let batEntry = null;
    let bowlEntry = null;
    for (const inn of inningsList) {
      const b = inn.batters.find((x) => x.playerId === playerId);
      if (b) batEntry = b;
      const bw = inn.bowlers.find((x) => x.playerId === playerId);
      if (bw) bowlEntry = bw;
    }

    const didBat = Boolean(batEntry && (batEntry.balls > 0 || batEntry.runs > 0 || batEntry.isOut));
    const didBowl = Boolean(bowlEntry && (bowlEntry.legalBalls > 0 || bowlEntry.runs > 0 || bowlEntry.wickets > 0 || bowlEntry.wides > 0 || bowlEntry.noballs > 0));
    const onCreaseNow = Boolean(batEntry && batEntry.onCrease);
    if (!didBat && !didBowl && !onCreaseNow) continue;

    matchIds.add(match.id);

    if (didBat) {
      batting.innings += 1;
      batting.runs += batEntry.runs;
      batting.balls += batEntry.balls;
      batting.fours += batEntry.fours;
      batting.sixes += batEntry.sixes;
      if (!batEntry.isOut) batting.notOuts += 1;
      if (batEntry.runs >= 50) batting.fifties += 1;
      else if (batEntry.runs >= 30) batting.thirties += 1;
      if (
        batEntry.runs > batting.highest ||
        (batEntry.runs === batting.highest && !batEntry.isOut && !batting.highestNotOut)
      ) {
        batting.highest = batEntry.runs;
        batting.highestNotOut = !batEntry.isOut;
      }
    }

    if (didBowl) {
      bowling.innings += 1;
      bowling.legalBalls += bowlEntry.legalBalls;
      bowling.runs += bowlEntry.runs;
      bowling.wickets += bowlEntry.wickets;
      bowling.maidens += bowlEntry.maidens || 0;
      bowling.dots += bowlEntry.dots || 0;
      bowling.wides += bowlEntry.wides || 0;
      bowling.noballs += bowlEntry.noballs || 0;
      if (
        bowlEntry.wickets > bowling.bestWkts ||
        (bowlEntry.wickets === bowling.bestWkts && bowlEntry.runs < bowling.bestRuns)
      ) {
        bowling.bestWkts = bowlEntry.wickets;
        bowling.bestRuns = bowlEntry.runs;
      }
    }

    const oppId = match.teamAId === team.id ? match.teamBId : match.teamAId;
    const opponent = getTeamById(state, oppId);

    recentMatches.push({
      matchId: match.id,
      matchNumber: match.matchNumber,
      label: match.label || match.stage || 'League',
      opponentName: opponent?.name || 'Opponent',
      status: match.status,
      dateTime: match.dateTime || '',
      resultText: match.resultText || summary.statusLine || '',
      batText: didBat ? `${batEntry.runs}${batEntry.isOut ? '' : '*'} (${batEntry.balls})` : onCreaseNow ? '0* (0)' : '—',
      batDismissal: didBat ? (batEntry.isOut ? batEntry.dismissal : 'not out') : '',
      bowlText: didBowl ? `${bowlEntry.wickets}/${bowlEntry.runs} (${bowlEntry.oversText})` : '—'
    });
  }

  const dismissals = batting.innings - batting.notOuts;
  batting.avg = dismissals > 0 ? batting.runs / dismissals : batting.innings > 0 ? batting.runs : 0;
  batting.sr = batting.balls > 0 ? (batting.runs * 100) / batting.balls : 0;

  bowling.oversText = formatOvers(bowling.legalBalls);
  bowling.econ = bowling.legalBalls > 0 ? (bowling.runs * 6) / bowling.legalBalls : 0;
  bowling.avg = bowling.wickets > 0 ? bowling.runs / bowling.wickets : null;
  bowling.bestText = bowling.bestRuns === 999 ? '—' : `${bowling.bestWkts}/${bowling.bestRuns}`;

  return {
    player,
    team,
    isCaptain: team?.captain === player.name,
    matchesPlayed: matchIds.size,
    batting,
    bowling,
    recentMatches
  };
}

export function getMatchSlotLabel(match, side = 'A') {
  const slot = side === 'B' ? match?.slotB : match?.slotA;
  if (!slot) return side === 'B' ? 'TBD' : 'TBD';
  if (slot.label) return slot.label;
  if (slot.type === 'rank') return `Rank ${slot.rank}`;
  if (slot.type === 'winner') return `Winner M${slot.matchNumber}`;
  if (slot.type === 'loser') return `Loser M${slot.matchNumber}`;
  return 'TBD';
}

/**
 * Automatically updates upcoming playoff fixtures (Qualifier 1, Eliminator, Qualifier 2, FINAL)
 * based on the current League Points Table and completed playoff match results.
 * Never alters matches that are already live or completed.
 */
export function syncPlayoffMatches(state) {
  if (!state || !Array.isArray(state.matches) || !state.matches.length) return false;
  const matches = state.matches;
  const playoffMatches = matches.filter((m) => m.slotA || m.slotB);
  if (!playoffMatches.length) return false;

  const leagueMatches = matches.filter((m) => (m.stage || 'League').toLowerCase() === 'league');
  const allLeagueDone = leagueMatches.length > 0 && leagueMatches.every((m) => m.status === 'completed');
  const standings = allLeagueDone ? computePointsTable(state, { group: 'ALL', includePlayoffs: false }) : [];

  const getMatchByNum = (num) => matches.find((m) => Number(m.matchNumber) === Number(num)) || null;

  const resolveOutcome = (match, wantWinner) => {
    if (!match || match.status !== 'completed') return null;
    if (match.resultType === 'tie' || match.resultType === 'noresult') return null;
    let winnerId = match.winnerTeamId || null;
    if (!winnerId && match.innings?.[0] && match.innings?.[1]) {
      const s1 = computeInnings(match.innings[0], match, state, null);
      const s2 = computeInnings(match.innings[1], match, state, s1 ? s1.totalRuns + 1 : null);
      if (s1.totalRuns > s2.totalRuns) winnerId = s1.battingTeamId;
      else if (s2.totalRuns > s1.totalRuns) winnerId = s2.battingTeamId;
    }
    if (!winnerId) return null;
    if (wantWinner) return winnerId;
    return winnerId === match.teamAId ? match.teamBId : winnerId === match.teamBId ? match.teamAId : null;
  };

  const resolveSlot = (slot) => {
    if (!slot) return null;
    if (slot.type === 'rank') {
      if (!allLeagueDone) return null;
      return standings[slot.rank - 1]?.teamId || null;
    }
    if (slot.type === 'winner') {
      return resolveOutcome(getMatchByNum(slot.matchNumber), true);
    }
    if (slot.type === 'loser') {
      return resolveOutcome(getMatchByNum(slot.matchNumber), false);
    }
    return null;
  };

  let changed = false;
  // Sort by matchNumber so M10/M11 resolve before M12/M13
  const sortedPlayoffs = [...playoffMatches].sort((a, b) => (a.matchNumber || 0) - (b.matchNumber || 0));
  for (const m of sortedPlayoffs) {
    if (m.status !== 'upcoming') continue;
    if (m.slotA) {
      const nextA = resolveSlot(m.slotA);
      if ((m.teamAId || null) !== (nextA || null)) {
        m.teamAId = nextA;
        changed = true;
      }
    }
    if (m.slotB) {
      const nextB = resolveSlot(m.slotB);
      if ((m.teamBId || null) !== (nextB || null)) {
        m.teamBId = nextB;
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Generates balanced fixtures for 6 teams:
 * - 'bpl_2027': Official BPL 2027 schedule (9 League + 4 IPL-style Playoffs: Q1, Eliminator, Q2, FINAL)
 * - '13_groups': 2 Groups of 3, Double Round-Robin (12 League) + 1 Grand Final = 13 matches
 * - '13_playoffs': 10 League matches + Semi-Final 1 + Semi-Final 2 + Grand Final = 13 matches
 * - '15_roundrobin': Full Single Round-Robin (every team plays every other team once = 15 matches)
 */
export function generateFixtures(teams, preset = 'bpl_2027', overs = DEFAULT_OVERS, maxWickets = 6) {
  const list = [...teams];
  if (list.length < 2) return [];
  const matches = [];
  let num = 1;
  const makeMatch = (teamAId, teamBId, stage, label, slotIdx, extra = {}) => {
    const dayOffset = Math.floor(slotIdx / 4);
    const hour = 16 + (slotIdx % 4);
    return {
      id: uid('m'),
      matchNumber: num++,
      teamAId: teamAId || null,
      teamBId: teamBId || null,
      stage,
      label: label || `Match ${num - 1}`,
      venue: 'Main Floodlight Turf',
      dateTime: `Day ${dayOffset + 1} · ${hour > 12 ? hour - 12 : hour}:00 ${hour >= 12 ? 'PM' : 'AM'}`,
      overs: Number(overs) || DEFAULT_OVERS,
      maxWickets: Number(maxWickets) || 6,
      status: 'upcoming',
      tossWinnerId: null,
      tossDecision: null,
      currentInnings: 0,
      innings: [],
      winnerTeamId: null,
      resultType: null,
      resultText: '',
      manOfTheMatch: '',
      ...extra
    };
  };

  if (preset === 'bpl_2027' && list.length === 6) {
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const findTeam = (patterns, fallbackIdx) => {
      const hit = list.find((t) => {
        const n = norm(t.name);
        return patterns.some((p) => n.includes(p));
      });
      return hit || list[fallbackIdx] || list[0];
    };

    const kkKings = findTeam(['kkk', 'kking', 'kings'], 4);
    const royal = findTeam(['royal', 'commando', 'rcb'], 0);
    const kkTitans = findTeam(['titan'], 1);
    const ckBlaster = findTeam(['blaster', 'ckb'], 5);
    const starEleven = findTeam(['star', 'eleven', 'elven'], 2);
    const fineFighters = findTeam(['fine', 'fighter'], 3);

    const leagueSchedule = [
      [kkKings.id, royal.id],
      [kkTitans.id, ckBlaster.id],
      [royal.id, starEleven.id],
      [ckBlaster.id, fineFighters.id],
      [starEleven.id, kkKings.id],
      [fineFighters.id, kkTitans.id],
      [royal.id, ckBlaster.id],
      [kkKings.id, kkTitans.id],
      [starEleven.id, fineFighters.id]
    ];

    leagueSchedule.forEach(([a, b], idx) => {
      matches.push(makeMatch(a, b, 'League', 'League', idx));
    });

    // 4 IPL-style Playoff matches resolved automatically from Points Table & Playoff results
    matches.push(
      makeMatch(null, null, 'Qualifier 1', 'Qualifier 1', 9, {
        slotA: { type: 'rank', rank: 1, label: 'Rank 1' },
        slotB: { type: 'rank', rank: 2, label: 'Rank 2' }
      })
    );
    matches.push(
      makeMatch(null, null, 'Eliminator', 'Eliminator', 10, {
        slotA: { type: 'rank', rank: 3, label: 'Rank 3' },
        slotB: { type: 'rank', rank: 4, label: 'Rank 4' }
      })
    );
    matches.push(
      makeMatch(null, null, 'Qualifier 2', 'Qualifier 2', 11, {
        slotA: { type: 'loser', matchNumber: 10, label: 'Loser M10' },
        slotB: { type: 'winner', matchNumber: 11, label: 'Winner M11' }
      })
    );
    matches.push(
      makeMatch(null, null, 'Final', 'FINAL', 12, {
        slotA: { type: 'winner', matchNumber: 10, label: 'Winner M10' },
        slotB: { type: 'winner', matchNumber: 12, label: 'Winner M12' }
      })
    );
    return matches;
  }

  if (preset === '13_groups' && list.length === 6) {
    const [A1, A2, A3, B1, B2, B3] = list;
    const pairs = [
      [A1.id, A2.id, 'League', 'Group A'],
      [B1.id, B2.id, 'League', 'Group B'],
      [A2.id, A3.id, 'League', 'Group A'],
      [B2.id, B3.id, 'League', 'Group B'],
      [A1.id, A3.id, 'League', 'Group A'],
      [B1.id, B3.id, 'League', 'Group B'],
      [A2.id, A1.id, 'League', 'Group A'],
      [B2.id, B1.id, 'League', 'Group B'],
      [A3.id, A2.id, 'League', 'Group A'],
      [B3.id, B2.id, 'League', 'Group B'],
      [A3.id, A1.id, 'League', 'Group A'],
      [B3.id, B1.id, 'League', 'Group B']
    ];
    pairs.forEach(([a, b, stage, lbl], idx) => matches.push(makeMatch(a, b, stage, lbl, idx)));
    matches.push(makeMatch(A1.id, B1.id, 'Final', 'Grand Final (Edit Teams)', 12));
    return matches;
  }

  if (preset === '13_playoffs' && list.length === 6) {
    const [t1, t2, t3, t4, t5, t6] = list;
    const leaguePairs = [
      [t1.id, t2.id],
      [t3.id, t4.id],
      [t5.id, t6.id],
      [t1.id, t3.id],
      [t2.id, t5.id],
      [t4.id, t6.id],
      [t1.id, t4.id],
      [t2.id, t6.id],
      [t3.id, t5.id],
      [t1.id, t5.id]
    ];
    leaguePairs.forEach(([a, b], idx) => matches.push(makeMatch(a, b, 'League', `League ${idx + 1}`, idx)));
    matches.push(makeMatch(t1.id, t4.id, 'Semi-Final', 'Semi-Final 1 (TBD)', 10));
    matches.push(makeMatch(t2.id, t3.id, 'Semi-Final', 'Semi-Final 2 (TBD)', 11));
    matches.push(makeMatch(t1.id, t2.id, 'Final', 'Grand Final (TBD)', 12));
    return matches;
  }

  // Full single round-robin
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      matches.push(makeMatch(list[i].id, list[j].id, 'League', `League ${num}`, num - 1));
    }
  }
  return matches;
}
