import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { PlayerAvatar } from '../src/entities/PlayerAvatar.js';
import { RACKET } from '../src/constants.js';

function ensureCanvasMock() {
  if (typeof globalThis.document !== 'undefined') return;
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  const ctx2d = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    createLinearGradient: grad,
    createRadialGradient: grad,
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: noop
  };
  globalThis.document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ctx2d
    })
  };
}

const _vTmp = new THREE.Vector3();

function computeMeshWorldYRange(mesh) {
  let minY = Infinity;
  let maxY = -Infinity;
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (mesh.isSkinnedMesh && typeof mesh.applyBoneTransform === 'function') {
      _vTmp.fromBufferAttribute(pos, i);
      mesh.applyBoneTransform(i, _vTmp);
      _vTmp.applyMatrix4(mesh.matrixWorld);
    } else {
      _vTmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    }
    if (!Number.isFinite(_vTmp.x) || !Number.isFinite(_vTmp.y) || !Number.isFinite(_vTmp.z)) {
      throw new Error(`Non-finite transformed vertex at index ${i}`);
    }
    if (_vTmp.y < minY) minY = _vTmp.y;
    if (_vTmp.y > maxY) maxY = _vTmp.y;
  }
  return { minY, maxY };
}

describe('PlayerAvatar Unified Skeleton & Anatomical Mesh Verification', () => {
  beforeAll(() => {
    ensureCanvasMock();
  });

  it('validates 17-bone skeleton hierarchy, normalized skin weights, and outward unit normals', () => {
    for (const playerId of [1, 2]) {
      const avatar = new PlayerAvatar(playerId);
      expect(avatar.bones.length).toBe(17);
      expect(avatar.skeleton.bones.length).toBe(17);

      const skinnedMeshes = [];
      avatar.root.traverse((obj) => {
        if (obj.isSkinnedMesh) skinnedMeshes.push(obj);
      });
      // Expect bodySkinned (skin+socks), jerseySkinned, shortsSkinned
      expect(skinnedMeshes.length).toBe(3);

      for (const sm of skinnedMeshes) {
        const geo = sm.geometry;
        const pos = geo.attributes.position;
        const norm = geo.attributes.normal;
        const si = geo.attributes.skinIndex;
        const sw = geo.attributes.skinWeight;

        expect(pos.count).toBeGreaterThan(200);
        expect(norm.count).toBe(pos.count);
        expect(si.count).toBe(pos.count);
        expect(sw.count).toBe(pos.count);

        for (let i = 0; i < pos.count; i++) {
          for (let k = 0; k < 4; k++) {
            const idx = si.array[i * 4 + k];
            const w = sw.array[i * 4 + k];
            if (idx < 0 || idx >= 17 || !Number.isFinite(w) || w < 0) {
              throw new Error(`Invalid bone weight/index at vertex ${i} slot ${k}: idx=${idx}, w=${w}`);
            }
          }
          const wSum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
          if (Math.abs(wSum - 1.0) > 1e-3) {
            throw new Error(`Weight sum ${wSum} !== 1 at vertex ${i}`);
          }

          const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
          if (Math.abs(nLen - 1.0) > 1e-2) {
            throw new Error(`Non-unit normal ${nLen} at vertex ${i}`);
          }
        }

        const idxAttr = geo.index;
        for (let i = 0; i < idxAttr.count; i++) {
          if (idxAttr.getX(i) >= pos.count) {
            throw new Error(`Out-of-bounds index ${idxAttr.getX(i)} >= ${pos.count}`);
          }
        }
      }
      avatar.dispose();
    }
  });

  it('keeps shoes above floor, bones unstretched, and racket locked to hand across all animations (P1 & P2)', () => {
    for (const playerId of [1, 2]) {
      const zSide = playerId === 1 ? 1.72 : -1.72;
      const forwardZ = playerId === 1 ? -1 : 1;
      const avatar = new PlayerAvatar(playerId);

      const scenarios = [
        {
          name: 'idle ready crouch',
          setup: () => {},
          pos: { x: 0, z: zSide },
          ball: new THREE.Vector3(0, 0.92, zSide + forwardZ * 1.1),
          racketTarget: new THREE.Vector3(playerId === 1 ? 0.25 : -0.25, 0.95, zSide + forwardZ * 0.35),
          racketNorm: new THREE.Vector3(0, 0.15, forwardZ),
          isServing: false,
          fh: true,
          isHop: false
        },
        {
          name: 'wide lateral sprint lunge',
          setup: () => {
            avatar.update(0.016, { x: -0.95, z: zSide }, new THREE.Vector3(-0.7, 0.88, zSide + forwardZ * 0.9), new THREE.Vector3(-0.6, 0.92, zSide + forwardZ * 0.35), new THREE.Vector3(0.2, 0.1, forwardZ), false, true);
          },
          pos: { x: 0.95, z: zSide + forwardZ * 0.2 },
          ball: new THREE.Vector3(0.85, 0.85, zSide + forwardZ * 0.8),
          racketTarget: new THREE.Vector3(1.12, 0.86, zSide + forwardZ * 0.55),
          racketNorm: new THREE.Vector3(-0.25, 0.2, forwardZ),
          isServing: false,
          fh: true,
          isHop: false
        },
        {
          name: 'split-step hop',
          setup: () => avatar.triggerSplitStep(),
          pos: { x: 0.1, z: zSide },
          ball: new THREE.Vector3(0, 1.0, 0),
          racketTarget: new THREE.Vector3(0.2, 0.98, zSide + forwardZ * 0.3),
          racketNorm: new THREE.Vector3(0, 0.18, forwardZ),
          isServing: false,
          fh: true,
          isHop: true
        },
        {
          name: 'serve toss',
          setup: () => avatar.triggerServeToss(),
          pos: { x: -0.35, z: zSide },
          ball: new THREE.Vector3(-0.35, 1.45, zSide + forwardZ * 0.3),
          racketTarget: new THREE.Vector3(0.18, 0.88, zSide + forwardZ * 0.25),
          racketNorm: new THREE.Vector3(-0.15, 0.3, forwardZ),
          isServing: true,
          fh: true,
          isHop: false
        },
        {
          name: 'forehand overhead smash',
          setup: () => {
            avatar.beginBackswing('smash', true, 0.14);
            avatar.update(0.08, { x: 0.3, z: zSide }, new THREE.Vector3(0.55, 1.32, zSide + forwardZ * 0.6), new THREE.Vector3(0.68, 1.24, zSide + forwardZ * 0.12), new THREE.Vector3(-0.35, -0.1, forwardZ), false, true);
            avatar.triggerSwing('smash', true, 0.20);
          },
          pos: { x: 0.3, z: zSide },
          ball: new THREE.Vector3(0.45, 1.22, zSide + forwardZ * 0.45),
          racketTarget: new THREE.Vector3(0.48, 1.22, zSide + forwardZ * 0.45),
          racketNorm: new THREE.Vector3(-0.15, -0.22, forwardZ),
          isServing: false,
          fh: true,
          isHop: false
        },
        {
          name: 'backhand chop',
          setup: () => {
            avatar.beginBackswing('chop', false, 0.16);
            avatar.update(0.08, { x: -0.25, z: zSide }, new THREE.Vector3(-0.3, 0.88, zSide + forwardZ * 0.6), new THREE.Vector3(-0.32, 0.86, zSide + forwardZ * 0.36), new THREE.Vector3(0.2, 0.45, forwardZ), false, false);
            avatar.triggerSwing('chop', false, 0.22);
          },
          pos: { x: -0.25, z: zSide },
          ball: new THREE.Vector3(-0.3, 0.86, zSide + forwardZ * 0.4),
          racketTarget: new THREE.Vector3(-0.28, 0.86, zSide + forwardZ * 0.4),
          racketNorm: new THREE.Vector3(0.1, 0.42, forwardZ),
          isServing: false,
          fh: false,
          isHop: false
        }
      ];

      const pSh = new THREE.Vector3();
      const pEl = new THREE.Vector3();
      const pWr = new THREE.Vector3();
      const bladePos = new THREE.Vector3();
      const bladeNorm = new THREE.Vector3();
      const pHead = new THREE.Vector3();

      for (const sc of scenarios) {
        sc.setup();
        for (let step = 0; step < 5; step++) {
          avatar.update(0.032, sc.pos, sc.ball, sc.racketTarget, sc.racketNorm, sc.isServing, sc.fh);
          avatar.skeleton.update();

          // Check upper & forearm segment lengths never stretch
          avatar.rightShoulder.getWorldPosition(pSh);
          avatar.rightElbow.getWorldPosition(pEl);
          avatar.rightWrist.getWorldPosition(pWr);
          expect(pSh.distanceTo(pEl)).toBeCloseTo(0.285, 3);
          expect(pEl.distanceTo(pWr)).toBeCloseTo(0.265, 3);

          // Check racket blade connects cleanly to hand grip
          avatar.getBladeWorldPose(bladePos, bladeNorm);
          expect(pWr.distanceTo(bladePos)).toBeCloseTo(RACKET.GRIP_OFFSET + 0.032, 3);
          expect(bladeNorm.length()).toBeCloseTo(1.0, 4);

          // Check realistic athlete height across deep squat to upright stance (~1.32..1.78 at head pivot)
          avatar.head.getWorldPosition(pHead);
          expect(pHead.y).toBeGreaterThan(1.32);
          expect(pHead.y).toBeLessThan(1.78);

          // Check shoes rest cleanly on floor (no underground dipping, no weird hover when not hopping)
          const lRange = computeMeshWorldYRange(avatar.leftShoe);
          const rRange = computeMeshWorldYRange(avatar.rightShoe);
          expect(lRange.minY).toBeGreaterThanOrEqual(-0.015);
          expect(rRange.minY).toBeGreaterThanOrEqual(-0.015);
          if (!sc.isHop) {
            const lowerShoeY = Math.min(lRange.minY, rRange.minY);
            expect(lowerShoeY).toBeLessThan(0.030);
          }

          // Check all skinned meshes transform validly without underground clipping
          avatar.root.traverse((obj) => {
            if (obj.isSkinnedMesh) {
              const range = computeMeshWorldYRange(obj);
              expect(range.minY).toBeGreaterThanOrEqual(0.03);
              expect(range.maxY).toBeLessThan(1.72);
            }
          });
        }
      }

      avatar.setGhostMode(true);
      expect(avatar.isGhostMode).toBe(true);
      avatar.setGhostMode(false);
      expect(avatar.isGhostMode).toBe(false);
      avatar.dispose();
    }
  });

  it('prevents arms, hands, and racket from intersecting chest, torso, pelvis, or head under extreme cross-body swings', () => {
    const _spineInv = new THREE.Matrix4();
    const _pelvisInv = new THREE.Matrix4();
    const _headInv = new THREE.Matrix4();
    const _lSh = new THREE.Vector3();
    const _lEl = new THREE.Vector3();
    const _lWr = new THREE.Vector3();
    const _rSh = new THREE.Vector3();
    const _rEl = new THREE.Vector3();
    const _rWr = new THREE.Vector3();
    const _blade = new THREE.Vector3();
    const _bladeNorm = new THREE.Vector3();
    const _pt = new THREE.Vector3();
    const _armDir = new THREE.Vector3();
    const _foreDir = new THREE.Vector3();

    const checkPointClearsBody = (worldPt, label) => {
      _pt.copy(worldPt).applyMatrix4(_spineInv);
      if (_pt.y > -0.30 && _pt.y < 0.18) {
        // Physical chest surface rx <= 0.172, rz <= 0.128 -> must stay strictly outside physical chest wall
        const dChest = Math.hypot(_pt.x / 0.168, _pt.z / 0.125);
        if (dChest < 1.0) {
          throw new Error(`${label} clipped inside chest/torso (dChest=${dChest.toFixed(3)}, loc=(${_pt.x.toFixed(3)},${_pt.y.toFixed(3)},${_pt.z.toFixed(3)}))`);
        }
      }
      _pt.copy(worldPt).applyMatrix4(_pelvisInv);
      if (_pt.y > -0.22 && _pt.y < 0.08) {
        const dPelvis = Math.hypot(_pt.x / 0.155, _pt.z / 0.115);
        if (dPelvis < 1.0) {
          throw new Error(`${label} clipped inside pelvis/shorts (dPelvis=${dPelvis.toFixed(3)}, loc=(${_pt.x.toFixed(3)},${_pt.y.toFixed(3)},${_pt.z.toFixed(3)}))`);
        }
      }
      _pt.copy(worldPt).applyMatrix4(_headInv);
      const dHead = _pt.length();
      if (dHead < 0.125) {
        throw new Error(`${label} clipped inside head (dHead=${dHead.toFixed(3)})`);
      }
    };

    for (const playerId of [1, 2]) {
      const zSide = playerId === 1 ? 1.72 : -1.72;
      const fwdZ = playerId === 1 ? -1 : 1;
      const dirFactor = playerId === 1 ? 1 : -1;
      const avatar = new PlayerAvatar(playerId);

      // Adversarial targets: straight through sternum, deep cross-body backhand, low jam chop, overhead smash windup
      const adversarialShots = [
        { name: 'cross-body chest jam backhand', pos: { x: 0, z: zSide }, target: new THREE.Vector3(-0.38 * dirFactor, 1.15, zSide + fwdZ * 0.04), mode: 'drive', fh: false },
        { name: 'torso-center jam block', pos: { x: 0, z: zSide }, target: new THREE.Vector3(0, 1.18, zSide), mode: 'drive', fh: false },
        { name: 'deep far-side forehand loop', pos: { x: 0.4, z: zSide }, target: new THREE.Vector3(-0.55 * dirFactor, 1.02, zSide + fwdZ * 0.25), mode: 'drive', fh: true },
        { name: 'low close-body hip chop', pos: { x: 0, z: zSide }, target: new THREE.Vector3(0.10 * dirFactor, 0.78, zSide - fwdZ * 0.05), mode: 'chop', fh: false },
        { name: 'high overhead smash', pos: { x: -0.2, z: zSide }, target: new THREE.Vector3(0.22 * dirFactor, 1.56, zSide + fwdZ * 0.15), mode: 'smash', fh: true }
      ];

      for (const shot of adversarialShots) {
        avatar.beginBackswing(shot.mode, shot.fh, 0.14);
        for (let k = 0; k < 4; k++) {
          avatar.update(0.035, shot.pos, shot.target, shot.target, new THREE.Vector3(0, 0.15, fwdZ), false, shot.fh);
        }
        avatar.triggerSwing(shot.mode, shot.fh, 0.20);
        for (let k = 0; k < 6; k++) {
          avatar.update(0.035, shot.pos, shot.target, shot.target, new THREE.Vector3(0, 0.15, fwdZ), false, shot.fh);
          avatar.skeleton.update();

          _spineInv.copy(avatar.spineUpper.matrixWorld).invert();
          _pelvisInv.copy(avatar.pelvis.matrixWorld).invert();
          _headInv.copy(avatar.head.matrixWorld).invert();

          avatar.leftShoulder.getWorldPosition(_lSh);
          avatar.leftElbow.getWorldPosition(_lEl);
          avatar.leftWrist.getWorldPosition(_lWr);
          avatar.rightShoulder.getWorldPosition(_rSh);
          avatar.rightElbow.getWorldPosition(_rEl);
          avatar.rightWrist.getWorldPosition(_rWr);
          avatar.getBladeWorldPose(_blade, _bladeNorm);

          // Sample elbow, forearm, wrist, and blade against physical body hulls
          checkPointClearsBody(_rEl, `P${playerId} ${shot.name} rElbow`);
          checkPointClearsBody(_rWr, `P${playerId} ${shot.name} rWrist`);
          checkPointClearsBody(_pt.lerpVectors(_rEl, _rWr, 0.5), `P${playerId} ${shot.name} rMidForearm`);
          checkPointClearsBody(_blade, `P${playerId} ${shot.name} blade`);

          checkPointClearsBody(_lEl, `P${playerId} ${shot.name} lElbow`);
          checkPointClearsBody(_lWr, `P${playerId} ${shot.name} lWrist`);
          checkPointClearsBody(_pt.lerpVectors(_lEl, _lWr, 0.5), `P${playerId} ${shot.name} lMidForearm`);

          // Sample actual sculpted left & right hand vertices against physical body hulls
          avatar.leftHand.traverse((child) => {
            if (child.isMesh) {
              const p = child.geometry.attributes.position;
              for (let vi = 0; vi < p.count; vi += 4) {
                _pt.fromBufferAttribute(p, vi).applyMatrix4(child.matrixWorld);
                checkPointClearsBody(_pt, `P${playerId} ${shot.name} leftHandVert`);
              }
            }
          });
          avatar.rightHand.traverse((child) => {
            if (child.isMesh) {
              const p = child.geometry.attributes.position;
              for (let vi = 0; vi < p.count; vi += 4) {
                _pt.fromBufferAttribute(p, vi).applyMatrix4(child.matrixWorld);
                checkPointClearsBody(_pt, `P${playerId} ${shot.name} rightHandVert`);
              }
            }
          });

          // Verify elbow interior angle stays >= 40 degrees (no forearm clipping bicep)
          _armDir.subVectors(_rSh, _rEl).normalize();
          _foreDir.subVectors(_rWr, _rEl).normalize();
          const elbowCos = _armDir.dot(_foreDir);
          expect(elbowCos).toBeLessThan(Math.cos(THREE.MathUtils.degToRad(40)));

          // Verify both wrists and ankles stay separated cleanly (zero crossed hands or overlapping feet)
          expect(_rWr.distanceTo(_lWr)).toBeGreaterThan(0.09);
          const lAnklePos = new THREE.Vector3();
          const rAnklePos = new THREE.Vector3();
          avatar.leftAnkle.getWorldPosition(lAnklePos);
          avatar.rightAnkle.getWorldPosition(rAnklePos);
          expect(lAnklePos.distanceTo(rAnklePos)).toBeGreaterThan(0.14);
        }
      }
      avatar.dispose();
    }
  });

  it('keeps free balance arm and bot hands naturally below chin/face level while tracking incoming ball trajectories', () => {
    const _lWr = new THREE.Vector3();
    const _rWr = new THREE.Vector3();
    const _head = new THREE.Vector3();
    const _blade = new THREE.Vector3();
    const _norm = new THREE.Vector3();

    for (const playerId of [1, 2]) {
      const zSide = playerId === 1 ? 1.70 : -1.70;
      const fwdZ = playerId === 1 ? -1 : 1;
      const avatar = new PlayerAvatar(playerId);

      // Idle ready, serve ready, and post-swing follow-through must NOT raise hands to face
      for (const isServing of [false, true]) {
        for (let f = 0; f < 20; f++) {
          avatar.update(
            1 / 60,
            { x: 0, z: zSide },
            new THREE.Vector3(0, 0.92, zSide + fwdZ * 1.2),
            new THREE.Vector3(playerId === 1 ? 0.18 : -0.18, 0.93, zSide + fwdZ * 0.35),
            new THREE.Vector3(0, 0.15, fwdZ),
            isServing,
            true
          );
        }
        avatar.leftWrist.getWorldPosition(_lWr);
        avatar.rightWrist.getWorldPosition(_rWr);
        avatar.head.getWorldPosition(_head);

        expect(_lWr.y).toBeLessThan(_head.y - 0.32);
        expect(_rWr.y).toBeLessThan(_head.y - 0.22);
      }

      // Moving ball laterally (-0.38 -> +0.38) shifts racket hand across X cleanly
      for (let f = 0; f < 18; f++) {
        avatar.update(
          1 / 60,
          { x: 0, z: zSide },
          new THREE.Vector3(-0.38, 0.90, zSide + fwdZ * 0.4),
          new THREE.Vector3(-0.38, 0.90, zSide + fwdZ * 0.4),
          new THREE.Vector3(0, 0.15, fwdZ),
          false,
          playerId === 2
        );
      }
      avatar.getBladeWorldPose(_blade, _norm);
      const leftX = _blade.x;

      for (let f = 0; f < 18; f++) {
        avatar.update(
          1 / 60,
          { x: 0, z: zSide },
          new THREE.Vector3(0.38, 0.96, zSide + fwdZ * 0.4),
          new THREE.Vector3(0.38, 0.96, zSide + fwdZ * 0.4),
          new THREE.Vector3(0, 0.15, fwdZ),
          false,
          playerId === 1
        );
      }
      avatar.getBladeWorldPose(_blade, _norm);
      expect(_blade.x - leftX).toBeGreaterThan(0.45);

      // Moving ball vertically (0.78 -> 1.24) drives vertical blade movement cleanly via knee crouch + arm IK
      const fhSideX = (playerId === 1 ? 1 : -1) * 0.24;
      for (let f = 0; f < 18; f++) {
        avatar.update(
          1 / 60,
          { x: 0, z: zSide },
          new THREE.Vector3(fhSideX, 0.78, zSide + fwdZ * 0.36),
          new THREE.Vector3(fhSideX, 0.78, zSide + fwdZ * 0.36),
          new THREE.Vector3(0, 0.15, fwdZ),
          false,
          true
        );
      }
      avatar.getBladeWorldPose(_blade, _norm);
      const lowY = _blade.y;

      for (let f = 0; f < 18; f++) {
        avatar.update(
          1 / 60,
          { x: 0, z: zSide },
          new THREE.Vector3(fhSideX, 1.24, zSide + fwdZ * 0.36),
          new THREE.Vector3(fhSideX, 1.24, zSide + fwdZ * 0.36),
          new THREE.Vector3(0, -0.1, fwdZ),
          false,
          true
        );
      }
      avatar.getBladeWorldPose(_blade, _norm);
      expect(_blade.y - lowY).toBeGreaterThan(0.32);

      avatar.dispose();
    }
  });

  it('maintains 60 FPS update budget for both avatars over 120 simulation frames', () => {
    const p1 = new PlayerAvatar(1);
    const p2 = new PlayerAvatar(2);
    const ball = new THREE.Vector3();
    const target1 = new THREE.Vector3();
    const target2 = new THREE.Vector3();
    const norm1 = new THREE.Vector3(0, 0.15, -1);
    const norm2 = new THREE.Vector3(0, 0.15, 1);

    const t0 = performance.now();
    for (let f = 0; f < 120; f++) {
      const s = Math.sin(f * 0.12);
      ball.set(s * 0.5, 0.9 + Math.abs(s) * 0.25, Math.cos(f * 0.08));
      target1.set(s * 0.6, 0.92, 1.45);
      target2.set(-s * 0.6, 0.92, -1.45);
      p1.update(1 / 60, { x: s * 0.5, z: 1.7 }, ball, target1, norm1, false, s >= 0);
      p2.update(1 / 60, { x: -s * 0.5, z: -1.7 }, ball, target2, norm2, false, s < 0);
    }
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(400);

    p1.dispose();
    p2.dispose();
  });
});
