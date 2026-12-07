import { MATCH_FORMATS } from '../constants.js';

export const RALLY_PHASE = {
  IDLE: 'idle',
  SERVE_READY: 'serve_ready',
  SERVE_TOSS: 'serve_toss',
  SERVE_IN_FLIGHT: 'serve_in_flight',
  RALLY: 'rally',
  POINT_OVER: 'point_over',
  REPLAY: 'replay',
  MATCH_OVER: 'match_over',
};

export class MatchRules {
  constructor(formatId = 'bo3') {
    this.format = MATCH_FORMATS[formatId] || MATCH_FORMATS.bo3;
    this.resetMatch(formatId);
  }

  resetMatch(formatId = this.format.id) {
    this.format = MATCH_FORMATS[formatId] || MATCH_FORMATS.bo3;
    this.scores = { 1: 0, 2: 0 };
    this.sets = { 1: 0, 2: 0 };
    this.setHistory = [];
    this.currentSet = 1;
    this.initialServerOfSet = 1;
    this.server = 1;
    this.phase = RALLY_PHASE.SERVE_READY;
    this.currentRallyHits = 0;
    this.serveOwnBounceDone = false;
    this.serveReceiverBounceDone = false;
    this.serveHitNet = false;
    this.lastPointReason = '';
    this.lastWinner = null;
    this.matchWinner = null;

    this.stats = {
      1: this.createEmptyPlayerStats(),
      2: this.createEmptyPlayerStats(),
      longestRally: 0,
      totalRallies: 0,
      fastestShotKmh: 0,
      edgeBalls: 0,
      lets: 0,
    };
  }

  createEmptyPlayerStats() {
    return {
      pointsWon: 0,
      winners: 0,
      aces: 0,
      unforcedErrors: 0,
      smashes: 0,
      topspinShots: 0,
      chops: 0,
      drives: 0,
      fastestShotKmh: 0,
      shotSpeedSum: 0,
      shotCount: 0,
      servesAttempted: 0,
      servesWon: 0,
    };
  }

  getReceiver() {
    return this.server === 1 ? 2 : 1;
  }

  isDeuce() {
    if (this.format.id === 'arcade') return false;
    const target = this.format.pointsPerSet;
    return this.scores[1] >= target - 1 && this.scores[2] >= target - 1;
  }

  /**
   * Computes whose serve it is based on ITTF rules:
   * Every 2 points normally, every 1 point at 10-10+ deuce.
   */
  computeCurrentServer() {
    if (this.format.id === 'arcade') {
      const total = this.scores[1] + this.scores[2];
      return Math.floor(total / 2) % 2 === 0 ? this.initialServerOfSet : (this.initialServerOfSet === 1 ? 2 : 1);
    }

    const p1 = this.scores[1];
    const p2 = this.scores[2];
    const deuceThreshold = this.format.pointsPerSet - 1;

    if (p1 >= deuceThreshold && p2 >= deuceThreshold) {
      const extraPoints = p1 - deuceThreshold + (p2 - deuceThreshold);
      const baseServerAtDeuce =
        deuceThreshold % 2 === 0
          ? this.initialServerOfSet
          : this.initialServerOfSet === 1
          ? 2
          : 1;
      return extraPoints % 2 === 0 ? baseServerAtDeuce : baseServerAtDeuce === 1 ? 2 : 1;
    }

    const total = p1 + p2;
    return Math.floor(total / 2) % 2 === 0
      ? this.initialServerOfSet
      : this.initialServerOfSet === 1
      ? 2
      : 1;
  }

  beginServeToss() {
    this.phase = RALLY_PHASE.SERVE_TOSS;
    this.currentRallyHits = 0;
    this.serveOwnBounceDone = false;
    this.serveReceiverBounceDone = false;
    this.serveHitNet = false;
  }

  onServeHit(serverId, speedMs) {
    this.phase = RALLY_PHASE.SERVE_IN_FLIGHT;
    this.currentRallyHits = 1;
    this.serveOwnBounceDone = false;
    this.serveReceiverBounceDone = false;
    this.serveHitNet = false;
    this.stats[serverId].servesAttempted += 1;
    this.recordShotTelemetry(serverId, 'serve', speedMs);
  }

