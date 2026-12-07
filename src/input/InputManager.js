import { COURT } from '../constants.js';

export class InputManager {
  constructor(domElement) {
    this.domElement = domElement;
    this.keys = new Set();

    // Pointer / Mouse state (normalized -1..1 across canvas)
    this.pointerNormX = 0;
    this.pointerNormY = 0.15;
    this.pointerVelX = 0;
    this.pointerVelY = 0;
    this.smoothedVelX = 0;
    this.smoothedVelY = 0;
    this.lastPointerTime = performance.now();
    this.usePointerForP1 = true;

    // P1 action state
    this.p1Charge = 0;
    this.p1Charging = false;
    this.p1ChopHeld = false;
    this.p1SideSpinDir = 0;
    this.p1TriggerServe = false;
    this.p1QuickSmashPulse = 0;

    // P1 keyboard position fallback
    this.p1Pos = { x: 0, z: COURT.P1_READY_Z };

    // P2 keyboard position (Local 2P Multiplayer)
    this.p2Pos = { x: 0, z: COURT.P2_READY_Z };
    this.p2Charging = false;
    this.p2Charge = 0;
    this.p2ChopHeld = false;
    this.p2TriggerServe = false;
    this.p2QuickSmashPulse = 0;

    // Gate & global command callbacks
    this.canAcceptGameInput = () => true;
    this.onToggleCamera = null;
    this.onToggleMute = null;
    this.onTogglePause = null;
    this.onSkipReplay = null;

    this.bindEvents();
  }

  bindEvents() {
    this.handleMouseMove = (e) => {
      const rect = this.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
      const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
      const movedDist = Math.hypot(nx - this.pointerNormX, ny - this.pointerNormY);

      const now = performance.now();
      const dt = Math.max((now - this.lastPointerTime) / 1000, 0.004);
      this.pointerVelX = clamp((nx - this.pointerNormX) / dt, -8, 8);
      this.pointerVelY = clamp((ny - this.pointerNormY) / dt, -8, 8);
      this.pointerNormX = nx;
      this.pointerNormY = ny;
      this.lastPointerTime = now;

      if (this.usePointerForP1 || movedDist > 0.014) {
        this.usePointerForP1 = true;
      }
    };

    this.handleMouseDown = (e) => {
      if (!this.canAcceptGameInput()) return;
      if (e.button === 0) {
        this.p1Charging = true;
        this.p1TriggerServe = true;
        this.onSkipReplay?.();
      } else if (e.button === 2) {
        this.p1ChopHeld = true;
      }
    };

    this.handleMouseUp = (e) => {
      if (e.button === 0) {
        if (this.p1Charging) {
          this.p1QuickSmashPulse = Math.max(this.p1Charge, 0.45);
        }
        this.p1Charging = false;
      } else if (e.button === 2) {
        this.p1ChopHeld = false;
      }
    };

    this.handleContextMenu = (e) => {
      e.preventDefault();
    };

    this.handleTouchStart = (e) => {
      if (!this.canAcceptGameInput() || e.touches.length === 0) return;
      const t = e.touches[0];
      this.updatePointerFromClient(t.clientX, t.clientY);
      this.p1Charging = true;
      this.p1TriggerServe = true;
      this.onSkipReplay?.();
    };

    this.handleTouchMove = (e) => {
      if (e.touches.length === 0) return;
      const t = e.touches[0];
      this.updatePointerFromClient(t.clientX, t.clientY);
    };

    this.handleTouchEnd = () => {
      if (this.p1Charging) {
        this.p1QuickSmashPulse = Math.max(this.p1Charge, 0.4);
      }
      this.p1Charging = false;
    };

    this.handleKeyDown = (e) => {
      const code = e.code;

      if (code === 'KeyC' && !e.repeat) {
        this.onToggleCamera?.();
        return;
      }
      if (code === 'KeyM' && !e.repeat) {
        this.onToggleMute?.();
        return;
      }
      if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
        this.onTogglePause?.();
        return;
      }

      if (!this.canAcceptGameInput()) return;
      this.keys.add(code);

      if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') {
        this.usePointerForP1 = false;
      }

