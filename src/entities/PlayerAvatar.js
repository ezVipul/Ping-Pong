import * as THREE from 'three';
import { RACKET } from '../constants.js';
import { createRacketMesh } from './RacketMesh.js';
import {
  createJerseyTexture,
  createShortsTexture,
  createFabricBumpTexture,
  createFaceTexture,
  createHairTexture,
  createSkinTexture,
  createCourtShoeTexture
} from '../scene/ProceduralTextures.js';

// Anatomical skeletal rig proportions (1.78m athletic table tennis player)
const ANAT = {
  PELVIS_Y: 0.922,
  SPINE_LOW_Y: 1.035,
  SPINE_HIGH_Y: 1.245,
  SHOULDER_Y: 1.425,
  NECK_Y: 1.495,
  HEAD_Y: 1.592,
  HIP_Y: 0.902,
  HIP_X: 0.094,
  KNEE_Y: 0.482,
  ANKLE_Y: 0.072,
  THIGH_LEN: 0.420,
  SHIN_LEN: 0.410,
  SHOE_SOLE_DROP: 0.072,
  SHOULDER_X: 0.185,
  SHOULDER_Z: 0.010,
  UPPER_ARM_LEN: 0.285,
  FOREARM_LEN: 0.265,
  ARM_A_ANGLE: THREE.MathUtils.degToRad(36),
  WRIST_TO_RACKET_ORIGIN: 0.032
};

const ARM_COS = Math.cos(ANAT.ARM_A_ANGLE);
const ARM_SIN = Math.sin(ANAT.ARM_A_ANGLE);

const BONE = {
  PELVIS: 0,
  SPINE_LOW: 1,
  SPINE_HIGH: 2,
  NECK: 3,
  HEAD: 4,
  L_SHOULDER: 5,
  L_ELBOW: 6,
  L_WRIST: 7,
  R_SHOULDER: 8,
  R_ELBOW: 9,
  R_WRIST: 10,
  L_HIP: 11,
  L_KNEE: 12,
  L_ANKLE: 13,
  R_HIP: 14,
  R_KNEE: 15,
  R_ANKLE: 16
};

// Pre-allocated scratch math objects (zero per-frame GC allocation)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _wristTargetWorld = new THREE.Vector3();
const _elbowWorld = new THREE.Vector3();
const _racketNormal = new THREE.Vector3();
const _racketUp = new THREE.Vector3();
const _racketRight = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _side = new THREE.Vector3();
const _bendDir = new THREE.Vector3();
const _hingeTarget = new THREE.Vector3();
const _lTargetElbow = new THREE.Vector3();
const _lTargetWrist = new THREE.Vector3();
const _lShoulderPos = new THREE.Vector3();
const _lElbowWorld = new THREE.Vector3();
const _lWristWorld = new THREE.Vector3();
const _swingTarget = new THREE.Vector3();
const _midArm = new THREE.Vector3();
const _rWristCurrent = new THREE.Vector3();
const _bladeCheckPt = new THREE.Vector3();
const _ab0 = new THREE.Vector3();
const _ab1 = new THREE.Vector3();
const _ab2 = new THREE.Vector3();
const _ab3 = new THREE.Vector3();
const _ab4 = new THREE.Vector3();
const _abSide = new THREE.Vector3();
const _pb0 = new THREE.Vector3();

const _quat0 = new THREE.Quaternion();
const _quat1 = new THREE.Quaternion();
const _parentInvQuat = new THREE.Quaternion();
const _abParentInv = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _abMat4 = new THREE.Matrix4();
const _spineUpperMat = new THREE.Matrix4();
const _spineUpperInv = new THREE.Matrix4();
const _pelvisMat = new THREE.Matrix4();
const _pelvisInv = new THREE.Matrix4();
const _headMat = new THREE.Matrix4();
const _headInv = new THREE.Matrix4();

const _rArmBindDir = new THREE.Vector3(ARM_COS, -ARM_SIN, 0).normalize();
const _lArmBindDir = new THREE.Vector3(-ARM_COS, -ARM_SIN, 0).normalize();
const _rBindHingeAxis = new THREE.Vector3(ARM_SIN, ARM_COS, 0).normalize();
const _rBindFrontNormal = new THREE.Vector3(0, 0, -1);
const _lBindHingeAxis = new THREE.Vector3(-ARM_SIN, ARM_COS, 0).normalize();
const _lBindFrontNormal = new THREE.Vector3(0, 0, -1);

/**
 * Helper to accumulate indexed triangle rings with smooth 4-bone skinning weights
 * into a single continuous BufferGeometry.
 */
class SkinnedMeshBuilder {
  constructor() {
    this.positions = [];
    this.uvs = [];
    this.skinIndices = [];
    this.skinWeights = [];
    this.indices = [];
    this.seamPairs = [];
    this.groups = [];
  }

  vertexCount() {
    return this.positions.length / 3;
  }

  /**
   * Append a lofted tube of elliptical/sculpted rings.
   * For outward normals, each ring frame (U, V) paired with axis tangent T must obey U x V = T.
   */
  appendLoft(rings, materialIndex = 0, capBottom = false, capTop = false) {
    const startIdxOffset = this.indices.length;
    const baseVertex = this.vertexCount();
    const ringLen = rings[0].pts.length;

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const rowStart = this.vertexCount();
      for (let j = 0; j < ringLen; j++) {
        const p = ring.pts[j];
        this.positions.push(p.x, p.y, p.z);
        this.uvs.push(p.u, p.v);

        let w0 = p.w[0] || 0;
        let w1 = p.w[1] || 0;
        let w2 = p.w[2] || 0;
        let w3 = p.w[3] || 0;
        const wSum = w0 + w1 + w2 + w3 || 1;
        w0 /= wSum;
        w1 /= wSum;
        w2 /= wSum;
        w3 /= wSum;

        this.skinIndices.push(p.b[0] || 0, p.b[1] || 0, p.b[2] || 0, p.b[3] || 0);
        this.skinWeights.push(w0, w1, w2, w3);
      }
      // Track wrapped seam vertices so normals can be welded cleanly after computation
      if (ring.wrapSeam !== false) {
        this.seamPairs.push([rowStart, rowStart + ringLen - 1]);
      }
    }

    for (let r = 0; r < rings.length - 1; r++) {
      const rowA = baseVertex + r * ringLen;
      const rowB = baseVertex + (r + 1) * ringLen;
      for (let j = 0; j < ringLen - 1; j++) {
        const a00 = rowA + j;
        const a01 = rowA + j + 1;
        const a10 = rowB + j;
        const a11 = rowB + j + 1;
        this.indices.push(a00, a01, a11);
        this.indices.push(a00, a11, a10);
      }
    }

    if (capBottom && rings.length > 0) {
      const firstRing = rings[0];
      const cIdx = this.vertexCount();
      let cx = 0;
      let cy = 0;
      let cz = 0;
      const segs = ringLen - 1;
      for (let j = 0; j < segs; j++) {
        cx += firstRing.pts[j].x;
        cy += firstRing.pts[j].y;
        cz += firstRing.pts[j].z;
      }
      cx /= segs;
      cy /= segs;
      cz /= segs;
      const p0 = firstRing.pts[0];
      this.positions.push(cx, cy, cz);
      this.uvs.push(0.5, p0.v);
      this.skinIndices.push(p0.b[0] || 0, p0.b[1] || 0, p0.b[2] || 0, p0.b[3] || 0);
      const wSum = (p0.w[0] + p0.w[1] + p0.w[2] + p0.w[3]) || 1;
      this.skinWeights.push(p0.w[0] / wSum, p0.w[1] / wSum, p0.w[2] / wSum, p0.w[3] / wSum);

      for (let j = 0; j < segs; j++) {
        this.indices.push(cIdx, baseVertex + j + 1, baseVertex + j);
      }
    }

    if (capTop && rings.length > 0) {
      const lastRing = rings[rings.length - 1];
      const topRow = baseVertex + (rings.length - 1) * ringLen;
      const cIdx = this.vertexCount();
      let cx = 0;
      let cy = 0;
      let cz = 0;
      const segs = ringLen - 1;
      for (let j = 0; j < segs; j++) {
        cx += lastRing.pts[j].x;
        cy += lastRing.pts[j].y;
        cz += lastRing.pts[j].z;
      }
      cx /= segs;
      cy /= segs;
      cz /= segs;
      const p0 = lastRing.pts[0];
      this.positions.push(cx, cy, cz);
      this.uvs.push(0.5, p0.v);
      this.skinIndices.push(p0.b[0] || 0, p0.b[1] || 0, p0.b[2] || 0, p0.b[3] || 0);
      const wSum = (p0.w[0] + p0.w[1] + p0.w[2] + p0.w[3]) || 1;
      this.skinWeights.push(p0.w[0] / wSum, p0.w[1] / wSum, p0.w[2] / wSum, p0.w[3] / wSum);

      for (let j = 0; j < segs; j++) {
        this.indices.push(cIdx, topRow + j, topRow + j + 1);
      }
    }

    this.groups.push({
      start: startIdxOffset,
      count: this.indices.length - startIdxOffset,
      materialIndex
    });
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeights, 4));
    geo.setIndex(this.indices);

    // Coalesce contiguous same-material groups
    let curGroup = null;
    for (const g of this.groups) {
      if (curGroup && curGroup.materialIndex === g.materialIndex && curGroup.start + curGroup.count === g.start) {
        curGroup.count += g.count;
      } else {
        if (curGroup) geo.addGroup(curGroup.start, curGroup.count, curGroup.materialIndex);
        curGroup = { ...g };
      }
    }
    if (curGroup) geo.addGroup(curGroup.start, curGroup.count, curGroup.materialIndex);

    geo.computeVertexNormals();
    const normAttr = geo.getAttribute('normal');
    for (const [a, b] of this.seamPairs) {
      const nx = normAttr.getX(a) + normAttr.getX(b);
      const ny = normAttr.getY(a) + normAttr.getY(b);
      const nz = normAttr.getZ(a) + normAttr.getZ(b);
      const len = Math.hypot(nx, ny, nz) || 1;
      normAttr.setXYZ(a, nx / len, ny / len, nz / len);
      normAttr.setXYZ(b, nx / len, ny / len, nz / len);
    }
    normAttr.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * Generates an axial vertical ring (U = -Z, V = -X, U x V = +Y)
 * so u=0 front (-Z), u=0.25 left (-X), u=0.5 back (+Z), u=0.75 right (+X).
 */
function makeVerticalRing(cx, y, cz, rx, rz, v, b, w, radialSegs = 24, sculptFn = null) {
  const pts = [];
  for (let j = 0; j <= radialSegs; j++) {
    const u = j / radialSegs;
    const th = u * Math.PI * 2;
    const s = Math.sin(th);
    const c = Math.cos(th);
    let lx = -s * rx;
    let lz = -c * rz;
    if (sculptFn) {
      const mod = sculptFn(th, lx, lz);
      lx = mod.x;
      lz = mod.z;
    }
    pts.push({ x: cx + lx, y, z: cz + lz, u, v, b, w });
  }
  return { pts, wrapSeam: true };
}

/**
 * Generates an oriented limb ring around an arbitrary spine point C with basis (T, U, V), U x V = T.
 */
function makeOrientedRing(center, axisU, axisV, rx, rz, uMin, uMax, v, b, w, radialSegs = 18) {
  const pts = [];
  for (let j = 0; j <= radialSegs; j++) {
    const frac = j / radialSegs;
    const th = frac * Math.PI * 2;
    const c = Math.cos(th) * rx;
    const s = Math.sin(th) * rz;
    pts.push({
      x: center.x + axisU.x * c + axisV.x * s,
      y: center.y + axisU.y * c + axisV.y * s,
      z: center.z + axisU.z * c + axisV.z * s,
      u: uMin + frac * (uMax - uMin),
      v,
      b,
      w
    });
  }
  return { pts, wrapSeam: true };
}

