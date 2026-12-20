// BPL Turf Cricket Tournament - Initial Seed Data (6 Teams, 13 Matches)
import { createNewInnings, recordBall } from './engine.js';

function makePlayer(id, name, role = 'All-Rounder') {
  return { id, name, role };
}

export function createSeedState() {
  const teams = [
    {
      id: 'team_rs',
      name: 'Royal Strikers',
      shortName: 'RS',
      group: 'A',
      color: '#10b981',
      captain: 'Aarav Patel',
      players: [
        makePlayer('p_rs1', 'Aarav Patel', 'All-Rounder'),
        makePlayer('p_rs2', 'Rohan Sharma', 'Batsman'),
        makePlayer('p_rs3', 'Kabir Verma', 'Batsman'),
        makePlayer('p_rs4', 'Dev Nair', 'WK'),
        makePlayer('p_rs5', 'Siddharth Rao', 'Bowler'),
        makePlayer('p_rs6', 'Yash Joshi', 'Bowler'),
        makePlayer('p_rs7', 'Karan Mehta', 'All-Rounder')
      ]
    },
    {
      id: 'team_tx',
      name: 'Thunder XI',
      shortName: 'TX',
      group: 'A',
      color: '#f59e0b',
      captain: 'Vikram Singh',
      players: [
        makePlayer('p_tx1', 'Vikram Singh', 'Batsman'),
        makePlayer('p_tx2', 'Arjun Desai', 'All-Rounder'),
        makePlayer('p_tx3', 'Nikhil Kumar', 'Batsman'),
        makePlayer('p_tx4', 'Pranav Kulkarni', 'WK'),
        makePlayer('p_tx5', 'Harsh Gupta', 'Bowler'),
        makePlayer('p_tx6', 'Manish Tiwari', 'Bowler'),
        makePlayer('p_tx7', 'Saurabh Mishra', 'All-Rounder')
      ]
    },
    {
      id: 'team_sw',
      name: 'Sky Warriors',
      shortName: 'SW',
      group: 'A',
      color: '#38bdf8',
      captain: 'Aditya Reddy',
      players: [
        makePlayer('p_sw1', 'Aditya Reddy', 'All-Rounder'),
        makePlayer('p_sw2', 'Tanmay Shah', 'Batsman'),
        makePlayer('p_sw3', 'Varun Iyer', 'Batsman'),
        makePlayer('p_sw4', 'Rishi Malhotra', 'WK'),
        makePlayer('p_sw5', 'Deepak Yadav', 'Bowler'),
        makePlayer('p_sw6', 'Mohit Bansal', 'Bowler'),
        makePlayer('p_sw7', 'Gaurav Jain', 'All-Rounder')
      ]
    },
    {
      id: 'team_tt',
      name: 'Turf Titans',
      shortName: 'TT',
      group: 'B',
      color: '#f43f5e',
      captain: 'Kunal Kapoor',
      players: [
        makePlayer('p_tt1', 'Kunal Kapoor', 'Batsman'),
        makePlayer('p_tt2', 'Sagar More', 'All-Rounder'),
        makePlayer('p_tt3', 'Rajesh Pawar', 'Batsman'),
        makePlayer('p_tt4', 'Omkar Jadhav', 'WK'),
        makePlayer('p_tt5', 'Vivek Chauhan', 'Bowler'),
        makePlayer('p_tt6', 'Tejas Sawant', 'Bowler'),
        makePlayer('p_tt7', 'Ankit Sinha', 'All-Rounder')
      ]
    },
    {
      id: 'team_nr',
      name: 'Night Riders',
      shortName: 'NR',
      group: 'B',
      color: '#a78bfa',
      captain: 'Zaid Khan',
      players: [
        makePlayer('p_nr1', 'Zaid Khan', 'All-Rounder'),
        makePlayer('p_nr2', 'Sameer Ali', 'Batsman'),
        makePlayer('p_nr3', 'Farhan Shaikh', 'Batsman'),
        makePlayer('p_nr4', 'Imran Siddiqui', 'WK'),
        makePlayer('p_nr5', 'Bilal Ahmed', 'Bowler'),
        makePlayer('p_nr6', 'Danish Qureshi', 'Bowler'),
        makePlayer('p_nr7', 'Ayan Mirza', 'All-Rounder')
      ]
    },
    {
      id: 'team_cc',
      name: 'Cobra Crushers',
      shortName: 'CC',
      group: 'B',
      color: '#fb923c',
      captain: 'Harshad Bhatt',
      players: [
        makePlayer('p_cc1', 'Harshad Bhatt', 'All-Rounder'),
        makePlayer('p_cc2', 'Chirag Solanki', 'Batsman'),
        makePlayer('p_cc3', 'Dhruv Gohil', 'Batsman'),
        makePlayer('p_cc4', 'Parth Trivedi', 'WK'),
        makePlayer('p_cc5', 'Jatin Parmar', 'Bowler'),
        makePlayer('p_cc6', 'Mayur Rathod', 'Bowler'),
        makePlayer('p_cc7', 'Niraj Panchal', 'All-Rounder')
      ]
    }
  ];

  const baseState = {
    tournament: {
      name: 'BPL Turf Cricket Championship',
      shortName: 'BPL 2026',
      tagline: '6 Teams · 13 High-Voltage Floodlight Matches',
      venue: 'Greenfield Floodlight Turf Arena',
      season: 'Season 1 · 2026'
    },
    settings: {
      defaultOvers: 6,
      defaultMaxWickets: 6,
      winPoints: 2,
      tiePoints: 1,
      lossPoints: 0,
      qualifyCount: 4,
      showDemoBanner: true
    },
    teams,
    matches: []
  };

  // Helper to script a quick realistic innings via the real engine
  function playScript(match, seq, nextBowlers) {
    let m = match;
    let overCount = 0;
    let bowlIdx = 0;
    for (const ev of seq) {
      const inn = m.innings[m.currentInnings];
      if (!inn.bowlerId && nextBowlers[bowlIdx]) {
        inn.bowlerId = nextBowlers[bowlIdx++];
      }
      m = recordBall(m, baseState, ev);
      if (m.status === 'completed') break;
      const curInn = m.innings[m.currentInnings];
      if (curInn.isCompleted) break;
      if (!curInn.bowlerId && nextBowlers[bowlIdx]) {
        curInn.bowlerId = nextBowlers[bowlIdx++];
        overCount += 1;
      }
    }
    return m;
  }

  // MATCH 1 (Completed): Royal Strikers vs Thunder XI (6 overs)
  let m1 = {
    id: 'm_1',
    matchNumber: 1,
    teamAId: 'team_rs',
    teamBId: 'team_tx',
    stage: 'League',
    label: 'Group A',
    venue: 'Main Floodlight Turf',
    dateTime: 'Day 1 · 4:00 PM',
    overs: 6,
    maxWickets: 6,
    status: 'live',
    tossWinnerId: 'team_rs',
    tossDecision: 'bat',
    currentInnings: 0,
    innings: [createNewInnings('team_rs', 'team_tx', 6, 6, 'p_rs1', 'p_rs2', 'p_tx5')],
    winnerTeamId: null,
    resultType: null,
    resultText: '',
    manOfTheMatch: 'Aarav Patel'
  };

  m1 = playScript(
    m1,
    [
      // Over 1 (p_tx5)
      { runsOffBat: 1 }, { runsOffBat: 4 }, { runsOffBat: 0 }, { runsOffBat: 6 }, { extraType: 'wide', extraRuns: 0 }, { runsOffBat: 2 }, { runsOffBat: 1 },
      // Over 2 (p_tx6)
      { runsOffBat: 4 }, { runsOffBat: 0 }, { isWicket: true, wicketType: 'caught', fielderName: 'Vikram Singh', nextBatterId: 'p_rs3' }, { runsOffBat: 2 }, { runsOffBat: 1 }, { runsOffBat: 4 },
      // Over 3 (p_tx2)
      { runsOffBat: 6 }, { runsOffBat: 1 }, { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 2 }, { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_rs4' },
      // Over 4 (p_tx5)
      { runsOffBat: 1 }, { runsOffBat: 4 }, { runsOffBat: 6 }, { extraType: 'noball', runsOffBat: 2 }, { runsOffBat: 1 }, { runsOffBat: 0 }, { runsOffBat: 2 },
      // Over 5 (p_tx7)
      { runsOffBat: 1 }, { runsOffBat: 6 }, { isWicket: true, wicketType: 'runout', fielderName: 'Arjun Desai', nextBatterId: 'p_rs7' }, { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 2 },
      // Over 6 (p_tx6)
      { runsOffBat: 4 }, { runsOffBat: 2 }, { runsOffBat: 6 }, { runsOffBat: 1 }, { extraType: 'wide', extraRuns: 0 }, { runsOffBat: 4 }, { isWicket: true, wicketType: 'caught', fielderName: 'Nikhil Kumar', nextBatterId: 'p_rs5' }
    ],
    ['p_tx6', 'p_tx2', 'p_tx5', 'p_tx7', 'p_tx6']
  );

  m1.currentInnings = 1;
  m1.innings.push(createNewInnings('team_tx', 'team_rs', 6, 6, 'p_tx1', 'p_tx2', 'p_rs5'));
  m1 = playScript(
    m1,
    [
      // Over 1
      { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 0 }, { runsOffBat: 6 }, { runsOffBat: 1 }, { runsOffBat: 2 },
      // Over 2
      { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_tx3' }, { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 0 }, { runsOffBat: 2 }, { runsOffBat: 4 },
      // Over 3
      { runsOffBat: 6 }, { runsOffBat: 0 }, { isWicket: true, wicketType: 'caught', fielderName: 'Aarav Patel', nextBatterId: 'p_tx4' }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 1 },
      // Over 4
      { runsOffBat: 4 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { isWicket: true, wicketType: 'lbw', nextBatterId: 'p_tx7' }, { runsOffBat: 0 }, { runsOffBat: 2 },
      // Over 5
      { extraType: 'wide', extraRuns: 0 }, { runsOffBat: 6 }, { runsOffBat: 1 }, { isWicket: true, wicketType: 'caught', fielderName: 'Yash Joshi', nextBatterId: 'p_tx5' }, { runsOffBat: 4 }, { runsOffBat: 0 }, { runsOffBat: 1 },
      // Over 6
      { runsOffBat: 2 }, { runsOffBat: 4 }, { runsOffBat: 0 }, { runsOffBat: 1 }, { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_tx6' }, { runsOffBat: 2 }
    ],
    ['p_rs6', 'p_rs1', 'p_rs5', 'p_rs7', 'p_rs6']
  );

  // MATCH 2 (Completed): Turf Titans vs Night Riders (6 overs)
  let m2 = {
    id: 'm_2',
    matchNumber: 2,
    teamAId: 'team_tt',
    teamBId: 'team_nr',
    stage: 'League',
    label: 'Group B',
    venue: 'Main Floodlight Turf',
    dateTime: 'Day 1 · 5:00 PM',
    overs: 6,
    maxWickets: 6,
    status: 'live',
    tossWinnerId: 'team_nr',
    tossDecision: 'bowl',
    currentInnings: 0,
    innings: [createNewInnings('team_tt', 'team_nr', 6, 6, 'p_tt1', 'p_tt2', 'p_nr5')],
    winnerTeamId: null,
    resultType: null,
    resultText: '',
    manOfTheMatch: 'Zaid Khan'
  };

  m2 = playScript(
    m2,
    [
      // Over 1
      { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_tt3' }, { runsOffBat: 2 }, { runsOffBat: 1 },
      // Over 2
      { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 1 }, { runsOffBat: 4 }, { runsOffBat: 0 }, { runsOffBat: 2 },
      // Over 3
      { isWicket: true, wicketType: 'caught', fielderName: 'Sameer Ali', nextBatterId: 'p_tt4' }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 0 },
      // Over 4
      { runsOffBat: 4 }, { runsOffBat: 2 }, { runsOffBat: 0 }, { isWicket: true, wicketType: 'stumped', fielderName: 'Imran Siddiqui', nextBatterId: 'p_tt7' }, { runsOffBat: 1 }, { runsOffBat: 6 },
      // Over 5
      { extraType: 'legbye', extraRuns: 1 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 0 }, { runsOffBat: 4 },
      // Over 6
      { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 6 }, { isWicket: true, wicketType: 'caught', fielderName: 'Zaid Khan', nextBatterId: 'p_tt5' }, { runsOffBat: 1 }, { runsOffBat: 0 }
    ],
    ['p_nr6', 'p_nr1', 'p_nr5', 'p_nr7', 'p_nr1']
  );

  m2.currentInnings = 1;
  m2.innings.push(createNewInnings('team_nr', 'team_tt', 6, 6, 'p_nr1', 'p_nr2', 'p_tt5'));
  m2 = playScript(
    m2,
    [
      // Over 1
      { runsOffBat: 4 }, { runsOffBat: 6 }, { runsOffBat: 2 }, { runsOffBat: 1 }, { runsOffBat: 4 }, { runsOffBat: 0 },
      // Over 2
      { runsOffBat: 6 }, { runsOffBat: 1 }, { runsOffBat: 4 }, { runsOffBat: 2 }, { isWicket: true, wicketType: 'caught', fielderName: 'Kunal Kapoor', nextBatterId: 'p_nr3' }, { runsOffBat: 1 },
      // Over 3
      { runsOffBat: 4 }, { runsOffBat: 6 }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 4 }, { runsOffBat: 1 },
      // Over 4
      { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 2 }, { extraType: 'wide', extraRuns: 0 }, { runsOffBat: 1 }, { runsOffBat: 2 }
    ],
    ['p_tt6', 'p_tt2', 'p_tt5', 'p_tt7']
  );

  // MATCH 3 (LIVE right now!): Sky Warriors vs Royal Strikers (6 overs, 2nd innings chase underway!)
  let m3 = {
    id: 'm_3',
    matchNumber: 3,
    teamAId: 'team_sw',
    teamBId: 'team_rs',
    stage: 'League',
    label: 'Group A',
    venue: 'Main Floodlight Turf',
    dateTime: 'Day 1 · 6:00 PM',
    overs: 6,
    maxWickets: 6,
    status: 'live',
    tossWinnerId: 'team_sw',
    tossDecision: 'bat',
    currentInnings: 0,
    innings: [createNewInnings('team_sw', 'team_rs', 6, 6, 'p_sw1', 'p_sw2', 'p_rs5')],
    winnerTeamId: null,
    resultType: null,
    resultText: '',
    manOfTheMatch: ''
  };

  m3 = playScript(
    m3,
    [
      // Over 1
      { runsOffBat: 2 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 2 },
      // Over 2
      { runsOffBat: 1 }, { runsOffBat: 4 }, { isWicket: true, wicketType: 'caught', fielderName: 'Rohan Sharma', nextBatterId: 'p_sw3' }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 1 },
      // Over 3
      { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 1 }, { extraType: 'wide', extraRuns: 0 }, { runsOffBat: 2 }, { runsOffBat: 0 },
      // Over 4
      { runsOffBat: 4 }, { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_sw4' }, { runsOffBat: 1 }, { runsOffBat: 2 }, { runsOffBat: 6 }, { runsOffBat: 1 },
      // Over 5
      { runsOffBat: 0 }, { runsOffBat: 4 }, { runsOffBat: 2 }, { runsOffBat: 1 }, { runsOffBat: 4 }, { isWicket: true, wicketType: 'caught', fielderName: 'Dev Nair', nextBatterId: 'p_sw7' },
      // Over 6
      { runsOffBat: 1 }, { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 2 }, { runsOffBat: 4 }, { runsOffBat: 1 }
    ],
    ['p_rs6', 'p_rs1', 'p_rs7', 'p_rs5', 'p_rs6']
  );

  m3.currentInnings = 1;
  m3.innings.push(createNewInnings('team_rs', 'team_sw', 6, 6, 'p_rs1', 'p_rs2', 'p_sw5'));
  m3 = playScript(
    m3,
    [
      // Over 1
      { runsOffBat: 4 }, { runsOffBat: 1 }, { runsOffBat: 6 }, { runsOffBat: 0 }, { runsOffBat: 2 }, { runsOffBat: 1 },
      // Over 2 (partial: 4 balls bowled, LIVE!)
      { runsOffBat: 4 }, { isWicket: true, wicketType: 'bowled', nextBatterId: 'p_rs3' }, { runsOffBat: 2 }, { runsOffBat: 6 }
    ],
    ['p_sw6']
  );
  // Make sure live match bowler is set for current over 2
  m3.innings[1].bowlerId = 'p_sw6';

  const upcomingDefs = [
    [4, 'team_cc', 'team_tt', 'League', 'Group B', 'Day 1 · 7:00 PM'],
    [5, 'team_tx', 'team_sw', 'League', 'Group A', 'Day 1 · 8:00 PM'],
    [6, 'team_nr', 'team_cc', 'League', 'Group B', 'Day 2 · 4:00 PM'],
    [7, 'team_tx', 'team_rs', 'League', 'Group A', 'Day 2 · 5:00 PM'],
    [8, 'team_nr', 'team_tt', 'League', 'Group B', 'Day 2 · 6:00 PM'],
    [9, 'team_rs', 'team_sw', 'League', 'Group A', 'Day 2 · 7:00 PM'],
    [10, 'team_tt', 'team_cc', 'League', 'Group B', 'Day 2 · 8:00 PM'],
    [11, 'team_sw', 'team_tx', 'League', 'Group A', 'Day 3 · 4:30 PM'],
    [12, 'team_cc', 'team_nr', 'League', 'Group B', 'Day 3 · 5:30 PM'],
    [13, 'team_rs', 'team_nr', 'Final', 'Grand Final', 'Day 3 · 7:30 PM']
  ];

  const upcoming = upcomingDefs.map(([matchNumber, teamAId, teamBId, stage, label, dateTime]) => ({
    id: `m_${matchNumber}`,
    matchNumber,
    teamAId,
    teamBId,
    stage,
    label,
    venue: 'Main Floodlight Turf',
    dateTime,
    overs: 6,
    maxWickets: 6,
    status: 'upcoming',
    tossWinnerId: null,
    tossDecision: null,
    currentInnings: 0,
    innings: [],
    winnerTeamId: null,
    resultType: null,
    resultText: '',
    manOfTheMatch: ''
  }));

  baseState.matches = [m1, m2, m3, ...upcoming];
  return baseState;
}
