import * as THREE from 'three';
import { BALL, SHOT_TYPES, TABLE } from '../constants.js';
import { createBallTexture } from '../scene/ProceduralTextures.js';

const TRAIL_SEGMENTS = 20;
const _spinAxis = new THREE.Vector3();
const _spinQuat = new THREE.Quaternion();
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _side = new THREE.Vector3();
const _camDir = new THREE.Vector3();

export class BallEffects {
  constructor(scene) {
    this.scene = scene;

    // 3D ITTF 40+ ABS Ball Mesh
    const ballGeo = new THREE.SphereGeometry(BALL.RADIUS, 28, 24);
    const ballTex = createBallTexture('#f5f3ec');
    this.ballMat = new THREE.MeshPhysicalMaterial({
      map: ballTex,
      roughness: 0.30,
      metalness: 0.02,
      clearcoat: 0.32,
      clearcoatRoughness: 0.28,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, this.ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    scene.add(this.ballMesh);

    // Subtle table surface contact shadow for crisp 3D height perception
    const shadowGeo = new THREE.CircleGeometry(BALL.RADIUS * 1.4, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      color: 0x050608,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    this.contactShadow.position.y = TABLE.HEIGHT + 0.0015;
    scene.add(this.contactShadow);

    // Restrained realistic motion trail (subtle ivory streak on fast shots)
    this.trailHistory = Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3());
    this.trailActiveCount = 0;

    const vertCount = TRAIL_SEGMENTS * 2;
    this.trailPositions = new Float32Array(vertCount * 3);
    this.trailColors = new Float32Array(vertCount * 4);
    const indices = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(this.trailColors, 4));
    trailGeo.setIndex(indices);

    this.trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.trailMesh = new THREE.Mesh(trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    scene.add(this.trailMesh);

    // Subtle pooled bounce marker rings
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.012, 0.022, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe5e7eb,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, mat, age: 0, life: 0.28, active: false });
    }
  }

  setBallColor(theme = 'white') {
    const oldMap = this.ballMat.map;
    this.ballMat.map = createBallTexture(theme === 'orange' ? '#ea7c30' : '#f5f3ec');
    this.ballMat.needsUpdate = true;
    oldMap?.dispose();
  }

  clearTrail(pos) {
    this.trailActiveCount = 0;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      this.trailHistory[i].set(pos.x, pos.y, pos.z);
    }
    this.trailMesh.visible = false;
  }

  spawnImpactRing(x, y, z, colorHex = 0xe5e7eb, scale = 0.9) {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) {
        r.active = true;
        r.age = 0;
        r.life = 0.26;
        r.maxScale = 1.9 * scale;
        r.mat.color.setHex(colorHex);
        r.mat.opacity = 0.34;
        r.mesh.position.set(x, y + 0.002, z);
        r.mesh.scale.setScalar(0.5);
        r.mesh.visible = true;
        return;
      }
    }
  }

  update(dt, ball, camera, isReplay = false) {
    this.ballMesh.position.set(ball.pos.x, ball.pos.y, ball.pos.z);

    const spinMag = Math.hypot(ball.spin.x, ball.spin.y, ball.spin.z);
    if (!isReplay && spinMag > 0.05 && ball.active) {
      _spinAxis.set(ball.spin.x, ball.spin.y, ball.spin.z).divideScalar(spinMag);
      _spinQuat.setFromAxisAngle(_spinAxis, spinMag * dt);
      this.ballMesh.quaternion.premultiply(_spinQuat);
    }

    const overTable =
      Math.abs(ball.pos.x) <= TABLE.HALF_WIDTH + 0.05 &&
      Math.abs(ball.pos.z) <= TABLE.HALF_LENGTH + 0.05 &&
      ball.pos.y >= TABLE.HEIGHT;

    if (overTable) {
      const h = Math.max(0, ball.pos.y - TABLE.HEIGHT - BALL.RADIUS);
      const fade = THREE.MathUtils.clamp(1 - h / 1.1, 0.08, 1);
      this.contactShadow.visible = true;
      this.contactShadow.position.set(ball.pos.x, TABLE.HEIGHT + 0.0018, ball.pos.z);
      this.contactShadow.scale.setScalar(0.85 + h * 1.15);
      this.contactShadowMat.opacity = 0.40 * fade;
    } else {
      this.contactShadow.visible = false;
    }

    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
    if (ball.active && speed > 9.5) {
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
        this.trailHistory[i].copy(this.trailHistory[i - 1]);
      }
      this.trailHistory[0].set(ball.pos.x, ball.pos.y, ball.pos.z);
      this.trailActiveCount = Math.min(this.trailActiveCount + 1, TRAIL_SEGMENTS);
    } else {
      this.trailActiveCount = Math.max(0, this.trailActiveCount - 2);
    }

    if (this.trailActiveCount >= 2 && speed > 10.0) {
      this.trailMesh.visible = true;
      const isSmash = ball.lastShotType === SHOT_TYPES.SMASH || speed > 22;
      const rCol = isSmash ? 0.98 : 0.95;
      const gCol = isSmash ? 0.85 : 0.95;
      const bCol = isSmash ? 0.65 : 0.93;
      const baseAlpha = THREE.MathUtils.clamp((speed - 9.5) / 22, 0.06, 0.22);

      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        const idx = Math.min(i, this.trailActiveCount - 1);
        _pA.copy(this.trailHistory[idx]);
        if (idx < this.trailActiveCount - 1) {
          _pB.copy(this.trailHistory[idx + 1]);
          _tangent.subVectors(_pA, _pB);
        } else {
          _pB.copy(this.trailHistory[Math.max(0, idx - 1)]);
          _tangent.subVectors(_pB, _pA);
        }
        if (_tangent.lengthSq() < 1e-6) _tangent.set(0, 0, 1);
        _tangent.normalize();

        _camDir.subVectors(camera.position, _pA).normalize();
        _side.crossVectors(_tangent, _camDir).normalize();

        const t = 1 - i / (TRAIL_SEGMENTS - 1);
        const halfW = BALL.RADIUS * 0.55 * t;

        const vIdx = i * 6;
        this.trailPositions[vIdx] = _pA.x + _side.x * halfW;
        this.trailPositions[vIdx + 1] = _pA.y + _side.y * halfW;
        this.trailPositions[vIdx + 2] = _pA.z + _side.z * halfW;
        this.trailPositions[vIdx + 3] = _pA.x - _side.x * halfW;
        this.trailPositions[vIdx + 4] = _pA.y - _side.y * halfW;
        this.trailPositions[vIdx + 5] = _pA.z - _side.z * halfW;

        const alpha = baseAlpha * t * t;
        const cIdx = i * 8;
        this.trailColors[cIdx] = rCol;
        this.trailColors[cIdx + 1] = gCol;
        this.trailColors[cIdx + 2] = bCol;
        this.trailColors[cIdx + 3] = alpha;
        this.trailColors[cIdx + 4] = rCol;
        this.trailColors[cIdx + 5] = gCol;
        this.trailColors[cIdx + 6] = bCol;
        this.trailColors[cIdx + 7] = alpha;
      }

      this.trailMesh.geometry.attributes.position.needsUpdate = true;
      this.trailMesh.geometry.attributes.color.needsUpdate = true;
    } else {
      this.trailMesh.visible = false;
    }

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      const p = r.age / r.life;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const s = 0.6 + p * r.maxScale;
        r.mesh.scale.setScalar(s);
        r.mat.opacity = 0.34 * (1 - p);
      }
    }
  }

  dispose() {
    this.ballMesh.geometry.dispose();
    this.ballMat.map?.dispose();
    this.ballMat.dispose();
    this.contactShadow.geometry.dispose();
    this.contactShadowMat.dispose();
    this.trailMesh.geometry.dispose();
    this.trailMat.dispose();
    if (this.rings.length > 0) {
      this.rings[0].mesh.geometry.dispose();
      for (const r of this.rings) r.mat.dispose();
    }
  }
}
