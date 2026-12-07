import * as THREE from 'three';
import { CAMERA_PRESETS, TABLE } from '../constants.js';

const REPLAY_BUFFER_SIZE = 240; // ~4 seconds at 60Hz

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();

function createSnapshot() {
  return {
    ballX: 0,
    ballY: 1,
    ballZ: 0,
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
  };
}

export class CameraDirector {
  constructor(camera) {
    this.camera = camera;
    this.presetIndex = 0;
    this.preset = CAMERA_PRESETS[0].id;

    this.currentPos = new THREE.Vector3(2.35, 1.62, 2.55);
    this.currentLook = new THREE.Vector3(-0.35, 0.86, 0.25);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.shakeIntensity = 0;

    // Replay ring buffer (pre-allocated slots, zero runtime GC)
    this.ring = Array.from({ length: REPLAY_BUFFER_SIZE }, createSnapshot);
    this.ringHead = 0;
    this.ringCount = 0;

    this.replayActive = false;
    this.replayFrames = Array.from({ length: REPLAY_BUFFER_SIZE }, createSnapshot);
    this.replayLength = 0;
    this.replaySnap = createSnapshot();
    this.replayCursor = 0;
    this.replaySpeed = 0.30;
    this.replayLabel = '';
    this.replayHighlightPoint = new THREE.Vector3(0, TABLE.HEIGHT + 0.15, 0);
  }

  setPreset(presetId) {
    const idx = CAMERA_PRESETS.findIndex((p) => p.id === presetId);
    if (idx !== -1) {
      this.presetIndex = idx;
      this.preset = presetId;
    }
    return this.getPresetInfo();
  }

  cyclePreset() {
    this.presetIndex = (this.presetIndex + 1) % CAMERA_PRESETS.length;
    this.preset = CAMERA_PRESETS[this.presetIndex].id;
    return this.getPresetInfo();
  }

  getPresetInfo() {
    return CAMERA_PRESETS[this.presetIndex];
  }

  triggerShake(intensity) {
    this.shakeIntensity = Math.min(0.032, Math.max(this.shakeIntensity, intensity));
  }

  clearReplayHistory() {
    this.ringHead = 0;
    this.ringCount = 0;
  }

  recordSnapshot(data) {
    if (this.replayActive) return;
    const slot = this.ring[this.ringHead];
    Object.assign(slot, data);
    this.ringHead = (this.ringHead + 1) % REPLAY_BUFFER_SIZE;
    if (this.ringCount < REPLAY_BUFFER_SIZE) this.ringCount += 1;
  }

  startReplay(label, focusPoint = null, clipSeconds = 2.15) {
    const neededFrames = Math.min(this.ringCount, Math.round(clipSeconds * 60));
    if (neededFrames < 25) return false;

    this.replayLength = neededFrames;
    const startIdx = (this.ringHead - neededFrames + REPLAY_BUFFER_SIZE) % REPLAY_BUFFER_SIZE;
    for (let i = 0; i < neededFrames; i++) {
      const idx = (startIdx + i) % REPLAY_BUFFER_SIZE;
      Object.assign(this.replayFrames[i], this.ring[idx]);
    }

    this.replayActive = true;
    this.replayCursor = 0;
    this.replayLabel = label;
    if (focusPoint) {
      this.replayHighlightPoint.set(focusPoint.x, Math.max(TABLE.HEIGHT + 0.1, focusPoint.y), focusPoint.z);
    } else {
      const last = this.replayFrames[this.replayLength - 1];
      this.replayHighlightPoint.set(last.ballX, Math.max(TABLE.HEIGHT + 0.12, last.ballY), last.ballZ);
    }
    return true;
  }

  stopReplay() {
    this.replayActive = false;
    this.replayLength = 0;
    this.replayCursor = 0;
  }

