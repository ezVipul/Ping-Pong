import { BALL, PHYSICS, TABLE, SHOT_TYPES } from '../constants.js';

const DRAG_FACTOR =
  (0.5 * PHYSICS.AIR_DENSITY * PHYSICS.DRAG_COEFF * BALL.CROSS_SECTION) / BALL.MASS;
const SURFACE_Y = TABLE.HEIGHT + BALL.RADIUS;
const FLOOR_Y = BALL.RADIUS;
const NET_TOP_Y = TABLE.HEIGHT + TABLE.NET_HEIGHT;
const NET_TAPE_BOTTOM_Y = NET_TOP_Y - PHYSICS.NET_TAPE_HEIGHT;

const MAX_PRED_STEPS = 220;

export class BallPhysics {
  constructor() {
    this.pos = { x: 0, y: 1.0, z: 1.5 };
    this.prevPos = { x: 0, y: 1.0, z: 1.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.spin = { x: 0, y: 0, z: 0 }; // rad/s: x=pitch(top/back), y=yaw(sidespin), z=roll(corkscrew)
    this.active = false;
    this.inHand = true;
    this.lastHitBy = null; // 1 or 2
    this.bounceCountSide1 = 0;
    this.bounceCountSide2 = 0;
    this.totalBouncesOnCurrentFlight = 0;
    this.hitNetThisFlight = false;
    this.edgeBounceThisFlight = false;
    this.lastShotType = SHOT_TYPES.SERVE;
    this.lastShotSpeed = 0;
    this.accumulator = 0;
  }

  reset(x = 0, y = 0.95, z = 1.52) {
    this.pos.x = x;
    this.pos.y = y;
    this.pos.z = z;
    this.prevPos.x = x;
    this.prevPos.y = y;
    this.prevPos.z = z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.spin.x = 0;
    this.spin.y = 0;
    this.spin.z = 0;
    this.active = false;
    this.inHand = true;
    this.lastHitBy = null;
    this.bounceCountSide1 = 0;
    this.bounceCountSide2 = 0;
    this.totalBouncesOnCurrentFlight = 0;
    this.hitNetThisFlight = false;
    this.edgeBounceThisFlight = false;
    this.lastShotType = SHOT_TYPES.SERVE;
    this.lastShotSpeed = 0;
    this.accumulator = 0;
  }

  copyStateFrom(other) {
    this.pos.x = other.pos.x;
    this.pos.y = other.pos.y;
    this.pos.z = other.pos.z;
    this.prevPos.x = other.prevPos.x;
    this.prevPos.y = other.prevPos.y;
    this.prevPos.z = other.prevPos.z;
    this.vel.x = other.vel.x;
    this.vel.y = other.vel.y;
    this.vel.z = other.vel.z;
    this.spin.x = other.spin.x;
    this.spin.y = other.spin.y;
    this.spin.z = other.spin.z;
    this.bounceCountSide1 = other.bounceCountSide1;
    this.bounceCountSide2 = other.bounceCountSide2;
    this.lastHitBy = other.lastHitBy;
    this.active = true;
    this.inHand = false;
  }

  launch(vx, vy, vz, wx = 0, wy = 0, wz = 0, hitter = 1, shotType = SHOT_TYPES.DRIVE) {
    this.vel.x = vx;
    this.vel.y = vy;
    this.vel.z = vz;
    this.spin.x = clamp(wx, -PHYSICS.MAX_SPIN, PHYSICS.MAX_SPIN);
    this.spin.y = clamp(wy, -PHYSICS.MAX_SPIN, PHYSICS.MAX_SPIN);
    this.spin.z = clamp(wz, -PHYSICS.MAX_SPIN, PHYSICS.MAX_SPIN);
    this.active = true;
    this.inHand = false;
    this.lastHitBy = hitter;
    this.totalBouncesOnCurrentFlight = 0;
    this.hitNetThisFlight = false;
    this.edgeBounceThisFlight = false;
    this.lastShotType = shotType;
    this.lastShotSpeed = Math.hypot(vx, vy, vz);
    if (hitter === 1) {
      this.bounceCountSide1 = 0;
    } else if (hitter === 2) {
      this.bounceCountSide2 = 0;
    }
  }

  /**
   * Advances physics with fixed 240Hz sub-stepping.
   * Optional onSubstep callback runs after every 4.16ms step for zero-tunneling racket contact.
   */
  step(frameDt, eventsOut = [], onSubstep = null) {
    eventsOut.length = 0;
    if (!this.active) return eventsOut;

    const clampedDt = Math.min(frameDt, PHYSICS.MAX_FRAME_DT);
    this.accumulator += clampedDt;
    const dt = PHYSICS.FIXED_DT;

    while (this.accumulator >= dt) {
      this.accumulator -= dt;
      this.substep(dt, eventsOut);
      if (onSubstep && this.active) {
        onSubstep(this, dt);
      }
      if (!this.active) break;
    }
    return eventsOut;
  }

  integrateAir(dt) {
    const p = this.pos;
    const prev = this.prevPos;
    const v = this.vel;
    const w = this.spin;

    prev.x = p.x;
    prev.y = p.y;
    prev.z = p.z;

    const speed = Math.hypot(v.x, v.y, v.z);
    const drag = -DRAG_FACTOR * speed;
    const m = PHYSICS.MAGNUS_COEFF;

    const magnusX = m * (w.y * v.z - w.z * v.y);
    const magnusY = m * (w.z * v.x - w.x * v.z);
    const magnusZ = m * (w.x * v.y - w.y * v.x);

    v.x += (drag * v.x + magnusX) * dt;
    v.y += (PHYSICS.GRAVITY + drag * v.y + magnusY) * dt;
    v.z += (drag * v.z + magnusZ) * dt;

    const newSpeed = Math.hypot(v.x, v.y, v.z);
    if (newSpeed > BALL.MAX_SPEED) {
      const scale = BALL.MAX_SPEED / newSpeed;
      v.x *= scale;
      v.y *= scale;
      v.z *= scale;
    }

    const spinDecay = Math.exp(-PHYSICS.SPIN_DECAY_AIR * dt);
    w.x *= spinDecay;
    w.y *= spinDecay;
    w.z *= spinDecay;

    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
  }

  substep(dt, eventsOut) {
    this.integrateAir(dt);
    this.resolveNetCollision(eventsOut);
    this.resolveTableCollision(eventsOut);
    this.resolveFloorCollision(eventsOut);
  }

  resolveNetCollision(eventsOut) {
    const p = this.pos;
    const prev = this.prevPos;
    const v = this.vel;

    const crossedFromPos = prev.z > BALL.RADIUS && p.z <= BALL.RADIUS;
    const crossedFromNeg = prev.z < -BALL.RADIUS && p.z >= -BALL.RADIUS;
    const insideNetSlab =
      Math.abs(p.z) <= BALL.RADIUS && (prev.z * p.z <= 0 || Math.abs(prev.z) > BALL.RADIUS);

    if (!(crossedFromPos || crossedFromNeg || insideNetSlab)) return;
    if (Math.abs(p.x) > TABLE.NET_HALF_WIDTH + BALL.RADIUS * 0.5) return;

    if (p.y >= TABLE.HEIGHT - 0.01 && p.y <= NET_TOP_Y + BALL.RADIUS * 0.9) {
      if (p.y >= NET_TAPE_BOTTOM_Y) {
        const dir = v.z >= 0 ? 1 : -1;
        const speedBefore = Math.hypot(v.x, v.y, v.z);
        v.z *= PHYSICS.NET_TAPE_DAMPING;
        v.x *= 0.78;
        v.y = Math.max(v.y * 0.55 + 1.15, 0.9);
        p.z = dir * (BALL.RADIUS + 0.002);
        this.spin.x *= 0.45;
        this.hitNetThisFlight = true;
        eventsOut.push({
          type: 'net_clip',
          x: p.x,
          y: p.y,
          z: 0,
          intensity: clamp(speedBefore / 14, 0.2, 1),
        });
      } else {
        const sign = prev.z >= 0 ? 1 : -1;
        const speedBefore = Math.hypot(v.x, v.y, v.z);
        v.z = -v.z * PHYSICS.NET_MESH_RESTITUTION;
        v.x *= 0.45;
        v.y *= 0.45;
        p.z = sign * (BALL.RADIUS + 0.003);
        this.hitNetThisFlight = true;
        eventsOut.push({
          type: 'net_mesh',
          x: p.x,
          y: p.y,
          z: 0,
          intensity: clamp(speedBefore / 12, 0.15, 1),
        });
      }
    }
  }

  resolveTableCollision(eventsOut) {
    const p = this.pos;
    const prev = this.prevPos;
    const v = this.vel;
    const w = this.spin;

    if (
      p.y > SURFACE_Y + 0.03 ||
      p.y < TABLE.HEIGHT - TABLE.THICKNESS - BALL.RADIUS ||
      Math.abs(p.x) > TABLE.HALF_WIDTH + BALL.RADIUS ||
      Math.abs(p.z) > TABLE.HALF_LENGTH + BALL.RADIUS
    ) {
      return;
    }

    const insideTopX = Math.abs(p.x) <= TABLE.HALF_WIDTH;
    const insideTopZ = Math.abs(p.z) <= TABLE.HALF_LENGTH;

    if (insideTopX && insideTopZ && prev.y >= SURFACE_Y - 0.002 && p.y <= SURFACE_Y && v.y < 0) {
      const impactSpeed = -v.y;
      p.y = SURFACE_Y;

      const vContactX = v.x + w.z * BALL.RADIUS;
      const vContactZ = v.z - w.x * BALL.RADIUS;

      const jn = (1 + PHYSICS.TABLE_RESTITUTION) * impactSpeed;
      let jtx = -0.4 * vContactX;
      let jtz = -0.4 * vContactZ;
      const jtMag = Math.hypot(jtx, jtz);
      const maxFriction = PHYSICS.TABLE_FRICTION * jn;

      if (jtMag > maxFriction && jtMag > 1e-6) {
        const scale = maxFriction / jtMag;
        jtx *= scale;
        jtz *= scale;
      }

      v.x += jtx;
      v.z += jtz;
      v.y = impactSpeed * PHYSICS.TABLE_RESTITUTION;

      const invInertiaR = 1.5 / BALL.RADIUS;
      w.x = clamp(
        w.x - invInertiaR * jtz * PHYSICS.TABLE_SPIN_TRANSFER,
        -PHYSICS.MAX_SPIN,
        PHYSICS.MAX_SPIN
      );
      w.z = clamp(
        w.z + invInertiaR * jtx * PHYSICS.TABLE_SPIN_TRANSFER,
        -PHYSICS.MAX_SPIN,
        PHYSICS.MAX_SPIN
      );
      w.y *= 0.92;

      const side = p.z >= 0 ? 1 : 2;
      if (side === 1) this.bounceCountSide1 += 1;
      else this.bounceCountSide2 += 1;
      this.totalBouncesOnCurrentFlight += 1;

      eventsOut.push({
        type: 'table_bounce',
        side,
        x: p.x,
        y: TABLE.HEIGHT,
        z: p.z,
        speed: impactSpeed,
        isEdge: false,
      });
      return;
    }

    const clampedX = clamp(p.x, -TABLE.HALF_WIDTH, TABLE.HALF_WIDTH);
    const clampedZ = clamp(p.z, -TABLE.HALF_LENGTH, TABLE.HALF_LENGTH);
    const clampedY = clamp(p.y, TABLE.HEIGHT - TABLE.THICKNESS, TABLE.HEIGHT);

    const dx = p.x - clampedX;
    const dy = p.y - clampedY;
    const dz = p.z - clampedZ;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq < BALL.RADIUS * BALL.RADIUS && distSq > 1e-9 && (!insideTopX || !insideTopZ)) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const vn = v.x * nx + v.y * ny + v.z * nz;

      if (vn < 0) {
        p.x = clampedX + nx * (BALL.RADIUS + 0.0005);
        p.y = clampedY + ny * (BALL.RADIUS + 0.0005);
        p.z = clampedZ + nz * (BALL.RADIUS + 0.0005);

        const impulse = -(1 + 0.82) * vn;
        v.x += impulse * nx;
        v.y += impulse * ny;
        v.z += impulse * nz;

        const isTopEdge = ny > 0.25;
        const side = p.z >= 0 ? 1 : 2;
        if (isTopEdge) {
          if (side === 1) this.bounceCountSide1 += 1;
          else this.bounceCountSide2 += 1;
          this.totalBouncesOnCurrentFlight += 1;
          this.edgeBounceThisFlight = true;
        }

        eventsOut.push({
          type: 'table_bounce',
          side,
          x: clampedX,
          y: clampedY,
          z: clampedZ,
          speed: -vn,
          isEdge: true,
          isTopEdge,
        });
      }
    }
  }

  resolveFloorCollision(eventsOut) {
    const p = this.pos;
    const v = this.vel;
    if (p.y <= FLOOR_Y && v.y < 0) {
      const impactSpeed = -v.y;
      p.y = FLOOR_Y;
      v.y = impactSpeed * PHYSICS.FLOOR_RESTITUTION;
      v.x *= 1 - PHYSICS.FLOOR_FRICTION * 0.35;
      v.z *= 1 - PHYSICS.FLOOR_FRICTION * 0.35;
      this.spin.x *= 0.6;
      this.spin.y *= 0.6;
      this.spin.z *= 0.6;

      eventsOut.push({
        type: 'floor_bounce',
        x: p.x,
        y: 0,
        z: p.z,
        speed: impactSpeed,
      });
    }
  }

  /**
   * Predicts trajectory forward using pre-allocated buffers (zero runtime GC).
   * Stores position + velocity at each sample for exact apex/strike timing selection.
   */
  predictTrajectory(maxTime = 1.5, stepDt = 1 / 120, buffer = null) {
    const sim = _predSim;
    sim.copyStateFrom(this);

    const out = buffer || createPredictionBuffer();
    out.count = 0;
    out.firstBounce = null;
    out.secondBounce = null;
    out.firstCrossingZ = null;

    const events = _predEvents;
    const steps = Math.min(Math.floor(maxTime / stepDt), MAX_PRED_STEPS);

    for (let i = 0; i < steps; i++) {
      const prevZ = sim.pos.z;
      events.length = 0;
      sim.substep(stepDt, events);

      const slot = out.points[i];
      slot.x = sim.pos.x;
      slot.y = sim.pos.y;
      slot.z = sim.pos.z;
      slot.vx = sim.vel.x;
      slot.vy = sim.vel.y;
      slot.vz = sim.vel.z;
      slot.t = (i + 1) * stepDt;
      out.count = i + 1;

      for (let e = 0; e < events.length; e++) {
        if (events[e].type === 'table_bounce') {
          if (!out.firstBounce) {
            out.firstBounce = _predBounce;
            out.firstBounce.side = events[e].side;
            out.firstBounce.x = events[e].x;
            out.firstBounce.y = events[e].y;
            out.firstBounce.z = events[e].z;
            out.firstBounce.t = slot.t;
          } else if (!out.secondBounce) {
            out.secondBounce = _predSecondBounce;
            out.secondBounce.side = events[e].side;
            out.secondBounce.x = events[e].x;
            out.secondBounce.y = events[e].y;
            out.secondBounce.z = events[e].z;
            out.secondBounce.t = slot.t;
          }
        }
      }

      if (!out.firstCrossingZ && prevZ * sim.pos.z <= 0) {
        out.firstCrossingZ = _predCrossing;
        out.firstCrossingZ.x = sim.pos.x;
        out.firstCrossingZ.y = sim.pos.y;
        out.firstCrossingZ.t = slot.t;
      }

      if (sim.pos.y <= FLOOR_Y + 0.01 && Math.abs(sim.vel.y) < 0.4) {
        break;
      }
    }

    return out;
  }
}

