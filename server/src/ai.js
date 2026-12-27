// AI Service: supports Gemini, Groq, OpenRouter, OpenAI-compatible endpoints
// PLUS a strictly grounded local fallback engine that NEVER invents statistics.

import { formatOvers } from './cricket.js';

function createTimeoutSignal(timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

export function generateRuleCommentary(ball, scorecard) {
  const overLabel = `${ball.over - 1}.${Math.min(6, ball.ballInOver)}`;
  const score = `${scorecard.runs}/${scorecard.wickets}`;

  if (ball.isWicket) {
    const wt = ball.wicketType || 'out';
    const dismissed = ball.dismissedBatter || ball.batter;
    return `${overLabel} WICKET! ${ball.bowler} gets ${dismissed} (${wt})! Score moves to ${score}.`;
  }
  if (ball.extraType === 'wide') {
    return `${overLabel} WIDE by ${ball.bowler} to ${ball.batter}, +${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} (re-bowl). ${score}.`;
  }
  if (ball.extraType === 'noball') {
    return `${overLabel} NO BALL by ${ball.bowler}! ${ball.batterRuns > 0 ? `${ball.batter} scores ${ball.batterRuns} off it.` : 'Free hit coming up!'} Total +${ball.totalRuns}, ${score}.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    const kind = ball.extraType === 'bye' ? 'bye' : 'leg bye';
    return `${overLabel} ${ball.totalRuns} ${kind}${ball.totalRuns === 1 ? '' : 's'} off ${ball.bowler} to ${ball.batter}. Score ${score}.`;
  }
  if (ball.batterRuns === 6) {
    return `${overLabel} SIX! ${ball.batter} sends ${ball.bowler} over the ropes! Score jumps to ${score}.`;
  }
  if (ball.batterRuns === 4) {
    return `${overLabel} FOUR! Crisp boundary by ${ball.batter} off ${ball.bowler}. Score ${score}.`;
  }
  if (ball.batterRuns === 0) {
    return `${overLabel} DOT ball. ${ball.bowler} keeps ${ball.batter} quiet. Score ${score}.`;
  }
  return `${overLabel} ${ball.batterRuns} run${ball.batterRuns === 1 ? '' : 's'}! ${ball.batter} rotates off ${ball.bowler}. Score ${score}.`;
}

// Guardrail: checks whether an LLM answer introduced numbers not supported by the facts JSON.
function extractNumbers(str) {
  const matches = String(str || '').match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? matches.map((m) => Number(m)) : [];
}

function collectAllowedNumbers(facts) {
  const json = JSON.stringify(facts);
  const nums = new Set(extractNumbers(json));
  // Common harmless numbers in prose (innings 1/2, top 3, etc.)
  nums.add(0);
  nums.add(1);
  nums.add(2);
  nums.add(3);
  nums.add(4);
  nums.add(6);
  nums.add(10);
  nums.add(100);
  // Also allow rounded integer versions of decimals
  for (const n of Array.from(nums)) {
    nums.add(Math.floor(n));
    nums.add(Math.round(n));
  }
  return nums;
}

export function verifyNumericGrounding(answer, facts) {
  const allowed = collectAllowedNumbers(facts);
  const found = extractNumbers(answer);
  const unsupported = found.filter((n) => !allowed.has(n));
  return {
    grounded: unsupported.length === 0,
    unsupportedNumbers: unsupported,
  };
}

// Detects questions outside what stored ball-by-ball data can ever answer.
const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|humidity|forecast|wind|cloud)\b/i,
  /\b(ticket|tickets|price|cost|salary|net worth|age|birthday|wife|married|height|weight|contract|auction)\b/i,
  /\b(attendance|crowd size|spectator|capacity|stadium capacity)\b/i,
  /\b(speed|kmph|mph|radar|pace speed|spin rpm|ball speed|delivery speed|release speed|swing degree)\b/i,
  /\b(drs|ultra\s*edge|snicko|hawk[\s-]*eye|ball tracking|pitch report|dew factor|wagon wheel|pitch map)\b/i,
  /\b(toss|who won the toss|elected to bat|chose to field)\b/i,
  /\b(icc ranking|world cup history|career stats|career runs|career average|previous match|next match|schedule|head to head)\b/i,
  /\b(president|prime minister|election|stock|bitcoin|crypto|movie|recipe|coding|javascript|python|capital of)\b/i,
  /\b(injury|injured|fitness|medical|surgery)\b/i,
  /\b(guarantee|definitely win|for sure win|who will win)\b/i,
  /\b(umpire|referee|third umpire|commentator name)\b/i,
];

function findPlayerMatch(question, list) {
  const q = question.toLowerCase();
  // Exact full name first
  for (const p of list) {
    if (q.includes(p.name.toLowerCase())) return p;
  }
  // Last name or distinctive token match
  for (const p of list) {
    const parts = p.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
    if (parts.some((part) => new RegExp(`\\b${part}\\b`, 'i').test(q))) {
      return p;
    }
  }
  return null;
}

export function answerQuestionGrounded(question, facts) {
  const q = String(question || '').trim();
  const ql = q.toLowerCase();

  if (!q) {
    return {
      answer: 'Please ask a question about the match, such as "Who is the top scorer?" or "What is the current score?"',
      grounded: true,
      refused: false,
      sources: [],
    };
  }

  // Out-of-scope refusal
  if (OUT_OF_SCOPE_PATTERNS.some((rx) => rx.test(q))) {
    return {
      answer:
        `I can only answer questions from the stored match data for ${facts.title}. ` +
        `I don't have data on that (such as ball speeds, weather, toss, attendance, DRS/UltraEdge, salaries, career history, or future predictions). ` +
        `Try asking about the score, run rate, top scorer, leading wicket-taker, over summaries, boundaries, extras, or a player's match stats.`,
      grounded: true,
      refused: true,
      sources: ['scope-guardrail'],
    };
  }

  if (facts.totalBallsRecorded === 0) {
    return {
      answer: `No deliveries have been bowled yet in ${facts.title}, so there are no match stats recorded yet.`,
      grounded: true,
      refused: false,
      sources: ['match-state'],
    };
  }

  const activeInn = facts.activeInnings === 2 ? facts.innings2 : facts.innings1;
  const allBatters = [
    ...facts.innings1.batting.map((b) => ({ ...b, innings: 1, team: facts.innings1.shortName })),
    ...facts.innings2.batting.map((b) => ({ ...b, innings: 2, team: facts.innings2.shortName })),
  ];
  const allBowlers = [
    // Bowlers in an innings belong to the opposing (fielding) team.
    ...facts.innings1.bowling.map((b) => ({ ...b, innings: 1, team: facts.innings2.shortName })),
    ...facts.innings2.bowling.map((b) => ({ ...b, innings: 2, team: facts.innings1.shortName })),
  ];

  // Specific over question (e.g., "over 2", "2nd over", "what happened in over 1")
  const overMatch = ql.match(/\bover\s+(\d+)\b/) || ql.match(/\b(\d+)(?:st|nd|rd|th)\s+over\b/);
  if (overMatch) {
    const overNum = Number(overMatch[1]);
    const innNum = ql.includes('innings 1') || ql.includes('first innings')
      ? 1
      : ql.includes('innings 2') || ql.includes('second innings')
        ? 2
        : facts.activeInnings;
    const targetInn = innNum === 2 ? facts.innings2 : facts.innings1;
    const ov = targetInn.oversSummary.find((o) => o.over === overNum);
    if (!ov) {
      return {
        answer: `Over ${overNum} of innings ${innNum} (${targetInn.shortName}) has not been bowled yet in the stored data.`,
        grounded: true,
        refused: true,
        sources: ['oversSummary'],
      };
    }
    return {
      answer: `In innings ${innNum} (${targetInn.shortName}), Over ${overNum} bowled by ${ov.bowler} went for ${ov.runs} run${ov.runs === 1 ? '' : 's'} and ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'} (${ov.extras} extra${ov.extras === 1 ? '' : 's'}). Ball-by-ball: ${ov.balls.join(' ')}.`,
      grounded: true,
      refused: false,
      sources: [`innings${innNum}.over${overNum}`],
    };
  }

  // Top scorer / most runs / highest score
  if (/\b(top\s*scorer|most\s*runs|highest\s*scorer|leading\s*run|best\s*batter|who\s*scored\s*most)\b/i.test(ql)) {
    const top = facts.topScorer;
    if (!top) {
      return { answer: 'No batter has recorded any stats yet.', grounded: true, refused: false, sources: ['batting'] };
    }
    const status = top.out ? top.dismissal : 'not out';
    return {
      answer: `${top.name} (${top.team}) is the top scorer with ${top.runs} run${top.runs === 1 ? '' : 's'} off ${top.balls} ball${top.balls === 1 ? '' : 's'} (${top.fours} four${top.fours === 1 ? '' : 's'}, ${top.sixes} six${top.sixes === 1 ? '' : 'es'}, SR ${top.strikeRate}, ${status}).`,
      grounded: true,
      refused: false,
      sources: ['batting', 'topScorer'],
    };
  }

  // Top wicket-taker / most wickets / best bowler
  if (/\b(top\s*bowler|most\s*wickets|leading\s*wicket|wicket[\s-]*taker|best\s*bowler|who\s*took\s*most)\b/i.test(ql)) {
    const top = facts.topWicketTaker;
    if (!top || top.wickets === 0) {
      return {
        answer: top
          ? `No bowler has taken a wicket yet. Best economy so far belongs to ${[...allBowlers].sort((a, b) => a.economy - b.economy)[0]?.name || top.name}.`
          : 'No bowling stats have been recorded yet.',
        grounded: true,
        refused: false,
        sources: ['bowling'],
      };
    }
    return {
      answer: `${top.name} (${top.team}) is the leading wicket-taker with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runs} run${top.runs === 1 ? '' : 's'} in ${top.overs} overs (economy ${top.economy}).`,
      grounded: true,
      refused: false,
      sources: ['bowling', 'topWicketTaker'],
    };
  }

  // Last wicket
  if (/\b(last\s*wicket|recent\s*wicket|who\s*got\s*out\s*last|who\s*is\s*out)\b/i.test(ql)) {
    if (!facts.lastWicket) {
      return {
        answer: 'No wickets have fallen yet in the current match cycle.',
        grounded: true,
        refused: false,
        sources: ['fallOfWickets'],
      };
    }
    const lw = facts.lastWicket;
    return {
      answer: `The last wicket was ${lw.dismissedBatter} (${lw.dismissal}) at over ${lw.over - 1}.${lw.ballInOver} in innings ${lw.innings}.`,
      grounded: true,
      refused: false,
      sources: ['lastWicket'],
    };
  }

  // Current batters and bowler at the crease
  if (/\b(current\s*batters?|batters?\s*at\s*the\s*crease|who(?:'s|\s+is)\s*batting|who(?:'s|\s+is)\s*at\s*the\s*crease|current\s*bowler|who(?:'s|\s+is)\s*bowling|bowling\s*now)\b/i.test(ql)) {
    const atCrease = activeInn.batting.filter((b) => !b.out);
    const currentBowler = facts.lastBall?.bowler || null;
    const batterText = atCrease.length
      ? atCrease.map((b) => `${b.name}: ${b.runs} (${b.balls})`).join('; ')
      : 'No active batter figures are recorded';
    const bowlerText = currentBowler || 'No current bowler is recorded';
    return {
      answer: `${activeInn.shortName} at the crease: ${batterText}. Current bowler: ${bowlerText}.`,
      grounded: true,
      refused: false,
      sources: ['active-innings.batting', 'lastBall.bowler'],
    };
  }

  // Last ball / latest delivery
  if (/\b(last\s*ball|latest\s*ball|previous\s*ball|what\s*just\s*happened|most\s*recent\s*delivery|most\s*recent\s*ball|latest\s*delivery|last\s*delivery|recent\s*delivery)\b/i.test(ql)) {
    const lb = facts.lastBall;
    return {
      answer: `Latest delivery (#${lb.seq}): ${lb.commentary}`,
      grounded: true,
      refused: false,
      sources: [`ball.seq.${lb.seq}`],
    };
  }

  // Fall of wickets
  if (/\b(fall\s*of\s*wickets|fow|wickets\s*fallen)\b/i.test(ql)) {
    const fow = activeInn.fallOfWickets;
    if (fow.length === 0) {
      return {
        answer: `No wickets have fallen yet in ${activeInn.team}'s innings (${activeInn.runs}/${activeInn.wickets}).`,
        grounded: true,
        refused: false,
        sources: ['fallOfWickets'],
      };
    }
    const summary = fow.map((f) => `${f.wicketNumber}-${f.runs} (${f.batter}, ${f.over})`).join(', ');
    return {
      answer: `Fall of wickets for ${activeInn.shortName}: ${summary}.`,
      grounded: true,
      refused: false,
      sources: ['fallOfWickets'],
    };
  }

  // Boundaries: sixes / fours
  if (/\b(sixes|6s|how\s*many\s*six)\b/i.test(ql)) {
    return {
      answer: `There have been ${facts.totalSixes} six${facts.totalSixes === 1 ? '' : 'es'} in the match (${facts.innings1.shortName}: ${facts.innings1.sixes}, ${facts.innings2.shortName}: ${facts.innings2.sixes}).`,
      grounded: true,
      refused: false,
      sources: ['innings1.sixes', 'innings2.sixes'],
    };
  }
  if (/\b(fours|4s|boundaries|how\s*many\s*four)\b/i.test(ql)) {
    const totalBoundaries = facts.totalFours + facts.totalSixes;
    return {
      answer: `Total fours: ${facts.totalFours} (${facts.innings1.shortName}: ${facts.innings1.fours}, ${facts.innings2.shortName}: ${facts.innings2.fours}). Total sixes: ${facts.totalSixes}. Combined boundaries: ${totalBoundaries}.`,
      grounded: true,
      refused: false,
      sources: ['innings1.fours', 'innings2.fours'],
    };
  }

  // Extras
  if (/\b(extras|wides?|no[\s-]*balls?|byes?)\b/i.test(ql)) {
    const e = activeInn.extras;
    return {
      answer: `${activeInn.shortName} extras total ${e.total} (wides: ${e.wides}, no-balls: ${e.noballs}, byes: ${e.byes}, leg-byes: ${e.legbyes}). Match total extras: ${facts.totalExtras}.`,
      grounded: true,
      refused: false,
      sources: ['extras'],
    };
  }

  // Dot balls
  if (/\b(dot\s*balls?|dots)\b/i.test(ql)) {
    return {
      answer: `Dot balls in ${activeInn.shortName}'s innings: ${activeInn.dotBalls}. Match total dot balls: ${facts.totalDotBalls}.`,
      grounded: true,
      refused: false,
      sources: ['dotBalls'],
    };
  }

  // Required run rate / target / chase equation
  if (/\b(target|need|required|rrr|chase|equation|to\s*win)\b/i.test(ql)) {
    if (facts.resultText) {
      return {
        answer: `Match result: ${facts.resultText}. ${facts.innings1.shortName} ${facts.innings1.runs}/${facts.innings1.wickets} (${facts.innings1.overs}) vs ${facts.innings2.shortName} ${facts.innings2.runs}/${facts.innings2.wickets} (${facts.innings2.overs}).`,
        grounded: true,
        refused: false,
        sources: ['resultText'],
      };
    }
    if (facts.target === null) {
      return {
        answer: `We are still in innings 1 (${facts.innings1.shortName} ${facts.innings1.runs}/${facts.innings1.wickets} in ${facts.innings1.overs} overs), so no target has been set yet.`,
        grounded: true,
        refused: false,
        sources: ['innings1'],
      };
    }
    return {
      answer: `${facts.innings2.shortName} need ${facts.innings2.runsNeeded} run${facts.innings2.runsNeeded === 1 ? '' : 's'} from ${facts.innings2.ballsRemaining} ball${facts.innings2.ballsRemaining === 1 ? '' : 's'} to chase ${facts.target}. Required run rate: ${facts.innings2.requiredRunRate}. Current run rate: ${facts.innings2.runRate}.`,
      grounded: true,
      refused: false,
      sources: ['target', 'innings2'],
    };
  }

  // Result / who won
  if (/\b(who\s*won|result|winner)\b/i.test(ql)) {
    if (facts.resultText) {
      return {
        answer: `${facts.resultText} (${facts.innings1.shortName} ${facts.innings1.runs}/${facts.innings1.wickets} in ${facts.innings1.overs} vs ${facts.innings2.shortName} ${facts.innings2.runs}/${facts.innings2.wickets} in ${facts.innings2.overs}).`,
        grounded: true,
        refused: false,
        sources: ['resultText'],
      };
    }
    return {
      answer: `The match is still in progress — no winner yet. Current score: ${activeInn.shortName} ${activeInn.runs}/${activeInn.wickets} (${activeInn.overs} overs, RR ${activeInn.runRate}).`,
      grounded: true,
      refused: false,
      sources: ['match-state'],
    };
  }

  // Specific player stats
  const matchedBat = findPlayerMatch(ql, allBatters);
  const matchedBowl = findPlayerMatch(ql, allBowlers);
  if (matchedBat || matchedBowl) {
    const parts = [];
    if (matchedBat) {
      parts.push(
        `${matchedBat.name} batting (${matchedBat.team}): ${matchedBat.runs} run${matchedBat.runs === 1 ? '' : 's'} off ${matchedBat.balls} ball${matchedBat.balls === 1 ? '' : 's'} (${matchedBat.fours} fours, ${matchedBat.sixes} sixes, SR ${matchedBat.strikeRate}, ${matchedBat.out ? matchedBat.dismissal : 'not out'})`
      );
    }
    if (matchedBowl) {
      parts.push(
        `${matchedBowl.name} bowling (${matchedBowl.team}): ${matchedBowl.wickets}/${matchedBowl.runs} in ${matchedBowl.overs} overs (economy ${matchedBowl.economy}, ${matchedBowl.dots} dots)`
      );
    }
    return {
      answer: `${parts.join('. ')}.`,
      grounded: true,
      refused: false,
      sources: ['player-stats'],
    };
  }

  // General score / run rate / summary
  if (/\b(score|run\s*rate|crr|overs?|status|summary|how\s*is\s*the\s*match|batting)\b/i.test(ql)) {
    const line1 = `${facts.innings1.shortName}: ${facts.innings1.runs}/${facts.innings1.wickets} (${facts.innings1.overs} ov, RR ${facts.innings1.runRate})`;
    const line2 =
      facts.activeInnings === 2
        ? ` | ${facts.innings2.shortName}: ${facts.innings2.runs}/${facts.innings2.wickets} (${facts.innings2.overs} ov, RR ${facts.innings2.runRate}, Target ${facts.target})`
        : '';
    return {
      answer: `${facts.title} — ${line1}${line2}.${facts.resultText ? ` Result: ${facts.resultText}.` : ''}`,
      grounded: true,
      refused: false,
      sources: ['scorecard'],
    };
  }

  // Default honest refusal when question cannot be grounded in stored data
  return {
    answer:
      `I couldn't find an answer to that in the stored match data for ${facts.title}. ` +
      `Current live score: ${activeInn.shortName} ${activeInn.runs}/${activeInn.wickets} in ${activeInn.overs} overs (RR ${activeInn.runRate}). ` +
      `Try asking about the top scorer, leading wicket-taker, a specific player, an over summary, fours/sixes, extras, or the chase equation.`,
    grounded: true,
    refused: true,
    sources: ['fallback-refusal'],
  };
}

export function buildInningsSummaryLocal(teamName, scorecard, maxOvers) {
  const scoreLine = `${scorecard.runs}/${scorecard.wickets} (${scorecard.overs}/${maxOvers} ov, RR ${scorecard.runRate})`;
  const topBat = [...scorecard.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowl = [...scorecard.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bigOver = [...scorecard.oversSummary].sort((a, b) => b.runs - a.runs)[0];

  const highlights = [
    topBat
      ? `Top knock: ${topBat.name} scored ${topBat.runs} off ${topBat.balls} balls (${topBat.fours} fours, ${topBat.sixes} sixes, SR ${topBat.strikeRate}).`
      : `Team posted ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs.`,
    topBowl
      ? `Key bowler: ${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (econ ${topBowl.economy}).`
      : `Bowlers conceded ${scorecard.extras.total} extras across the innings.`,
    bigOver
      ? `Momentum over: Over ${bigOver.over} (${bigOver.bowler}) yielded ${bigOver.runs} runs and ${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}.`
      : `Boundary count: ${scorecard.fours} fours and ${scorecard.sixes} sixes.`,
  ];

  const summary = `${teamName} finished on ${scoreLine}, striking ${scorecard.fours} fours and ${scorecard.sixes} sixes.`;

  return { scoreLine, summary, highlights };
}


export function validateCommentaryCandidate(candidate, ball, scorecard) {
  const text = String(candidate || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 240 || text.split(/\s+/).length > 24) return { valid: false, reason: 'length' };
  const allowed = new Set(extractNumbers(JSON.stringify({ over: ball.over, ballInOver: ball.ballInOver, batterRuns: ball.batterRuns, extras: ball.extras, totalRuns: ball.totalRuns })));
  const unsupported = extractNumbers(text).filter((n) => !allowed.has(n));
  if (unsupported.length) return { valid: false, reason: 'unsupported-number', unsupported };
  const involved = [ball.batter, ball.bowler, ball.dismissedBatter].filter(Boolean).map((v) => v.toLowerCase());
  const roster = [...(scorecard.batting || []), ...(scorecard.bowling || [])].map((p) => p.name).filter(Boolean);
  const unrelated = roster.filter((name) => !involved.includes(name.toLowerCase()) && text.toLowerCase().includes(name.toLowerCase()));
  if (unrelated.length) return { valid: false, reason: 'unrelated-player', unrelated };
  const lower = text.toLowerCase();
  const wicketClaim = /\b(wicket|out|dismissed|caught|bowled|lbw|run[- ]out|stumped)\b/.test(lower);
  if (Boolean(ball.isWicket) !== wicketClaim) return { valid: false, reason: 'wicket-claim-mismatch' };
  if (/\b(six|sixer)\b/.test(lower) && Number(ball.batterRuns) !== 6) return { valid: false, reason: 'false-six-claim' };
  if (/\b(four|boundary)\b/.test(lower) && ![4,6].includes(Number(ball.batterRuns))) return { valid: false, reason: 'false-boundary-claim' };

  // Numeric grounding alone misses number words ("a single", "two runs").
  // Validate common run-outcome language against this delivery as well.
  const expectedRuns = ['bye', 'legbye'].includes(ball.extraType)
    ? Number(ball.totalRuns)
    : Number(ball.batterRuns);
  const wordRunClaims = [
    { pattern: /\b(single|one run)\b/, values: [1], reason: 'false-single-claim' },
    { pattern: /\b(two runs?|double)\b/, values: [2], reason: 'false-two-run-claim' },
    { pattern: /\b(three runs?|triple)\b/, values: [3], reason: 'false-three-run-claim' },
    { pattern: /\b(four|boundary)\b/, values: [4, 6], reason: 'false-boundary-claim' },
    { pattern: /\b(six|sixer)\b/, values: [6], reason: 'false-six-claim' },
    { pattern: /\b(dot ball|dot delivery|no run|scoreless)\b/, values: [0], reason: 'false-dot-claim' },
  ];
  for (const claim of wordRunClaims) {
    if (claim.pattern.test(lower) && !claim.values.includes(expectedRuns)) {
      return { valid: false, reason: claim.reason };
    }
  }
  return { valid: true };
}
function sameNumericReferences(a, b) {
  return JSON.stringify(extractNumbers(a).sort((x,y)=>x-y)) === JSON.stringify(extractNumbers(b).sort((x,y)=>x-y));
}


export function validateInningsSummary(summary, highlights, teamName, scorecard) {
  const text = [summary, ...(highlights || [])].join(' ');
  if (typeof summary !== 'string' || !Array.isArray(highlights) || highlights.length !== 3) return { valid: false, reason: 'shape' };
  if (!text.toLowerCase().includes(String(teamName).toLowerCase())) return { valid: false, reason: 'team-missing' };
  const allowed = new Set(extractNumbers(JSON.stringify({ teamName, scorecard })));
  const unsupported = extractNumbers(text).filter((n) => !allowed.has(n));
  if (unsupported.length) return { valid: false, reason: 'unsupported-number', unsupported };
  if (/\b(won by|beat|defeated|victory|lost by|chased successfully)\b/i.test(text)) return { valid: false, reason: 'unsupported-result-claim' };
  return { valid: true };
}

export function createAIService(config) {
  const hasRemoteLLM = config.aiProvider !== 'grounded-local';
  const metrics = {
    remoteRequests: 0,
    remoteFailures: 0,
    commentaryRequests: 0,
    commentaryValidated: 0,
    commentaryFallbacks: 0,
    askRequests: 0,
    askRefusals: 0,
    askNormalized: 0,
    askLocalFallbacks: 0,
    totalRemoteLatencyMs: 0,
    lastRemoteLatencyMs: 0,
  };

  async function callLLM({ systemPrompt, userPrompt, temperature = 0.2, maxTokens = 220 }) {
    if (!hasRemoteLLM) return null;

    const { signal, clear } = createTimeoutSignal(config.llmTimeoutMs);
    const startedAt = Date.now();
    metrics.remoteRequests += 1;
    try {
      if (config.aiProvider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Keep credentials out of URLs, proxy logs, and request traces.
            'x-goog-api-key': config.geminiApiKey,
          },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature, maxOutputTokens: maxTokens },
          }),
        });
        if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts
          ?.map((part) => typeof part.text === 'string' ? part.text : '')
          .filter(Boolean)
          .join('\n')
          .trim();
        return text || null;
      }

      // OpenAI-compatible path (Groq, OpenRouter, OpenAI)
      const endpoint =
        config.aiProvider === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : config.aiProvider === 'openrouter'
            ? 'https://openrouter.ai/api/v1/chat/completions'
            : `${config.openaiBaseUrl}/chat/completions`;

      const apiKey =
        config.aiProvider === 'groq'
          ? config.groqApiKey
          : config.aiProvider === 'openrouter'
            ? config.openrouterApiKey
            : config.openaiApiKey;

      const model =
        config.aiProvider === 'groq'
          ? config.groqModel
          : config.aiProvider === 'openrouter'
            ? config.openrouterModel
            : config.openaiModel;

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal,
        body: JSON.stringify({
          model,
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!resp.ok) throw new Error(`${config.aiProvider} HTTP ${resp.status}`);
      const data = await resp.json();
      return data?.choices?.[0]?.message?.content?.trim() || null;
    } catch (error) {
      metrics.remoteFailures += 1;
      throw error;
    } finally {
      const elapsed = Date.now() - startedAt;
      metrics.totalRemoteLatencyMs += elapsed;
      metrics.lastRemoteLatencyMs = elapsed;
      clear();
    }
  }

  async function generateCommentary(ball, scorecard) {
    metrics.commentaryRequests += 1;
    const fallback = generateRuleCommentary(ball, scorecard);
    if (!hasRemoteLLM) {
      metrics.commentaryFallbacks += 1;
      return { commentary: fallback, aiGenerated: false };
    }

    const ballData = {
      over: `${ball.over - 1}.${Math.min(6, ball.ballInOver)}`,
      batter: ball.batter,
      bowler: ball.bowler,
      batterRuns: ball.batterRuns,
      extras: ball.extras,
      extraType: ball.extraType,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      dismissedBatter: ball.dismissedBatter,
    };

    try {
      const text = await callLLM({
        systemPrompt:
          'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence (max 20 words) describing ONLY the given ball JSON. Do NOT invent shots, speeds, distances, crowd details, or any stat not in the JSON.',
        userPrompt: JSON.stringify(ballData),
        temperature: 0.4,
        maxTokens: 60,
      });
      if (text) {
        const clean = text.replace(/\s+/g, ' ').replace(/^"|"$/g, '').trim();
        const words = clean.split(/\s+/).filter(Boolean);
        const sentenceCount = (clean.match(/[.!?](?:\s|$)/g) || []).length;
        const supportedNumbers = new Set(extractNumbers(JSON.stringify(ballData)));
        const unsupportedNumbers = extractNumbers(clean).filter((number) => !supportedNumbers.has(number));
        const validation = validateCommentaryCandidate(clean, ball, scorecard);
        if (clean.length > 0 && clean.length <= 240 && words.length <= 24 &&
            sentenceCount <= 1 && !/[{}\[\]\n]/.test(clean) &&
            unsupportedNumbers.length === 0 && validation.valid) {
          metrics.commentaryValidated += 1;
          return { commentary: clean, aiGenerated: true, validation: 'grounded' };
        }
      }
    } catch {
      // Never block or break live feed on LLM errors
    }
    metrics.commentaryFallbacks += 1;
    return { commentary: fallback, aiGenerated: false };
  }

  async function askMatchInternal(question, facts) {
    const local = answerQuestionGrounded(question, facts);
    // Never send explicitly out-of-scope requests to a model, even for normalization.
    if (!local.refused || !hasRemoteLLM || OUT_OF_SCOPE_PATTERNS.some((rx) => rx.test(question))) {
      return { ...local, provider: 'grounded-local' };
    }
    try {
      const players = [...facts.innings1.batting, ...facts.innings1.bowling, ...facts.innings2.batting, ...facts.innings2.bowling].map((p)=>p.name).filter(Boolean);
      const raw = await callLLM({
        systemPrompt: 'Normalize this cricket question into plain English for a strict statistics parser. Return JSON only: {"normalizedQuestion":"..."}. Preserve intent, player/team names, innings, over and every number exactly. Never answer. If ambiguous return an empty string.',
        userPrompt: JSON.stringify({ question, knownPlayers: players, teams: [facts.innings1.shortName, facts.innings2.shortName] }),
        temperature: 0, maxTokens: 100,
      });
      const cleaned = raw ? raw.replace(/^\`\`\`json\s*/i, '').replace(/\`\`\`$/i, '').trim() : '';
      const normalized = JSON.parse(cleaned || '{}').normalizedQuestion;
      if (typeof normalized !== 'string' || !normalized.trim() || normalized.length > 300 ||
          !sameNumericReferences(question, normalized) || OUT_OF_SCOPE_PATTERNS.some((rx)=>rx.test(question))) return { ...local, provider: 'grounded-local' };
      const originalLower = question.toLowerCase(), normalizedLower = normalized.toLowerCase();
      if (players.some((name)=>normalizedLower.includes(name.toLowerCase()) && !originalLower.includes(name.toLowerCase()))) return { ...local, provider: 'grounded-local' };
      const resolved = answerQuestionGrounded(normalized, facts);
      if (resolved.refused) return { ...local, provider: 'grounded-local' };
      return { ...resolved, provider: 'llm-normalized-grounded', normalizedQuestion: normalized,
        grounding: 'The model normalized wording only; the answer was calculated from stored match facts.' };
    } catch { return { ...local, provider: 'grounded-local' }; }
  }

  async function askMatch(question, facts) {
    metrics.askRequests += 1;
    const result = await askMatchInternal(question, facts);
    if (result.refused) metrics.askRefusals += 1;
    if (result.provider === 'llm-normalized-grounded') metrics.askNormalized += 1;
    if (result.provider === 'grounded-local' && hasRemoteLLM) metrics.askLocalFallbacks += 1;
    return result;
  }

  function getMetrics() {
    return {
      ...metrics,
      averageRemoteLatencyMs: metrics.remoteRequests
        ? Math.round(metrics.totalRemoteLatencyMs / metrics.remoteRequests)
        : 0,
      commentaryFallbackRate: metrics.commentaryRequests
        ? Number((metrics.commentaryFallbacks / metrics.commentaryRequests).toFixed(3))
        : 0,
    };
  }

  async function generateInningsSummary(teamName, scorecard, maxOvers) {
    const local = buildInningsSummaryLocal(teamName, scorecard, maxOvers);
    if (!hasRemoteLLM) return local;

    try {
      const raw = await callLLM({
        systemPrompt:
          'Return valid JSON ONLY with keys "summary" (1 sentence) and "highlights" (array of EXACTLY 3 concise strings). Use ONLY numbers from the provided innings JSON.',
        userPrompt: JSON.stringify({
          teamName,
          scoreLine: local.scoreLine,
          batting: scorecard.batting,
          bowling: scorecard.bowling,
          oversSummary: scorecard.oversSummary,
          fours: scorecard.fours,
          sixes: scorecard.sixes,
          extras: scorecard.extras,
        }),
        temperature: 0.25,
        maxTokens: 220,
      });
      if (raw) {
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        if (
          typeof parsed.summary === 'string' &&
          parsed.summary.trim().length > 0 &&
          parsed.summary.length <= 500 &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((highlight) =>
            typeof highlight === 'string' &&
            highlight.trim().length > 0 &&
            highlight.length <= 240
          )
        ) {
          const check = validateInningsSummary(parsed.summary, parsed.highlights, teamName, scorecard);
          if (check.valid) {
            return {
              scoreLine: local.scoreLine,
              summary: parsed.summary,
              highlights: parsed.highlights,
            };
          }
        }
      }
    } catch {
      // Fallback to verified local summary
    }
    return local;
  }

  async function checkModeration(text) {
    if (!hasRemoteLLM) return null;
    const raw = await callLLM({
      systemPrompt:
        'You are a strict live sports chat moderator. Classify whether the message contains abuse, hate speech, harassment, slurs, threats, or explicit spam. Return JSON ONLY: {"allowed": true|false, "reason": "short reason"}. Friendly cricket banter ("RCB choked", "what a shot", "boo") is ALLOWED.',
      userPrompt: JSON.stringify({ message: text }),
      temperature: 0,
      maxTokens: 60,
    });
    if (!raw) return null;
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  }

  return {
    provider: config.aiProvider,
    model: config.aiProvider === 'gemini' ? config.geminiModel
      : config.aiProvider === 'groq' ? config.groqModel
        : config.aiProvider === 'openrouter' ? config.openrouterModel
          : config.aiProvider === 'openai' ? config.openaiModel : null,
    hasRemoteLLM,
    generateCommentary,
    askMatch,
    generateInningsSummary,
    checkModeration,
    getMetrics,
  };
}
