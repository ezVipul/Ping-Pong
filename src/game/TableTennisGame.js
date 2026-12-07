import * as THREE from 'three';
import { AI_PROFILES, BALL, COURT, SHOT_TYPES, TABLE } from '../constants.js';
import {
  BallPhysics,
  createPredictionBuffer,
  solveBallisticShot,
  solveServeShot,
} from '../physics/BallPhysics.js';
import { MatchRules, RALLY_PHASE } from '../physics/MatchRules.js';
import { TableTennisAI } from '../ai/TableTennisAI.js';
import { InputManager } from '../input/InputManager.js';
import { StadiumEnvironment } from '../scene/StadiumEnvironment.js';
import { PlayerAvatar } from '../entities/PlayerAvatar.js';
import { BallEffects } from '../entities/BallEffects.js';
import { CameraDirector } from '../camera/CameraDirector.js';
import { SoundEngine } from '../audio/SoundEngine.js';
import { GameHUD } from '../ui/GameHUD.js';

const _racketTarget = new THREE.Vector3();
const _racketNormDir = new THREE.Vector3();
const _ballVec = new THREE.Vector3();

export class TableTennisGame {
  constructor(canvas) {
    this.canvas = canvas;
    this.paused = true;
    this.matchStarted = false;
    this.mode = '1p';
    this.difficulty = 'intermediate';
    this.format = 'bo3';
    this.theme = 'slate-white';
    this.quality = 'high';
    this.disposed = false;

    this.lastTime = performance.now();
    this.elapsed = 0;
    this.pointResetTimer = 0;
    this.pendingMatchVictory = false;
    this.tossTimer = 0;
    this.lastShotText = '';
    this.physicsEvents = [];
    this.humanPredBuffer = createPredictionBuffer();
    this.p1PreSwingHitId = -1;
    this.p2PreSwingHitId = -1;
    this.p1PlannedIntercept = { x: 0, y: TABLE.HEIGHT + 0.18, z: 1.54, valid: false };
    this.p2PlannedIntercept = { x: 0, y: TABLE.HEIGHT + 0.18, z: -1.54, valid: false };

    // 1. Initialize UI HUD first so setup/reset controls are always bound
    this.hud = new GameHUD({
      onStartMatch: (settings) => this.startNewMatch(settings),
      onResetMatch: () => this.resetCurrentMatch(),
      onSetPaused: (p) => this.setPaused(p),
      onTogglePause: () => this.togglePause(),
      onCycleCamera: () => this.cycleCamera(),
      onToggleMute: () => this.toggleMute(),
      onApplyAppearance: (theme, quality) => this.applyAppearance(theme, quality),
      getStatsSnapshot: () => ({
        rules: this.rules,
        stats: this.rules.stats,
        p1Name: this.getPlayerName(1),
        p2Name: this.getPlayerName(2),
      }),
    });

    // 2. WebGL2 Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // 3. Scene & Responsive Camera
    this.scene = new THREE.Scene();
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.computeResponsiveFov(aspect), aspect, 0.1, 45);
    this.cameraDirector = new CameraDirector(this.camera);

    // 4. Subsystems
    this.stadium = new StadiumEnvironment(this.scene, this.renderer, this.quality);
    this.ball = new BallPhysics();
    this.ballEffects = new BallEffects(this.scene);
    this.rules = new MatchRules(this.format);
    this.ai = new TableTennisAI(this.difficulty);
    this.sound = new SoundEngine();

    // Realistic team kits: Ivory/Charcoal vs Deep Crimson/Brass
    this.p1Avatar = new PlayerAvatar(1, { jerseyColor: 0xe5e7eb, accentColor: 0x4b5563 });
    this.p2Avatar = new PlayerAvatar(2, { jerseyColor: 0x881337, accentColor: 0xc5a059 });
    this.scene.add(this.p1Avatar.root);
    this.scene.add(this.p2Avatar.root);

    this.input = new InputManager(this.canvas);
    this.input.canAcceptGameInput = () => !this.paused && !this.hud.isAnyModalOpen();
    this.input.onToggleCamera = () => this.cycleCamera();
    this.input.onToggleMute = () => this.toggleMute();
    this.input.onTogglePause = () => this.togglePause();
    this.input.onSkipReplay = () => this.skipReplay();

    this.unlockAudioHandler = () => this.sound.unlock();
    this.resizeHandler = () => this.handleResize();
    window.addEventListener('pointerdown', this.unlockAudioHandler, { once: true });
    window.addEventListener('keydown', this.unlockAudioHandler, { once: true });
    window.addEventListener('resize', this.resizeHandler);