/** Smooth 0..1 interpolation curve */
function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Sculpted anatomical cranial geometry centered near (0,0,0) with UV front = -Z (u=0.75).
 */
function createSculptedHeadGeometry() {
  const geo = new THREE.SphereGeometry(0.105, 44, 34);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.105;
    const ny = y / 0.105;
    const nz = z / 0.105;

    // Human cranium vs jaw elongation
    x *= 0.875;
    y *= 1.11;
    z *= 0.99;

    // Taper lower jaw & project chin slightly forward
    if (ny < -0.1) {
      const jawT = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1 - jawT * 0.30;
      if (nz < 0) {
        z *= 1 - jawT * 0.14;
      } else {
        z *= 1 - jawT * 0.36;
      }
      // Defined athletic chin
      const chinW = Math.exp(-((nx * 3.4) ** 2 + ((ny + 0.72) * 3.6) ** 2));
      if (nz < 0) z -= 0.011 * chinW;
    }

    // Fuller occiput at back of skull
    if (nz > 0.15 && ny > -0.25) {
      z += 0.012 * nz * (1 - Math.abs(ny - 0.1) * 0.45);
    }

    // Subtle temple narrowing & zygomatic cheekbone contour
    if (ny > -0.15 && ny < 0.35 && nz < -0.1) {
      const templeW = Math.exp(-(((Math.abs(nx) - 0.78) * 3.2) ** 2 + ((ny - 0.18) * 3.5) ** 2));
      x *= 1 - 0.045 * templeW;
      const cheekW = Math.exp(-(((Math.abs(nx) - 0.56) * 3.2) ** 2 + ((ny + 0.08) * 4.0) ** 2));
      z -= 0.006 * cheekW;
    }

    // Integrated orbital eye sockets & brow ridge
    if (nz < -0.35) {
      const browW = Math.exp(-((nx * 2.2) ** 2 + ((ny - 0.14) * 5.2) ** 2));
      z -= 0.006 * browW;
      const eyeSocketW =
        Math.exp(-(((Math.abs(nx) - 0.34) * 5.0) ** 2 + ((ny - 0.01) * 6.0) ** 2));
      z += 0.005 * eyeSocketW;

      // Smoothly sculpted nasal bridge & tip directly from facial mesh
      const noseX = Math.exp(-((nx * 7.2) ** 2));
      const noseY = smoothstep(-0.34, -0.18, ny) * (1 - smoothstep(0.05, 0.22, ny));
      const tipProfile = Math.exp(-(((ny + 0.16) * 5.8) ** 2));
      z -= (0.011 * noseY + 0.006 * tipProfile) * noseX;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an anatomical contoured hair cap projected along the scalp surface
 * from upper cranium normals so it never floats or clips through the forehead.
 */
function createContouredHairGeometry(headGeo, style = 'athletic') {
  const geo = headGeo.clone();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const keepFaces = [];
  const index = geo.index;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);

    // Hair thickness envelope around crown, temples, and back nape (leaves face -Z cleanly clear)
    const crownMask = smoothstep(-0.018, 0.042, y);
    const backNapeMask = smoothstep(-0.025, 0.032, z) * smoothstep(-0.072, -0.020, y) * (1 - smoothstep(0.02, 0.05, Math.abs(x) * 0.2));
    const frontLift = style === 'crop' ? smoothstep(-0.02, -0.08, z) * smoothstep(0.035, 0.08, y) * 0.009 : 0;
    const thickness = Math.max(crownMask * 0.0085, backNapeMask * 0.0065) + frontLift;

    const push = thickness > 0.0012 ? thickness : -0.003;
    pos.setXYZ(i, x + nx * push, y + ny * push, z + nz * push);
  }

  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    const avgY = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const avgZ = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const avgX = Math.abs((pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3);

    const onCrown = avgY > 0.024 && (avgZ > -0.078 || avgY > 0.056);
    const onSideburn = avgY > -0.022 && avgY <= 0.026 && avgZ > -0.018 && avgX > 0.052;
    const onNape = avgY > -0.070 && avgY <= 0.026 && avgZ > 0.026;
    if (onCrown || onSideburn || onNape) {
      keepFaces.push(a, b, c);
    }
  }

  geo.setIndex(keepFaces);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a single unified anatomical sneaker mesh aligned to ankle at (0,0,0),
 * resting flat on sole at y = -ANAT.SHOE_SOLE_DROP (-0.072), facing -Z.
 */
function createContouredCourtShoeGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.044, -0.072);
  shape.lineTo(0.042, -0.072);
  shape.quadraticCurveTo(0.118, -0.070, 0.172, -0.052);
  shape.quadraticCurveTo(0.184, -0.036, 0.168, -0.020);
  shape.lineTo(0.095, -0.002);
  shape.quadraticCurveTo(0.052, 0.012, 0.020, 0.028);
  shape.lineTo(-0.026, 0.030);
  shape.quadraticCurveTo(-0.056, 0.014, -0.062, -0.030);
  shape.quadraticCurveTo(-0.064, -0.072, -0.044, -0.072);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.074,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 4,
    curveSegments: 16
  });

  // Align extruded side-profile onto forward -Z foot axis
  geo.translate(0, 0, -0.037);
  geo.rotateY(Math.PI / 2);

  // Subtle ergonomic rounded forefoot/heel taper + exact vertical UV band mapping for midsole/gum outsole
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const ySpan = maxY - minY || 1;
  // Normalize bottom sole exactly to y = -ANAT.SHOE_SOLE_DROP (-0.072)
  const yShift = -ANAT.SHOE_SOLE_DROP - minY;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i) + yShift;
    const z = pos.getZ(i);
    // Taper toe & instep narrower toward top
    const heightFrac = THREE.MathUtils.clamp((y + ANAT.SHOE_SOLE_DROP) / ySpan, 0, 1);
    const toeFrac = THREE.MathUtils.clamp((-z - 0.04) / 0.14, 0, 1);
    x *= 1 - heightFrac * 0.12 - toeFrac * 0.14;
    pos.setXYZ(i, x, y, z);

    // Map v linearly from bottom outsole (v=0) to ankle collar (v=1)
    const u = THREE.MathUtils.clamp((z + 0.075) / 0.27, 0, 1);
    uv.setXY(i, u, heightFrac);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates sculpted athletic shakehand hand geometry anchored at rWrist (0,0,0),
 * wrapping anatomically around the racket handle at (0, +0.032, 0).
 */
function createGripHandGroup(skinMat, geosOut) {
  const hand = new THREE.Group();

  // Wrist bridge & metacarpal palm cradling lower handle (0..+0.048 in rWrist space)
  const wristBridge = new THREE.CapsuleGeometry(0.022, 0.024, 6, 12);
  wristBridge.scale(1.12, 1.0, 0.80);
  const wristMesh = new THREE.Mesh(wristBridge, skinMat);
  wristMesh.position.set(-0.004, 0.008, -0.002);
  hand.add(wristMesh);
  geosOut.push(wristBridge);

  const palmGeo = new THREE.CapsuleGeometry(0.024, 0.038, 6, 14);
  palmGeo.scale(1.18, 1.0, 0.72);
  const palmMesh = new THREE.Mesh(palmGeo, skinMat);
  palmMesh.position.set(0.011, 0.036, -0.004);
  palmMesh.rotation.z = -0.12;
  hand.add(palmMesh);
  geosOut.push(palmGeo);

  // Wrapped lower 3 fingers cradling front/side of handle (middle, ring, pinky)
  const fingerOffsets = [
    { y: 0.056, r: 0.0082, len: 0.040 },
    { y: 0.039, r: 0.0078, len: 0.038 },
    { y: 0.023, r: 0.0070, len: 0.032 }
  ];
  for (const f of fingerOffsets) {
    const fProx = new THREE.CapsuleGeometry(f.r, f.len * 0.52, 5, 10);
    const mProx = new THREE.Mesh(fProx, skinMat);
    mProx.position.set(0.015, f.y, 0.013);
    mProx.rotation.z = Math.PI / 2 - 0.12;
    mProx.rotation.y = -0.52;
    hand.add(mProx);
    geosOut.push(fProx);

    const fDist = new THREE.CapsuleGeometry(f.r * 0.9, f.len * 0.45, 5, 10);
    const mDist = new THREE.Mesh(fDist, skinMat);
    mDist.position.set(-0.012, f.y, 0.015);
    mDist.rotation.z = Math.PI / 2;
    mDist.rotation.y = 0.55;
    hand.add(mDist);
    geosOut.push(fDist);
  }

  // Extended shakehand index finger bracing lower -Z backhand rubber edge
  const indexGeo = new THREE.CapsuleGeometry(0.0076, 0.052, 6, 10);
  const indexMesh = new THREE.Mesh(indexGeo, skinMat);
  indexMesh.position.set(0.012, 0.088, -0.013);
  indexMesh.rotation.z = 0.92;
  indexMesh.rotation.x = 0.10;
  hand.add(indexMesh);
  geosOut.push(indexGeo);

  // Opposable thumb resting against lower +Z forehand neck/collar
  const thumbGeo = new THREE.CapsuleGeometry(0.0088, 0.034, 6, 10);
  const thumbMesh = new THREE.Mesh(thumbGeo, skinMat);
  thumbMesh.position.set(-0.016, 0.072, 0.015);
  thumbMesh.rotation.z = -0.58;
  thumbMesh.rotation.x = -0.22;
  hand.add(thumbMesh);
  geosOut.push(thumbGeo);

  hand.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return hand;
}

/**
 * Generates relaxed athletic left hand (non-playing arm) anchored at lWrist (0,0,0).
 */
function createOpenHandGroup(skinMat, geosOut) {
  const hand = new THREE.Group();

  const palmGeo = new THREE.CapsuleGeometry(0.020, 0.036, 6, 12);
  palmGeo.scale(0.58, 1.0, 1.28);
  const palmMesh = new THREE.Mesh(palmGeo, skinMat);
  palmMesh.position.set(-0.024, -0.018, 0);
  palmMesh.rotation.z = -Math.PI / 2 + ANAT.ARM_A_ANGLE;
  hand.add(palmMesh);
  geosOut.push(palmGeo);

  for (let i = 0; i < 4; i++) {
    const fGeo = new THREE.CapsuleGeometry(0.0066 - i * 0.0004, 0.034 - Math.abs(i - 1) * 0.004, 4, 8);
    const fMesh = new THREE.Mesh(fGeo, skinMat);
    const zOff = (i - 1.5) * 0.011;
    fMesh.position.set(-0.056, -0.044, zOff);
    fMesh.rotation.z = -Math.PI / 2 + ANAT.ARM_A_ANGLE - 0.35;
    hand.add(fMesh);
    geosOut.push(fGeo);
  }

  const tGeo = new THREE.CapsuleGeometry(0.0074, 0.024, 4, 8);
  const tMesh = new THREE.Mesh(tGeo, skinMat);
  tMesh.position.set(-0.036, -0.014, -0.022);
  tMesh.rotation.z = -0.95;
  tMesh.rotation.y = 0.45;
  hand.add(tMesh);
  geosOut.push(tGeo);

  hand.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return hand;
}

/**
 * Builds the entire 17-bone anatomical skeleton and unified gapless SkinnedMeshes
 * (exposed skin + socks, seamless torso+sleeve jersey, seamless bifurcated shorts).
 */
