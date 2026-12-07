import { AI_PROFILES, COURT, SHOT_TYPES, TABLE } from '../constants.js';
import { createPredictionBuffer, solveBallisticShot } from '../physics/BallPhysics.js';

export class TableTennisAI {
  constructor(difficulty = 'intermediate') {
    this.mode = difficulty; // 'beginner' | 'intermediate' | 'pro' | 'legend' | 'adaptive'
    this.adaptiveRating = 0.45;
    this.reactionTimer = 0;
    this.lockedShotPlan = null;
    this.lastAnalyzedHitId = -1;
    this.serveTimer = 0;
    this.servePlanned = null;
    this.targetPos = { x: 0, z: COURT.P2_READY_Z };
    this.currentPos = { x: 0, z: COURT.P2_READY_Z };
    this.currentVel = { x: 0, z: 0 };
    this.predBuffer = createPredictionBuffer();
    this.preSwingTriggeredHitId = -1;
  }

  setDifficulty(mode) {
    this.mode = mode;
  }

  reset() {
    this.reactionTimer = 0;
    this.lockedShotPlan = null;
    this.lastAnalyzedHitId = -1;
    this.preSwingTriggeredHitId = -1;
    this.serveTimer = 0;
    this.servePlanned = null;
    this.targetPos.x = 0;
    this.targetPos.z = COURT.P2_READY_Z;
    this.currentPos.x = 0;
    this.currentPos.z = COURT.P2_READY_Z;
    this.currentVel.x = 0;
    this.currentVel.z = 0;
  }

  onPointFinished(winner, rallyHits, player1Score, player2Score) {
    if (this.mode !== 'adaptive') return;

    const scoreDiff = player1Score - player2Score;
    let delta = 0;
    if (winner === 1) {
      delta += 0.065 + (rallyHits >= 6 ? 0.02 : 0);
    } else {
      delta -= 0.05;
    }
    delta += clamp(scoreDiff * 0.012, -0.04, 0.04);
    this.adaptiveRating = clamp(this.adaptiveRating + delta, 0.08, 0.96);
  }

  getActiveProfile() {
    if (this.mode !== 'adaptive') {
      return AI_PROFILES[this.mode] || AI_PROFILES.intermediate;
    }
    const r = this.adaptiveRating;
    if (r < 0.33) {
      return lerpProfile(AI_PROFILES.beginner, AI_PROFILES.intermediate, r / 0.33);
    }
    if (r < 0.66) {
      return lerpProfile(AI_PROFILES.intermediate, AI_PROFILES.pro, (r - 0.33) / 0.33);
    }
    return lerpProfile(AI_PROFILES.pro, AI_PROFILES.legend, (r - 0.66) / 0.34);
  }

  planServe(profile) {
    const sideChoice = Math.random() > 0.5 ? 1 : -1;
    const serveX = sideChoice * (0.24 + Math.random() * 0.34);
    const serveZ = -1.48;
    const isShort = Math.random() < profile.serveVariety * 0.42;
    const targetX = -sideChoice * (0.18 + Math.random() * 0.42);
    const targetZ = isShort ? 0.46 + Math.random() * 0.22 : 0.92 + Math.random() * 0.28;

    const spinSide = (Math.random() - 0.5) * 58 * profile.serveVariety;
    const spinTop = isShort ? 36 * profile.serveVariety : -42 * (0.45 + profile.serveVariety * 0.55);

    return {
      startX: serveX,
      startZ: serveZ,
      targetX,
      targetZ,
      spinX: spinTop,
      spinY: spinSide,
      isShort,
    };
  }