export function createPredictionBuffer() {
  return {
    points: Array.from({ length: MAX_PRED_STEPS }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      t: 0,
    })),
    count: 0,
    firstBounce: null,
    secondBounce: null,
    firstCrossingZ: null,
  };
}

const _predSim = new BallPhysics();
const _predEvents = [];
const _predBounce = { side: 1, x: 0, y: 0, z: 0, t: 0 };
const _predSecondBounce = { side: 1, x: 0, y: 0, z: 0, t: 0 };
const _predCrossing = { x: 0, y: 0, t: 0 };
const _shotSim = new BallPhysics();
const _serveEvents = [];

/**
 * Solves for an accurate 3D launch velocity from `origin` to land at `(targetX, SURFACE_Y, targetZ)`
 * while guaranteeing net clearance (`minNetClearance`) over Z=0.
 */
export function solveBallisticShot({
  origin,
  targetX,
  targetZ,
  spinX = 0,
  spinY = 0,
  spinZ = 0,
  flightTime = 0.36,
  minNetClearance = 0.055,
  isServe = false,
}) {
  const startY = origin.y;
  const dx = targetX - origin.x;
  const dz = targetZ - origin.z;

  let vx = dx / flightTime;
  let vz = dz / flightTime;
  let vy = (SURFACE_Y - startY - 0.5 * PHYSICS.GRAVITY * flightTime * flightTime) / flightTime;

  const sim = _shotSim;
  const minAllowedNetY = TABLE.HEIGHT + TABLE.NET_HEIGHT + BALL.RADIUS + minNetClearance;
  const dt = 1 / 180;
  const maxSteps = Math.ceil((flightTime * 2.5) / dt);

  for (let iter = 0; iter < 8; iter++) {
    sim.reset(origin.x, origin.y, origin.z);
    sim.launch(vx, vy, vz, spinX, spinY, spinZ, 1, SHOT_TYPES.DRIVE);

    let landed = false;
    let netY = null;
    let tNet = flightTime * 0.5;
    let landingX = sim.pos.x;
    let landingZ = sim.pos.z;
    let tLand = flightTime;

    for (let s = 0; s < maxSteps; s++) {
      const prevZ = sim.pos.z;
      const prevY = sim.pos.y;
      sim.integrateAir(dt);

      if (netY === null && prevZ * sim.pos.z <= 0) {
        const frac = Math.abs(prevZ) / Math.max(Math.abs(prevZ - sim.pos.z), 1e-6);
        netY = prevY + (sim.pos.y - prevY) * frac;
        tNet = (s + frac) * dt;
      }

      if (sim.pos.y <= SURFACE_Y && sim.vel.y < 0 && s > 4) {
        if (!isServe || sim.pos.z * origin.z < 0) {
          landingX = sim.pos.x;
          landingZ = sim.pos.z;
          tLand = (s + 1) * dt;
          landed = true;
          break;
        }
      }
      if (sim.pos.y <= FLOOR_Y + 0.005) {
        landingX = sim.pos.x;
        landingZ = sim.pos.z;
        tLand = (s + 1) * dt;
        break;
      }
    }

    const effT = Math.max(tLand, 0.14);
    vx += ((targetX - landingX) / effT) * 0.90;
    vz += ((targetZ - landingZ) / effT) * 0.90;

    if (!landed) {
      vy += 0.95;
    } else if (netY !== null && netY < minAllowedNetY && !isServe) {
      // Directly boost vertical velocity proportional to exact net clearance deficit
      const netDeficit = minAllowedNetY - netY;
      vy += (netDeficit / Math.max(tNet, 0.08)) * 1.15;
    } else if (netY === null || netY > minAllowedNetY + 0.025) {
      // Only adjust flight speed vertically if we already have comfortable net margin
      const deltaVy = ((flightTime - tLand) / effT) * 1.1;
      vy += Math.max(deltaVy, -0.35);
    }
  }

  return {
    vx,
    vy,
    vz,
    speed: Math.hypot(vx, vy, vz),
  };
}