function createSkeletonAndBodyMeshes(mats, geosOut) {
  // 1. Construct exact 17-bone anatomical hierarchy
  const pelvis = new THREE.Bone();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, ANAT.PELVIS_Y, 0);

  const spineLower = new THREE.Bone();
  spineLower.name = 'spineLower';
  spineLower.position.set(0, ANAT.SPINE_LOW_Y - ANAT.PELVIS_Y, 0);
  pelvis.add(spineLower);

  const spineUpper = new THREE.Bone();
  spineUpper.name = 'spineUpper';
  spineUpper.position.set(0, ANAT.SPINE_HIGH_Y - ANAT.SPINE_LOW_Y, 0);
  spineLower.add(spineUpper);

  const neck = new THREE.Bone();
  neck.name = 'neck';
  neck.position.set(0, ANAT.NECK_Y - ANAT.SPINE_HIGH_Y, -0.004);
  spineUpper.add(neck);

  const head = new THREE.Bone();
  head.name = 'head';
  head.position.set(0, ANAT.HEAD_Y - ANAT.NECK_Y, -0.006);
  neck.add(head);

  // Left arm (bind pose A-pose 36 deg down from horizontal)
  const lShoulder = new THREE.Bone();
  lShoulder.name = 'lShoulder';
  lShoulder.position.set(-ANAT.SHOULDER_X, ANAT.SHOULDER_Y - ANAT.SPINE_HIGH_Y, ANAT.SHOULDER_Z);
  spineUpper.add(lShoulder);

  const lElbow = new THREE.Bone();
  lElbow.name = 'lElbow';
  lElbow.position.set(-ANAT.UPPER_ARM_LEN * ARM_COS, -ANAT.UPPER_ARM_LEN * ARM_SIN, 0);
  lShoulder.add(lElbow);

  const lWrist = new THREE.Bone();
  lWrist.name = 'lWrist';
  lWrist.position.set(-ANAT.FOREARM_LEN * ARM_COS, -ANAT.FOREARM_LEN * ARM_SIN, 0);
  lElbow.add(lWrist);

  // Right arm (playing arm)
  const rShoulder = new THREE.Bone();
  rShoulder.name = 'rShoulder';
  rShoulder.position.set(ANAT.SHOULDER_X, ANAT.SHOULDER_Y - ANAT.SPINE_HIGH_Y, ANAT.SHOULDER_Z);
  spineUpper.add(rShoulder);

  const rElbow = new THREE.Bone();
  rElbow.name = 'rElbow';
  rElbow.position.set(ANAT.UPPER_ARM_LEN * ARM_COS, -ANAT.UPPER_ARM_LEN * ARM_SIN, 0);
  rShoulder.add(rElbow);

  const rWrist = new THREE.Bone();
  rWrist.name = 'rWrist';
  rWrist.position.set(ANAT.FOREARM_LEN * ARM_COS, -ANAT.FOREARM_LEN * ARM_SIN, 0);
  rElbow.add(rWrist);

  // Left leg
  const lHip = new THREE.Bone();
  lHip.name = 'lHip';
  lHip.position.set(-ANAT.HIP_X, ANAT.HIP_Y - ANAT.PELVIS_Y, 0);
  pelvis.add(lHip);

  const lKnee = new THREE.Bone();
  lKnee.name = 'lKnee';
  lKnee.position.set(0, -ANAT.THIGH_LEN, 0);
  lHip.add(lKnee);

  const lAnkle = new THREE.Bone();
  lAnkle.name = 'lAnkle';
  lAnkle.position.set(0, -ANAT.SHIN_LEN, 0);
  lKnee.add(lAnkle);

  // Right leg
  const rHip = new THREE.Bone();
  rHip.name = 'rHip';
  rHip.position.set(ANAT.HIP_X, ANAT.HIP_Y - ANAT.PELVIS_Y, 0);
  pelvis.add(rHip);

  const rKnee = new THREE.Bone();
  rKnee.name = 'rKnee';
  rKnee.position.set(0, -ANAT.THIGH_LEN, 0);
  rHip.add(rKnee);

  const rAnkle = new THREE.Bone();
  rAnkle.name = 'rAnkle';
  rAnkle.position.set(0, -ANAT.SHIN_LEN, 0);
  rKnee.add(rAnkle);

  const bones = [
    pelvis, spineLower, spineUpper, neck, head,
    lShoulder, lElbow, lWrist,
    rShoulder, rElbow, rWrist,
    lHip, lKnee, lAnkle,
    rHip, rKnee, rAnkle
  ];

  pelvis.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // Shared bind-space bone world anchors for loft generation
  const shLPos = new THREE.Vector3(-ANAT.SHOULDER_X, ANAT.SHOULDER_Y, ANAT.SHOULDER_Z);
  const shRPos = new THREE.Vector3(ANAT.SHOULDER_X, ANAT.SHOULDER_Y, ANAT.SHOULDER_Z);
  const totalArmLen = ANAT.UPPER_ARM_LEN + ANAT.FOREARM_LEN;

  // ---------------------------------------------------------------------------
  // 2. EXPOSED BODY & SOCKS GEOMETRY (Neck, Exposed Arms, Legs, Crew Socks)
  // ---------------------------------------------------------------------------
  const bodyBuilder = new SkinnedMeshBuilder();

  // A. Neck & hidden inner-collar anchor (tucked inside jersey collar with no chest skin overlap)
  const neckRings = [];
  const neckSpecs = [
    { y: 1.385, z: -0.002, rx: 0.068, rz: 0.062, v: 0.0, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.85, 0.15, 0, 0] },
    { y: 1.438, z: -0.004, rx: 0.061, rz: 0.056, v: 0.35, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.45, 0.55, 0, 0] },
    { y: 1.488, z: -0.006, rx: 0.055, rz: 0.052, v: 0.65, b: [BONE.NECK, BONE.HEAD, BONE.SPINE_HIGH, 0], w: [0.70, 0.20, 0.10, 0] },
    { y: 1.545, z: -0.010, rx: 0.052, rz: 0.050, v: 0.88, b: [BONE.NECK, BONE.HEAD, 0, 0], w: [0.32, 0.68, 0, 0] },
    { y: 1.585, z: -0.010, rx: 0.048, rz: 0.046, v: 1.0, b: [BONE.HEAD, BONE.NECK, 0, 0], w: [0.85, 0.15, 0, 0] }
  ];
  for (const ns of neckSpecs) {
    neckRings.push(makeVerticalRing(0, ns.y, ns.z, ns.rx, ns.rz, ns.v, ns.b, ns.w, 20));
  }
  bodyBuilder.appendLoft(neckRings, 0, false, true);

  // B. Both arms (exposed bicep below sleeve cuff through elbow to wrist)
  for (const side of [-1, 1]) {
    const isRight = side > 0;
    const shPos = isRight ? shRPos : shLPos;
    const axisT = isRight ? _rArmBindDir : _lArmBindDir;
    const axisU = new THREE.Vector3(0, 0, -1); // -Z front
    const axisV = new THREE.Vector3().crossVectors(axisT, axisU).normalize();
    // Ensure U x V = T strictly
    axisU.crossVectors(axisV, axisT).normalize();

    const bSh = isRight ? BONE.R_SHOULDER : BONE.L_SHOULDER;
    const bEl = isRight ? BONE.R_ELBOW : BONE.L_ELBOW;
    const bWr = isRight ? BONE.R_WRIST : BONE.L_WRIST;

    const armRings = [];
    const armSteps = 16;
    for (let i = 0; i <= armSteps; i++) {
      const f = i / armSteps;
      // Start at dist=0.105 (deep inside sleeve cuff which ends at 0.145)
      const dist = 0.105 + f * (totalArmLen - 0.105);
      const center = shPos.clone().addScaledVector(axisT, dist);

      // Radius profile: tucked inside sleeve -> athletic bicep -> tapered elbow -> muscular brachioradialis -> slender wrist
      let rx = 0.044;
      let rz = 0.044;
      if (dist < 0.155) {
        rx = 0.042;
        rz = 0.042;
      } else if (dist < ANAT.UPPER_ARM_LEN) {
        const uT = (dist - 0.155) / (ANAT.UPPER_ARM_LEN - 0.155);
        rx = THREE.MathUtils.lerp(0.047, 0.038, smoothstep(0.45, 1.0, uT));
        rz = THREE.MathUtils.lerp(0.045, 0.036, smoothstep(0.45, 1.0, uT));
      } else {
        const fT = (dist - ANAT.UPPER_ARM_LEN) / ANAT.FOREARM_LEN;
        const forearmBelly = Math.sin(smoothstep(0.0, 0.55, fT) * Math.PI) * 0.008;
        rx = THREE.MathUtils.lerp(0.039, 0.024, fT) + forearmBelly;
        rz = THREE.MathUtils.lerp(0.036, 0.022, fT) + forearmBelly * 0.7;
      }

      // Smooth skinning blend at elbow & forearm pronation toward wrist
      const elWeight = smoothstep(ANAT.UPPER_ARM_LEN - 0.055, ANAT.UPPER_ARM_LEN + 0.055, dist);
      const wrWeight = smoothstep(ANAT.UPPER_ARM_LEN + ANAT.FOREARM_LEN * 0.45, totalArmLen, dist);
      const bWeights = [
        Math.max(0, 1 - elWeight),
        Math.max(0, elWeight * (1 - wrWeight)),
        wrWeight,
        0
      ];
      armRings.push(makeOrientedRing(center, axisU, axisV, rx, rz, 0, 1, f, [bSh, bEl, bWr, 0], bWeights, 18));
    }
    bodyBuilder.appendLoft(armRings, 0, true, true);
  }

  // C. Both legs (exposed lower thigh from inside shorts hem -> sculpted knee -> calf -> ankle) & Athletic Crew Socks
  for (const side of [-1, 1]) {
    const isRight = side > 0;
    const hipX = side * ANAT.HIP_X;
    const bHip = isRight ? BONE.R_HIP : BONE.L_HIP;
    const bKnee = isRight ? BONE.R_KNEE : BONE.L_KNEE;
    const bAnkle = isRight ? BONE.R_ANKLE : BONE.L_ANKLE;

    const legRings = [];
    const legProfile = [
      // Start at y=0.725 tucked cleanly inside shorts hem (rx=0.060 < shorts cuff rx=0.077, 100% hip weighted)
      { y: 0.725, z: 0.0, rx: 0.060, rz: 0.062, kw: 0.0, aw: 0.0 },
      { y: 0.650, z: 0.0, rx: 0.065, rz: 0.067, kw: 0.0, aw: 0.0 },
      { y: 0.565, z: -0.002, rx: 0.058, rz: 0.061, kw: 0.14, aw: 0.0 },
      { y: 0.515, z: -0.006, rx: 0.053, rz: 0.057, kw: 0.35, aw: 0.0 },
      { y: 0.482, z: -0.008, rx: 0.051, rz: 0.055, kw: 0.52, aw: 0.0 },
      { y: 0.440, z: -0.002, rx: 0.051, rz: 0.054, kw: 0.80, aw: 0.0 },
      { y: 0.365, z: 0.008, rx: 0.057, rz: 0.061, kw: 1.0, aw: 0.0 }, // Calf muscle peak
      { y: 0.265, z: 0.005, rx: 0.050, rz: 0.053, kw: 1.0, aw: 0.0 },
      { y: 0.165, z: 0.002, rx: 0.039, rz: 0.041, kw: 0.96, aw: 0.04 },
      { y: 0.095, z: 0.0, rx: 0.033, rz: 0.035, kw: 0.70, aw: 0.30 }
    ];
    for (let i = 0; i < legProfile.length; i++) {
      const lp = legProfile[i];
      const hw = Math.max(0, 1 - lp.kw);
      const kw = Math.max(0, lp.kw - lp.aw);
      legRings.push(
        makeVerticalRing(hipX, lp.y, lp.z, lp.rx, lp.rz, i / (legProfile.length - 1), [bHip, bKnee, bAnkle, 0], [hw, kw, lp.aw, 0], 20)
      );
    }
    bodyBuilder.appendLoft(legRings, 0, true, false);

    // Crew athletic sock bridge (material 1) covering y = 0.058..0.148 right into sneaker collar
    const sockRings = [
      makeVerticalRing(hipX, 0.058, 0.0, 0.033, 0.035, 0.0, [bAnkle, bKnee, 0, 0], [0.95, 0.05, 0, 0], 18),
      makeVerticalRing(hipX, 0.095, 0.0, 0.037, 0.039, 0.45, [bAnkle, bKnee, 0, 0], [0.40, 0.60, 0, 0], 18),
      makeVerticalRing(hipX, 0.142, 0.002, 0.040, 0.042, 0.92, [bKnee, bAnkle, 0, 0], [0.92, 0.08, 0, 0], 18),
      // Inward cuff lip so top sock band has finished edge
      makeVerticalRing(hipX, 0.140, 0.002, 0.036, 0.038, 1.0, [bKnee, bAnkle, 0, 0], [0.92, 0.08, 0, 0], 18)
    ];
    bodyBuilder.appendLoft(sockRings, 1, false, false);
  }

  const bodyGeo = bodyBuilder.build();
  geosOut.push(bodyGeo);
  const bodySkinned = new THREE.SkinnedMesh(bodyGeo, [mats.skinMat, mats.sockMat]);
  bodySkinned.castShadow = true;
  bodySkinned.receiveShadow = true;
  bodySkinned.frustumCulled = false;
  bodySkinned.bind(skeleton, new THREE.Matrix4());

  // ---------------------------------------------------------------------------
  // 3. FITTED JERSEY SKIMMED CLOTHING MESH (Continuous Torso + Non-Overlapping Sleeves)
  // ---------------------------------------------------------------------------
  const jerseyBuilder = new SkinnedMeshBuilder();
  const torsoProfile = [
    // Inner hem lip at bottom (sits cleanly OUTSIDE shorts waistband rx=0.138, rz=0.096)
    { y: 0.946, rx: 0.150, rz: 0.106, b: [BONE.PELVIS, BONE.SPINE_LOW, 0, 0], w: [0.85, 0.15, 0, 0], v: 0.00, sculpt: null },
    { y: 0.940, rx: 0.162, rz: 0.118, b: [BONE.PELVIS, BONE.SPINE_LOW, 0, 0], w: [0.85, 0.15, 0, 0], v: 0.02, sculpt: null },
    { y: 0.998, rx: 0.154, rz: 0.110, b: [BONE.PELVIS, BONE.SPINE_LOW, 0, 0], w: [0.42, 0.58, 0, 0], v: 0.15, sculpt: null },
    { y: 1.080, rx: 0.155, rz: 0.109, b: [BONE.SPINE_LOW, BONE.SPINE_HIGH, 0, 0], w: [0.76, 0.24, 0, 0], v: 0.31, sculpt: null },
    { y: 1.190, rx: 0.168, rz: 0.118, b: [BONE.SPINE_LOW, BONE.SPINE_HIGH, 0, 0], w: [0.34, 0.66, 0, 0], v: 0.50, sculpt: (th, x, z) => ({ x, z: z < 0 ? z - 0.008 : z }) },
    // Narrowed lateral torso width at shoulder level (rx=0.164) so sleeve domes meet seamlessly without wall intersection
    { y: 1.298, rx: 0.172, rz: 0.124, b: [BONE.SPINE_HIGH, BONE.SPINE_LOW, 0, 0], w: [0.90, 0.10, 0, 0], v: 0.70, sculpt: (th, x, z) => ({ x, z: z < 0 ? z - 0.015 * Math.cos(th) : z + 0.008 }) },
    { y: 1.385, rx: 0.164, rz: 0.114, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.96, 0.04, 0, 0], v: 0.85, sculpt: (th, x, z) => ({ x, z: z < 0 ? z - 0.010 : z + 0.008 }) },
    { y: 1.448, rx: 0.134, rz: 0.092, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.80, 0.20, 0, 0], v: 0.94, sculpt: null },
    // Clean crew collar opening & tucked collar thickness lip around neck (rx=0.078 > neck 0.061)
    { y: 1.468, rx: 0.078, rz: 0.072, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.55, 0.45, 0, 0], v: 0.98, sculpt: null },
    { y: 1.454, rx: 0.068, rz: 0.064, b: [BONE.SPINE_HIGH, BONE.NECK, 0, 0], w: [0.55, 0.45, 0, 0], v: 1.00, sculpt: null }
  ];
  const torsoRings = torsoProfile.map((tp) =>
    makeVerticalRing(0, tp.y, 0.002, tp.rx, tp.rz, tp.v, tp.b, tp.w, 28, tp.sculpt)
  );
  jerseyBuilder.appendLoft(torsoRings, 0, false, false);

  // Seamless shoulder sleeves anchored at the lateral torso crease with progressive dual-bone weights
  for (const side of [-1, 1]) {
    const isRight = side > 0;
    const shPos = isRight ? shRPos : shLPos;
    const axisT = isRight ? _rArmBindDir : _lArmBindDir;
    const axisU = new THREE.Vector3(0, 0, -1);
    const axisV = new THREE.Vector3().crossVectors(axisT, axisU).normalize();
    axisU.crossVectors(axisV, axisT).normalize();

    const bSh = isRight ? BONE.R_SHOULDER : BONE.L_SHOULDER;
    const sleeveRings = [];
    // Starts right inside lateral torso edge (-0.025) so sleeves articulate smoothly without torso self-clipping
    const slSpecs = [
      { dist: -0.025, rx: 0.064, rz: 0.072, sw: 0.14, v: 0.55 },
      { dist: 0.012, rx: 0.067, rz: 0.072, sw: 0.50, v: 0.44 },
      { dist: 0.052, rx: 0.063, rz: 0.065, sw: 0.85, v: 0.30 },
      { dist: 0.105, rx: 0.059, rz: 0.060, sw: 1.00, v: 0.16 },
      { dist: 0.146, rx: 0.057, rz: 0.057, sw: 1.00, v: 0.04 }, // Trim piping near sleeve edge
      { dist: 0.152, rx: 0.056, rz: 0.056, sw: 1.00, v: 0.01 },
      // Inner turned hem lip (rx=0.048 > upper arm skin 0.042, identical 100% shoulder weighting)
      { dist: 0.145, rx: 0.048, rz: 0.048, sw: 1.00, v: 0.00 }
    ];
    for (const ss of slSpecs) {
      const c = shPos.clone().addScaledVector(axisT, ss.dist);
      // Sample solid fabric region of jersey texture (avoiding chest crest & back numbers)
      sleeveRings.push(
        makeOrientedRing(c, axisU, axisV, ss.rx, ss.rz, 0.14, 0.20, ss.v, [BONE.SPINE_HIGH, bSh, 0, 0], [1 - ss.sw, ss.sw, 0, 0], 20)
      );
    }
    jerseyBuilder.appendLoft(sleeveRings, 0, true, false);
  }

  const jerseyGeo = jerseyBuilder.build();
  geosOut.push(jerseyGeo);
  const jerseySkinned = new THREE.SkinnedMesh(jerseyGeo, mats.jerseyMat);
  jerseySkinned.castShadow = true;
  jerseySkinned.receiveShadow = true;
  jerseySkinned.frustumCulled = false;
  jerseySkinned.bind(skeleton, new THREE.Matrix4());

  // ---------------------------------------------------------------------------
  // 4. FITTED BIFURCATED ATHLETIC SHORTS (Pelvis Trunk + Below-Pivot Hip Legs)
  // ---------------------------------------------------------------------------
  const shortsBuilder = new SkinnedMeshBuilder();
  const waistRings = [
    // Closed crotch seat saddle + pelvis trunk strictly tucked underneath jersey hem (rx=0.138 < jersey 0.162)
    makeVerticalRing(0, 0.858, 0.004, 0.114, 0.104, 0.45, [BONE.PELVIS, 0, 0, 0], [1, 0, 0, 0], 24),
    makeVerticalRing(0, 0.888, 0.003, 0.150, 0.112, 0.56, [BONE.PELVIS, 0, 0, 0], [1, 0, 0, 0], 24),
    makeVerticalRing(0, 0.932, 0.002, 0.144, 0.104, 0.72, [BONE.PELVIS, 0, 0, 0], [1, 0, 0, 0], 24),
    makeVerticalRing(0, 0.978, 0.002, 0.138, 0.096, 0.88, [BONE.PELVIS, BONE.SPINE_LOW, 0, 0], [0.88, 0.12, 0, 0], 24),
    makeVerticalRing(0, 1.012, 0.002, 0.136, 0.095, 0.98, [BONE.PELVIS, BONE.SPINE_LOW, 0, 0], [0.80, 0.20, 0, 0], 24)
  ];
  shortsBuilder.appendLoft(waistRings, 0, true, true);

  for (const side of [-1, 1]) {
    const isRight = side > 0;
    const bHip = isRight ? BONE.R_HIP : BONE.L_HIP;
    const sLegSpecs = [
      // All hip-weighted rings start AT or BELOW HIP_Y=0.902 so thigh lift never twists crotch upward
      { y: 0.902, x: side * 0.082, rx: 0.080, rz: 0.090, hw: 0.22, v: 0.62 },
      { y: 0.858, x: side * 0.089, rx: 0.082, rz: 0.088, hw: 0.56, v: 0.48 },
      { y: 0.790, x: side * 0.093, rx: 0.080, rz: 0.084, hw: 0.90, v: 0.30 },
      { y: 0.720, x: side * 0.094, rx: 0.078, rz: 0.082, hw: 1.00, v: 0.14 },
      { y: 0.658, x: side * 0.094, rx: 0.077, rz: 0.080, hw: 1.00, v: 0.03 },
      // Inner finished hem fold lip around thigh (rx=0.068 > thigh skin 0.065)
      { y: 0.662, x: side * 0.094, rx: 0.068, rz: 0.070, hw: 1.00, v: 0.01 }
    ];
    const sLegRings = sLegSpecs.map((ss) => {
      const ring = makeVerticalRing(ss.x, ss.y, 0.0, ss.rx, ss.rz, ss.v, [BONE.PELVIS, bHip, 0, 0], [1 - ss.hw, ss.hw, 0, 0], 20);
      // Place side piping stripe exclusively along the outer thigh seam (avoid inner thigh stripe)
      for (const pt of ring.pts) {
        const th = pt.u * Math.PI * 2;
        const sinTh = Math.sin(th);
        pt.u = isRight
          ? (sinTh < 0 ? 0.50 - 0.25 * sinTh : 0.50 - 0.12 * sinTh)
          : (sinTh > 0 ? 0.50 - 0.25 * sinTh : 0.50 - 0.12 * sinTh);
      }
      return ring;
    });
    shortsBuilder.appendLoft(sLegRings, 0, true, false);
  }

  const shortsGeo = shortsBuilder.build();
  geosOut.push(shortsGeo);
  const shortsSkinned = new THREE.SkinnedMesh(shortsGeo, mats.shortsMat);
  shortsSkinned.castShadow = true;
  shortsSkinned.receiveShadow = true;
  shortsSkinned.frustumCulled = false;
  shortsSkinned.bind(skeleton, new THREE.Matrix4());

  return {
    bones,
    skeleton,
    bodySkinned,
    jerseySkinned,
    shortsSkinned
  };
}