  /**
   * Frame-rate AI update: handles serve staging, reaction tracking, footwork movement,
   * and returns serve/pre-swing triggers. Actual ball impact runs at 240Hz in checkSubstepStrike().
   */
  update({ dt, ball, rulesPhase, server, rallyHitCounter, player1Pos }) {
    const profile = this.getActiveProfile();

    // 1. Handle AI serving
    if (server === 2 && (rulesPhase === 'serve_ready' || rulesPhase === 'serve_toss')) {
      if (!this.servePlanned) {
        this.servePlanned = this.planServe(profile);
        this.serveTimer = 0.68 + Math.random() * 0.28;
      }
      this.targetPos.x = this.servePlanned.startX;
      this.targetPos.z = this.servePlanned.startZ - 0.22;
      this.moveTowardsTarget(dt, profile);

      this.serveTimer -= dt;
      if (rulesPhase === 'serve_ready' && this.serveTimer <= 0.28) {
        return { action: 'begin_toss', servePlan: this.servePlanned };
      }
      if (rulesPhase === 'serve_toss' && this.serveTimer <= 0) {
        const plan = this.servePlanned;
        this.servePlanned = null;
        return {
          action: 'execute_serve',
          origin: { x: ball.pos.x, y: Math.max(ball.pos.y, TABLE.HEIGHT + 0.16), z: -1.43 },
          plan,
        };
      }
      return null;
    }

    this.servePlanned = null;

    // 2. Track incoming ball from Player 1 (vel.z < -0.2)
    const ballComingToAI = ball.active && ball.vel.z < -0.2 && ball.lastHitBy === 1;

    if (ballComingToAI) {
      if (this.lastAnalyzedHitId !== rallyHitCounter) {
        this.lastAnalyzedHitId = rallyHitCounter;
        this.reactionTimer = profile.reactionDelay;
        this.lockedShotPlan = null;
      }

      if (this.reactionTimer > 0) {
        this.reactionTimer -= dt;
        // Subtle early anticipation toward general direction while human reaction delay completes
        this.targetPos.x = clamp(ball.pos.x + ball.vel.x * 0.10, -0.75, 0.75);
        this.targetPos.z = COURT.P2_READY_Z;
      } else if (!this.lockedShotPlan) {
        this.lockedShotPlan = this.analyzeIncomingBall(ball, profile, player1Pos);
      }

      if (this.lockedShotPlan && this.lockedShotPlan.shouldPlay) {
        // Position body slightly behind & beside intercept point for natural forehand/backhand clearance
        const bodySideOffset = this.lockedShotPlan.isForehand ? 0.16 : -0.14;
        this.targetPos.x = clamp(
          this.lockedShotPlan.interceptX + bodySideOffset,
          COURT.PLAYER_MIN_X,
          COURT.PLAYER_MAX_X
        );
        this.targetPos.z = clamp(this.lockedShotPlan.interceptZ - 0.26, COURT.P2_MIN_Z, COURT.P2_MAX_Z);
      }
    } else {
      this.lockedShotPlan = null;
      const recoveryBiasX = clamp(-player1Pos.x * 0.15, -0.22, 0.22);
      this.targetPos.x = recoveryBiasX;
      this.targetPos.z = COURT.P2_READY_Z;
    }

    this.moveTowardsTarget(dt, profile);

    // 3. Emit anticipatory pre-swing windup right before ball reaches strike zone
    if (
      ballComingToAI &&
      this.lockedShotPlan &&
      this.lockedShotPlan.shouldPlay &&
      this.preSwingTriggeredHitId !== rallyHitCounter
    ) {
      const distToImpactZ = ball.pos.z - this.lockedShotPlan.interceptZ;
      const speedZ = Math.max(2.0, -ball.vel.z);
      const timeToImpact = distToImpactZ / speedZ;
      if (timeToImpact > 0.02 && timeToImpact <= 0.17) {
        this.preSwingTriggeredHitId = rallyHitCounter;
        return {
          action: 'pre_swing',
          isForehand: this.lockedShotPlan.isForehand,
          shotType: this.lockedShotPlan.shotType,
          targetPos: {
            x: this.lockedShotPlan.interceptX,
            y: this.lockedShotPlan.interceptY,
            z: this.lockedShotPlan.interceptZ,
          },
        };
      }
    }

    return null;
  }

  /**
   * Called at 240Hz inside BallPhysics substeps for exact zero-tunneling ball contact!
   */
  checkSubstepStrike(ball, player1Pos) {
    if (!ball.active || ball.vel.z >= -0.2 || ball.lastHitBy !== 1) return null;
    if (ball.bounceCountSide2 < 1) return null;

    const profile = this.getActiveProfile();
    if (!this.lockedShotPlan) {
      // Ensure immediate plan if ball arrived fast before reaction timer elapsed
      if (this.reactionTimer <= 0.03) {
        this.lockedShotPlan = this.analyzeIncomingBall(ball, profile, player1Pos);
      } else {
        return null;
      }
    }

    if (!this.lockedShotPlan || !this.lockedShotPlan.shouldPlay) return null;

    const targetZ = this.lockedShotPlan.interceptZ;
    const crossedZ = ball.prevPos.z >= targetZ && ball.pos.z <= targetZ;
    const closeZ = Math.abs(ball.pos.z - targetZ) <= 0.065;
    if (!crossedZ && !closeZ) return null;

    const reachX = Math.abs(ball.pos.x - this.currentPos.x);
    if (reachX > 0.72) return null;
    if (ball.pos.y < TABLE.HEIGHT - 0.34 || ball.pos.y > TABLE.HEIGHT + 1.1) return null;

    const plan = this.lockedShotPlan;
    this.lockedShotPlan = null;
    return this.buildReturnShot(ball, plan, profile, player1Pos);
  }

