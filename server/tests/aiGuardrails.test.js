import test from 'node:test';import assert from 'node:assert/strict';import {validateCommentaryCandidate, validateInningsSummary} from '../src/ai.js';
const sc={runs:54,wickets:2,legalBalls:24,batting:[{name:'A Batter'},{name:'B Batter'}],bowling:[{name:'C Bowler'},{name:'D Bowler'}]};
const b={over:5,ballInOver:1,batter:'A Batter',bowler:'C Bowler',batterRuns:1,extras:0,totalRuns:1,isWicket:false};
test('commentary guard accepts grounded delivery line',()=>assert.equal(validateCommentaryCandidate('A Batter rotates strike against C Bowler for one.',b,sc).valid,true));
test('commentary guard rejects unrelated player and false claims',()=>{assert.equal(validateCommentaryCandidate('B Batter hits one.',b,sc).reason,'unrelated-player');assert.equal(validateCommentaryCandidate('A Batter is dismissed!',b,sc).reason,'wicket-claim-mismatch');assert.equal(validateCommentaryCandidate('A Batter hits a six!',b,sc).reason,'false-six-claim');});
test('innings summary guard rejects invented numbers and match-result claims',()=>{
  const scorecard={runs:42,wickets:2,overs:'5.0',legalBalls:30,fours:4,sixes:2,batting:[{name:'A Batter',runs:20,balls:10}],bowling:[{name:'C Bowler',runs:12,wickets:1}]};
  assert.equal(validateInningsSummary('India finished on 42 for 2.', ['A Batter made 20.', 'C Bowler took 1 wicket.', 'The innings contained 4 fours and 2 sixes.'], 'India', scorecard).valid,true);
  assert.equal(validateInningsSummary('India finished on 142 for 2.', ['A Batter made 20.', 'C Bowler took 1 wicket.', 'The innings contained 4 fours and 2 sixes.'], 'India', scorecard).reason,'unsupported-number');
  assert.equal(validateInningsSummary('India won by 20 runs.', ['A Batter made 20.', 'C Bowler took 1 wicket.', 'The innings contained 4 fours and 2 sixes.'], 'India', scorecard).reason,'unsupported-result-claim');
});
