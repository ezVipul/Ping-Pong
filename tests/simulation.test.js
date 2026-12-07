import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';
import { BallPhysics, solveServeShot } from '../src/physics/BallPhysics.js';
import { MatchRules, RALLY_PHASE } from '../src/physics/MatchRules.js';
import { TableTennisAI } from '../src/ai/TableTennisAI.js';
import { CameraDirector } from '../src/camera/CameraDirector.js';
import { SHOT_TYPES, TABLE } from '../src/constants.js';

describe('Full Match & Camera Simulation', () => {
  it('simulates multi-point rally loop with serves, returns, and scoring without NaNs', () => {
    const rules = new MatchRules('bo3');
    const ball = new BallPhysics();
    const ai1 = new TableTennisAI('pro');
    const ai2 = new TableTennisAI('pro');
    const events = [];

    let pointsPlayed = 0;
    let maxSteps = 9000;

    while (pointsPlayed < 4 && maxSteps-- > 0) {
      if (rules.phase === RALLY_PHASE.SERVE_READY) {
        const srv = rules.server;
        rules.beginServeToss();
        const dirZ = srv === 1 ? -1 : 1;
        const origin = { x: 0.2 * (srv === 1 ? 1 : -1), y: TABLE.HEIGHT + 0.18, z: srv === 1 ? 1.44 : -1.44 };
        const sol = solveServeShot({
          origin,
          targetX: -origin.x,
          targetZ: dirZ * 0.85,
          spinX: -35 * (srv === 1 ? 1 : -1),
          spinY: 15,
          isShort: false,
        });
        ball.reset(origin.x, origin.y, origin.z);
        ball.launch(sol.vx, sol.vy, sol.vz, -35 * (srv === 1 ? 1 : -1), 15, 0, srv, SHOT_TYPES.SERVE);
        rules.onServeHit(srv, sol.speed);
      }

      const dt = 1 / 60;
      ai2.update({
        dt,
        ball,
        rulesPhase: rules.phase,
        server: rules.server,
        rallyHitCounter: rules.currentRallyHits,
        player1Pos: { x: 0, z: 1.88 },
      });

      const mirroredBall = new BallPhysics();
      const updateMirrored = () => {
        mirroredBall.pos.x = -ball.pos.x;
        mirroredBall.pos.y = ball.pos.y;
        mirroredBall.pos.z = -ball.pos.z;
        mirroredBall.prevPos.x = -ball.prevPos.x;
        mirroredBall.prevPos.y = ball.prevPos.y;
        mirroredBall.prevPos.z = -ball.prevPos.z;
        mirroredBall.vel.x = -ball.vel.x;
        mirroredBall.vel.y = ball.vel.y;
        mirroredBall.vel.z = -ball.vel.z;
        mirroredBall.spin.x = -ball.spin.x;
        mirroredBall.spin.y = ball.spin.y;
        mirroredBall.spin.z = -ball.spin.z;
        mirroredBall.active = ball.active;
        mirroredBall.lastHitBy = ball.lastHitBy === 2 ? 1 : 2;
        mirroredBall.bounceCountSide2 = ball.bounceCountSide1;
      };
      updateMirrored();
      ai1.update({
        dt,
        ball: mirroredBall,
        rulesPhase: rules.phase,
        server: rules.server,
        rallyHitCounter: rules.currentRallyHits,
        player1Pos: { x: 0, z: 1.88 },
      });

      ball.step(dt, events, (b) => {
        if (rules.phase !== RALLY_PHASE.RALLY && rules.phase !== RALLY_PHASE.SERVE_IN_FLIGHT) return;

        const cmd2 = ai2.checkSubstepStrike(b, { x: 0, z: 1.88 });
        if (cmd2 && cmd2.action === 'strike') {
          b.launch(cmd2.vx, cmd2.vy, cmd2.vz, cmd2.wx, cmd2.wy, cmd2.wz, 2, cmd2.shotType);
          rules.onPlayerReturn(2, cmd2.shotType, Math.hypot(cmd2.vx, cmd2.vy, cmd2.vz));
          return;
        }

        if (b.active && b.vel.z > 0.2 && b.lastHitBy === 2 && b.bounceCountSide1 >= 1) {
          updateMirrored();
          const cmd1 = ai1.checkSubstepStrike(mirroredBall, { x: 0, z: 1.88 });
          if (cmd1 && cmd1.action === 'strike') {
            b.launch(-cmd1.vx, cmd1.vy, -cmd1.vz, -cmd1.wx, cmd1.wy, -cmd1.wz, 1, cmd1.shotType);
            rules.onPlayerReturn(1, cmd1.shotType, Math.hypot(cmd1.vx, cmd1.vy, cmd1.vz));
          }
        }
      });

      const outcome = rules.evaluatePhysicsEvents(ball, events);
      if (outcome.action === 'let') {
        rules.prepareNextPoint();
        continue;
      }
      if (outcome.action === 'point') {
        rules.awardPoint(outcome.winner, outcome.reason, outcome);
        rules.prepareNextPoint();
        ai1.reset();
        ai2.reset();
        pointsPlayed += 1;
        continue;
      }

      expect(Number.isFinite(ball.pos.x)).toBe(true);
      expect(Number.isFinite(ball.pos.y)).toBe(true);
      expect(Number.isFinite(ball.pos.z)).toBe(true);
    }

    expect(pointsPlayed).toBe(4);
    expect(rules.scores[1] + rules.scores[2]).toBe(4);
    expect(rules.stats.fastestShotKmh).toBeGreaterThan(25);
  });

  it('cycles camera presets and runs slow-motion replay ring buffer smoothly', () => {
    const cam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 45);
    const director = new CameraDirector(cam);

    expect(director.getPresetInfo().id).toBe('behind');
    expect(cam.position.length()).toBeGreaterThan(2.5);

    director.updateMenuShowcase(1 / 60, 0.5, 16 / 9);
    expect(cam.position.y).toBeGreaterThan(1.3);
    expect(cam.position.length()).toBeGreaterThan(2.5);

    expect(director.cyclePreset().id).toBe('broadcast');
    expect(director.cyclePreset().id).toBe('sideline');
    expect(director.cyclePreset().id).toBe('dynamic');
    expect(director.cyclePreset().id).toBe('behind');

    // Fill ring buffer beyond capacity (260 frames)
    for (let i = 0; i < 260; i++) {
      director.recordSnapshot({
        ballX: i * 0.002,
        ballY: 0.9 + Math.sin(i * 0.1) * 0.1,
        ballZ: -1 + i * 0.01,
        ballQx: 0,
        ballQy: 0,
        ballQz: 0,
        ballQw: 1,
        p1X: 0,
        p1Z: 1.88,
        p1Rx: 0.2,
        p1Ry: 0.96,
        p1Rz: 1.5,
        p1Nx: 0,
        p1Ny: 0.1,
        p1Nz: -1,
        p1Fh: true,
        p2X: 0,
        p2Z: -1.88,
        p2Rx: -0.2,
        p2Ry: 0.96,
        p2Rz: -1.5,
        p2Nx: 0,
        p2Ny: 0.1,
        p2Nz: 1,
        p2Fh: true,
      });
    }

    const started = director.startReplay('92 KM/H SMASH', { x: 0, y: 0.9, z: 0 }, 1.5);
    expect(started).toBe(true);
    expect(director.replayActive).toBe(true);

    let frames = 0;
    let lastSnap = null;
    while (director.replayActive && frames < 400) {
      const s = director.updateReplay(1 / 60);
      if (s) lastSnap = s;
      frames++;
    }
    expect(lastSnap).not.toBeNull();
    expect(frames).toBeGreaterThan(200); // 0.30x slow-mo stretches 1.5s clip past ~5s!
    expect(director.replayActive).toBe(false);
  });

  it('prevents phantom serves when InputManager game input gate is closed and resets on blur', async () => {
    const { InputManager } = await import('../src/input/InputManager.js');
    const listeners = {};
    const mockEl = {
      addEventListener: (t, fn) => { listeners[t] = fn; },
      removeEventListener: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    };
    const origWinAdd = globalThis.window?.addEventListener;
    const origWinRem = globalThis.window?.removeEventListener;
    const winListeners = {};
    globalThis.window = {
      addEventListener: (t, fn) => { winListeners[t] = fn; },
      removeEventListener: () => {},
    };

    const input = new InputManager(mockEl);
    input.canAcceptGameInput = () => false;
    winListeners.keydown({ code: 'Space', repeat: false, preventDefault: () => {} });
    expect(input.consumeServeTrigger(1)).toBe(false);
    expect(input.p1Charging).toBe(false);

    input.canAcceptGameInput = () => true;
    winListeners.keydown({ code: 'Space', repeat: false, preventDefault: () => {} });
    expect(input.p1Charging).toBe(true);
    expect(input.consumeServeTrigger(1)).toBe(true);

    winListeners.blur();
    expect(input.p1Charging).toBe(false);
    expect(input.keys.size).toBe(0);

    if (origWinAdd) {
      globalThis.window.addEventListener = origWinAdd;
      globalThis.window.removeEventListener = origWinRem;
    } else {
      delete globalThis.window;
    }
  });
});

