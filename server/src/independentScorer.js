export function independentlyScoreDeliveries(deliveries) {
  const out={runs:0,wickets:0,legalBalls:0,dotBalls:0,fours:0,sixes:0,extras:{total:0,wides:0,noballs:0,byes:0,legbyes:0},bowlerRuns:0,bowlerWickets:0};
  for(const d of deliveries){const runs=Number(d.totalRuns??d.runs??0),bat=Number(d.batterRuns??0),extra=Number(d.extras??Math.max(0,runs-bat)),type=d.extraType||null;
    out.runs+=runs;if(d.isLegal)out.legalBalls++;if(d.isLegal&&runs===0)out.dotBalls++;if(d.isWicket)out.wickets++;
    if(type==='wide'){out.extras.wides+=extra;out.extras.total+=extra;}else if(type==='noball'){out.extras.noballs+=extra;out.extras.total+=extra;}else if(type==='bye'){out.extras.byes+=extra;out.extras.total+=extra;}else if(type==='legbye'){out.extras.legbyes+=extra;out.extras.total+=extra;}else out.extras.total+=extra;
    if((type===null||type==='noball')&&bat===4)out.fours++;if((type===null||type==='noball')&&bat===6)out.sixes++;
    if(type!=='bye'&&type!=='legbye')out.bowlerRuns+=runs;if(d.isWicket&&d.wicketType!=='run out')out.bowlerWickets++;
  }return out;
}