      if (code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          this.p1Charging = true;
          this.p1TriggerServe = true;
          this.onSkipReplay?.();
        }
      } else if (code === 'ShiftLeft' || code === 'KeyE') {
        this.p1ChopHeld = true;
      } else if (code === 'Enter' || code === 'Slash') {
        if (!e.repeat) {
          this.p2Charging = true;
          this.p2TriggerServe = true;
        }
      } else if (code === 'ShiftRight' || code === 'Period') {
        this.p2ChopHeld = true;
      }
    };

    this.handleKeyUp = (e) => {
      const code = e.code;
      this.keys.delete(code);

      if (code === 'Space') {
        if (this.p1Charging) {
          this.p1QuickSmashPulse = Math.max(this.p1Charge, 0.5);
        }
        this.p1Charging = false;
      } else if (code === 'ShiftLeft' || code === 'KeyE') {
        this.p1ChopHeld = false;
      } else if (code === 'Enter' || code === 'Slash') {
        if (this.p2Charging) {
          this.p2QuickSmashPulse = Math.max(this.p2Charge, 0.5);
        }
        this.p2Charging = false;
      } else if (code === 'ShiftRight' || code === 'Period') {
        this.p2ChopHeld = false;
      }
    };

    this.handleBlur = () => {
      this.resetTransientActions();
    };

    this.domElement.addEventListener('mousemove', this.handleMouseMove);
    this.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.domElement.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    this.domElement.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    this.domElement.addEventListener('touchend', this.handleTouchEnd);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  resetTransientActions() {
    this.keys.clear();
    this.p1Charging = false;
    this.p1Charge = 0;
    this.p1ChopHeld = false;
    this.p1TriggerServe = false;
    this.p1QuickSmashPulse = 0;
    this.p2Charging = false;
    this.p2Charge = 0;
    this.p2ChopHeld = false;
    this.p2TriggerServe = false;
    this.p2QuickSmashPulse = 0;
  }

  updatePointerFromClient(clientX, clientY) {
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(((clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    const now = performance.now();
    const dt = Math.max((now - this.lastPointerTime) / 1000, 0.008);
    this.pointerVelX = clamp((nx - this.pointerNormX) / dt, -8, 8);
    this.pointerVelY = clamp((ny - this.pointerNormY) / dt, -8, 8);
    this.pointerNormX = nx;
    this.pointerNormY = ny;
    this.lastPointerTime = now;
    this.usePointerForP1 = true;
  }

  update(dt, isMultiplayer) {
    const velDecay = Math.exp(-12 * dt);
    this.pointerVelX *= velDecay;
    this.pointerVelY *= velDecay;
    const velBlend = 1 - Math.exp(-20 * dt);
    this.smoothedVelX += (this.pointerVelX - this.smoothedVelX) * velBlend;
    this.smoothedVelY += (this.pointerVelY - this.smoothedVelY) * velBlend;

    if (this.p1Charging) {
      this.p1Charge = clamp(this.p1Charge + dt * 1.9, 0, 1);
    } else {
      this.p1Charge = Math.max(0, this.p1Charge - dt * 3.8);
    }
    this.p1QuickSmashPulse = Math.max(0, this.p1QuickSmashPulse - dt * 2.4);

    if (this.p2Charging) {
      this.p2Charge = clamp(this.p2Charge + dt * 1.9, 0, 1);
    } else {
      this.p2Charge = Math.max(0, this.p2Charge - dt * 3.8);
    }
    this.p2QuickSmashPulse = Math.max(0, this.p2QuickSmashPulse - dt * 2.4);

    this.p1SideSpinDir = (this.keys.has('KeyQ') ? -1 : 0) + (this.keys.has('KeyR') ? 1 : 0);

    // Responsive player positioning (zero sluggish input lag)
    if (this.usePointerForP1) {
      const targetX = this.pointerNormX * 1.25;
      const targetZ = clamp(COURT.P1_READY_Z + this.pointerNormY * 0.45, COURT.P1_MIN_Z, COURT.P1_MAX_Z);
      const blend = 1 - Math.exp(-32 * dt);
      this.p1Pos.x += (targetX - this.p1Pos.x) * blend;
      this.p1Pos.z += (targetZ - this.p1Pos.z) * blend;
    } else {
      const speed = 4.4;
      let moveX = 0;
      let moveZ = 0;
      if (this.keys.has('KeyA')) moveX -= 1;
      if (this.keys.has('KeyD')) moveX += 1;
      if (this.keys.has('KeyW')) moveZ -= 1;
      if (this.keys.has('KeyS')) moveZ += 1;
      if (moveX !== 0 || moveZ !== 0) {
        const len = Math.hypot(moveX, moveZ);
        this.p1Pos.x = clamp(this.p1Pos.x + (moveX / len) * speed * dt, COURT.PLAYER_MIN_X, COURT.PLAYER_MAX_X);
        this.p1Pos.z = clamp(this.p1Pos.z + (moveZ / len) * speed * dt, COURT.P1_MIN_Z, COURT.P1_MAX_Z);
      }
    }

    if (isMultiplayer) {
      const speed2 = 4.4;
      let m2x = 0;
      let m2z = 0;
      if (this.keys.has('ArrowLeft')) m2x -= 1;
      if (this.keys.has('ArrowRight')) m2x += 1;
      if (this.keys.has('ArrowUp')) m2z -= 1;
      if (this.keys.has('ArrowDown')) m2z += 1;
      if (m2x !== 0 || m2z !== 0) {
        const len = Math.hypot(m2x, m2z);
        this.p2Pos.x = clamp(this.p2Pos.x + (m2x / len) * speed2 * dt, COURT.PLAYER_MIN_X, COURT.PLAYER_MAX_X);
        this.p2Pos.z = clamp(this.p2Pos.z + (m2z / len) * speed2 * dt, COURT.P2_MIN_Z, COURT.P2_MAX_Z);
      }
    }
  }

  consumeServeTrigger(playerId) {
    if (playerId === 1 && this.p1TriggerServe) {
      this.p1TriggerServe = false;
      return true;
    }
    if (playerId === 2 && this.p2TriggerServe) {
      this.p2TriggerServe = false;
      return true;
    }
    return false;
  }

  getP1ShotIntent() {
    const flickIntensity = clamp(Math.hypot(this.smoothedVelX, this.smoothedVelY) / 3.5, 0, 1);
    const power = clamp(Math.max(this.p1Charge, this.p1QuickSmashPulse, flickIntensity * 0.85), 0, 1);
    const aimBiasX = clamp(this.pointerNormX * 0.65 + this.smoothedVelX * 0.14, -0.72, 0.72);
    const aimDepth = clamp(-this.pointerNormY * 0.35 + 0.88, 0.45, 1.25);

    return {
      power,
      isChop: this.p1ChopHeld,
      isSmashRequested: power > 0.58 || this.smoothedVelY < -2.4,
      sideSpin: clamp(this.p1SideSpinDir * 55 + this.smoothedVelX * -14, -75, 75),
      aimX: aimBiasX,
      aimZ: -aimDepth,
    };
  }

  getP2ShotIntent() {
    const power = clamp(Math.max(this.p2Charge, this.p2QuickSmashPulse), 0, 1);
    let aimX = 0;
    if (this.keys.has('ArrowLeft')) aimX -= 0.55;
    if (this.keys.has('ArrowRight')) aimX += 0.55;

    return {
      power,
      isChop: this.p2ChopHeld,
      isSmashRequested: power > 0.52,
      sideSpin: aimX * -35,
      aimX,
      aimZ: 0.92,
    };
  }

  dispose() {
    this.domElement.removeEventListener('mousemove', this.handleMouseMove);
    this.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.domElement.removeEventListener('touchstart', this.handleTouchStart);
    this.domElement.removeEventListener('touchmove', this.handleTouchMove);
    this.domElement.removeEventListener('touchend', this.handleTouchEnd);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