/**
 * Solves a realistic ITTF 2-bounce serve velocity.
 */
export function solveServeShot({
  origin,
  targetX,
  targetZ,
  spinX = -35,
  spinY = 0,
  spinZ = 0,
  isShort = false,
}) {
  const dirZ = origin.z >= 0 ? -1 : 1;
  const ownBounceZ = origin.z >= 0 ? 0.74 : -0.74;
  const t1 = isShort ? 0.175 : 0.135;

  let vx = (targetX - origin.x) / (isShort ? 0.56 : 0.44);
  let vz = (ownBounceZ - origin.z) / t1;
  let vy = (SURFACE_Y - origin.y - 0.5 * PHYSICS.GRAVITY * t1 * t1) / t1 - (isShort ? 0.35 : 0.85);

  const sim = _shotSim;
  const events = _serveEvents;
  const dt = 1 / 180;

  for (let iter = 0; iter < 6; iter++) {
    sim.reset(origin.x, origin.y, origin.z);
    sim.launch(vx, vy, vz, spinX, spinY, spinZ, origin.z >= 0 ? 1 : 2, SHOT_TYPES.SERVE);

    let ownBounced = false;
    let receiverLanded = false;
    let landX = sim.pos.x;
    let landZ = sim.pos.z;
    let netClearY = null;

    for (let s = 0; s < 190; s++) {
      const prevZ = sim.pos.z;
      events.length = 0;
      sim.substep(dt, events);
      for (let e = 0; e < events.length; e++) {
        const ev = events[e];
        if (ev.type === 'table_bounce') {
          if (ev.z * origin.z > 0) {
            ownBounced = true;
          } else if (ownBounced) {
            landX = ev.x;
            landZ = ev.z;
            receiverLanded = true;
          }
        }
      }

      if (netClearY === null && prevZ * sim.pos.z <= 0) {
        netClearY = sim.pos.y;
      }
      if (receiverLanded || sim.pos.y <= FLOOR_Y + 0.005) {
        if (!receiverLanded) {
          landX = sim.pos.x;
          landZ = sim.pos.z;
        }
        break;
      }
    }

    const totalFlightT = isShort ? 0.55 : 0.43;
    vx += (targetX - landX) / (totalFlightT * 1.1);

    if (!ownBounced) {
      vy -= 0.45;
    } else if (!receiverLanded) {
      if (Math.abs(landZ) < Math.abs(targetZ) || landZ * dirZ < 0) {
        vy -= 0.35;
        vz += dirZ * 0.65;
      } else {
        vz -= dirZ * 0.45;
      }
    } else {
      vz += (targetZ - landZ) / 0.45;
      if (netClearY !== null && netClearY < NET_TOP_Y + 0.035) {
        vy -= 0.25;
      }
    }
  }

  return {
    vx,
    vy,
    vz,
    speed: Math.hypot(vx, vy, vz),
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
