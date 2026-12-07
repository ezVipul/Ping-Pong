import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { TABLE } from '../constants.js';
import {
  createBarrierBannerTexture,
  createCourtFloorTexture,
  createCourtRoughnessTexture,
  createNetTexture,
  createTableTopTexture,
} from './ProceduralTextures.js';

const _crowdDummy = new THREE.Object3D();

export class StadiumEnvironment {
  constructor(scene, renderer, quality = 'high') {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = quality;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.crowdTorsos = null;
    this.crowdHeads = null;
    this.crowdHair = null;
    this.crowdArms = null;
    this.crowdSeats = null;
    this.spectators = [];
    this.crowdExcitement = 0;
    this.crowdUpdateAccum = 0;
    this.netWobble = 0;
    this.netMesh = null;
    this.floorReflector = null;
    this.courtFloorMesh = null;
    this.tableTopMat = null;
    this.scoreboardTexture = null;
    this.scoreboardCanvas = null;
    this.scoreboardCtx = null;
    this.envRenderTarget = null;

    this.setupEnvironmentMap();
    this.setupLights();
    this.buildCourtFloor();
    this.buildTableAndNet();
    this.buildArenaBarriersAndUmpire();
    this.buildOverheadRig();
    this.buildStadiumSeatingAndAudience();
  }

  setupEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.36;
    roomEnv.dispose();
    pmrem.dispose();