/**
 * Aligns a bone in A-pose or arbitrary bind-pose so its local bind direction aims toward a target world vector,
 * while optionally stabilizing the hinge bend plane to prevent axial twist inversion.
 */
function aimBoneWorld(bone, parentBone, bindDirLocal, targetWorldDir, bindAxisBLocal, targetWorldAxisB, outQuat) {
  parentBone.getWorldQuaternion(_abParentInv).invert();
  _ab0.copy(targetWorldDir).normalize().applyQuaternion(_abParentInv);

  if (bindAxisBLocal && targetWorldAxisB && targetWorldAxisB.lengthSq() > 1e-6) {
    // Re-orthonormalize both bind frame and target local frame
    _ab1.copy(targetWorldAxisB).normalize().applyQuaternion(_abParentInv);
    // Construct T_bind = bindDirLocal, B_bind = bindAxisBLocal, N_bind = T x B
    _ab2.crossVectors(bindDirLocal, bindAxisBLocal);
    if (_ab2.lengthSq() > 1e-6) {
      _ab2.normalize();
      _ab3.crossVectors(_ab0, _ab1);
      if (_ab3.lengthSq() > 1e-6) {
        _ab3.normalize();
        _ab4.crossVectors(_ab3, _ab0).normalize();
        // Basis matrix R maps local bind axes [T, B_orth, N] -> target [ab0, ab4, ab3]:
        // R = TargetBasis * transpose(BindBasis)
        const bx = bindDirLocal;
        const bz = _ab2;
        const by = _abSide.crossVectors(bz, bx).normalize();
        _abMat4.makeBasis(_ab0, _ab4, _ab3);
        const te = _abMat4.elements;
        // Multiply by inverse (transpose) of BindBasis [bx, by, bz] right inline
        const r00 = te[0] * bx.x + te[4] * by.x + te[8] * bz.x;
        const r01 = te[0] * bx.y + te[4] * by.y + te[8] * bz.y;
        const r02 = te[0] * bx.z + te[4] * by.z + te[8] * bz.z;
        const r10 = te[1] * bx.x + te[5] * by.x + te[9] * bz.x;
        const r11 = te[1] * bx.y + te[5] * by.y + te[9] * bz.y;
        const r12 = te[1] * bx.z + te[5] * by.z + te[9] * bz.z;
        const r20 = te[2] * bx.x + te[6] * by.x + te[10] * bz.x;
        const r21 = te[2] * bx.y + te[6] * by.y + te[10] * bz.y;
        const r22 = te[2] * bx.z + te[6] * by.z + te[10] * bz.z;
        _abMat4.set(
          r00, r01, r02, 0,
          r10, r11, r12, 0,
          r20, r21, r22, 0,
          0, 0, 0, 1
        );
        outQuat.setFromRotationMatrix(_abMat4);
        bone.quaternion.copy(outQuat);
        return;
      }
    }
  }

  bone.quaternion.setFromUnitVectors(bindDirLocal, _ab0);
}