    this.hud.setCameraLabel(this.cameraDirector.getPresetInfo().label);
    this.prepareServeState();
    this.animate = this.animate.bind(this);
    this.rafId = requestAnimationFrame(this.animate);
  }

  computeResponsiveFov(aspect) {
    // Expand horizontal framing smoothly on portrait or narrow screens so full table remains visible
    return aspect < 1.15 ? clamp(46 + (1.15 - aspect) * 26, 46, 62) : 46;
  }

  getPlayerName(playerId) {
    if (playerId === 1) return this.mode === '2p' ? 'PLAYER 1' : 'PLAYER 1';
    if (this.mode === '2p') return 'PLAYER 2';
    if (this.difficulty === 'adaptive') return 'ADAPTIVE';
    return AI_PROFILES[this.difficulty]?.broadcastName || 'PRO';
  }

  handleResize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    this.camera.fov = this.computeResponsiveFov(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  applyAppearance(theme, quality) {
    this.theme = theme;
    this.quality = quality;
    const [tableTheme, ballTheme] = theme.split('-');
    this.stadium.setTableTheme(tableTheme);
    this.ballEffects.setBallColor(ballTheme);
    this.stadium.setQuality(quality);
  }

  startNewMatch(settings) {
    this.sound.unlock();
    this.mode = settings.mode;
    this.difficulty = settings.difficulty;
    this.format = settings.format;
    this.applyAppearance(settings.theme, settings.quality);

    this.ai.setDifficulty(this.difficulty);
    this.rules.resetMatch(this.format);
    this.matchStarted = true;
    this.paused = false;
    this.pendingMatchVictory = false;
    document.body.classList.add('in-match');
    this.hud.setPaused(false);

    const desiredCam = this.mode === '2p' ? 'broadcast' : 'behind';
    const camInfo = this.cameraDirector.setPreset(desiredCam);
    this.hud.setCameraLabel(camInfo.label);

    this.resetCurrentMatch();
  }

  resetCurrentMatch() {
    this.cameraDirector.stopReplay();
    this.cameraDirector.clearReplayHistory();
    this.hud.setReplayActive(false);

    this.rules.resetMatch(this.format);
    this.ai.reset();
    this.input.resetTransientActions();
    this.p1PreSwingHitId = -1;
    this.p2PreSwingHitId = -1;
    this.p1PlannedIntercept.valid = false;
    this.p2PlannedIntercept.valid = false;
    this.input.p1Pos.x = 0;
    this.input.p1Pos.z = COURT.P1_READY_Z;
    this.input.p2Pos.x = 0;
    this.input.p2Pos.z = COURT.P2_READY_Z;
    this.lastShotText = '';
    this.pendingMatchVictory = false;
    this.paused = false;
    this.hud.setPaused(false);
    this.prepareServeState();
    this.syncScoreboard();
  }

  prepareServeState() {
    const server = this.rules.server;
    const serverX =
      server === 1
        ? this.input.p1Pos.x
        : this.mode === '2p'
        ? this.input.p2Pos.x
        : this.ai.currentPos.x;
    const ballX = clamp(serverX + (server === 1 ? -0.14 : 0.14), -0.65, 0.65);
    const ballZ = server === 1 ? 1.46 : -1.46;
    this.ball.reset(ballX, TABLE.HEIGHT + 0.17, ballZ);
    this.ballEffects.clearTrail(this.ball.pos);
    this.tossTimer = 0;
    this.syncScoreboard();
  }

  setPaused(paused) {
    this.paused = paused;
    if (paused) this.input.resetTransientActions();
    this.hud.setPaused(paused);
  }

  togglePause() {
    if (!this.matchStarted || this.hud.isAnyModalOpen()) return;
    this.setPaused(!this.paused);
  }

  cycleCamera() {
    const info = this.cameraDirector.cyclePreset();
    this.hud.setCameraLabel(info.label);
  }

  toggleMute() {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.muted);
    this.hud.setMuted(this.sound.muted);
  }

  skipReplay() {
    if (!this.cameraDirector.replayActive) return;
    this.cameraDirector.stopReplay();
    this.hud.setReplayActive(false);
    this.finishPointTransition();
  }

  /**
   * Updates both HUD scorebug and 3D arena scoreboard texture (only called on score/set changes).
   */
  syncScoreboard() {
    const p1Name = this.getPlayerName(1);
    const p2Name = this.getPlayerName(2);
    this.hud.updateScoreboard(this.rules, p1Name, p2Name, this.lastShotText);
    this.stadium.updateScoreboard(
      this.rules.scores[1],
      this.rules.scores[2],
      this.rules.sets[1],
      this.rules.sets[2],
      p1Name,
      p2Name
    );
  }

  /**
   * Lightweight HUD telemetry update during active rallies without re-uploading 3D canvas textures.
   */
  syncRallyTelemetry() {
    this.hud.updateTelemetry(this.rules, this.getPlayerName(2), this.lastShotText);
  }

  animate(now) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const rawDt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (!this.matchStarted) {
      // Live pre-match stadium showcase: animate idle athletes, ball, crowd, and smooth showcase camera
      this.elapsed += rawDt;
      this.updateLandingShowcase(rawDt);
    } else if (!this.paused) {
      this.elapsed += rawDt;
      this.updateSimulation(rawDt);
    }

    const isBehind =
      this.matchStarted &&
      this.cameraDirector.preset === 'behind' &&
      !this.cameraDirector.replayActive;
    this.p1Avatar.setGhostMode(isBehind);

    this.stadium.update(this.paused && this.matchStarted ? rawDt * 0.25 : rawDt, this.elapsed, this.ball.pos.x);
    this.renderer.render(this.scene, this.camera);
  }

  updateLandingShowcase(dt) {
    _ballVec.set(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z);

    _racketTarget.set(
      0.20 + clamp(this.ball.pos.x * 0.14, -0.14, 0.14),
      0.93 + clamp((this.ball.pos.y - 0.9) * 0.10, -0.06, 0.08),
      COURT.P1_READY_Z - 0.34
    );
    _racketNormDir.set(-0.1, 0.15, -1).normalize();
    this.p1Avatar.update(
      dt,
      { x: 0, z: COURT.P1_READY_Z },
      _ballVec,
      _racketTarget,
      _racketNormDir,
      false,
      true
    );

    _racketTarget.set(
      -0.20 + clamp(this.ball.pos.x * 0.14, -0.14, 0.14),
      0.93 + clamp((this.ball.pos.y - 0.9) * 0.10, -0.06, 0.08),
      COURT.P2_READY_Z + 0.34
    );
    _racketNormDir.set(0.1, 0.15, 1).normalize();
    this.p2Avatar.update(
      dt,
      { x: 0, z: COURT.P2_READY_Z },
      _ballVec,
      _racketTarget,
      _racketNormDir,
      false,
      true
    );

    this.ballEffects.update(dt, this.ball, this.camera);
    this.cameraDirector.updateMenuShowcase(dt, this.elapsed, this.camera.aspect);
  }

  updateSimulation(dt) {
    this.input.update(dt, this.mode === '2p');
    const p1Intent = this.input.getP1ShotIntent();
    this.hud.updateShotCharge(
      Math.max(this.input.p1Charge, p1Intent.power * 0.7),
      p1Intent.isChop,
      p1Intent.isSmashRequested
    );

    if (this.cameraDirector.replayActive) {
      const snap = this.cameraDirector.updateReplay(dt);
      if (!snap) {
        this.hud.setReplayActive(false);
        this.finishPointTransition();
        return;
      }
      this.applyReplaySnapshot(snap, dt);
      return;
    }

    if (this.rules.phase === RALLY_PHASE.POINT_OVER || this.rules.phase === RALLY_PHASE.MATCH_OVER) {
      this.pointResetTimer -= dt;
      this.ball.step(dt, this.physicsEvents);
      this.handleAmbientBallEvents(this.physicsEvents);

      if (this.pointResetTimer <= 0) {
        this.finishPointTransition();
      }
      this.updateAvatarsAndCamera(dt);
      return;
    }

    if (this.rules.phase === RALLY_PHASE.SERVE_READY || this.rules.phase === RALLY_PHASE.SERVE_TOSS) {
      this.updateServingPhase(dt, p1Intent);
    }

    if (this.mode === '1p') {
      const aiCmd = this.ai.update({
        dt,
        ball: this.ball,
        rulesPhase: this.rules.phase,
        server: this.rules.server,
        rallyHitCounter: this.rules.currentRallyHits,
        player1Pos: this.input.p1Pos,
      });

      if (aiCmd) {
        if (aiCmd.action === 'begin_toss') {
          this.beginBallToss(2, aiCmd.servePlan.startX);
        } else if (aiCmd.action === 'execute_serve') {
          this.executeServe(2, aiCmd.origin, aiCmd.plan);
        } else if (aiCmd.action === 'pre_swing') {
          this.p2Avatar.beginBackswing(aiCmd.shotType, aiCmd.isForehand, 0.15);
        }
      }
    }

    // Update predictive intercept & anticipatory backswing for human players
    if (this.rules.phase === RALLY_PHASE.RALLY || this.rules.phase === RALLY_PHASE.SERVE_IN_FLIGHT) {
      this.updateHumanInterceptPlan(1, this.input.p1Pos, p1Intent);
      if (this.mode === '2p') {
        this.updateHumanInterceptPlan(2, this.input.p2Pos, this.input.getP2ShotIntent());
      }
    } else {
      this.p1PlannedIntercept.valid = false;
      this.p2PlannedIntercept.valid = false;
    }

    if (this.rules.phase === RALLY_PHASE.SERVE_TOSS) {
      this.tossTimer += dt;
      this.ball.pos.y += this.ball.vel.y * dt;
      this.ball.vel.y += -9.81 * dt;
    } else if (this.ball.active) {
      this.ball.step(dt, this.physicsEvents, () => this.onPhysicsSubstep(p1Intent));
      this.handleAmbientBallEvents(this.physicsEvents);

      const outcome = this.rules.evaluatePhysicsEvents(this.ball, this.physicsEvents);
      if (outcome.action === 'let') {
        this.sound.playNetClip(0.8, this.ball.pos.x);
        this.hud.showCallout(outcome.reason, 1100);
        this.rules.prepareNextPoint();
        this.prepareServeState();
      } else if (outcome.action === 'point') {
        this.handlePointWon(outcome);
      }
    }

    this.updateAvatarsAndCamera(dt);
    this.recordReplaySnapshot();
  }

  /**
   * Runs inside every 240Hz BallPhysics substep (4.16ms resolution) for exact racket contact!
   */
  onPhysicsSubstep(p1Intent) {
    if (
      this.rules.phase !== RALLY_PHASE.RALLY &&
      this.rules.phase !== RALLY_PHASE.SERVE_IN_FLIGHT
    ) {
      return;
    }

    this.checkHumanReturnSubstep(1, this.input.p1Pos, p1Intent);

    if (this.mode === '2p') {
      this.checkHumanReturnSubstep(2, this.input.p2Pos, this.input.getP2ShotIntent());
    } else {
      const aiCmd = this.ai.checkSubstepStrike(this.ball, this.input.p1Pos);
      if (aiCmd && aiCmd.action === 'strike') {
        this.executeAIStrike(aiCmd);
      }
    }
  }

  updateHumanInterceptPlan(playerId, playerPos, intent) {
    const isP1 = playerId === 1;
    const planOut = isP1 ? this.p1PlannedIntercept : this.p2PlannedIntercept;
    const movingToward = isP1 ? this.ball.vel.z > 0.2 : this.ball.vel.z < -0.2;

    if (!this.ball.active || !movingToward || this.ball.lastHitBy === playerId) {
      planOut.valid = false;
      return;
    }

    const pred = this.ball.predictTrajectory(1.35, 1 / 120, this.humanPredBuffer);
    const bounce = pred.firstBounce;
    const ownBounces = isP1 ? this.ball.bounceCountSide1 : this.ball.bounceCountSide2;

    const minT = ownBounces === 0 && bounce ? bounce.t + 0.015 : 0;
    const maxT = pred.secondBounce ? pred.secondBounce.t - 0.015 : 1.35;
    const preferredZ = isP1
      ? clamp(playerPos.z - 0.34, 1.15, 2.55)
      : clamp(playerPos.z + 0.34, -2.55, -1.15);

    let bestPt = null;
    let bestScore = -Infinity;

    for (let i = 0; i < pred.count; i++) {
      const pt = pred.points[i];
      if (pt.t < minT || pt.t > maxT) continue;
      if (isP1 ? pt.z < 0.72 || pt.z > 2.72 : pt.z > -0.72 || pt.z < -2.72) continue;
      if (pt.y < TABLE.HEIGHT - 0.16) continue;

      const distToPlane = Math.abs(pt.z - preferredZ);
      const apexBonus = 0.45 - Math.abs(pt.vy) * 0.15;
      const heightBonus = 0.8 - Math.abs(pt.y - (TABLE.HEIGHT + 0.22)) * 1.8;
      const score = -distToPlane * 2.2 + apexBonus + heightBonus;

      if (score > bestScore) {
        bestScore = score;
        bestPt = pt;
      }
    }

    if (bestPt) {
      planOut.x = bestPt.x;
      planOut.y = bestPt.y;
      planOut.z = bestPt.z;
      planOut.valid = true;

      const hitId = this.rules.currentRallyHits;
      const preSwingFlag = isP1 ? this.p1PreSwingHitId : this.p2PreSwingHitId;
      if (preSwingFlag !== hitId && bestPt.t <= 0.16 && Math.abs(bestPt.x - playerPos.x) <= 0.82) {
        if (isP1) this.p1PreSwingHitId = hitId;
        else this.p2PreSwingHitId = hitId;

        const isForehand = isP1
          ? bestPt.x >= playerPos.x - 0.08
          : bestPt.x <= playerPos.x + 0.08;
        const shotType = intent.isChop
          ? SHOT_TYPES.CHOP
          : intent.isSmashRequested
          ? SHOT_TYPES.SMASH
          : SHOT_TYPES.TOPSPIN;
        const avatar = isP1 ? this.p1Avatar : this.p2Avatar;
        avatar.beginBackswing(shotType, isForehand, 0.14);
      }
    } else {
      planOut.valid = false;
    }
  }

  updateServingPhase(dt, p1Intent) {
    const server = this.rules.server;
    const isHumanServer = server === 1 || this.mode === '2p';

    if (this.rules.phase === RALLY_PHASE.SERVE_READY) {
      const serverPos =
        server === 1
          ? this.input.p1Pos
          : this.mode === '2p'
          ? this.input.p2Pos
          : this.ai.currentPos;
      this.ball.pos.x = clamp(serverPos.x + (server === 1 ? -0.14 : 0.14), -0.65, 0.65);
      this.ball.pos.y = TABLE.HEIGHT + 0.17;
      this.ball.pos.z = server === 1 ? 1.46 : -1.46;

      if (isHumanServer && this.input.consumeServeTrigger(server)) {
        this.beginBallToss(server, this.ball.pos.x);
      }
    } else if (this.rules.phase === RALLY_PHASE.SERVE_TOSS) {
      if (isHumanServer) {
        const manualEarlyStrike = this.tossTimer > 0.14 && this.input.consumeServeTrigger(server);
        const autoApexStrike = this.tossTimer >= 0.30;
        if (manualEarlyStrike || autoApexStrike) {
          const intent = server === 1 ? p1Intent : this.input.getP2ShotIntent();
          const dirZ = server === 1 ? -1 : 1;
          const isShort = intent.isChop;
          const targetX = clamp(intent.aimX, -0.62, 0.62);
          const targetZ = dirZ * (isShort ? 0.56 : 0.96);

          const plan = {
            targetX,
            targetZ,
            spinX: (intent.isChop ? 42 : -45) * (server === 1 ? 1 : -1),
            spinY: intent.sideSpin,
            isShort,
          };
          this.executeServe(
            server,
            {
              x: this.ball.pos.x,
              y: Math.max(this.ball.pos.y, TABLE.HEIGHT + 0.16),
              z: server === 1 ? 1.43 : -1.43,
            },
            plan
          );
        }
      }
    }
  }

  beginBallToss(serverId, startX) {
    this.rules.beginServeToss();
    this.tossTimer = 0;
    this.ball.reset(startX, TABLE.HEIGHT + 0.18, serverId === 1 ? 1.45 : -1.45);
    this.ball.vel.y = 2.35;
    if (serverId === 1) this.p1Avatar.triggerServeToss();
    else this.p2Avatar.triggerServeToss();
    this.syncRallyTelemetry();
  }

  executeServe(serverId, origin, plan) {
    const sol = solveServeShot({
      origin,
      targetX: plan.targetX,
      targetZ: plan.targetZ,
      spinX: plan.spinX || 0,
      spinY: plan.spinY || 0,
      spinZ: (plan.spinY || 0) * 0.2,
      isShort: !!plan.isShort,
    });

    this.ball.reset(origin.x, origin.y, origin.z);
    this.ball.launch(
      sol.vx,
      sol.vy,
      sol.vz,
      plan.spinX || 0,
      plan.spinY || 0,
      (plan.spinY || 0) * 0.2,
      serverId,
      SHOT_TYPES.SERVE
    );
    this.rules.onServeHit(serverId, sol.speed);
    this.sound.playRacketHit(sol.speed, SHOT_TYPES.SERVE, origin.x);

    const avatar = serverId === 1 ? this.p1Avatar : this.p2Avatar;
    avatar.triggerSwing(SHOT_TYPES.SERVE, true, 0.24);
    this.lastShotText = `SERVE • ${Math.round(sol.speed * 3.6)} KM/H`;
    this.syncRallyTelemetry();
  }

  checkHumanReturnSubstep(playerId, playerPos, intent) {
    const isP1 = playerId === 1;
    const movingTowardPlayer = isP1 ? this.ball.vel.z > 0.2 : this.ball.vel.z < -0.2;
    if (!movingTowardPlayer || this.ball.lastHitBy === playerId) return;

    const ownBounces = isP1 ? this.ball.bounceCountSide1 : this.ball.bounceCountSide2;
    if (ownBounces < 1) return;

    const plan = isP1 ? this.p1PlannedIntercept : this.p2PlannedIntercept;
    const defaultStrikeZ = isP1
      ? clamp(playerPos.z - 0.34, 1.15, 2.55)
      : clamp(playerPos.z + 0.34, -2.55, -1.15);
    const strikeZ = plan.valid ? plan.z : defaultStrikeZ;

    const dz = Math.abs(this.ball.pos.z - strikeZ);
    const crossedStrike = isP1
      ? this.ball.prevPos.z <= strikeZ && this.ball.pos.z >= strikeZ
      : this.ball.prevPos.z >= strikeZ && this.ball.pos.z <= strikeZ;

    if (!crossedStrike && dz > 0.065) return;

    const reachX = Math.abs(this.ball.pos.x - playerPos.x);
    if (reachX > 0.76) return;

    if (this.ball.pos.y < TABLE.HEIGHT - 0.34 || this.ball.pos.y > TABLE.HEIGHT + 1.15) return;

    const dirZ = isP1 ? -1 : 1;
    const heightAboveTable = this.ball.pos.y - TABLE.HEIGHT;
    const isStretch = reachX > 0.56;

    let shotType = SHOT_TYPES.DRIVE;
    let spinX = 36 * dirZ;
    const spinY = intent.sideSpin || 0;
    let flightTime = 0.37;
    let netClearance = 0.068;

    if (intent.isChop) {
      shotType = SHOT_TYPES.CHOP;
      spinX = -70 * dirZ;
      flightTime = 0.52;
      netClearance = 0.095;
    } else if (intent.isSmashRequested && heightAboveTable > 0.13 && !isStretch) {
      shotType = SHOT_TYPES.SMASH;
      spinX = 28 * dirZ;
      flightTime = 0.24 - 0.025 * intent.power;
      netClearance = 0.048;
    } else if (intent.power > 0.20) {
      shotType = SHOT_TYPES.TOPSPIN;
      spinX = (58 + 62 * intent.power) * dirZ;
      flightTime = 0.33 - 0.04 * intent.power;
      netClearance = 0.075;
    }

    if (isStretch) {
      flightTime += 0.07;
      netClearance = Math.max(netClearance, 0.082);
    }

    const targetX = clamp(intent.aimX + (this.ball.pos.x - playerPos.x) * 0.18, -0.66, 0.66);
    const targetZ = isP1
      ? clamp(intent.aimZ, -1.24, -0.44)
      : clamp(Math.abs(intent.aimZ), 0.44, 1.24);

    const origin = {
      x: this.ball.pos.x,
      y: Math.max(this.ball.pos.y, TABLE.HEIGHT + 0.045),
      z: this.ball.pos.z,
    };

    const sol = solveBallisticShot({
      origin,
      targetX,
      targetZ,
      spinX,
      spinY,
      spinZ: spinY * 0.22,
      flightTime,
      minNetClearance: netClearance,
    });

    this.ball.launch(sol.vx, sol.vy, sol.vz, spinX, spinY, spinY * 0.22, playerId, shotType);
    this.rules.onPlayerReturn(playerId, shotType, sol.speed);
    plan.valid = false;

    const isForehand = isP1 ? this.ball.pos.x >= playerPos.x - 0.08 : this.ball.pos.x <= playerPos.x + 0.08;
    const avatar = isP1 ? this.p1Avatar : this.p2Avatar;
    const receiverAvatar = isP1 ? this.p2Avatar : this.p1Avatar;
    avatar.currentRacketCenter.set(origin.x, origin.y, origin.z);
    avatar.triggerSwing(shotType, isForehand, shotType === SHOT_TYPES.SMASH ? 0.19 : 0.22);
    receiverAvatar.triggerSplitStep();

    this.sound.playRacketHit(sol.speed, shotType, origin.x);
    this.ballEffects.spawnImpactRing(
      origin.x,
      origin.y - BALL.RADIUS,
      origin.z,
      shotType === SHOT_TYPES.SMASH ? 0xc5a059 : 0xe5e7eb,
      shotType === SHOT_TYPES.SMASH ? 1.25 : 0.85
    );

    if (shotType === SHOT_TYPES.SMASH && sol.speed > 21) {
      this.cameraDirector.triggerShake(0.016);
    }
    if (this.rules.currentRallyHits >= 6) {
      this.stadium.triggerCrowdExcitement(0.45);
    }

    const kmh = Math.round(sol.speed * 3.6);
    this.lastShotText = `${shotType.toUpperCase()} • ${kmh} KM/H`;
    this.syncRallyTelemetry();
  }

  executeAIStrike(cmd) {
    const origin = {
      x: this.ball.pos.x,
      y: Math.max(this.ball.pos.y, TABLE.HEIGHT + 0.045),
      z: this.ball.pos.z,
    };
    this.ball.launch(cmd.vx, cmd.vy, cmd.vz, cmd.wx, cmd.wy, cmd.wz, 2, cmd.shotType);
    const speed = Math.hypot(cmd.vx, cmd.vy, cmd.vz);
    this.rules.onPlayerReturn(2, cmd.shotType, speed);
    this.p2Avatar.currentRacketCenter.set(origin.x, origin.y, origin.z);
    this.p2Avatar.triggerSwing(cmd.shotType, cmd.isForehand, cmd.shotType === SHOT_TYPES.SMASH ? 0.19 : 0.22);
    this.p1Avatar.triggerSplitStep();
    this.sound.playRacketHit(speed, cmd.shotType, origin.x);
    this.ballEffects.spawnImpactRing(
      origin.x,
      origin.y - BALL.RADIUS,
      origin.z,
      cmd.shotType === SHOT_TYPES.SMASH ? 0xc5a059 : 0xe5e7eb,
      cmd.shotType === SHOT_TYPES.SMASH ? 1.2 : 0.85
    );

    if (cmd.shotType === SHOT_TYPES.SMASH && speed > 21) {
      this.cameraDirector.triggerShake(0.015);
    }
    if (this.rules.currentRallyHits >= 6) {
      this.stadium.triggerCrowdExcitement(0.45);
    }

    const kmh = Math.round(speed * 3.6);
    this.lastShotText = `${cmd.shotType.toUpperCase()} • ${kmh} KM/H`;
    this.syncRallyTelemetry();
  }

  handleAmbientBallEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'table_bounce') {
        this.sound.playTableBounce(ev.speed, ev.x, ev.isEdge);
        this.ballEffects.spawnImpactRing(
          ev.x,
          TABLE.HEIGHT,
          ev.z,
          ev.isEdge ? 0xc5a059 : 0xe5e7eb,
          ev.isEdge ? 1.3 : 0.8
        );
        if (ev.isEdge && ev.isTopEdge) {
          this.hud.showCallout('EDGE BALL', 900);
          this.stadium.triggerCrowdExcitement(0.65);
        }
      } else if (ev.type === 'net_clip' || ev.type === 'net_mesh') {
        this.sound.playNetClip(ev.intensity, ev.x);
        this.stadium.triggerNetWobble(ev.intensity);
      } else if (ev.type === 'floor_bounce') {
        this.sound.playFloorBounce(ev.speed, ev.x);
      }
    }
  }

  handlePointWon(outcome) {
    const res = this.rules.awardPoint(outcome.winner, outcome.reason, outcome);
    this.ai.onPointFinished(
      outcome.winner,
      this.rules.currentRallyHits,
      this.rules.scores[1],
      this.rules.scores[2]
    );

    this.p1Avatar.triggerReaction(outcome.winner === 1 ? 'win' : 'lose');
    this.p2Avatar.triggerReaction(outcome.winner === 2 ? 'win' : 'lose');
    this.sound.playPointChime(outcome.winner === 1);

    const winnerName = this.getPlayerName(outcome.winner);
    const callout = res.matchWon
      ? `${winnerName} WINS THE MATCH`
      : res.setWon
      ? `${winnerName} TAKES THE SET`
      : outcome.reason.toUpperCase();
    this.hud.showCallout(callout, 1450);

    const fastestRallyKmh = Math.round(this.ball.lastShotSpeed * 3.6);
    const exceptional =
      res.matchWon ||
      res.setWon ||
      fastestRallyKmh >= 76 ||
      this.rules.currentRallyHits >= 7 ||
      this.ball.edgeBounceThisFlight;

    if (res.matchWon) {
      this.pendingMatchVictory = true;
    }

    if (exceptional) {
      const label = res.matchWon
        ? 'CHAMPIONSHIP POINT'
        : this.ball.edgeBounceThisFlight
        ? 'EDGE BALL WINNER'
        : this.rules.currentRallyHits >= 7
        ? `${this.rules.currentRallyHits}-SHOT RALLY`
        : `${fastestRallyKmh} KM/H SMASH`;

      const started = this.cameraDirector.startReplay(label, this.ball.pos, 2.15);
      if (started) {
        this.hud.setReplayActive(true, label);
        this.sound.playCrowdReaction(0.85);
        this.stadium.triggerCrowdExcitement(0.95);
        this.syncScoreboard();
        return;
      }
    }

    if (this.rules.currentRallyHits >= 4) {
      this.sound.playCrowdReaction(0.5);
      this.stadium.triggerCrowdExcitement(0.6);
    }

    this.pointResetTimer = 1.15;
    this.syncScoreboard();
  }

  finishPointTransition() {
    if (this.pendingMatchVictory) {
      this.pendingMatchVictory = false;
      this.paused = true;
      this.hud.setPaused(true);
      this.hud.showVictory(this.getPlayerName(this.rules.matchWinner), this.rules);
      return;
    }
    this.rules.prepareNextPoint();
    this.lastShotText = '';
    this.prepareServeState();
  }

  updateAvatarsAndCamera(dt) {
    _ballVec.set(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z);

    const p1Pos = this.input.p1Pos;
    const p1Approaching = this.ball.active && this.ball.vel.z > 0.2 && this.ball.lastHitBy !== 1;
    const p1ServingToss = this.rules.server === 1 && this.rules.phase === RALLY_PHASE.SERVE_TOSS;
    const p1TargetZ = this.p1PlannedIntercept.valid
      ? this.p1PlannedIntercept.z
      : clamp(p1Pos.z - 0.34, 1.15, 2.55);
    const p1StrikeX = this.p1PlannedIntercept.valid ? this.p1PlannedIntercept.x : this.ball.pos.x;
    const p1StrikeY = this.p1PlannedIntercept.valid ? this.p1PlannedIntercept.y : this.ball.pos.y;

    let p1RefX;
    let p1RefY;
    let p1RefZ;
    if (p1ServingToss) {
      p1RefX = clamp(this.ball.pos.x + 0.12, p1Pos.x - 0.55, p1Pos.x + 0.55);
      p1RefY = clamp(this.ball.pos.y - 0.04, TABLE.HEIGHT + 0.04, TABLE.HEIGHT + 0.52);
      p1RefZ = p1Pos.z - 0.26;
      _racketNormDir.set(-0.18, 0.12, -1).normalize();
    } else if (p1Approaching) {
      const distZ = Math.max(0, p1TargetZ - this.ball.pos.z);
      const approachBlend = clamp(1 - (distZ - 0.15) / 1.35, 0, 1);
      const liveX = clamp(this.ball.pos.x, p1Pos.x - 0.66, p1Pos.x + 0.66);
      const liveY = clamp(this.ball.pos.y, TABLE.HEIGHT + 0.03, TABLE.HEIGHT + 0.60);
      p1RefX = lerp(liveX, clamp(p1StrikeX, p1Pos.x - 0.66, p1Pos.x + 0.66), approachBlend);
      p1RefY = lerp(liveY, clamp(p1StrikeY, TABLE.HEIGHT + 0.03, TABLE.HEIGHT + 0.60), approachBlend);
      p1RefZ = p1TargetZ;
      _racketNormDir.set((0 - p1RefX) * 0.15, this.input.p1ChopHeld ? 0.35 : -0.15, -1).normalize();
    } else {
      // Natural ready tracking following ball lateral angle at comfortable waist height
      p1RefX = p1Pos.x + 0.18 + clamp((this.ball.pos.x - p1Pos.x) * 0.22, -0.18, 0.18);
      p1RefY = 0.93 + clamp((this.ball.pos.y - 0.92) * 0.14, -0.06, 0.08);
      p1RefZ = p1Pos.z - 0.35;
      _racketNormDir.set(-0.1, 0.15, -1).normalize();
    }
    const p1IsForehand = p1RefX >= p1Pos.x - 0.08;
    _racketTarget.set(p1RefX, p1RefY, p1RefZ);

    this.p1Avatar.update(
      dt,
      p1Pos,
      _ballVec,
      _racketTarget,
      _racketNormDir,
      this.rules.server === 1 && this.rules.phase === RALLY_PHASE.SERVE_READY,
      p1Approaching ? p1IsForehand : true
    );

    const p2Pos = this.mode === '2p' ? this.input.p2Pos : this.ai.currentPos;
    const p2Approaching = this.ball.active && this.ball.vel.z < -0.2 && this.ball.lastHitBy !== 2;
    const p2ServingToss = this.rules.server === 2 && this.rules.phase === RALLY_PHASE.SERVE_TOSS;
    const aiPlan = this.mode === '1p' ? this.ai.lockedShotPlan : null;
    const p2Plan = this.mode === '2p' ? this.p2PlannedIntercept : null;
    const p2StrikeX = aiPlan?.shouldPlay ? aiPlan.interceptX : p2Plan?.valid ? p2Plan.x : this.ball.pos.x;
    const p2StrikeY = aiPlan?.shouldPlay ? aiPlan.interceptY : p2Plan?.valid ? p2Plan.y : this.ball.pos.y;
    const p2TargetZ = aiPlan?.shouldPlay
      ? aiPlan.interceptZ
      : p2Plan?.valid
      ? p2Plan.z
      : clamp(p2Pos.z + 0.34, -2.55, -1.15);

    let p2RefX;
    let p2RefY;
    let p2RefZ;
    if (p2ServingToss) {
      p2RefX = clamp(this.ball.pos.x - 0.12, p2Pos.x - 0.55, p2Pos.x + 0.55);
      p2RefY = clamp(this.ball.pos.y - 0.04, TABLE.HEIGHT + 0.04, TABLE.HEIGHT + 0.52);
      p2RefZ = p2Pos.z + 0.26;
      _racketNormDir.set(0.18, 0.12, 1).normalize();
    } else if (p2Approaching) {
      const distZ = Math.max(0, this.ball.pos.z - p2TargetZ);
      const approachBlend = clamp(1 - (distZ - 0.15) / 1.35, 0, 1);
      const liveX = clamp(this.ball.pos.x, p2Pos.x - 0.66, p2Pos.x + 0.66);
      const liveY = clamp(this.ball.pos.y, TABLE.HEIGHT + 0.03, TABLE.HEIGHT + 0.60);
      p2RefX = lerp(liveX, clamp(p2StrikeX, p2Pos.x - 0.66, p2Pos.x + 0.66), approachBlend);
      p2RefY = lerp(liveY, clamp(p2StrikeY, TABLE.HEIGHT + 0.03, TABLE.HEIGHT + 0.60), approachBlend);
      p2RefZ = p2TargetZ;
      _racketNormDir.set((0 - p2RefX) * 0.15, -0.15, 1).normalize();
    } else {
      // Natural ready stance following live ball lateral direction at waist height (never up by face)
      p2RefX = p2Pos.x - 0.18 + clamp((this.ball.pos.x - p2Pos.x) * 0.22, -0.18, 0.18);
      p2RefY = 0.93 + clamp((this.ball.pos.y - 0.92) * 0.14, -0.06, 0.08);
      p2RefZ = p2Pos.z + 0.35;
      _racketNormDir.set(0.1, 0.15, 1).normalize();
    }
    const p2IsForehand = p2RefX <= p2Pos.x + 0.08;
    _racketTarget.set(p2RefX, p2RefY, p2RefZ);

    this.p2Avatar.update(
      dt,
      p2Pos,
      _ballVec,
      _racketTarget,
      _racketNormDir,
      this.rules.server === 2 && this.rules.phase === RALLY_PHASE.SERVE_READY,
      p2Approaching ? p2IsForehand : true
    );

    this.ballEffects.update(dt, this.ball, this.camera);
    this.cameraDirector.updateLive(
      dt,
      this.ball.pos,
      this.input.p1Pos,
      this.rules.phase === RALLY_PHASE.SERVE_READY || this.rules.phase === RALLY_PHASE.SERVE_TOSS
    );
  }

  recordReplaySnapshot() {
    const q = this.ballEffects.ballMesh.quaternion;
    const p1c = this.p1Avatar.currentRacketCenter;
    const p1n = this.p1Avatar.currentRacketNormal;
    const p2c = this.p2Avatar.currentRacketCenter;
    const p2n = this.p2Avatar.currentRacketNormal;

    this.cameraDirector.recordSnapshot({
      ballX: this.ball.pos.x,
      ballY: this.ball.pos.y,
      ballZ: this.ball.pos.z,
      ballQx: q.x,
      ballQy: q.y,
      ballQz: q.z,
      ballQw: q.w,
      p1X: this.p1Avatar.posePos.x,
      p1Z: this.p1Avatar.posePos.z,
      p1Rx: p1c.x,
      p1Ry: p1c.y,
      p1Rz: p1c.z,
      p1Nx: p1n.x,
      p1Ny: p1n.y,
      p1Nz: p1n.z,
      p1Fh: this.p1Avatar.swingForehand,
      p2X: this.p2Avatar.posePos.x,
      p2Z: this.p2Avatar.posePos.z,
      p2Rx: p2c.x,
      p2Ry: p2c.y,
      p2Rz: p2c.z,
      p2Nx: p2n.x,
      p2Ny: p2n.y,
      p2Nz: p2n.z,
      p2Fh: this.p2Avatar.swingForehand,
    });
  }

  applyReplaySnapshot(snap, dt) {
    this.ball.pos.x = snap.ballX;
    this.ball.pos.y = snap.ballY;
    this.ball.pos.z = snap.ballZ;
    this.ballEffects.ballMesh.position.set(snap.ballX, snap.ballY, snap.ballZ);
    this.ballEffects.ballMesh.quaternion.set(snap.ballQx, snap.ballQy, snap.ballQz, snap.ballQw).normalize();

    _ballVec.set(snap.ballX, snap.ballY, snap.ballZ);
    this.p1Avatar.update(
      dt,
      { x: snap.p1X, z: snap.p1Z },
      _ballVec,
      _racketTarget.set(snap.p1Rx, snap.p1Ry, snap.p1Rz),
      _racketNormDir.set(snap.p1Nx, snap.p1Ny, snap.p1Nz),
      false,
      snap.p1Fh
    );
    this.p2Avatar.update(
      dt,
      { x: snap.p2X, z: snap.p2Z },
      _ballVec,
      _racketTarget.set(snap.p2Rx, snap.p2Ry, snap.p2Rz),
      _racketNormDir.set(snap.p2Nx, snap.p2Ny, snap.p2Nz),
      false,
      snap.p2Fh
    );
    this.ballEffects.update(dt, this.ball, this.camera, true);
  }

  dispose() {
    this.disposed = true;
    document.body.classList.remove('in-match');
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointerdown', this.unlockAudioHandler);
    window.removeEventListener('keydown', this.unlockAudioHandler);
    window.removeEventListener('resize', this.resizeHandler);
    this.input.dispose();
    this.sound.dispose();
    this.p1Avatar.dispose();
    this.p2Avatar.dispose();
    this.stadium.dispose();
    this.ballEffects.dispose();
    this.renderer.dispose();
  }
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