describe('PlayerAvatar IK & Racket Rig', () => {
  beforeAll(() => {
    // Minimal mock for procedural texture canvas calls inside Node test env
    if (typeof document === 'undefined') {
      globalThis.document = {
        createElement: () => {
          const data = new Uint8ClampedArray(256 * 256 * 4);
          return {
            width: 256,
            height: 256,
            getContext: () => ({
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
              fillRect: () => {},
              getImageData: () => ({ data }),
              putImageData: () => {},
              beginPath: () => {},
              arc: () => {},
              ellipse: () => {},
              quadraticCurveTo: () => {},
              closePath: () => {},
              fill: () => {},
              stroke: () => {},
              moveTo: () => {},
              lineTo: () => {},
              save: () => {},
              restore: () => {},
              translate: () => {},
              rotate: () => {},
              fillText: () => {},
              strokeRect: () => {},
              clearRect: () => {},
            }),
          };
        },
      };
    }
  });

  it('constructs articulated human rig and solves finite 2-bone IK across forehand and backhand', async () => {
    const { PlayerAvatar } = await import('../src/entities/PlayerAvatar.js');
    const avatar = new PlayerAvatar(1);

    avatar.triggerSplitStep();
    avatar.beginBackswing(SHOT_TYPES.SMASH, true, 0.14);
    expect(avatar.swingMode).toBe('windup');
    avatar.update(1 / 60, { x: 0.35, z: 1.85 }, new THREE.Vector3(0.45, 1.05, 1.45), new THREE.Vector3(0.48, 1.02, 1.50), new THREE.Vector3(-0.15, -0.1, -1), false, true);

    avatar.triggerSwing(SHOT_TYPES.SMASH, true, 0.22);
    expect(avatar.swingMode).toBe('follow');
    for (let i = 0; i < 15; i++) {
      avatar.update(
        1 / 60,
        { x: 0.35, z: 1.85 },
        new THREE.Vector3(0.45, 1.05, 1.45),
        new THREE.Vector3(0.48, 1.02, 1.50),
        new THREE.Vector3(-0.15, -0.1, -1),
        false,
        true
      );
    }

    const bladePos = new THREE.Vector3();
    const bladeNorm = new THREE.Vector3();
    avatar.getBladeWorldPose(bladePos, bladeNorm);

    expect(Number.isFinite(bladePos.x)).toBe(true);
    expect(Number.isFinite(bladePos.y)).toBe(true);
    expect(Number.isFinite(bladePos.z)).toBe(true);
    expect(bladeNorm.length()).toBeCloseTo(1, 3);

    // Backhand ghost mode check
    avatar.setGhostMode(true);
    expect(avatar.isGhostMode).toBe(true);
    avatar.triggerSwing(SHOT_TYPES.CHOP, false, 0.24);
    avatar.update(
      1 / 60,
      { x: -0.35, z: 1.9 },
      new THREE.Vector3(-0.45, 0.85, 1.48),
      new THREE.Vector3(-0.42, 0.88, 1.52),
      new THREE.Vector3(0.1, 0.25, -1),
      false,
      false
    );
    avatar.getBladeWorldPose(bladePos, bladeNorm);
    expect(Number.isFinite(bladePos.x)).toBe(true);
    expect(bladeNorm.length()).toBeCloseTo(1, 3);
  });
});