export class PlayerAvatar {
  constructor(playerId = 1, config = {}) {
    this.playerId = playerId;
    const isP1 = playerId === 1;

    this.root = new THREE.Group();
    this.root.scale.setScalar(1.0);
    this.posePos = { x: 0, z: isP1 ? 1.7 : -1.7 };
    this.root.position.set(this.posePos.x, 0, this.posePos.z);
    this.root.rotation.y = isP1 ? 0 : Math.PI;

    this.currentRacketCenter = new THREE.Vector3();
    this.currentRacketNormal = new THREE.Vector3(0, 0, isP1 ? -1 : 1);
    this.swingForehand = true;
    this.swingMode = 'idle';
    this.swingShotType = 'drive';
    this.swingTimer = 0;
    this.swingDuration = 0.22;
    this.followThroughHold = 0;
    this.serveTossTimer = 0;
    this.splitStepTimer = 0;
    this.reactionTimer = 0;
    this.reactionType = 'none';
    this.breathTime = Math.random() * 6.28;
    this.gaitPhase = 0;
    this.gaitAmp = 0;
    this.prevVel = new THREE.Vector3();
    this.smoothedBall = new THREE.Vector3(0, 0.9, 0);
    this.smoothedRacketTarget = new THREE.Vector3(isP1 ? 0.22 : -0.22, 0.94, isP1 ? 1.34 : -1.34);
    this.smoothedRacketNorm = new THREE.Vector3(0, 0.15, isP1 ? -1 : 1);
    this.swingContactWorld = new THREE.Vector3(isP1 ? 0.22 : -0.22, 0.94, isP1 ? 1.34 : -1.34);
    this.lastPos = new THREE.Vector3(0, 0, this.posePos.z);
    this.smoothTorsoYaw = 0;
    this.smoothTorsoTilt = 0.26;
    this.smoothHeadYaw = 0;
    this.smoothHeadPitch = 0;
    this.isGhostMode = false;

    this.disposableGeos = [];
    this.disposableMats = [];

    const jerseyHex = config.jerseyColor ?? (isP1 ? 0xe5e7eb : 0x881337);
    const accentHex = config.accentColor ?? (isP1 ? 0x4b5563 : 0xc5a059);
    const skinHex = config.skinColor ?? (isP1 ? 0xddb28f : 0xd29c76);
    const hairHex = config.hairColor ?? (isP1 ? 0x1c1816 : 0x2a1f1a);
    const shortsHex = isP1 ? 0x181a20 : 0x14161b;
    const eyeHex = isP1 ? '#3b2920' : '#26201c';

    const jerseyCol = `#${new THREE.Color(jerseyHex).getHexString()}`;
    const accentCol = `#${new THREE.Color(accentHex).getHexString()}`;
    const skinCol = `#${new THREE.Color(skinHex).getHexString()}`;
    const hairCol = `#${new THREE.Color(hairHex).getHexString()}`;
    const shortsCol = `#${new THREE.Color(shortsHex).getHexString()}`;

    const fabricBump = createFabricBumpTexture();
    const jerseyTex = createJerseyTexture(jerseyCol, accentCol, isP1 ? '01' : '02');
    const shortsTex = createShortsTexture(shortsCol, accentCol);
    const faceTex = createFaceTexture(skinCol, hairCol, eyeHex);
    const hairTex = createHairTexture(hairCol);
    const skinTex = createSkinTexture(skinCol);
    const shoeTex = createCourtShoeTexture(isP1 ? '#e5e7eb' : '#1f2937', accentCol);

    this.skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      roughness: 0.62,
      metalness: 0.02
    });
    this.faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.56,
      metalness: 0.02
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      map: hairTex,
      roughness: 0.72,
      metalness: 0.04
    });
    this.jerseyMat = new THREE.MeshStandardMaterial({
      map: jerseyTex,
      bumpMap: fabricBump,
      bumpScale: 0.004,
      roughness: 0.80,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    this.shortsMat = new THREE.MeshStandardMaterial({
      map: shortsTex,
      bumpMap: fabricBump,
      bumpScale: 0.004,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide
    });
    this.sockMat = new THREE.MeshStandardMaterial({
      color: 0xe7e5e4,
      bumpMap: fabricBump,
      bumpScale: 0.003,
      roughness: 0.88
    });
    this.shoeMat = new THREE.MeshStandardMaterial({
      map: shoeTex,
      roughness: 0.54,
      metalness: 0.04
    });

    this.disposableMats.push(
      this.skinMat,
      this.faceMat,
      this.hairMat,
      this.jerseyMat,
      this.shortsMat,
      this.sockMat,
      this.shoeMat
    );

    const rig = createSkeletonAndBodyMeshes(
      {
        skinMat: this.skinMat,
        jerseyMat: this.jerseyMat,
        shortsMat: this.shortsMat,
        sockMat: this.sockMat
      },
      this.disposableGeos
    );

    this.bones = rig.bones;
    this.skeleton = rig.skeleton;
    this.pelvis = rig.bones[BONE.PELVIS];
    this.spineLower = rig.bones[BONE.SPINE_LOW];
    this.spineUpper = rig.bones[BONE.SPINE_HIGH];
    this.neck = rig.bones[BONE.NECK];
    this.head = rig.bones[BONE.HEAD];
    this.leftShoulder = rig.bones[BONE.L_SHOULDER];
    this.leftElbow = rig.bones[BONE.L_ELBOW];
    this.leftWrist = rig.bones[BONE.L_WRIST];
    this.rightShoulder = rig.bones[BONE.R_SHOULDER];
    this.rightElbow = rig.bones[BONE.R_ELBOW];
    this.rightWrist = rig.bones[BONE.R_WRIST];
    this.leftHip = rig.bones[BONE.L_HIP];
    this.leftKnee = rig.bones[BONE.L_KNEE];
    this.leftAnkle = rig.bones[BONE.L_ANKLE];
    this.rightHip = rig.bones[BONE.R_HIP];
    this.rightKnee = rig.bones[BONE.R_KNEE];
    this.rightAnkle = rig.bones[BONE.R_ANKLE];

    // Add root bone and SkinnedMeshes directly to player root
    this.root.add(this.pelvis);
    this.root.add(rig.bodySkinned);
    this.root.add(rig.jerseySkinned);
    this.root.add(rig.shortsSkinned);

    // Attach sculpted head, contoured hair, and natural ears onto head bone
    this.headGroup = new THREE.Group();
    const headGeo = createSculptedHeadGeometry();
    const headMesh = new THREE.Mesh(headGeo, this.faceMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);
    this.disposableGeos.push(headGeo);

    const hairGeo = createContouredHairGeometry(headGeo, isP1 ? 'crop' : 'athletic');
    const hairMesh = new THREE.Mesh(hairGeo, this.hairMat);
    hairMesh.castShadow = true;
    this.headGroup.add(hairMesh);
    this.disposableGeos.push(hairGeo);

    const earGeo = new THREE.CapsuleGeometry(0.0085, 0.022, 4, 8);
    earGeo.scale(0.65, 1, 0.92);
    this.disposableGeos.push(earGeo);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.skinMat);
      ear.position.set(side * 0.088, -0.006, 0.006);
      ear.rotation.z = side * 0.14;
      ear.rotation.y = side * 0.18;
      this.headGroup.add(ear);
    }
    this.head.add(this.headGroup);

    // Attach contoured sneakers directly onto ankle bones
    const shoeGeo = createContouredCourtShoeGeometry();
    this.disposableGeos.push(shoeGeo);

    this.leftShoe = new THREE.Mesh(shoeGeo, this.shoeMat);
    this.leftShoe.castShadow = true;
    this.leftShoe.receiveShadow = true;
    this.leftAnkle.add(this.leftShoe);

    this.rightShoe = new THREE.Mesh(shoeGeo, this.shoeMat);
    this.rightShoe.castShadow = true;
    this.rightShoe.receiveShadow = true;
    this.rightAnkle.add(this.rightShoe);

    // Attach sculpted hands & racket onto wrist bones
    this.leftHand = createOpenHandGroup(this.skinMat, this.disposableGeos);
    this.leftWrist.add(this.leftHand);

    this.rightHand = createGripHandGroup(this.skinMat, this.disposableGeos);
    this.rightWrist.add(this.rightHand);

    this.racket = createRacketMesh();
    this.racket.position.set(0, ANAT.WRIST_TO_RACKET_ORIGIN, 0);
    this.rightWrist.add(this.racket);
  }

  setGhostMode(enabled) {
    this.isGhostMode = Boolean(enabled);
    for (const m of this.disposableMats) {
      m.transparent = this.isGhostMode;
      m.opacity = this.isGhostMode ? 0.34 : 1.0;
      m.depthWrite = !this.isGhostMode;
    }
    this.racket.visible = true;
  }

  beginBackswing(shotType, isForehand, duration = 0.16) {
    this.swingShotType = shotType;
    this.swingForehand = isForehand;
    this.swingMode = 'windup';
    this.swingDuration = Math.max(0.08, duration);
    this.swingTimer = this.swingDuration;
  }

  triggerSwing(shotType, isForehand, duration = 0.22) {
    this.swingShotType = shotType;
    this.swingForehand = isForehand;
    this.swingMode = 'follow';
    this.swingDuration = Math.max(0.14, duration);
    this.swingTimer = this.swingDuration;
    this.followThroughHold = 0.24;
    if (this.currentRacketCenter.lengthSq() > 1e-4) {
      this.swingContactWorld.copy(this.currentRacketCenter);
    } else {
      this.swingContactWorld.copy(this.smoothedRacketTarget);
    }
  }

  triggerServeToss() {
    this.serveTossTimer = 0.56;
  }

  triggerSplitStep() {
    this.splitStepTimer = 0.24;
  }

  triggerReaction(kind) {
    this.reactionType = kind;
    this.reactionTimer = 0.72;
  }

  /**
   * Updates skeletal posture, lower-body gait, court floor grounding, torso rotation,
   * head gaze tracking, and 2-bone analytical arm IK synced to ball/racket state.
   */
  update(dt, desiredPos, ballWorldPos, racketTargetPos, racketNormalDir, isServing, useForehandFace = true) {
    const isP1 = this.playerId === 1;
    const clampedDt = Math.min(dt, 0.05);
    this.breathTime += clampedDt;

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - clampedDt);
      if (this.swingTimer === 0 && this.swingMode === 'follow') {
        this.swingMode = 'idle';
      }
    }
    if (this.followThroughHold > 0) {
      this.followThroughHold = Math.max(0, this.followThroughHold - clampedDt);
    }
    if (this.serveTossTimer > 0) this.serveTossTimer = Math.max(0, this.serveTossTimer - clampedDt);
    if (this.splitStepTimer > 0) this.splitStepTimer = Math.max(0, this.splitStepTimer - clampedDt);
    if (this.reactionTimer > 0) this.reactionTimer = Math.max(0, this.reactionTimer - clampedDt);

    // Smooth court position & velocity
    const lerpRate = 1 - Math.exp(-18 * clampedDt);
    this.posePos.x = THREE.MathUtils.lerp(this.posePos.x, desiredPos.x, lerpRate);
    this.posePos.z = THREE.MathUtils.lerp(this.posePos.z, desiredPos.z, lerpRate);
    this.root.position.set(this.posePos.x, 0, this.posePos.z);

    if (clampedDt > 1e-4) {
      _v0.set((this.posePos.x - this.lastPos.x) / clampedDt, 0, (this.posePos.z - this.lastPos.z) / clampedDt);
      this.prevVel.lerp(_v0, 1 - Math.exp(-12 * clampedDt));
      this.lastPos.set(this.posePos.x, 0, this.posePos.z);
    }

    const speed = Math.hypot(this.prevVel.x, this.prevVel.z);
    if (speed > 0.14) {
      this.gaitPhase += clampedDt * (6.2 + speed * 2.1);
      this.gaitAmp = THREE.MathUtils.lerp(this.gaitAmp, Math.min(1.0, speed / 2.2), 0.24);
    } else {
      this.gaitAmp = THREE.MathUtils.lerp(this.gaitAmp, 0, 0.16);
    }

    // Track ball position smoothly for gaze & torso anticipation
    if (ballWorldPos) {
      this.smoothedBall.lerp(ballWorldPos, 1 - Math.exp(-15 * clampedDt));
    }

    // Convert velocity & racket target to player-local space
    const dirFactor = isP1 ? 1 : -1;
    const latVel = this.prevVel.x * dirFactor;
    const fwdVel = -this.prevVel.z * dirFactor;

    let strideFwd = Math.sin(this.gaitPhase) * 0.24 * this.gaitAmp + fwdVel * 0.05;
    let strideRoll = Math.sin(this.gaitPhase * 0.5) * 0.08 * this.gaitAmp;
    const lungeRoll = THREE.MathUtils.clamp(latVel * 0.075, -0.22, 0.22);

    // Split-step hop vertical trajectory
    let hopY = 0;
    let splitBend = 0;
    if (this.splitStepTimer > 0) {
      const sp = 1 - this.splitStepTimer / 0.24;
      hopY = Math.sin(Math.min(1, sp * 1.15) * Math.PI) * 0.048;
      splitBend = sp > 0.45 ? Math.sin((sp - 0.45) * Math.PI * 1.8) * 0.14 : 0;
    }

    // Compute smoothed torso twist & forward athletic inclination FIRST so pelvis pitch compensates floor grounding cleanly
    const activeTargetY = racketTargetPos ? racketTargetPos.y : 0.94;
    const activeRelX = racketTargetPos ? (racketTargetPos.x - this.posePos.x) * dirFactor : 0.18;
    const lowReachBend = THREE.MathUtils.clamp((0.98 - activeTargetY) * 2.8, 0, 0.72);
    const highReachStand = THREE.MathUtils.clamp((activeTargetY - 1.08) * 0.85, 0, 0.22);
    const crouchIntensity = THREE.MathUtils.clamp(
      speed * 0.14 + (this.swingMode !== 'idle' ? 0.16 : 0) + splitBend + lowReachBend - highReachStand,
      0,
      1.0
    );

    let targetTorsoYaw = 0.06;
    let targetTorsoTilt = 0.22 + crouchIntensity * 0.16 + lowReachBend * 0.28 - highReachStand * 0.18;
    if (this.swingMode === 'windup') {
      const wProg = 1 - this.swingTimer / this.swingDuration;
      targetTorsoYaw = (this.swingForehand ? -0.34 : 0.24) * wProg;
      targetTorsoTilt += 0.05;
    } else if (this.swingMode === 'follow' || this.followThroughHold > 0) {
      const fProg = this.swingTimer > 0 ? 1 - this.swingTimer / this.swingDuration : 1 - this.followThroughHold / 0.24;
      const arc = this.swingTimer > 0 ? THREE.MathUtils.lerp(-0.28, 0.30, fProg) : THREE.MathUtils.lerp(0.30, 0.06, fProg);
      targetTorsoYaw = this.swingForehand ? arc : -arc * 0.72;
      targetTorsoTilt += this.swingShotType === 'smash' ? 0.07 : 0.03;
    } else if (racketTargetPos) {
      targetTorsoYaw = THREE.MathUtils.clamp(-activeRelX * 0.42, -0.24, 0.24);
    }

    if (this.reactionTimer > 0) {
      const rp = Math.sin((1 - this.reactionTimer / 0.72) * Math.PI);
      if (this.reactionType === 'win') {
        targetTorsoTilt -= rp * 0.14;
      } else if (this.reactionType === 'miss') {
        targetTorsoTilt += rp * 0.10;
      }
    }

    const spineRate = 1 - Math.exp(-16 * clampedDt);
    this.smoothTorsoYaw = THREE.MathUtils.lerp(this.smoothTorsoYaw, targetTorsoYaw, spineRate);
    this.smoothTorsoTilt = THREE.MathUtils.lerp(this.smoothTorsoTilt, targetTorsoTilt, spineRate);

    const pelvisPitch = -this.smoothTorsoTilt * 0.16;
    const pelvisRoll = lungeRoll * 0.18;
    const targetReachRoll = THREE.MathUtils.clamp(-(activeRelX - 0.12) * 0.26, -0.18, 0.18);
    const swayRoll = -lungeRoll * 0.35 + targetReachRoll + Math.cos(this.gaitPhase) * 0.025 * this.gaitAmp;
    const breathBob = Math.sin(this.breathTime * 2.1) * 0.010;

    // Leg flexion (ROM-clamped hips & knees prevent shorts/thigh clipping; compensated cleanly against pelvisPitch)
    const baseHipFlex = 0.28 + crouchIntensity * 0.50;
    const baseKneeFlex = -(0.54 + crouchIntensity * 0.78);

    const hipRollL = THREE.MathUtils.clamp(-0.11 + THREE.MathUtils.clamp(-lungeRoll * 0.8 + strideRoll * 0.4, -0.22, 0.12), -0.26, 0.06);
    const hipRollR = THREE.MathUtils.clamp(0.11 + THREE.MathUtils.clamp(-lungeRoll * 0.8 - strideRoll * 0.4, -0.12, 0.22), -0.06, 0.26);

    const lHipX = THREE.MathUtils.clamp(baseHipFlex + strideFwd, 0.12, 0.82);
    const lKneeX = THREE.MathUtils.clamp(baseKneeFlex - Math.max(0, -strideFwd) * 0.42, -1.36, -0.22);
    const rHipX = THREE.MathUtils.clamp(baseHipFlex - strideFwd, 0.12, 0.82);
    const rKneeX = THREE.MathUtils.clamp(baseKneeFlex - Math.max(0, strideFwd) * 0.42, -1.36, -0.22);

    this.leftHip.rotation.set(lHipX, 0, hipRollL);
    this.leftKnee.rotation.set(lKneeX, 0, 0);
    this.rightHip.rotation.set(rHipX, 0, hipRollR);
    this.rightKnee.rotation.set(rKneeX, 0, 0);

    // Keep shoes planted flush against court floor (including pelvisPitch & pelvisRoll world compensation)
    const heelLiftL = Math.max(0, -strideFwd) * 0.12;
    const heelLiftR = Math.max(0, strideFwd) * 0.12;
    const lThighWorldX = pelvisPitch + lHipX;
    const lShinWorldX = lThighWorldX + lKneeX;
    const rThighWorldX = pelvisPitch + rHipX;
    const rShinWorldX = rThighWorldX + rKneeX;

    this.leftAnkle.rotation.set(-lShinWorldX - heelLiftL, 0.08, -(hipRollL + pelvisRoll) * 0.94);
    this.rightAnkle.rotation.set(-rShinWorldX - heelLiftR, -0.08, -(hipRollR + pelvisRoll) * 0.94);

    // Dynamic exact court floor grounding (includes pelvis lateral roll hip-drop and sole half-width clearance)
    const pelvisDropShift = ANAT.HIP_X * Math.abs(Math.sin(pelvisRoll));
    const lFootDrop =
      (ANAT.PELVIS_Y - ANAT.HIP_Y) * Math.cos(pelvisPitch) +
      pelvisDropShift +
      ANAT.THIGH_LEN * Math.cos(lThighWorldX) * Math.cos(hipRollL) +
      ANAT.SHIN_LEN * Math.cos(lShinWorldX) * Math.cos(hipRollL) +
      ANAT.SHOE_SOLE_DROP +
      Math.sin(heelLiftL) * 0.172 +
      Math.abs(Math.sin(hipRollL + pelvisRoll)) * 0.045;
    const rFootDrop =
      (ANAT.PELVIS_Y - ANAT.HIP_Y) * Math.cos(pelvisPitch) +
      pelvisDropShift +
      ANAT.THIGH_LEN * Math.cos(rThighWorldX) * Math.cos(hipRollR) +
      ANAT.SHIN_LEN * Math.cos(rShinWorldX) * Math.cos(hipRollR) +
      ANAT.SHOE_SOLE_DROP +
      Math.sin(heelLiftR) * 0.172 +
      Math.abs(Math.sin(hipRollR + pelvisRoll)) * 0.045;
    const groundedPelvisY = Math.max(lFootDrop, rFootDrop);
    this.pelvis.position.set(0, groundedPelvisY + hopY, 0);

    // Negative rotation around +X leans spine (+Y) forward (-Z) toward the table; neck/head counter (+X) to keep eyes level on ball
    this.pelvis.rotation.set(pelvisPitch, this.smoothTorsoYaw * 0.22, pelvisRoll);
    this.spineLower.rotation.set(-this.smoothTorsoTilt * 0.38, this.smoothTorsoYaw * 0.36, swayRoll * 0.5);
    this.spineUpper.rotation.set(-this.smoothTorsoTilt * 0.44 - breathBob, this.smoothTorsoYaw * 0.42, swayRoll * 0.5);

    // Cervical neck + head counter-compensation & chin clearance clamping
    const dxBall = (this.smoothedBall.x - this.posePos.x) * dirFactor;
    const dzBall = Math.max(0.35, (this.posePos.z - this.smoothedBall.z) * dirFactor);
    const dyBall = this.smoothedBall.y - 1.48;
    const rawHeadYaw = THREE.MathUtils.clamp(-Math.atan2(dxBall, dzBall) - this.smoothTorsoYaw * 0.78, -0.58, 0.58);
    const rawHeadPitch = THREE.MathUtils.clamp(Math.atan2(dyBall, Math.hypot(dxBall, dzBall)) + 0.12, -0.35, 0.32);

    this.smoothHeadYaw = THREE.MathUtils.lerp(this.smoothHeadYaw, rawHeadYaw, 1 - Math.exp(-14 * clampedDt));
    this.smoothHeadPitch = THREE.MathUtils.lerp(this.smoothHeadPitch, rawHeadPitch, 1 - Math.exp(-14 * clampedDt));

    this.neck.rotation.set(this.smoothTorsoTilt * 0.42 + this.smoothHeadPitch * 0.35, this.smoothHeadYaw * 0.35, -swayRoll * 0.6);
    this.head.rotation.set(this.smoothTorsoTilt * 0.28 + this.smoothHeadPitch * 0.65, this.smoothHeadYaw * 0.65, -swayRoll * 0.3);

    // Update skeleton/collider world matrices before collision-free arm solving
    this.root.updateMatrixWorld(true);
    this.updateBodyColliders();

    // Smooth ball-tracked racket target with compact backswing & outside-shoulder follow-through (never in front of face)
    const baseTarget = racketTargetPos || _v3.set(this.posePos.x + 0.22 * dirFactor, 0.94, this.posePos.z - 0.34 * dirFactor);
    const trackRate = 1 - Math.exp(-26 * clampedDt);
    const normRate = 1 - Math.exp(-20 * clampedDt);

    if (this.swingMode === 'windup') {
      const wp = Math.sin((1 - this.swingTimer / this.swingDuration) * (Math.PI * 0.5));
      if (this.swingForehand) {
        _v0.set(0.20 * wp, -0.04 * wp, 0.16 * wp);
      } else {
        _v0.set(-0.14 * wp, -0.04 * wp, -0.05 * wp);
      }
      _v0.applyQuaternion(this.root.quaternion);
      _swingTarget.copy(baseTarget).add(_v0);
      this.smoothedRacketTarget.lerp(_swingTarget, trackRate);
    } else if (this.swingMode === 'follow' || this.followThroughHold > 0) {
      if (this.swingTimer > 0) {
        const fProg = 1 - this.swingTimer / this.swingDuration;
        const arc = Math.sin(fProg * (Math.PI * 0.65));
        if (this.swingForehand) {
          // Forehand finishes cleanly outside right/front shoulder — never up at eye/nose level
          _v0.set(-0.08 * arc, 0.12 * arc, -0.22 * arc);
        } else {
          _v0.set(0.18 * arc, 0.10 * arc, -0.20 * arc);
        }
        _v0.applyQuaternion(this.root.quaternion);
        _swingTarget.copy(this.swingContactWorld).add(_v0);
        this.smoothedRacketTarget.lerp(_swingTarget, 1 - Math.exp(-34 * clampedDt));
      } else {
        const recT = 1 - this.followThroughHold / 0.24;
        this.smoothedRacketTarget.lerp(baseTarget, THREE.MathUtils.clamp(trackRate * (0.55 + recT * 0.45), 0, 1));
      }
    } else {
      this.smoothedRacketTarget.lerp(baseTarget, trackRate);
    }

    // Prevent idle/rally racket target from hovering up in front of face unless chasing an overhead smash
    const maxComfortRacketY = this.swingShotType === 'smash' ? groundedPelvisY + 0.62 : groundedPelvisY + 0.45;
    if (this.smoothedRacketTarget.y > maxComfortRacketY) {
      this.smoothedRacketTarget.y = maxComfortRacketY;
    }

    const targetNorm = racketNormalDir || _v4.set(0, 0.15, -dirFactor);
    this.smoothedRacketNorm.lerp(targetNorm, normRate);
    if (this.smoothedRacketNorm.lengthSq() > 1e-5) this.smoothedRacketNorm.normalize();

    const effectiveForehandFace =
      this.swingMode === 'follow' || this.swingMode === 'windup' ? this.swingForehand : useForehandFace;
    this.solvePlayingArmIK(this.smoothedRacketTarget, this.smoothedRacketNorm, effectiveForehandFace);
    this.rightWrist.getWorldPosition(_rWristCurrent);

    // Non-playing left balance arm at natural waist/rib height (never hovering in front of face)
    this.poseNonPlayingArm(isServing, _rWristCurrent);

    this.root.updateMatrixWorld(true);
    this.getBladeWorldPose(this.currentRacketCenter, this.currentRacketNormal);
  }

  /**
   * Refreshes inverse world matrices of torso, pelvis, and head colliders for zero-GC limb pushout checks.
   */
  updateBodyColliders() {
    _spineUpperMat.copy(this.spineUpper.matrixWorld);
    _spineUpperInv.copy(_spineUpperMat).invert();
    _pelvisMat.copy(this.pelvis.matrixWorld);
    _pelvisInv.copy(_pelvisMat).invert();
    _headMat.copy(this.head.matrixWorld);
    _headInv.copy(_headMat).invert();
  }

  /**
   * Projects a candidate world point cleanly outside torso, pelvis/shorts, and head collision hulls
   * so arms, hands, and racket never intersect the body mesh.
   */
  pushPointOutOfBody(worldPt, margin = 0.065) {
    // 1. Torso chest & ribcage capsule (in spineUpper local space)
    _pb0.copy(worldPt).applyMatrix4(_spineUpperInv);
    if (_pb0.y > -0.34 && _pb0.y < 0.23) {
      const rx = 0.175 + margin;
      const rz = 0.128 + margin;
      const nx = _pb0.x / rx;
      const nz = _pb0.z / rz;
      const d2 = nx * nx + nz * nz;
      if (d2 < 1.0) {
        // When crossing front of chest, bias projection smoothly forward (-Z) rather than backwards
        if (_pb0.z <= 0.03 && Math.abs(nx) < 0.72) {
          _pb0.z = -rz * Math.sqrt(Math.max(0.04, 1 - nx * nx));
        } else {
          const d = Math.sqrt(Math.max(1e-6, d2));
          _pb0.x = (nx / d) * rx;
          _pb0.z = (nz / d) * rz;
        }
        worldPt.copy(_pb0).applyMatrix4(_spineUpperMat);
      }
    }

    // 2. Pelvis, waist & shorts exclusion hull (in pelvis local space)
    _pb0.copy(worldPt).applyMatrix4(_pelvisInv);
    if (_pb0.y > -0.26 && _pb0.y < 0.11) {
      const rx = 0.172 + margin;
      const rz = 0.128 + margin;
      const nx = _pb0.x / rx;
      const nz = _pb0.z / rz;
      const d2 = nx * nx + nz * nz;
      if (d2 < 1.0) {
        if (_pb0.z <= 0.04 && Math.abs(nx) < 0.75) {
          _pb0.z = -rz * Math.sqrt(Math.max(0.04, 1 - nx * nx));
        } else {
          const d = Math.sqrt(Math.max(1e-6, d2));
          _pb0.x = (nx / d) * rx;
          _pb0.z = (nz / d) * rz;
        }
        worldPt.copy(_pb0).applyMatrix4(_pelvisMat);
      }
    }

    // 3. Cranium & chin exclusion sphere (in head local space)
    _pb0.copy(worldPt).applyMatrix4(_headInv);
    const headRad = 0.118 + margin;
    const hd2 = _pb0.x * _pb0.x + _pb0.y * _pb0.y + _pb0.z * _pb0.z;
    if (hd2 < headRad * headRad) {
      const hd = Math.sqrt(Math.max(1e-6, hd2));
      if (hd < 1e-4) _pb0.set(0, 0, -headRad);
      else _pb0.multiplyScalar(headRad / hd);
      worldPt.copy(_pb0).applyMatrix4(_headMat);
    }
  }

  poseNonPlayingArm(isServing, rWristWorld = null) {
    this.leftShoulder.getWorldPosition(_lShoulderPos);
    const L1 = ANAT.UPPER_ARM_LEN;
    const L2 = ANAT.FOREARM_LEN;

    // Deflect left balance arm gently outward-left if right wrist crosses across chest front
    let crossDeflect = 0;
    if (rWristWorld) {
      _v0.copy(rWristWorld).applyMatrix4(_spineUpperInv);
      if (_v0.x < 0.08 && _v0.z < 0.05) {
        crossDeflect = THREE.MathUtils.clamp((0.08 - _v0.x) * 0.45, 0, 0.16);
      }
    }

    // Compute natural waist/rib-level free balance arm pose (keeps hand away from face except during brief serve toss peak)
    if (this.serveTossTimer > 0) {
      const tp = 1 - this.serveTossTimer / 0.56;
      const liftY = Math.sin(tp * Math.PI);
      _lElbowWorld.set(-0.08, -0.22 + liftY * 0.10, -0.12);
      _lWristWorld.set(-0.02, -0.32 + liftY * 0.28, -0.30);
    } else if (isServing) {
      _lElbowWorld.set(-0.08, -0.24, -0.10);
      _lWristWorld.set(0.02, -0.34, -0.28);
    } else {
      const counterZ = -this.smoothTorsoYaw * 0.14;
      _lElbowWorld.set(-0.09 - crossDeflect * 0.4, -0.25, -0.06 + counterZ);
      _lWristWorld.set(-0.02 - crossDeflect, -0.34, -0.26);
    }

    _lElbowWorld.applyQuaternion(this.root.quaternion).add(_lShoulderPos);
    _lWristWorld.applyQuaternion(this.root.quaternion).add(_lShoulderPos);

    // Clamp exact elbow reach L1 & enforce strict body collision clearance on elbow + mid-forearm + wrist + fingertips
    _dir.subVectors(_lElbowWorld, _lShoulderPos);
    if (_dir.lengthSq() > 1e-6) _lElbowWorld.copy(_lShoulderPos).addScaledVector(_dir.normalize(), L1);
    this.pushPointOutOfBody(_lElbowWorld, 0.068);
    _dir.subVectors(_lElbowWorld, _lShoulderPos).normalize();
    _lElbowWorld.copy(_lShoulderPos).addScaledVector(_dir, L1);

    // Ensure forearm & open hand fingertips stay clear of torso, shorts, and right wrist
    this.pushPointOutOfBody(_lWristWorld, 0.085);
    _dir.subVectors(_lWristWorld, _lElbowWorld);
    if (_dir.lengthSq() > 1e-6) {
      _lWristWorld.copy(_lElbowWorld).addScaledVector(_dir.normalize(), L2);
    }
    this.pushPointOutOfBody(_lWristWorld, 0.085);

    _midArm.lerpVectors(_lElbowWorld, _lWristWorld, 0.5);
    this.pushPointOutOfBody(_midArm, 0.072);
    _dir.subVectors(_midArm, _lElbowWorld);
    if (_dir.lengthSq() > 1e-6) {
      _lWristWorld.copy(_lElbowWorld).addScaledVector(_dir.normalize(), L2);
    }

    // Check left open-hand fingertip reach (+0.078m past lWrist) & avoid colliding with right wrist
    _dir.subVectors(_lWristWorld, _lElbowWorld).normalize();
    _bladeCheckPt.copy(_lWristWorld).addScaledVector(_dir, 0.078);
    const tipPreX = _bladeCheckPt.x;
    const tipPreY = _bladeCheckPt.y;
    const tipPreZ = _bladeCheckPt.z;
    this.pushPointOutOfBody(_bladeCheckPt, 0.048);
    _lWristWorld.x += _bladeCheckPt.x - tipPreX;
    _lWristWorld.y += _bladeCheckPt.y - tipPreY;
    _lWristWorld.z += _bladeCheckPt.z - tipPreZ;

    if (rWristWorld && _lWristWorld.distanceTo(rWristWorld) < 0.14) {
      _dir.subVectors(_lWristWorld, rWristWorld);
      if (_dir.lengthSq() < 1e-6) _dir.set(-1, 0, -0.3).applyQuaternion(this.root.quaternion);
      _lWristWorld.copy(rWristWorld).addScaledVector(_dir.normalize(), 0.14);
      this.pushPointOutOfBody(_lWristWorld, 0.085);
    }

    // Re-lock exact forearm length L2 cleanly
    _dir.subVectors(_lWristWorld, _lElbowWorld);
    if (_dir.lengthSq() > 1e-6) _lWristWorld.copy(_lElbowWorld).addScaledVector(_dir.normalize(), L2);

    _lTargetElbow.subVectors(_lElbowWorld, _lShoulderPos).normalize();
    _lTargetWrist.subVectors(_lWristWorld, _lElbowWorld).normalize();

    _hingeTarget.crossVectors(_lTargetElbow, _lTargetWrist);
    if (_hingeTarget.lengthSq() < 1e-4) _hingeTarget.set(-0.4, -0.8, 0.2).applyQuaternion(this.root.quaternion);
    _side.crossVectors(_hingeTarget, _lTargetElbow).normalize();

    aimBoneWorld(this.leftShoulder, this.spineUpper, _lArmBindDir, _lTargetElbow, _lBindFrontNormal, _side, _quat0);
    this.leftShoulder.updateMatrixWorld(true);

    // Keep left open hand thumb edge oriented naturally upward/inward
    _v0.set(0, 1, 0);
    _v0.addScaledVector(_lTargetWrist, -_v0.dot(_lTargetWrist));
    if (_v0.lengthSq() < 1e-5) _v0.set(0, 0, -1).applyQuaternion(this.root.quaternion);
    _v0.normalize();
    aimBoneWorld(this.leftElbow, this.leftShoulder, _lArmBindDir, _lTargetWrist, _lBindFrontNormal, _v0, _quat1);
    this.leftElbow.updateMatrixWorld(true);
    this.leftWrist.rotation.set(0, 0, 0);
  }

  solvePlayingArmIK(bladeWorldTarget, racketNormalWorld, useForehandFace = true) {
    const L1 = ANAT.UPPER_ARM_LEN;
    const L2 = ANAT.FOREARM_LEN;
    const gripOffset = RACKET.GRIP_OFFSET + ANAT.WRIST_TO_RACKET_ORIGIN;

    _racketNormal.copy(racketNormalWorld).normalize();
    if (!useForehandFace) {
      _racketNormal.negate();
    }
    const dirFactor = this.playerId === 1 ? 1 : -1;
    // Low table shots orient handle cleanly outward above tabletop (0.76m) so knuckles never plunge under table surface
    const lowFlatBlend = THREE.MathUtils.clamp((0.94 - bladeWorldTarget.y) * 5.8, 0, 0.98);
    const baseTipX = useForehandFace ? -0.24 : -0.34;
    _racketUp
      .set(THREE.MathUtils.lerp(baseTipX, -0.95, lowFlatBlend) * dirFactor, THREE.MathUtils.lerp(0.94, 0.30, lowFlatBlend), 0)
      .normalize();
    _racketRight.crossVectors(_racketUp, _racketNormal);
    if (_racketRight.lengthSq() < 1e-5) {
      _racketRight.set(1, 0, 0);
    }
    _racketRight.normalize();
    _racketUp.crossVectors(_racketNormal, _racketRight).normalize();

    _wristTargetWorld.copy(bladeWorldTarget).addScaledVector(_racketUp, -gripOffset);
    this.rightShoulder.getWorldPosition(_shoulderWorld);

    // Ensure blade center & wrist both clear torso/pelvis/head before 2-bone solving
    this.pushPointOutOfBody(_wristTargetWorld, 0.082);
    _bladeCheckPt.copy(_wristTargetWorld).addScaledVector(_racketUp, gripOffset);
    const bladePreX = _bladeCheckPt.x;
    const bladePreY = _bladeCheckPt.y;
    const bladePreZ = _bladeCheckPt.z;
    this.pushPointOutOfBody(_bladeCheckPt, 0.082);
    _wristTargetWorld.x += _bladeCheckPt.x - bladePreX;
    _wristTargetWorld.y += _bladeCheckPt.y - bladePreY;
    _wristTargetWorld.z += _bladeCheckPt.z - bladePreZ;
    this.pushPointOutOfBody(_wristTargetWorld, 0.082);

    // Compute forward-biased anatomical elbow pole (swings elbow forward -Z during cross-body backhands)
    _parentInvQuat.copy(this.root.quaternion).invert();
    _v1.subVectors(_wristTargetWorld, _shoulderWorld).applyQuaternion(_parentInvQuat);
    const crossness = THREE.MathUtils.clamp((-_v1.x + 0.06) / 0.36, 0, 1);
    _pole
      .set(0.54, THREE.MathUtils.lerp(-0.76, -0.52, crossness), THREE.MathUtils.lerp(0.10, -0.88, crossness))
      .normalize()
      .applyQuaternion(this.root.quaternion);

    const maxReach = L1 + L2 - 0.014;
    const minReach = 0.265; // Minimum ~57 deg interior elbow angle prevents forearm/bicep collision

    // Iteratively ensure shoulder->elbow->wrist arm segments never slice through torso/chest/pelvis/head
    for (let pass = 0; pass < 4; pass++) {
      _dir.subVectors(_wristTargetWorld, _shoulderWorld);
      let dist = _dir.length();
      if (dist > maxReach) {
        dist = maxReach;
        _wristTargetWorld.copy(_shoulderWorld).addScaledVector(_dir.normalize(), maxReach);
      } else if (dist < minReach) {
        dist = minReach;
        if (_dir.lengthSq() < 1e-6) _dir.set(0.15 * dirFactor, -0.45, -0.6 * dirFactor);
        _wristTargetWorld.copy(_shoulderWorld).addScaledVector(_dir.normalize(), minReach);
      }
      this.pushPointOutOfBody(_wristTargetWorld, 0.085);

      // Push shoulder->wrist chord forward if a far cross-body target cuts straight across the chest
      _midArm.lerpVectors(_shoulderWorld, _wristTargetWorld, 0.55);
      const chordPreX = _midArm.x;
      const chordPreY = _midArm.y;
      const chordPreZ = _midArm.z;
      this.pushPointOutOfBody(_midArm, 0.068);
      _wristTargetWorld.x += (_midArm.x - chordPreX) * 1.35;
      _wristTargetWorld.y += (_midArm.y - chordPreY) * 0.65;
      _wristTargetWorld.z += (_midArm.z - chordPreZ) * 1.35;
      this.pushPointOutOfBody(_wristTargetWorld, 0.085);

      _dir.subVectors(_wristTargetWorld, _shoulderWorld);
      dist = THREE.MathUtils.clamp(_dir.length(), minReach, maxReach);
      if (dist < 1e-5) _dir.set(0.15 * dirFactor, -0.45, -0.6 * dirFactor);
      _dir.normalize();
      _wristTargetWorld.copy(_shoulderWorld).addScaledVector(_dir, dist);

      // Cosine-law 2-bone elbow position using current active pole direction
      const cosAngle = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
      const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

      if (pass === 0) {
        _side.crossVectors(_dir, _pole);
        if (_side.lengthSq() < 1e-5) _side.set(1, 0, 0);
        _side.normalize();
        _bendDir.crossVectors(_side, _dir).normalize();
      } else {
        // Refine plane directly from previously pushed-out elbow hint
        _bendDir.subVectors(_elbowWorld, _shoulderWorld);
        _bendDir.addScaledVector(_dir, -_bendDir.dot(_dir));
        if (_bendDir.lengthSq() < 1e-5) {
          _side.crossVectors(_dir, _pole).normalize();
          _bendDir.crossVectors(_side, _dir);
        }
        _bendDir.normalize();
        _side.crossVectors(_dir, _bendDir).normalize();
      }

      _elbowWorld
        .copy(_shoulderWorld)
        .addScaledVector(_dir, cosAngle * L1)
        .addScaledVector(_bendDir, sinAngle * L1);

      // Enforce body exclusion on elbow and forearm midpoint
      const preElX = _elbowWorld.x;
      const preElY = _elbowWorld.y;
      const preElZ = _elbowWorld.z;
      this.pushPointOutOfBody(_elbowWorld, 0.072);

      _midArm.lerpVectors(_elbowWorld, _wristTargetWorld, 0.50);
      const preMidX = _midArm.x;
      const preMidY = _midArm.y;
      const preMidZ = _midArm.z;
      this.pushPointOutOfBody(_midArm, 0.072);

      const dMidX = _midArm.x - preMidX;
      const dMidY = _midArm.y - preMidY;
      const dMidZ = _midArm.z - preMidZ;
      _elbowWorld.x += dMidX * 0.65;
      _elbowWorld.y += dMidY * 0.65;
      _elbowWorld.z += dMidZ * 0.65;
      this.pushPointOutOfBody(_elbowWorld, 0.072);

      if (pass < 3) {
        if (dMidX * dMidX + dMidY * dMidY + dMidZ * dMidZ > 1e-6) {
          _wristTargetWorld.x += dMidX * 0.85;
          _wristTargetWorld.y += dMidY * 0.85;
          _wristTargetWorld.z += dMidZ * 0.85;
        }
        if ((_elbowWorld.x - preElX) ** 2 + (_elbowWorld.y - preElY) ** 2 + (_elbowWorld.z - preElZ) ** 2 > 1e-6) {
          _wristTargetWorld.x += (_elbowWorld.x - preElX) * 0.40;
          _wristTargetWorld.z += (_elbowWorld.z - preElZ) * 0.40;
        }
      }
    }

    // Final exact bone-length solve on the exact (L1, L2, finalDist) triangle preserving interior elbow >= 57 deg
    this.pushPointOutOfBody(_wristTargetWorld, 0.085);
    _dir.subVectors(_wristTargetWorld, _shoulderWorld);
    let finalDist = THREE.MathUtils.clamp(_dir.length(), minReach, maxReach);
    if (_dir.lengthSq() < 1e-6) _dir.set(0.15 * dirFactor, -0.45, -0.6 * dirFactor);
    _dir.normalize();
    _wristTargetWorld.copy(_shoulderWorld).addScaledVector(_dir, finalDist);

    const cosA = THREE.MathUtils.clamp((L1 * L1 + finalDist * finalDist - L2 * L2) / (2 * L1 * finalDist), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    _bendDir.subVectors(_elbowWorld, _shoulderWorld);
    _bendDir.addScaledVector(_dir, -_bendDir.dot(_dir));
    if (_bendDir.lengthSq() < 1e-5) {
      _side.crossVectors(_dir, _pole);
      if (_side.lengthSq() < 1e-5) _side.set(1, 0, 0);
      _side.normalize();
      _bendDir.crossVectors(_side, _dir);
    }
    _bendDir.normalize();
    _side.crossVectors(_dir, _bendDir).normalize();
    _elbowWorld.copy(_shoulderWorld).addScaledVector(_dir, cosA * L1).addScaledVector(_bendDir, sinA * L1);

    // Upper arm target dir & forearm target dir
    _v1.subVectors(_elbowWorld, _shoulderWorld).normalize();
    _v2.subVectors(_wristTargetWorld, _elbowWorld).normalize();

    // Stabilize upper-arm roll so deltoid/bicep twist aligns smoothly with elbow bend plane
    _hingeTarget.crossVectors(_v1, _v2);
    if (_hingeTarget.lengthSq() < 1e-4) {
      _hingeTarget.copy(_side);
    } else {
      _hingeTarget.normalize();
    }
    _bendDir.crossVectors(_hingeTarget, _v1).normalize();

    aimBoneWorld(this.rightShoulder, this.spineUpper, _rArmBindDir, _v1, _rBindFrontNormal, _bendDir, _quat0);
    this.rightShoulder.updateMatrixWorld(true);

    // Align forearm bone to reach wrist cleanly
    aimBoneWorld(this.rightElbow, this.rightShoulder, _rArmBindDir, _v2, null, null, _quat1);
    this.rightElbow.updateMatrixWorld(true);

    // Orient wrist bone so racket blade (+Z normal) + palm grip align cleanly with target racket orientation
    _mat4.makeBasis(_racketRight, _racketUp, _racketNormal);
    _quat0.setFromRotationMatrix(_mat4);
    this.rightElbow.getWorldQuaternion(_parentInvQuat).invert();
    this.rightWrist.quaternion.copy(_parentInvQuat).multiply(_quat0);
  }

  getBladeWorldPose(posOut, normalOut) {
    this.root.updateMatrixWorld(true);
    this.racket.userData.bladeCenterNode.getWorldPosition(posOut);
    this.racket.getWorldQuaternion(_quat0);
    normalOut.set(0, 0, 1).applyQuaternion(_quat0).normalize();
  }

  dispose() {
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) {
      m.map?.dispose();
      m.bumpMap?.dispose();
      m.dispose();
    }
  }
}