  recordShotTelemetry(playerId, shotType, speedMs) {
    const kmh = speedMs * 3.6;
    const ps = this.stats[playerId];
    ps.shotCount += 1;
    ps.shotSpeedSum += kmh;
    if (kmh > ps.fastestShotKmh) ps.fastestShotKmh = kmh;
    if (kmh > this.stats.fastestShotKmh) this.stats.fastestShotKmh = kmh;

    if (shotType === 'smash') ps.smashes += 1;
    else if (shotType === 'topspin') ps.topspinShots += 1;
    else if (shotType === 'chop') ps.chops += 1;
    else if (shotType === 'drive') ps.drives += 1;
  }

  /**
   * Evaluates physics events during active flight to detect valid bounces, lets, faults, or winners.
   * Returns `{ action: 'none' | 'let' | 'point', winner?, reason? }`
   */
  evaluatePhysicsEvents(ball, events) {
    if (
      this.phase !== RALLY_PHASE.SERVE_IN_FLIGHT &&
      this.phase !== RALLY_PHASE.RALLY
    ) {
      return { action: 'none' };
    }

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];

      if (ev.type === 'net_clip' || ev.type === 'net_mesh') {
        if (this.phase === RALLY_PHASE.SERVE_IN_FLIGHT) {
          this.serveHitNet = true;
        }
      }

      if (ev.type === 'table_bounce') {
        if (ev.isEdge) {
          this.stats.edgeBalls += 1;
        }
        const hitter = ball.lastHitBy;

        if (this.phase === RALLY_PHASE.SERVE_IN_FLIGHT) {
          const serverSide = this.server;
          const receiverSide = this.getReceiver();

          if (ev.side === serverSide) {
            if (!this.serveOwnBounceDone) {
              this.serveOwnBounceDone = true;
            } else {
              // Double bounce on server's own side -> fault
              return {
                action: 'point',
                winner: receiverSide,
                reason: 'Serve Double Bounce',
                isErrorBy: serverSide,
              };
            }
          } else if (ev.side === receiverSide) {
            if (!this.serveOwnBounceDone) {
              // Failed to bounce on server's side first -> serve fault
              return {
                action: 'point',
                winner: receiverSide,
                reason: 'Direct Serve Fault',
                isErrorBy: serverSide,
              };
            }
            if (this.serveHitNet) {
              // Valid serve touched net -> LET! Replay serve
              this.stats.lets += 1;
              return { action: 'let', reason: 'NET LET — Re-serve' };
            }
            this.serveReceiverBounceDone = true;
            this.phase = RALLY_PHASE.RALLY;
          }
        } else if (this.phase === RALLY_PHASE.RALLY) {
          // Ball bounced on hitter's own half first -> hitter fault
          if (ev.side === hitter) {
            const opponent = hitter === 1 ? 2 : 1;
            return {
              action: 'point',
              winner: opponent,
              reason: 'Into Own Side',
              isErrorBy: hitter,
            };
          }

          // Check double bounce on receiver side
          const receiverBounceCount = ev.side === 1 ? ball.bounceCountSide1 : ball.bounceCountSide2;
          if (receiverBounceCount >= 2) {
            const isAce = this.currentRallyHits === 1;
            return {
              action: 'point',
              winner: hitter,
              reason: isAce ? 'Service Ace!' : 'Clean Winner!',
              isWinnerBy: hitter,
              isAce,
            };
          }
        }
      }