  /**
   * Advances slow-motion replay and returns interpolated state snapshot (zero GC) or null when finished.
   */
  updateReplay(dt) {
    if (!this.replayActive || this.replayLength < 2) return null;

    this.replayCursor += dt * 60 * this.replaySpeed;
    if (this.replayCursor >= this.replayLength - 1) {
      this.stopReplay();
      return null;
    }

    const i0 = Math.floor(this.replayCursor);
    const i1 = Math.min(i0 + 1, this.replayLength - 1);
    const alpha = this.replayCursor - i0;
    const a = this.replayFrames[i0];
    const b = this.replayFrames[i1];

    const progress = this.replayCursor / (this.replayLength - 1);
    const angle = -0.65 + progress * 1.15;
    const radius = 2.05 - Math.sin(progress * Math.PI) * 0.35;

    const bx = lerp(a.ballX, b.ballX, alpha);
    const by = lerp(a.ballY, b.ballY, alpha);
    const bz = lerp(a.ballZ, b.ballZ, alpha);

    _desiredPos.set(
      Math.sin(angle) * radius + bx * 0.3,
      1.32 + Math.sin(progress * Math.PI) * 0.25,
      Math.cos(angle) * radius * 0.85 + bz * 0.25
    );
    _desiredLook.set(bx * 0.65, Math.max(TABLE.HEIGHT + 0.08, by * 0.85), bz * 0.65);

    const camBlend = 1 - Math.exp(-9 * dt);
    this.currentPos.lerp(_desiredPos, camBlend);
    this.currentLook.lerp(_desiredLook, camBlend);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    const out = this.replaySnap;
    out.ballX = bx;
    out.ballY = by;
    out.ballZ = bz;
    out.ballQx = lerp(a.ballQx, b.ballQx, alpha);
    out.ballQy = lerp(a.ballQy, b.ballQy, alpha);
    out.ballQz = lerp(a.ballQz, b.ballQz, alpha);
    out.ballQw = lerp(a.ballQw, b.ballQw, alpha);
    out.p1X = lerp(a.p1X, b.p1X, alpha);
    out.p1Z = lerp(a.p1Z, b.p1Z, alpha);
    out.p1Rx = lerp(a.p1Rx, b.p1Rx, alpha);
    out.p1Ry = lerp(a.p1Ry, b.p1Ry, alpha);
    out.p1Rz = lerp(a.p1Rz, b.p1Rz, alpha);
    out.p1Nx = lerp(a.p1Nx, b.p1Nx, alpha);
    out.p1Ny = lerp(a.p1Ny, b.p1Ny, alpha);
    out.p1Nz = lerp(a.p1Nz, b.p1Nz, alpha);
    out.p1Fh = a.p1Fh;
    out.p2X = lerp(a.p2X, b.p2X, alpha);
    out.p2Z = lerp(a.p2Z, b.p2Z, alpha);
    out.p2Rx = lerp(a.p2Rx, b.p2Rx, alpha);
    out.p2Ry = lerp(a.p2Ry, b.p2Ry, alpha);
    out.p2Rz = lerp(a.p2Rz, b.p2Rz, alpha);
    out.p2Nx = lerp(a.p2Nx, b.p2Nx, alpha);
    out.p2Ny = lerp(a.p2Ny, b.p2Ny, alpha);
    out.p2Nz = lerp(a.p2Nz, b.p2Nz, alpha);
    out.p2Fh = a.p2Fh;
    return out;
  }

  updateLive(dt, ballPos, p1Pos, isServing) {
    if (this.replayActive) return;

    const bx = THREE.MathUtils.clamp(ballPos.x, -1.6, 1.6);
    const bz = THREE.MathUtils.clamp(ballPos.z, -2.1, 2.1);

    if (this.preset === 'behind') {
      _desiredPos.set(
        p1Pos.x * 0.36 - 0.24 + bx * 0.14,
        1.94 + (isServing ? -0.06 : 0),
        3.04 + (isServing ? -0.14 : 0)
      );
      _desiredLook.set(bx * 0.32, 0.82, -0.32 + bz * 0.08);
    } else if (this.preset === 'broadcast') {
      _desiredPos.set(2.45 + bx * 0.12, 2.02, 2.18 + bz * 0.15);
      _desiredLook.set(bx * 0.25, 0.82, bz * 0.22);
    } else if (this.preset === 'sideline') {
      _desiredPos.set(2.42, 1.24, bz * 0.38);
      _desiredLook.set(0, 0.86, bz * 0.32);
    } else {
      // 'dynamic'
      const zoomPush = isServing ? -0.38 : Math.abs(bz) * 0.08;
      _desiredPos.set(
        bx * 0.42 + p1Pos.x * 0.28,
        1.52 + (ballPos.y - TABLE.HEIGHT) * 0.18,
        2.82 + zoomPush
      );
      _desiredLook.set(bx * 0.48, 0.84 + (ballPos.y - TABLE.HEIGHT) * 0.22, bz * 0.25 - 0.32);
    }

    const camBlend = 1 - Math.exp(-7.5 * dt);
    this.currentPos.lerp(_desiredPos, camBlend);
    this.currentLook.lerp(_desiredLook, camBlend);

    this.camera.position.copy(this.currentPos);

    if (this.shakeIntensity > 0.0005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-16 * dt);
    }

    this.camera.lookAt(this.currentLook);
  }

  /**
   * Smooth live arena showcase camera for the pre-match landing screen.
   * Frames the table and players gracefully on the right side of wide screens.
   */
  updateMenuShowcase(dt, elapsed, aspect = 1.6) {
    const angle = 0.74 + Math.sin(elapsed * 0.22) * 0.26;
    const radius = 3.45;
    const camX = Math.sin(angle) * radius;
    const camZ = Math.cos(angle) * radius;
    const camY = 1.58 + Math.sin(elapsed * 0.30) * 0.08;

    // Offset look target slightly left in view on desktop so table sits clearly beside left landing panel
    const sideShift = aspect > 1.1 ? 0.44 : 0.0;
    const rightX = Math.cos(angle);
    const rightZ = -Math.sin(angle);

    _desiredPos.set(camX, camY, camZ);
    _desiredLook.set(-rightX * sideShift, 0.88, -rightZ * sideShift);

    const blend = 1 - Math.exp(-3.5 * dt);
    this.currentPos.lerp(_desiredPos, blend);
    this.currentLook.lerp(_desiredLook, blend);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
