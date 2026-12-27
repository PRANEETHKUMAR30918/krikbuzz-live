// CSV reporting helpers. Values are escaped and spreadsheet formula injection is neutralized.
function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function buildMatchReportCsv(match, deliveries, state) {
  const rows = [
    ['Krikbuzz Live match report'],
    ['Match', match.title],
    ['Format', match.format],
    ['Venue', match.venue],
    ['Status', match.status],
    ['Team A', match.teamA?.name || ''],
    ['Team B', match.teamB?.name || ''],
    ['Innings 1', `${state.innings1.runs}/${state.innings1.wickets} (${state.innings1.overs})`],
    ['Innings 2', `${state.innings2.runs}/${state.innings2.wickets} (${state.innings2.overs})`],
    ['Result', state.resultText || 'In progress'],
    [],
    ['Seq', 'Innings', 'Over', 'Ball', 'Batter', 'Non-striker', 'Bowler', 'Batter runs', 'Extras', 'Total', 'Extra type', 'Wicket', 'Wicket type', 'Commentary'],
    ...[...deliveries].sort((a, b) => a.seq - b.seq).map((ball) => [
      ball.seq, ball.innings, ball.over, ball.ballInOver, ball.batter,
      ball.nonStriker, ball.bowler, ball.batterRuns, ball.extras,
      ball.totalRuns, ball.extraType || '', ball.isWicket ? 'Yes' : 'No',
      ball.wicketType || '', ball.commentary || '',
    ]),
  ];
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