    this.scene.background = new THREE.Color(0x0c0e11);
    this.scene.fog = new THREE.FogExp2(0x0c0e11, 0.023);
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xe5e7eb, 0x1c1917, 0.58);
    this.group.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfffcf5, 2.35);
    this.keyLight.position.set(2.4, 6.2, 2.6);
    this.keyLight.castShadow = true;
    const shadowSize = this.quality === 'high' ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 1.0;
    this.keyLight.shadow.camera.far = 14.0;
    this.keyLight.shadow.camera.left = -3.2;
    this.keyLight.shadow.camera.right = 3.2;
    this.keyLight.shadow.camera.top = 3.4;
    this.keyLight.shadow.camera.bottom = -3.4;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.015;
    this.keyLight.shadow.radius = 2.4;
    this.group.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0xd1d5db, 0.95);
    rimLight.position.set(-3.2, 4.5, -3.6);
    this.group.add(rimLight);

    // Subtle warm audience rim accent from arena stands
    const crowdFill = new THREE.DirectionalLight(0xfde68a, 0.25);
    crowdFill.position.set(0, 3.2, -5.8);
    this.group.add(crowdFill);

    const tableSpot = new THREE.SpotLight(0xfffdf8, 22, 14, Math.PI / 4.2, 0.58, 1.4);
    tableSpot.position.set(0, 4.9, 0);
    tableSpot.target.position.set(0, TABLE.HEIGHT, 0);
    this.group.add(tableSpot);
    this.group.add(tableSpot.target);
  }

  buildCourtFloor() {
    const floorTex = createCourtFloorTexture();
    const floorRoughness = createCourtRoughnessTexture();
    const floorGeo = new THREE.PlaneGeometry(18, 18);

    if (this.quality === 'high') {
      this.floorReflector = new Reflector(new THREE.PlaneGeometry(10, 10), {
        clipBias: 0.003,
        textureWidth: 256,
        textureHeight: 256,
        color: 0x302426,
        multisample: 0,
      });
      this.floorReflector.rotation.x = -Math.PI / 2;
      this.floorReflector.position.y = -0.002;
      const origOnBeforeRender = this.floorReflector.onBeforeRender;
      this.floorReflector.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
        this.setCrowdVisible(false);
        origOnBeforeRender.call(this.floorReflector, renderer, scene, camera, geometry, material, group);
        this.setCrowdVisible(true);
      };
      this.group.add(this.floorReflector);
    }

    const floorMat = new THREE.MeshPhysicalMaterial({
      map: floorTex,
      roughnessMap: floorRoughness,
      roughness: 0.52,
      metalness: 0.05,
      clearcoat: 0.42,
      clearcoatRoughness: 0.28,
      transparent: this.quality === 'high',
      opacity: this.quality === 'high' ? 0.88 : 1.0,
    });

    this.courtFloorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.courtFloorMesh.rotation.x = -Math.PI / 2;
    this.courtFloorMesh.receiveShadow = true;
    this.group.add(this.courtFloorMesh);
  }

  setCrowdVisible(visible) {
    if (this.crowdTorsos) this.crowdTorsos.visible = visible;
    if (this.crowdHeads) this.crowdHeads.visible = visible;
    if (this.crowdHair) this.crowdHair.visible = visible;
    if (this.crowdArms) this.crowdArms.visible = visible;
    if (this.crowdSeats) this.crowdSeats.visible = visible;
  }

  buildTableAndNet() {
    const tableGroup = new THREE.Group();
    tableGroup.name = 'ITTFTable';

    const topTex = createTableTopTexture('slate');
    this.tableTopMat = new THREE.MeshPhysicalMaterial({
      map: topTex,
      roughness: 0.30,
      metalness: 0.03,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
    });

    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0x14171c,
      roughness: 0.45,
      metalness: 0.30,
    });

    const topGeo = new THREE.BoxGeometry(TABLE.WIDTH, TABLE.THICKNESS, TABLE.LENGTH);
    const tabletop = new THREE.Mesh(topGeo, [edgeMat, edgeMat, this.tableTopMat, edgeMat, edgeMat, edgeMat]);
    tabletop.position.y = TABLE.HEIGHT - TABLE.THICKNESS / 2;
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    tableGroup.add(tabletop);

    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.48,
      metalness: 0.45,
    });
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE.WIDTH - 0.14, 0.06, TABLE.LENGTH - 0.24),
      apronMat
    );
    apron.position.y = TABLE.HEIGHT - TABLE.THICKNESS - 0.03;
    apron.castShadow = true;
    tableGroup.add(apron);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x242933,
      roughness: 0.35,
      metalness: 0.72,
    });
    const accentSteelMat = new THREE.MeshStandardMaterial({
      color: 0xc5a059,
      roughness: 0.35,
      metalness: 0.55,
    });

    const legHeight = TABLE.HEIGHT - TABLE.THICKNESS - 0.03;
    const legGeo = new THREE.BoxGeometry(0.06, legHeight, 0.06);
    const footGeo = new THREE.CylinderGeometry(0.035, 0.042, 0.02, 12);
    const legX = TABLE.HALF_WIDTH - 0.16;
    const legZ = TABLE.HALF_LENGTH - 0.36;

    const legCoords = [
      [-legX, -legZ],
      [legX, -legZ],
      [-legX, legZ],
      [legX, legZ],
    ];
    for (const [lx, lz] of legCoords) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(lx, legHeight / 2 + 0.01, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      tableGroup.add(leg);

      const foot = new THREE.Mesh(footGeo, apronMat);
      foot.position.set(lx, 0.01, lz);
      tableGroup.add(foot);
    }

    const crossbarGeo = new THREE.BoxGeometry(legX * 2, 0.04, 0.04);
    for (const lz of [-legZ, legZ]) {
      const bar = new THREE.Mesh(crossbarGeo, steelMat);
      bar.position.set(0, 0.22, lz);
      bar.castShadow = true;
      tableGroup.add(bar);
    }
    const centerBeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, legZ * 2), steelMat);
    centerBeam.position.set(0, 0.22, 0);
    centerBeam.castShadow = true;
    tableGroup.add(centerBeam);

    const trimGeo = new THREE.BoxGeometry(0.006, 0.035, TABLE.LENGTH * 0.42);
    for (const sx of [-TABLE.HALF_WIDTH + 0.068, TABLE.HALF_WIDTH - 0.068]) {
      const trim = new THREE.Mesh(trimGeo, accentSteelMat);
      trim.position.set(sx, TABLE.HEIGHT - TABLE.THICKNESS - 0.025, 0);
      tableGroup.add(trim);
    }

    const netPostGeo = new THREE.CylinderGeometry(0.012, 0.012, TABLE.NET_HEIGHT + 0.035, 12);
    const clampGeo = new THREE.BoxGeometry(0.04, 0.05, 0.05);
    for (const sideSign of [-1, 1]) {
      const postX = sideSign * TABLE.NET_HALF_WIDTH;
      const post = new THREE.Mesh(netPostGeo, steelMat);
      post.position.set(postX, TABLE.HEIGHT + TABLE.NET_HEIGHT / 2 - 0.01, 0);
      post.castShadow = true;
      tableGroup.add(post);

      const clamp = new THREE.Mesh(clampGeo, steelMat);
      clamp.position.set(sideSign * (TABLE.HALF_WIDTH + 0.02), TABLE.HEIGHT - 0.01, 0);
      tableGroup.add(clamp);
    }

    const netTex = createNetTexture();
    const netGeo = new THREE.PlaneGeometry(TABLE.NET_HALF_WIDTH * 2, TABLE.NET_HEIGHT, 24, 4);
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      roughness: 0.78,
    });
    this.netMesh = new THREE.Mesh(netGeo, netMat);
    this.netMesh.position.set(0, TABLE.HEIGHT + TABLE.NET_HEIGHT / 2, 0);
    this.netMesh.castShadow = true;
    tableGroup.add(this.netMesh);

    this.group.add(tableGroup);
  }

  buildArenaBarriersAndUmpire() {
    const barrierTex = createBarrierBannerTexture('PING PONG PRO', '#c5a059');
    const barrierMat = new THREE.MeshStandardMaterial({
      map: barrierTex,
      roughness: 0.52,
      metalness: 0.12,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.65,
      metalness: 0.35,
    });

    const barrierH = 0.72;
    const courtW = 6.2;
    const courtL = 9.4;

    const backGeo = new THREE.BoxGeometry(courtW, barrierH, 0.07);
    for (const bz of [-courtL / 2, courtL / 2]) {
      const panel = new THREE.Mesh(backGeo, [frameMat, frameMat, frameMat, frameMat, barrierMat, barrierMat]);
      panel.position.set(0, barrierH / 2, bz);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.group.add(panel);
    }

    const sideGeo = new THREE.BoxGeometry(0.07, barrierH, courtL);
    for (const bx of [-courtW / 2, courtW / 2]) {
      const panel = new THREE.Mesh(sideGeo, [barrierMat, barrierMat, frameMat, frameMat, frameMat, frameMat]);
      panel.position.set(bx, barrierH / 2, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.group.add(panel);
    }

    // Courtside umpire desk + subtle score unit beside net (-X side)
    const umpireGroup = new THREE.Group();
    umpireGroup.position.set(-1.68, 0, 0);
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.74, 0.82),
      new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.55, metalness: 0.25 })
    );
    desk.position.y = 0.37;
    desk.castShadow = true;
    umpireGroup.add(desk);
    this.group.add(umpireGroup);

    // Arena scoreboard screen mounted above far court barrier
    this.scoreboardCanvas = document.createElement('canvas');
    this.scoreboardCanvas.width = 1024;
    this.scoreboardCanvas.height = 256;
    this.scoreboardCtx = this.scoreboardCanvas.getContext('2d');
    this.scoreboardTexture = new THREE.CanvasTexture(this.scoreboardCanvas);
    this.scoreboardTexture.colorSpace = THREE.SRGBColorSpace;
    this.updateScoreboard(0, 0, 0, 0, 'PLAYER 1', 'CLUB PRO');

    const boardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 0.9),
      new THREE.MeshBasicMaterial({ map: this.scoreboardTexture })
    );
    boardMesh.position.set(0, 1.48, -6.25);
    this.group.add(boardMesh);

    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(3.96, 1.04, 0.14), frameMat);
    boardFrame.position.set(0, 1.48, -6.33);
    this.group.add(boardFrame);
  }

  buildOverheadRig() {
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      roughness: 0.4,
      metalness: 0.8,
    });
    const lightPanelMat = new THREE.MeshBasicMaterial({ color: 0xf9fafb });

    const rigGroup = new THREE.Group();
    const trussGeo = new THREE.BoxGeometry(4.2, 0.12, 0.16);
    const panelGeo = new THREE.PlaneGeometry(1.1, 0.36);

    for (const zOff of [-1.2, 1.2]) {
      const truss = new THREE.Mesh(trussGeo, trussMat);
      truss.position.set(0, 4.85, zOff);
      rigGroup.add(truss);

      for (const xOff of [-1.2, 1.2]) {
        const panel = new THREE.Mesh(panelGeo, lightPanelMat);
        panel.position.set(xOff, 4.78, zOff);
        panel.rotation.x = Math.PI / 2;
        rigGroup.add(panel);
      }
    }
    this.group.add(rigGroup);
  }

  buildStadiumSeatingAndAudience() {
    // 1. Stepped architectural stadium risers & aisle handrails
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x111419,
      roughness: 0.86,
      metalness: 0.08,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x3f4654,
      roughness: 0.35,
      metalness: 0.72,
    });

    // Far grandstands (3 crisp stepped risers)
    for (let r = 0; r < 3; r++) {
      const riser = new THREE.Mesh(new THREE.BoxGeometry(11.6 + r * 0.8, 0.54, 1.05), standMat);
      riser.position.set(0, 0.27 + r * 0.54, -5.55 - r * 1.02);
      riser.receiveShadow = true;
      this.group.add(riser);
    }

    // Side bleachers (left & right, 2 stepped risers)
    for (const side of [-1, 1]) {
      for (let r = 0; r < 2; r++) {
        const riser = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.54, 9.4 + r * 0.6), standMat);
        riser.position.set(side * (4.45 + r * 1.02), 0.27 + r * 0.54, -0.2);
        riser.receiveShadow = true;
        this.group.add(riser);
      }
      // Courtside safety rail in front of bleachers
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 9.2), railMat);
      rail.position.set(side * 3.92, 0.88, -0.2);
      this.group.add(rail);
    }

    // Back arena architectural acoustic walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 4.5, 0.2), standMat);
    backWall.position.set(0, 2.25, -8.8);
    this.group.add(backWall);

    // 2. Natural seating slots with walkway aisles
    const seatSlots = [];
    // Far rows with central scoreboard aisle gap on upper rows & side aisles
    for (let row = 0; row < 3; row++) {
      const y = 0.54 + row * 0.54;
      const z = -5.52 - row * 1.02;
      for (let x = -5.2; x <= 5.2; x += 0.56) {
        // Leave realistic central walkway aisles at x ~ +/-2.1 and behind scoreboard center on row 0/1
        if (Math.abs(Math.abs(x) - 2.2) < 0.30) continue;
        if (row <= 1 && Math.abs(x) < 1.85) continue; // Keep scoreboard view clear
        seatSlots.push({ x, y, z, yaw: Math.atan2(-x, -z) });
      }
    }

    // Left and right bleachers with center walkway gap at z ~ 0
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        const x = side * (4.42 + row * 1.02);
        const y = 0.54 + row * 0.54;
        for (let z = -4.2; z <= 4.0; z += 0.58) {
          if (Math.abs(z) < 0.36) continue; // Aisle gap aligned with net
          seatSlots.push({ x, y, z, yaw: Math.atan2(-x, -z) });
        }
      }
    }

    // 3. Instanced Molded Stadium Chairs
    const seatGeo = new THREE.BoxGeometry(0.42, 0.44, 0.36);
    const seatMat = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.65,
      metalness: 0.12,
    });
    this.crowdSeats = new THREE.InstancedMesh(seatGeo, seatMat, seatSlots.length);
    const dummy = _crowdDummy;
    for (let i = 0; i < seatSlots.length; i++) {
      const s = seatSlots[i];
      dummy.position.set(s.x, s.y + 0.22, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.crowdSeats.setMatrixAt(i, dummy.matrix);
    }
    this.crowdSeats.instanceMatrix.needsUpdate = true;
    this.group.add(this.crowdSeats);

    // 4. Diverse Lifelike Multi-Part Seated Audience (~88% seat occupancy)
    const occupied = [];
    for (let i = 0; i < seatSlots.length; i++) {
      // Deterministic sparse vacancies at edges so crowd looks natural
      const hash = ((i * 2654435761) >>> 24) & 31;
      if (hash < 3) continue;
      occupied.push({ slot: seatSlots[i], seed: i });
    }

    const specCount = occupied.length;
    const torsoGeo = new THREE.CapsuleGeometry(0.145, 0.24, 5, 10);
    torsoGeo.scale(1.18, 1.0, 0.72);
    const headGeo = new THREE.SphereGeometry(0.088, 12, 10);
    headGeo.scale(0.92, 1.06, 0.98);
    const hairGeo = new THREE.SphereGeometry(0.092, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
    hairGeo.scale(0.94, 1.04, 1.02);
    const armGeo = new THREE.CapsuleGeometry(0.036, 0.20, 4, 8);

    const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.03 });
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
    const armMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.03 });

    this.crowdTorsos = new THREE.InstancedMesh(torsoGeo, torsoMat, specCount);
    this.crowdHeads = new THREE.InstancedMesh(headGeo, headMat, specCount);
    this.crowdHair = new THREE.InstancedMesh(hairGeo, hairMat, specCount);
    this.crowdArms = new THREE.InstancedMesh(armGeo, armMat, specCount * 2);

    const skinPalette = [0xf0c9ad, 0xd9a17c, 0xc6865c, 0xa86b46, 0x704228, 0xe8b896];
    const shirtPalette = [0x25303d, 0x3b4252, 0x5c2b2e, 0x2d4a3e, 0x4b5563, 0x7c6f64, 0x1e293b, 0x9c8f80, 0x374151];
    const hairPalette = [0x18181b, 0x2c221e, 0x4a3525, 0x7c5333, 0xb89668, 0x6b7280];
    const col = new THREE.Color();

    for (let i = 0; i < specCount; i++) {
      const { slot, seed } = occupied[i];
      const heightScale = 0.91 + ((seed * 7) % 10) * 0.018;
      const widthScale = 0.90 + ((seed * 13) % 9) * 0.024;
      const postureTilt = (((seed * 17) % 11) - 5) * 0.02;

      this.spectators.push({
        x: slot.x,
        y: slot.y + 0.40,
        z: slot.z,
        yaw: slot.yaw + (((seed * 5) % 7) - 3) * 0.04,
        hScale: heightScale,
        wScale: widthScale,
        postureTilt,
        phase: seed * 0.83,
      });

      const shirtHex = shirtPalette[(seed * 3) % shirtPalette.length];
      col.setHex(shirtHex).multiplyScalar(0.88);
      this.crowdTorsos.setColorAt(i, col);
      this.crowdArms.setColorAt(i * 2, col);
      this.crowdArms.setColorAt(i * 2 + 1, col);

      const skinHex = skinPalette[(seed * 5) % skinPalette.length];
      col.setHex(skinHex);
      this.crowdHeads.setColorAt(i, col);

      const hairHex = hairPalette[(seed * 11) % hairPalette.length];
      col.setHex(hairHex);
      this.crowdHair.setColorAt(i, col);
    }

    this.crowdTorsos.instanceColor.needsUpdate = true;
    this.crowdHeads.instanceColor.needsUpdate = true;
    this.crowdHair.instanceColor.needsUpdate = true;
    this.crowdArms.instanceColor.needsUpdate = true;

    this.group.add(this.crowdTorsos);
    this.group.add(this.crowdHeads);
    this.group.add(this.crowdHair);
    this.group.add(this.crowdArms);

    this.updateAudiencePose(0, 0);
  }

  updateAudiencePose(elapsed, ballX = 0) {
    if (!this.crowdTorsos || this.spectators.length === 0) return;

    const dummy = _crowdDummy;
    const exc = this.crowdExcitement;
    const cheerWave = exc > 0.08 ? Math.min(1, exc * 1.25) : 0;
    const gazeBias = THREE.MathUtils.clamp(ballX * 0.16, -0.22, 0.22);

    for (let i = 0; i < this.spectators.length; i++) {
      const s = this.spectators[i];
      const sway = Math.sin(elapsed * 1.5 + s.phase) * 0.015;
      const bounce = cheerWave * Math.max(0, Math.sin(elapsed * 8.5 + s.phase)) * 0.085;
      const torsoY = s.y + bounce;

      // Torso
      dummy.position.set(s.x, torsoY, s.z);
      dummy.rotation.set(s.postureTilt + sway, s.yaw, 0);
      dummy.scale.set(s.wScale, s.hScale, s.wScale);
      dummy.updateMatrix();
      this.crowdTorsos.setMatrixAt(i, dummy.matrix);

      // Head + subtle ball-following gaze
      const headY = torsoY + 0.255 * s.hScale;
      const headYaw = s.yaw + gazeBias + Math.sin(elapsed * 0.7 + s.phase) * 0.05;
      dummy.position.set(s.x, headY, s.z);
      dummy.rotation.set(0.08 - cheerWave * 0.14, headYaw, sway * 0.6);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.crowdHeads.setMatrixAt(i, dummy.matrix);

      // Hair aligned on head
      dummy.position.set(s.x, headY + 0.012, s.z);
      dummy.rotation.set(0.22 - cheerWave * 0.14, headYaw, sway * 0.6);
      dummy.updateMatrix();
      this.crowdHair.setMatrixAt(i, dummy.matrix);

      // Left & Right Arms (lap rest normally, raise & clap when cheering)
      const cosY = Math.cos(s.yaw);
      const sinY = Math.sin(s.yaw);
      const armOffsetSide = 0.175 * s.wScale;
      const clapOsc = cheerWave > 0 ? Math.sin(elapsed * 14 + s.phase) * 0.06 * cheerWave : 0;
      const armRaiseY = torsoY + 0.02 + cheerWave * 0.24;
      const armPitch = 0.35 - cheerWave * 1.45;

      // Left arm
      dummy.position.set(
        s.x - cosY * (armOffsetSide - clapOsc),
        armRaiseY,
        s.z + sinY * (armOffsetSide - clapOsc)
      );
      dummy.rotation.set(armPitch, s.yaw, cheerWave * 0.25);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.crowdArms.setMatrixAt(i * 2, dummy.matrix);

      // Right arm
      dummy.position.set(
        s.x + cosY * (armOffsetSide - clapOsc),
        armRaiseY,
        s.z - sinY * (armOffsetSide - clapOsc)
      );
      dummy.rotation.set(armPitch, s.yaw, -cheerWave * 0.25);
      dummy.updateMatrix();
      this.crowdArms.setMatrixAt(i * 2 + 1, dummy.matrix);
    }

    this.crowdTorsos.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
    this.crowdHair.instanceMatrix.needsUpdate = true;
    this.crowdArms.instanceMatrix.needsUpdate = true;
  }

  setTableTheme(theme = 'slate') {
    if (!this.tableTopMat) return;
    const oldMap = this.tableTopMat.map;
    this.tableTopMat.map = createTableTopTexture(theme);
    this.tableTopMat.needsUpdate = true;
    oldMap?.dispose();
  }

  setQuality(quality) {
    this.quality = quality;
    if (this.floorReflector) {
      this.floorReflector.visible = quality === 'high';
    }
    if (this.courtFloorMesh) {
      this.courtFloorMesh.material.transparent = quality === 'high';
      this.courtFloorMesh.material.opacity = quality === 'high' ? 0.88 : 1.0;
      this.courtFloorMesh.material.needsUpdate = true;
    }
  }

  triggerNetWobble(intensity = 0.7) {
    this.netWobble = Math.min(1.0, this.netWobble + intensity);
  }

  triggerCrowdExcitement(level = 0.8) {
    this.crowdExcitement = Math.min(1.0, Math.max(this.crowdExcitement, level));
  }

  updateScoreboard(p1Score, p2Score, p1Sets, p2Sets, p1Name, p2Name) {
    if (!this.scoreboardCtx) return;
    const ctx = this.scoreboardCtx;
    const w = 1024;
    const h = 256;

    ctx.fillStyle = '#111418';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#c5a059';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WORLD TABLE TENNIS SERIES', w / 2, 46);

    ctx.fillStyle = '#e5e7eb';
    ctx.font = 'bold 32px Arial, sans-serif';
    ctx.fillText(p1Name.toUpperCase(), w * 0.24, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText(String(p1Score), w * 0.24, 204);

    ctx.fillStyle = '#c5a059';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.fillText(`${p1Sets}  -  ${p2Sets}`, w / 2, 164);
    ctx.fillStyle = '#6b7280';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText('SETS', w / 2, 204);

    ctx.fillStyle = '#e27b7b';
    ctx.font = 'bold 32px Arial, sans-serif';
    ctx.fillText(p2Name.toUpperCase(), w * 0.76, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText(String(p2Score), w * 0.76, 204);

    this.scoreboardTexture.needsUpdate = true;
  }

  update(dt, elapsed, ballX = 0) {
    if (this.netMesh && this.netWobble > 0.001) {
      this.netMesh.position.z = Math.sin(elapsed * 42) * 0.018 * this.netWobble;
      this.netWobble *= Math.exp(-6.5 * dt);
    } else if (this.netMesh) {
      this.netMesh.position.z = 0;
    }

    this.crowdUpdateAccum += dt;
    const interval = this.crowdExcitement > 0.05 ? 0.016 : 0.042;
    if (this.crowdUpdateAccum >= interval) {
      this.crowdUpdateAccum = 0;
      this.updateAudiencePose(elapsed, ballX);
    }
    this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.45);
  }

  dispose() {
    this.envRenderTarget?.dispose();
    this.scoreboardTexture?.dispose();
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m.map?.dispose();
          m.roughnessMap?.dispose();
          m.dispose?.();
        }
      }
    });
  }
}
