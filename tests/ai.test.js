import { describe, it, expect } from 'vitest';
import { TableTennisAI } from '../src/ai/TableTennisAI.js';
import { BallPhysics, solveBallisticShot } from '../src/physics/BallPhysics.js';
import { SHOT_TYPES, TABLE } from '../src/constants.js';

describe('TableTennisAI', () => {
  it('differentiates reaction speed and movement speed across difficulties', () => {
    const beginner = new TableTennisAI('beginner').getActiveProfile();
    const legend = new TableTennisAI('legend').getActiveProfile();

    expect(legend.reactionDelay).toBeLessThan(beginner.reactionDelay);
    expect(legend.moveSpeed).toBeGreaterThan(beginner.moveSpeed);
    expect(legend.errorRate).toBeLessThan(beginner.errorRate);
  });

  it('adjusts adaptive rating upward when player wins points', () => {
    const ai = new TableTennisAI('adaptive');
    const initial = ai.adaptiveRating;
    ai.onPointFinished(1, 8, 5, 2);
    expect(ai.adaptiveRating).toBeGreaterThan(initial);
  });

  it('tracks and returns an incoming valid shot via 240Hz substep strike', () => {
    const ai = new TableTennisAI('pro');
    const origin = { x: 0.1, y: TABLE.HEIGHT + 0.18, z: 1.4 };
    const sol = solveBallisticShot({
      origin,
      targetX: 0.15,
      targetZ: -0.92,
      spinX: -45,
      flightTime: 0.36,
    });
    const ball = new BallPhysics();
    ball.reset(origin.x, origin.y, origin.z);
    ball.launch(sol.vx, sol.vy, sol.vz, -45, 0, 0, 1, SHOT_TYPES.TOPSPIN);

    const events = [];
    let strikeCmd = null;
    let sawPreSwing = false;

    for (let i = 0; i < 90; i++) {
      const cmd = ai.update({
        dt: 1 / 60,
        ball,
        rulesPhase: 'rally',
        server: 1,
        rallyHitCounter: 1,
        player1Pos: { x: 0, z: 1.88 },
      });
      if (cmd && cmd.action === 'pre_swing') sawPreSwing = true;

      ball.step(1 / 60, events, (b) => {
        if (!strikeCmd) {
          const hit = ai.checkSubstepStrike(b, { x: 0, z: 1.88 });
          if (hit && hit.action === 'strike') strikeCmd = hit;
        }
      });
      if (strikeCmd) break;
    }

    expect(sawPreSwing).toBe(true);
    expect(strikeCmd).not.toBeNull();
    expect(strikeCmd.vz).toBeGreaterThan(3);
  });

  it('returns fast smashes and short drop shots accurately on Legend difficulty', () => {
    for (const targetZ of [-1.15, -0.58]) {
      const ai = new TableTennisAI('legend');
      const origin = { x: 0.05, y: TABLE.HEIGHT + 0.28, z: 1.35 };
      const sol = solveBallisticShot({
        origin,
        targetX: 0.1,
        targetZ,
        spinX: -30,
        flightTime: targetZ < -0.9 ? 0.22 : 0.44,
      });
      const ball = new BallPhysics();
      ball.reset(origin.x, origin.y, origin.z);
      ball.launch(sol.vx, sol.vy, sol.vz, -30, 0, 0, 1, SHOT_TYPES.SMASH);

      const events = [];
      let strikeCmd = null;
      for (let i = 0; i < 100; i++) {
        ai.update({
          dt: 1 / 60,
          ball,
          rulesPhase: 'rally',
          server: 1,
          rallyHitCounter: 2,
          player1Pos: { x: 0, z: 1.88 },
        });
        ball.step(1 / 60, events, (b) => {
          if (!strikeCmd) {
            const hit = ai.checkSubstepStrike(b, { x: 0, z: 1.88 });
            if (hit && hit.action === 'strike') strikeCmd = hit;
          }
        });
        if (strikeCmd) break;
      }
      expect(strikeCmd).not.toBeNull();
      expect(strikeCmd.vz).toBeGreaterThan(2.5);
    }
  });

  it('leaves clearly out-of-bounds balls alone on Legend difficulty', () => {
    const ai = new TableTennisAI('legend');
    const ball = new BallPhysics();
    ball.reset(0, TABLE.HEIGHT + 0.25, 1.4);
    ball.launch(0, 3.8, -16, 0, 0, 0, 1, SHOT_TYPES.SMASH);

    const events = [];
    let strikeCmd = null;
    for (let i = 0; i < 60; i++) {
      ai.update({
        dt: 1 / 60,
        ball,
        rulesPhase: 'rally',
        server: 1,
        rallyHitCounter: 1,
        player1Pos: { x: 0, z: 1.88 },
      });
      ball.step(1 / 60, events, (b) => {
        const hit = ai.checkSubstepStrike(b, { x: 0, z: 1.88 });
        if (hit && hit.action === 'strike') strikeCmd = hit;
      });
    }
    expect(strikeCmd).toBeNull();
  });
});
