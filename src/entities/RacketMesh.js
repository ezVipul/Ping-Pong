import * as THREE from 'three';
import { RACKET } from '../constants.js';
import { createRubberTextures, createWoodGrainTexture } from '../scene/ProceduralTextures.js';

let sharedAssets = null;

function getSharedRacketAssets() {
  if (sharedAssets) return sharedAssets;

  const woodTex = createWoodGrainTexture();
  const redTex = createRubberTextures('#b91c1c');
  const blackTex = createRubberTextures('#17181d');

  // Authentic teardrop / pro competition blade profile
  const bladeShape = new THREE.Shape();
  const rw = RACKET.BLADE_RADIUS * 0.95; // ~7.6cm half width
  const rh = RACKET.BLADE_RADIUS * 1.03; // ~8.2cm half height
  bladeShape.moveTo(-0.017, -rh * 0.88);
  bladeShape.bezierCurveTo(-rw * 1.04, -rh * 0.68, -rw * 1.05, rh * 0.45, 0, rh);
  bladeShape.bezierCurveTo(rw * 1.05, rh * 0.45, rw * 1.04, -rh * 0.68, 0.017, -rh * 0.88);
  bladeShape.lineTo(-0.017, -rh * 0.88);

  const woodCoreGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: RACKET.BLADE_THICKNESS,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 2,
    curveSegments: 28,
  });
  woodCoreGeo.center();

  // Rubber face sheets slightly proud of wood core
  const rubberGeo = new THREE.ShapeGeometry(bladeShape, 28);
  const rubberMatRed = new THREE.MeshStandardMaterial({
    map: redTex.map,
    bumpMap: redTex.bumpMap,
    bumpScale: 0.0012,
    roughness: 0.48,
    metalness: 0.04,
  });

  const rubberMatBlack = new THREE.MeshStandardMaterial({
    map: blackTex.map,
    bumpMap: blackTex.bumpMap,
    bumpScale: 0.0012,
    roughness: 0.44,
    metalness: 0.06,
  });

  const woodEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xd4a97d,
    roughness: 0.55,
    metalness: 0.05,
  });

  // Flared shakehand handle geometry
  const handleGeo = new THREE.CylinderGeometry(0.0135, 0.0175, RACKET.HANDLE_LENGTH, 16);
  handleGeo.scale(1.18, 1, 0.72); // Ergonomic oval cross-section

  const handleMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.45,
    metalness: 0.05,
  });

  const capGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.004, 14);
  capGeo.scale(1.18, 1, 0.72);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xc5a059,
    roughness: 0.35,
    metalness: 0.55,
  });

  sharedAssets = {
    woodCoreGeo,
    rubberGeo,
    rubberMatRed,
    rubberMatBlack,
    woodEdgeMat,
    handleGeo,
    handleMat,
    capGeo,
    capMat,
  };
  return sharedAssets;
}

/**
 * Creates a realistic 3D table tennis racket centered at the grip point (origin = hand grip),
 * extending along +Y so blade center sits at (0, RACKET.GRIP_OFFSET, 0) with forehand normal +Z.
 */
export function createRacketMesh(forehandRed = true) {
  const assets = getSharedRacketAssets();
  const group = new THREE.Group();
  group.name = 'TableTennisRacket';

  const bladeCenterY = RACKET.GRIP_OFFSET;

  // Laminated wood blade core
  const woodBlade = new THREE.Mesh(assets.woodCoreGeo, assets.woodEdgeMat);
  woodBlade.position.y = bladeCenterY;
  woodBlade.castShadow = true;
  woodBlade.receiveShadow = true;
  group.add(woodBlade);

  // Forehand rubber (+Z)
  const fhRubber = new THREE.Mesh(
    assets.rubberGeo,
    forehandRed ? assets.rubberMatRed : assets.rubberMatBlack
  );
  fhRubber.position.set(0, bladeCenterY, RACKET.BLADE_HALF_THICKNESS + 0.0012);
  fhRubber.castShadow = true;
  fhRubber.receiveShadow = true;
  group.add(fhRubber);

  // Backhand rubber (-Z)
  const bhRubber = new THREE.Mesh(
    assets.rubberGeo,
    forehandRed ? assets.rubberMatBlack : assets.rubberMatRed
  );
  bhRubber.position.set(0, bladeCenterY, -(RACKET.BLADE_HALF_THICKNESS + 0.0012));
  bhRubber.rotation.y = Math.PI;
  bhRubber.castShadow = true;
  bhRubber.receiveShadow = true;
  group.add(bhRubber);

  // Flared ergonomic wood handle extending down from blade neck
  const handle = new THREE.Mesh(assets.handleGeo, assets.handleMat);
  handle.position.y = 0.012;
  handle.castShadow = true;
  handle.receiveShadow = true;
  group.add(handle);

  // End cap badge at bottom of handle
  const cap = new THREE.Mesh(assets.capGeo, assets.capMat);
  cap.position.y = -RACKET.HANDLE_LENGTH * 0.5 + 0.012;
  group.add(cap);

  // Edge guard marker node for blade center world queries
  const bladeCenterNode = new THREE.Object3D();
  bladeCenterNode.position.set(0, bladeCenterY, 0);
  group.add(bladeCenterNode);

  group.userData.bladeCenterNode = bladeCenterNode;
  return group;
}
