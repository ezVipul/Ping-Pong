import { describe, it, expect } from 'vitest';
import { MatchRules, RALLY_PHASE } from '../src/physics/MatchRules.js';
import { BallPhysics } from '../src/physics/BallPhysics.js';
import { TABLE } from '../src/constants.js';

describe('MatchRules', () => {
  it('rotates serve every 2 points and every 1 point at 10-10 deuce', () => {
    const rules = new MatchRules('bo3');
    expect(rules.server).toBe(1);

    rules.awardPoint(1, 'Winner');
    expect(rules.server).toBe(1);

    rules.awardPoint(2, 'Winner');
    expect(rules.server).toBe(2);

    rules.awardPoint(1, 'Winner');
    expect(rules.server).toBe(2);

    // Jump to 10-10 deuce
    rules.scores[1] = 10;
    rules.scores[2] = 10;
    rules.server = rules.computeCurrentServer();
    const sAt10_10 = rules.server;
    rules.awardPoint(1, 'Winner'); // 11-10
    expect(rules.server).not.toBe(sAt10_10);
    expect(rules.phase).not.toBe(RALLY_PHASE.MATCH_OVER);
  });

  it('requires winning by 2 points to clinch a set and Best of 3 match', () => {
    const rules = new MatchRules('bo3');
    rules.scores[1] = 10;
    rules.scores[2] = 10;

    let res = rules.awardPoint(1, 'Winner');
    expect(res.setWon).toBe(false);

    res = rules.awardPoint(1, 'Winner');
    expect(res.setWon).toBe(true);
    expect(rules.sets[1]).toBe(1);
    expect(rules.scores[1]).toBe(0);
    expect(rules.scores[2]).toBe(0);

    // Second set victory wins Best of 3 match
    rules.scores[1] = 10;
    rules.scores[2] = 4;
    res = rules.awardPoint(1, 'Smash');
    expect(res.setWon).toBe(true);
    expect(res.matchWon).toBe(true);
    expect(rules.matchWinner).toBe(1);
    expect(rules.phase).toBe(RALLY_PHASE.MATCH_OVER);
  });

  it('detects valid serve, net LET, and direct serve fault', () => {
    const rules = new MatchRules('bo3');
    const ball = new BallPhysics();

    // Case 1: Valid serve hits net tape then lands on receiver side -> LET
    rules.beginServeToss();
    ball.lastHitBy = 1;
    rules.onServeHit(1, 10);
    let outcome = rules.evaluatePhysicsEvents(ball, [
      { type: 'table_bounce', side: 1, x: 0, y: TABLE.HEIGHT, z: 0.7 },
      { type: 'net_clip', x: 0, y: TABLE.HEIGHT + 0.15, z: 0, intensity: 0.5 },
      { type: 'table_bounce', side: 2, x: 0, y: TABLE.HEIGHT, z: -0.7 },
    ]);
    expect(outcome.action).toBe('let');

    // Case 2: Serve skips server side and bounces directly on receiver side -> Fault
    rules.prepareNextPoint();
    rules.beginServeToss();
    ball.lastHitBy = 1;
    rules.onServeHit(1, 10);
    outcome = rules.evaluatePhysicsEvents(ball, [
      { type: 'table_bounce', side: 2, x: 0, y: TABLE.HEIGHT, z: -0.8 },
    ]);
    expect(outcome.action).toBe('point');
    expect(outcome.winner).toBe(2);
  });
});