  analyzeIncomingBall(ball, profile, player1Pos) {
    const prediction = ball.predictTrajectory(1.45, 1 / 120, this.predBuffer);
    const bounce = prediction.firstBounce;

    const willBounceOnSide2 =
      bounce &&
      bounce.z <= 0 &&
      bounce.z >= -TABLE.HALF_LENGTH - 0.025 &&
      Math.abs(bounce.x) <= TABLE.HALF_WIDTH + 0.025;

    if (!willBounceOnSide2 && ball.bounceCountSide2 === 0) {
      if (Math.random() > profile.errorRate * 1.4) {
        return { shouldPlay: false };
      }
    }

    // Search strictly between first bounce on Side 2 and any second bounce
    let bestPt = null;
    let bestScore = -Infinity;
    const minT = ball.bounceCountSide2 === 0 && bounce ? bounce.t + 0.02 : 0;
    const maxT = prediction.secondBounce ? prediction.secondBounce.t - 0.02 : 1.45;

    for (let i = 0; i < prediction.count; i++) {
      const pt = prediction.points[i];
      if (pt.t < minT || pt.t > maxT) continue;
      if (pt.z > -0.82 || pt.z < -2.62) continue;
      if (pt.y < TABLE.HEIGHT - 0.12) continue;

      // Score comfortable strike point: prefer apex (low |vy|), ideal table clearance height, reachable Z
      const idealY = TABLE.HEIGHT + 0.22;
      const heightScore = 1.0 - Math.abs(pt.y - idealY) * 2.2;
      const apexScore = 0.65 - Math.abs(pt.vy) * 0.22;
      const depthScore = pt.z <= -1.25 && pt.z >= -2.15 ? 0.5 : 0.0;
      const score = heightScore + apexScore + depthScore;

      if (score > bestScore) {
        bestScore = score;
        bestPt = pt;
      }
    }

    if (!bestPt) {
      bestPt = {
        x: clamp(ball.pos.x + ball.vel.x * 0.20, -1.25, 1.25),
        y: TABLE.HEIGHT + 0.16,
        z: clamp(ball.pos.z + ball.vel.z * 0.20, -2.35, -1.25),
      };
    }

    const spinMisread =
      (1 - profile.spinReadAccuracy) * (ball.spin.y * 0.0014 + (Math.random() - 0.5) * 0.05);
    const noiseX = (Math.random() - 0.5) * profile.predictionNoise + spinMisread;
    const interceptX = bestPt.x + noiseX;
    const interceptZ = clamp(bestPt.z, -2.42, -1.05);
    const isForehand = interceptX <= this.currentPos.x + 0.12;
    const heightAboveTable = bestPt.y - TABLE.HEIGHT;

    let shotType = SHOT_TYPES.DRIVE;
    if (heightAboveTable > 0.24 && Math.random() < profile.smashChance) {
      shotType = SHOT_TYPES.SMASH;
    } else if (heightAboveTable < 0.09 || Math.max(0, -ball.spin.x) > 65) {
      shotType = SHOT_TYPES.CHOP;
    } else if (Math.random() < 0.45 + profile.topspinPower * 0.4) {
      shotType = SHOT_TYPES.TOPSPIN;
    }

    return {
      shouldPlay: true,
      interceptX,
      interceptY: bestPt.y,
      interceptZ,
      isForehand,
      shotType,
      incomingTopspin: Math.max(0, -ball.spin.x),
      player1X: player1Pos.x,
    };
  }