      if (ev.type === 'floor_bounce') {
        const hitter = ball.lastHitBy || this.server;
        const opponent = hitter === 1 ? 2 : 1;

        if (this.phase === RALLY_PHASE.SERVE_IN_FLIGHT) {
          // Serve hit floor before reaching receiver table
          return {
            action: 'point',
            winner: this.getReceiver(),
            reason: this.serveHitNet ? 'Serve Into Net' : 'Serve Out',
            isErrorBy: this.server,
          };
        }

        // In normal rally: if ball already bounced once on opponent side -> hitter wins point!
        const opponentBounceCount = hitter === 1 ? ball.bounceCountSide2 : ball.bounceCountSide1;
        if (opponentBounceCount >= 1) {
          const isAce = this.currentRallyHits === 1;
          return {
            action: 'point',
            winner: hitter,
            reason: isAce ? 'Service Ace!' : 'Clean Winner!',
            isWinnerBy: hitter,
            isAce,
          };
        } else {
          // Hit long / wide / into net without bouncing on opponent side
          return {
            action: 'point',
            winner: opponent,
            reason: ball.hitNetThisFlight ? 'Net Fault' : 'Shot Out',
            isErrorBy: hitter,
          };
        }
      }
    }

    // Out-of-arena bounds safeguard
    if (
      Math.abs(ball.pos.z) > 4.6 ||
      Math.abs(ball.pos.x) > 3.2 ||
      ball.pos.y < -0.5
    ) {
      const hitter = ball.lastHitBy || this.server;
      const opponent = hitter === 1 ? 2 : 1;
      const opponentBounceCount = hitter === 1 ? ball.bounceCountSide2 : ball.bounceCountSide1;
      if (this.phase === RALLY_PHASE.RALLY && opponentBounceCount >= 1) {
        return {
          action: 'point',
          winner: hitter,
          reason: this.currentRallyHits === 1 ? 'Service Ace!' : 'Clean Winner!',
          isWinnerBy: hitter,
          isAce: this.currentRallyHits === 1,
        };
      }
      return {
        action: 'point',
        winner: opponent,
        reason: 'Out of Bounds',
        isErrorBy: hitter,
      };
    }

    return { action: 'none' };
  }

  /**
   * Called when a player strikes the ball during a rally.
   */
  onPlayerReturn(playerId, shotType, speedMs) {
    this.phase = RALLY_PHASE.RALLY;
    this.currentRallyHits += 1;
    if (this.currentRallyHits > this.stats.longestRally) {
      this.stats.longestRally = this.currentRallyHits;
    }
    this.recordShotTelemetry(playerId, shotType, speedMs);
  }

  awardPoint(winner, reason, options = {}) {
    this.scores[winner] += 1;
    this.lastWinner = winner;
    this.lastPointReason = reason;

    this.stats[winner].pointsWon += 1;
    this.stats.totalRallies += 1;
    if (this.currentRallyHits > this.stats.longestRally) {
      this.stats.longestRally = this.currentRallyHits;
    }
    if (this.server === winner) {
      this.stats[this.server].servesWon += 1;
    }
    if (options.isWinnerBy === winner) {
      this.stats[winner].winners += 1;
    }
    if (options.isAce) {
      this.stats[winner].aces += 1;
    }
    if (options.isErrorBy) {
      this.stats[options.isErrorBy].unforcedErrors += 1;
    }

    // Check set victory (except Endless Arcade)
    let setWon = false;
    let matchWon = false;
    if (this.format.id !== 'arcade') {
      const p1 = this.scores[1];
      const p2 = this.scores[2];
      const target = this.format.pointsPerSet;
      if ((p1 >= target || p2 >= target) && Math.abs(p1 - p2) >= 2) {
        setWon = true;
        this.sets[winner] += 1;
        this.setHistory.push({ set: this.currentSet, p1, p2, winner });

        if (this.sets[winner] >= this.format.setsToWin) {
          matchWon = true;
          this.matchWinner = winner;
          this.phase = RALLY_PHASE.MATCH_OVER;
        } else {
          this.currentSet += 1;
          this.scores[1] = 0;
          this.scores[2] = 0;
          this.initialServerOfSet = this.initialServerOfSet === 1 ? 2 : 1;
          this.server = this.initialServerOfSet;
        }
      }
    }

    if (!matchWon) {
      this.server = this.computeCurrentServer();
      this.phase = RALLY_PHASE.POINT_OVER;
    }

    return { setWon, matchWon, winner, reason };
  }

  prepareNextPoint() {
    if (this.phase === RALLY_PHASE.MATCH_OVER) return;
    this.phase = RALLY_PHASE.SERVE_READY;
    this.currentRallyHits = 0;
    this.serveOwnBounceDone = false;
    this.serveReceiverBounceDone = false;
    this.serveHitNet = false;
  }
}
