import { describe, it, expect } from 'vitest';
import { BallPhysics, solveBallisticShot, solveServeShot } from '../src/physics/BallPhysics.js';
import { BALL, PHYSICS, SHOT_TYPES, TABLE } from '../src/constants.js';

describe('BallPhysics', () => {
  it('applies gravity and rebounds on table with expected restitution', () => {
    const ball = new BallPhysics();
    ball.reset(0, TABLE.HEIGHT + BALL.RADIUS + 0.30, 0.5);
    ball.launch(0, 0, 0, 0, 0, 0, 1, SHOT_TYPES.DRIVE);

    const events = [];
    let bounced = false;
    for (let i = 0; i < 60; i++) {
      ball.step(1 / 60, events);
      const tb = events.find((e) => e.type === 'table_bounce');
      if (tb) {
        bounced = true;
        expect(tb.side).toBe(1);
        expect(ball.vel.y).toBeGreaterThan(1.8);
        break;
      }
    }
    expect(bounced).toBe(true);
  });

  it('produces downward Magnus curve on topspin vs upward lift on backspin', () => {
    const topspinBall = new BallPhysics();
    topspinBall.reset(0, 1.0, 1.2);
    // Moving toward -Z: negative wx is topspin
    topspinBall.launch(0, 1.4, -13, -90, 0, 0, 1, SHOT_TYPES.TOPSPIN);

    const backspinBall = new BallPhysics();
    backspinBall.reset(0, 1.0, 1.2);
    // Moving toward -Z: positive wx is backspin
    backspinBall.launch(0, 1.4, -13, 90, 0, 0, 1, SHOT_TYPES.CHOP);

    const ev = [];
    for (let i = 0; i < 12; i++) {
      topspinBall.step(1 / 60, ev);
      backspinBall.step(1 / 60, ev);
    }

    expect(topspinBall.pos.y).toBeLessThan(backspinBall.pos.y);
  });

  it('curves laterally under sidespin (Magnus effect)', () => {
    const ball = new BallPhysics();
    ball.reset(0, 1.0, 1.2);
    // Moving toward -Z with +wy sidespin curves toward -X
    ball.launch(0, 1.6, -11, 0, 85, 0, 1, SHOT_TYPES.TOPSPIN);

    const ev = [];
    for (let i = 0; i < 16; i++) {
      ball.step(1 / 60, ev);
    }
    expect(ball.pos.x).toBeLessThan(-0.04);
  });

  it('triggers net_clip or net_mesh collision when hitting net plane', () => {
    const ball = new BallPhysics();
    ball.reset(0, TABLE.HEIGHT + 0.07, 0.15);
    ball.launch(0, 0, -10, 0, 0, 0, 1, SHOT_TYPES.DRIVE);

    const events = [];
    let hitNet = false;
    for (let i = 0; i < 10; i++) {
      ball.step(1 / 60, events);
      if (events.some((e) => e.type === 'net_mesh' || e.type === 'net_clip')) {
        hitNet = true;
        break;
      }
    }
    expect(hitNet).toBe(true);
    expect(ball.vel.z).toBeGreaterThan(0); // rebounded back toward +Z
  });

  it('solveBallisticShot lands accurately on opponent half over the net', () => {
    const origin = { x: 0.25, y: TABLE.HEIGHT + 0.18, z: 1.5 };
    const targetX = -0.38;
    const targetZ = -0.92;
    const sol = solveBallisticShot({
      origin,
      targetX,
      targetZ,
      spinX: -65,
      spinY: 15,
      flightTime: 0.34,
      minNetClearance: 0.06,
    });

    const ball = new BallPhysics();
    ball.reset(origin.x, origin.y, origin.z);
    ball.launch(sol.vx, sol.vy, sol.vz, -65, 15, 0, 1, SHOT_TYPES.TOPSPIN);

    const events = [];
    let landing = null;
    for (let i = 0; i < 70; i++) {
      ball.step(1 / 60, events);
      const tb = events.find((e) => e.type === 'table_bounce');
      if (tb) {
        landing = tb;
        break;
      }
    }
    expect(landing).not.toBeNull();
    expect(landing.side).toBe(2);
    expect(Math.abs(landing.x - targetX)).toBeLessThan(0.14);
    expect(Math.abs(landing.z - targetZ)).toBeLessThan(0.22);
  });

  it('solveBallisticShot clears net cleanly even from low ball heights', () => {
    const origin = { x: -0.2, y: TABLE.HEIGHT + 0.05, z: 1.65 };
    const sol = solveBallisticShot({
      origin,
      targetX: 0.35,
      targetZ: -0.85,
      spinX: -55,
      flightTime: 0.38,
      minNetClearance: 0.065,
    });

    const ball = new BallPhysics();
    ball.reset(origin.x, origin.y, origin.z);
    ball.launch(sol.vx, sol.vy, sol.vz, -55, 0, 0, 1, SHOT_TYPES.TOPSPIN);

    const events = [];
    let landing = null;
    let hitNetMesh = false;
    for (let i = 0; i < 80; i++) {
      ball.step(1 / 60, events);
      if (events.some((e) => e.type === 'net_mesh')) hitNetMesh = true;
      const tb = events.find((e) => e.type === 'table_bounce');
      if (tb) {
        landing = tb;
        break;
      }
    }
    expect(hitNetMesh).toBe(false);
    expect(landing).not.toBeNull();
    expect(landing.side).toBe(2);
  });

  it('solveServeShot bounces first on server side then on receiver side', () => {
    const origin = { x: 0.2, y: TABLE.HEIGHT + 0.18, z: 1.44 };
    const sol = solveServeShot({
      origin,
      targetX: -0.35,
      targetZ: -0.88,
      spinX: -35,
      spinY: 20,
      isShort: false,
    });

    const ball = new BallPhysics();
    ball.reset(origin.x, origin.y, origin.z);
    ball.launch(sol.vx, sol.vy, sol.vz, -35, 20, 0, 1, SHOT_TYPES.SERVE);

    const events = [];
    const sides = [];
    for (let i = 0; i < 80; i++) {
      ball.step(1 / 60, events);
      for (const e of events) {
        if (e.type === 'table_bounce') sides.push(e.side);
      }
    }
    expect(sides[0]).toBe(1);
    expect(sides[1]).toBe(2);
  });
});