  buildReturnShot(ball, plan, profile, player1Pos) {
    const heightAboveTable = ball.pos.y - TABLE.HEIGHT;
    const stretchDist = Math.abs(ball.pos.x - this.currentPos.x);
    const isOutOfPosition = stretchDist > 0.48 || ball.pos.z < -2.22;

    let shotType = plan.shotType || SHOT_TYPES.DRIVE;
    let spinX = 34 * profile.topspinPower;
    let spinY = 0;
    let flightTime = 0.39;
    let netClearance = 0.070;

    if (shotType === SHOT_TYPES.SMASH && heightAboveTable > 0.20 && !isOutOfPosition) {
      spinX = 28;
      flightTime = 0.25 - 0.025 * profile.topspinPower;
      netClearance = 0.048;
    } else if (heightAboveTable < 0.08 || (plan.incomingTopspin > 65 && isOutOfPosition)) {
      if (ball.pos.z < -2.28 && Math.random() < 0.4) {
        shotType = SHOT_TYPES.LOB;
        spinX = 35;
        flightTime = 0.68;
        netClearance = 0.36;
      } else {
        shotType = SHOT_TYPES.CHOP;
        spinX = -(46 + 34 * profile.topspinPower);
        flightTime = 0.52;
        netClearance = 0.095;
      }
    } else if (!isOutOfPosition && (shotType === SHOT_TYPES.TOPSPIN || Math.random() < 0.45 + profile.topspinPower * 0.38)) {
      shotType = SHOT_TYPES.TOPSPIN;
      spinX = 56 + 52 * profile.topspinPower;
      spinY = (Math.random() - 0.5) * 26 * profile.cornerAggression;
      flightTime = 0.34 - 0.035 * profile.topspinPower;
      netClearance = 0.078;
    } else if (stretchDist > 0.42 && Math.abs(ball.vel.z) > 15) {
      shotType = SHOT_TYPES.BLOCK;
      spinX = 18;
      flightTime = 0.37;
      netClearance = 0.068;
    } else {
      shotType = SHOT_TYPES.DRIVE;
    }

    // Tactical placement away from Player 1 inside safe table bounds
    const awaySide = player1Pos.x >= 0 ? -1 : 1;
    const aimCorner = Math.random() < profile.cornerAggression;
    const targetX = aimCorner
      ? awaySide * (0.34 + Math.random() * 0.28)
      : (Math.random() - 0.5) * 0.66;
    const targetZ =
      shotType === SHOT_TYPES.CHOP
        ? 0.58 + Math.random() * 0.38
        : 0.74 + Math.random() * 0.42;

    const origin = {
      x: ball.pos.x,
      y: Math.max(ball.pos.y, TABLE.HEIGHT + 0.045),
      z: ball.pos.z,
    };

    const solution = solveBallisticShot({
      origin,
      targetX: clamp(targetX, -0.64, 0.64),
      targetZ: clamp(targetZ, 0.44, 1.22),
      spinX,
      spinY,
      spinZ: spinY * 0.22,
      flightTime,
      minNetClearance: netClearance,
    });

    const isForehand = ball.pos.x <= this.currentPos.x + 0.12;

    return {
      action: 'strike',
      shotType,
      isForehand,
      vx: solution.vx,
      vy: solution.vy,
      vz: solution.vz,
      wx: spinX,
      wy: spinY,
      wz: spinY * 0.22,
      targetX,
      targetZ,
    };
  }

  moveTowardsTarget(dt, profile) {
    const dx = this.targetPos.x - this.currentPos.x;
    const dz = this.targetPos.z - this.currentPos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.005) {
      const desiredSpeed = Math.min(profile.moveSpeed, dist / Math.max(dt, 0.016));
      const desiredVx = (dx / dist) * desiredSpeed;
      const desiredVz = (dz / dist) * desiredSpeed;
      const blend = 1 - Math.exp(-profile.acceleration * dt);
      this.currentVel.x += (desiredVx - this.currentVel.x) * blend;
      this.currentVel.z += (desiredVz - this.currentVel.z) * blend;
    } else {
      const damp = Math.exp(-16 * dt);
      this.currentVel.x *= damp;
      this.currentVel.z *= damp;
    }

    this.currentPos.x = clamp(
      this.currentPos.x + this.currentVel.x * dt,
      COURT.PLAYER_MIN_X,
      COURT.PLAYER_MAX_X
    );
    this.currentPos.z = clamp(
      this.currentPos.z + this.currentVel.z * dt,
      COURT.P2_MIN_Z,
      COURT.P2_MAX_Z
    );
  }
}

function lerpProfile(a, b, t) {
  const k = clamp(t, 0, 1);
  return {
    id: 'adaptive',
    label: 'Adaptive',
    subtitle: k < 0.4 ? 'Warming Up' : k < 0.75 ? 'Matching Pace' : 'Peak Form',
    reactionDelay: lerp(a.reactionDelay, b.reactionDelay, k),
    moveSpeed: lerp(a.moveSpeed, b.moveSpeed, k),
    acceleration: lerp(a.acceleration, b.acceleration, k),
    predictionNoise: lerp(a.predictionNoise, b.predictionNoise, k),
    spinReadAccuracy: lerp(a.spinReadAccuracy, b.spinReadAccuracy, k),
    smashChance: lerp(a.smashChance, b.smashChance, k),
    topspinPower: lerp(a.topspinPower, b.topspinPower, k),
    cornerAggression: lerp(a.cornerAggression, b.cornerAggression, k),
    errorRate: lerp(a.errorRate, b.errorRate, k),
    serveVariety: lerp(a.serveVariety, b.serveVariety, k),
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
