import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/db.js';

function makeDb() {
  return createDatabase({
    dbPath: ':memory:',
    adminEmail: 'admin@example.test',
    adminPassword: 'test-admin-password',
    adminName: 'Test Admin',
    fanEmail: 'fan@example.test',
    fanPassword: 'test-fan-password',
    fanName: 'Test Fan',
    demoOvers: 5,
  });
}

test('fantasy XI persists per account and match cycle and can be updated or deleted', () => {
  const db = makeDb();
  try {
    const match = db.getMatch('demo-match');
    assert.ok(match, 'seeded demo match exists');
    const players = [...match.teamA.players, ...match.teamB.players].slice(0, 11);
    const team = db.saveFantasyTeam({
      matchId: match.id, cycle: match.cycle, userId: 'user-fan-demo',
      teamName: 'My XI', players, captain: players[0], viceCaptain: players[1],
    });
    assert.equal(team.teamName, 'My XI');
    assert.deepEqual(team.players, players);
    assert.equal(db.getFantasyTeam(match.id, match.cycle, 'user-fan-demo').id, team.id);

    const updated = db.saveFantasyTeam({
      matchId: match.id, cycle: match.cycle, userId: 'user-fan-demo',
      teamName: 'Updated XI', players, captain: players[1], viceCaptain: players[0],
    });
    assert.equal(updated.teamName, 'Updated XI');
    assert.equal(updated.captain, players[1]);
    assert.equal(db.getFantasyTeam(match.id, match.cycle, 'user-fan-demo').teamName, 'Updated XI');
    assert.equal(db.getFantasyTeam(match.id, match.cycle + 1, 'user-fan-demo'), null);
    assert.equal(db.getFantasyTeam(match.id, match.cycle, 'another-user'), null);
    assert.equal(db.deleteFantasyTeam(match.id, match.cycle, 'user-fan-demo'), true);
    assert.equal(db.getFantasyTeam(match.id, match.cycle, 'user-fan-demo'), null);
    assert.equal(db.deleteFantasyTeam(match.id, match.cycle, 'user-fan-demo'), false);
  } finally {
    db.close();
  }
});

test('fantasy XI rows are isolated between different users', () => {
  const db = makeDb();
  try {
    const match = db.getMatch('demo-match');
    const players = [...match.teamA.players, ...match.teamB.players].slice(0, 11);
    db.saveFantasyTeam({
      matchId: match.id, cycle: match.cycle, userId: 'user-fan-demo',
      teamName: 'Fan XI', players, captain: players[0], viceCaptain: players[1],
    });
    assert.equal(db.getFantasyTeam(match.id, match.cycle, 'other-user'), null);
  } finally {
    db.close();
  }
});
