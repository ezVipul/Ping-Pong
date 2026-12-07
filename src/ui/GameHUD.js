import { RALLY_PHASE } from '../physics/MatchRules.js';

export class GameHUD {
  constructor(callbacks) {
    this.callbacks = callbacks;

    this.state = {
      mode: '1p',
      difficulty: 'intermediate',
      format: 'bo3',
      theme: 'slate-white',
      quality: 'high',
    };

    this.lastChargePct = -1;
    this.lastShotBadge = '';

    this.el = {
      logo: document.getElementById('gameLogo'),
      tooltip: document.getElementById('logoTooltip'),
      p1Name: document.getElementById('p1NameLabel'),
      p2Name: document.getElementById('p2NameLabel'),
      p1Score: document.getElementById('p1ScoreLabel'),
      p2Score: document.getElementById('p2ScoreLabel'),
      p1Sets: document.getElementById('p1SetsLabel'),
      p2Sets: document.getElementById('p2SetsLabel'),
      p1ServeDot: document.getElementById('p1ServeDot'),
      p2ServeDot: document.getElementById('p2ServeDot'),
      phaseTag: document.getElementById('matchPhaseTag'),
      telemetry: document.getElementById('telemetryLabel'),
      callout: document.getElementById('calloutBanner'),
      replayChyron: document.getElementById('replayChyron'),
      replayLabel: document.getElementById('replayLabel'),
      chargeWrap: document.getElementById('chargeMeterWrap'),
      chargeFill: document.getElementById('chargeFill'),
      shotModeBadge: document.getElementById('shotModeBadge'),
      controlsHint: document.getElementById('controlsHint'),
      cameraLabel: document.getElementById('cameraLabel'),
      soundSvgOn: document.getElementById('soundSvgOn'),
      soundSvgOff: document.getElementById('soundSvgOff'),
      pauseSvg: document.getElementById('pauseSvg'),
      playSvg: document.getElementById('playSvg'),
      btnSound: document.getElementById('btnSound'),
      setupModal: document.getElementById('setupModal'),
      statsModal: document.getElementById('statsModal'),
      statsScoreline: document.getElementById('statsScoreline'),
      statsBody: document.getElementById('statsBody'),
      victoryModal: document.getElementById('victoryModal'),
      victoryTitle: document.getElementById('victoryTitle'),
      victorySubtitle: document.getElementById('victorySubtitle'),
      victoryStats: document.getElementById('victoryStats'),
      resetModal: document.getElementById('resetModal'),
      aiDifficultyGroup: document.getElementById('aiDifficultyGroup'),
      setupControlsSummary: document.getElementById('setupControlsSummary'),
      btnResumeMatch: document.getElementById('btnResumeMatch'),
    };

    this.calloutTimeout = null;
    this.bindUIEvents();
  }

  bindUIEvents() {
    this.el.logo.addEventListener('mousemove', (e) => {
      this.el.tooltip.style.left = `${e.pageX + 15}px`;
      this.el.tooltip.style.top = `${e.pageY - 10}px`;
      this.el.tooltip.style.visibility = 'visible';
      this.el.tooltip.style.opacity = '1';
    });
    this.el.logo.addEventListener('mouseleave', () => {
      this.el.tooltip.style.visibility = 'hidden';
      this.el.tooltip.style.opacity = '0';
    });
    this.el.logo.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.openResetModal();
    });

    document.getElementById('btnConfirmReset').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.el.resetModal.classList.add('hidden');
      this.callbacks.onResetMatch?.();
    });
    document.getElementById('btnCancelReset').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.el.resetModal.classList.add('hidden');
      this.callbacks.onSetPaused?.(false);
    });

    this.bindSegmented('modeSelector', (val) => {
      this.state.mode = val;
      this.el.aiDifficultyGroup.classList.toggle('hidden', val === '2p');
      this.updateControlsText();
    });
    this.bindSegmented('difficultySelector', (val) => {
      this.state.difficulty = val;
    });
    this.bindSegmented('formatSelector', (val) => {
      this.state.format = val;
    });
    this.bindSegmented('themeSelector', (val) => {
      this.state.theme = val;
      this.callbacks.onApplyAppearance?.(this.state.theme, this.state.quality);
    });
    this.bindSegmented('qualitySelector', (val) => {
      this.state.quality = val;
      this.callbacks.onApplyAppearance?.(this.state.theme, this.state.quality);
    });

    document.getElementById('btnStartMatch').addEventListener('click', () => {
      this.startFromSetupModal();
    });

    this.el.btnResumeMatch.addEventListener('click', () => {
      this.el.setupModal.classList.add('hidden');
      this.callbacks.onSetPaused?.(false);
    });

    document.getElementById('btnCamera').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.callbacks.onCycleCamera?.();
    });
    this.el.btnSound.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.callbacks.onToggleMute?.();
    });
    document.getElementById('btnStats').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.openStatsModal();
    });
    document.getElementById('btnCloseStats').addEventListener('click', () => {
      this.el.statsModal.classList.add('hidden');
      this.callbacks.onSetPaused?.(false);
    });
    document.getElementById('btnSettings').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.openSetupModal(true);
    });
    document.getElementById('btnPause').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.callbacks.onTogglePause?.();
    });

    document.getElementById('btnPlayAgain').addEventListener('click', () => {
      this.el.victoryModal.classList.add('hidden');
      this.callbacks.onStartMatch?.({ ...this.state });
    });
    document.getElementById('btnVictorySetup').addEventListener('click', () => {
      this.el.victoryModal.classList.add('hidden');
      this.openSetupModal(false);
    });

    window.addEventListener('keydown', (e) => {
      if (
        !this.el.setupModal.classList.contains('hidden') &&
        (e.code === 'Enter' || e.code === 'Space')
      ) {
        e.preventDefault();
        this.startFromSetupModal();
      }
    });
  }

  startFromSetupModal() {
    this.el.setupModal.classList.add('hidden');
    this.el.btnResumeMatch.classList.remove('hidden');
    this.callbacks.onStartMatch?.({ ...this.state });
  }

  bindSegmented(containerId, onChange) {
    const container = document.getElementById(containerId);
    const buttons = container.querySelectorAll('.seg-btn');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        buttons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        onChange(btn.dataset.value);
      });
    });
  }

  updateControlsText() {
    if (this.state.mode === '2p') {
      this.el.setupControlsSummary.innerHTML =
        '<span class="ctrl-chip"><kbd>WASD + Space</kbd> P1 Move/Smash</span><span class="ctrl-chip"><kbd>Arrows + Enter</kbd> P2 Move/Smash</span><span class="ctrl-chip"><kbd>Shift / R-Shift</kbd> Chop</span>';
      this.el.controlsHint.innerHTML =
        '<span>P1 <b>WASD + Space / Shift</b></span><span>P2 <b>Arrows + Enter / R-Shift</b></span><span>Camera <b>C</b></span>';
    } else {
      this.el.setupControlsSummary.innerHTML =
        '<span class="ctrl-chip"><kbd>Mouse / WASD</kbd> Move</span><span class="ctrl-chip"><kbd>Click / Space</kbd> Smash &amp; Serve</span><span class="ctrl-chip"><kbd>Right Click / Shift</kbd> Chop</span><span class="ctrl-chip"><kbd>C</kbd> Camera</span>';
      this.el.controlsHint.innerHTML =
        '<span>Move <b>Mouse / WASD</b></span><span>Smash &amp; Serve <b>Click / Space</b></span><span>Chop <b>Right Click / Shift</b></span><span>Camera <b>C</b></span>';
    }
  }

  isAnyModalOpen() {
    return (
      !this.el.setupModal.classList.contains('hidden') ||
      !this.el.statsModal.classList.contains('hidden') ||
      !this.el.victoryModal.classList.contains('hidden') ||
      !this.el.resetModal.classList.contains('hidden')
    );
  }

  openSetupModal(canResume = true) {
    this.callbacks.onSetPaused?.(true);
    this.el.btnResumeMatch.classList.toggle('hidden', !canResume);
    this.el.setupModal.classList.remove('hidden');
  }

  openResetModal() {
    this.callbacks.onSetPaused?.(true);
    this.el.resetModal.classList.remove('hidden');
  }

  openStatsModal() {
    this.callbacks.onSetPaused?.(true);
    const data = this.callbacks.getStatsSnapshot?.();
    if (data) this.renderStats(data);
    this.el.statsModal.classList.remove('hidden');
  }

  renderStats(data) {
    const { rules, stats, p1Name, p2Name } = data;
    const s1 = stats[1];
    const s2 = stats[2];
    const avg1 = s1.shotCount ? Math.round(s1.shotSpeedSum / s1.shotCount) : 0;
    const avg2 = s2.shotCount ? Math.round(s2.shotSpeedSum / s2.shotCount) : 0;
    const srvPct1 = s1.servesAttempted ? Math.round((s1.servesWon / s1.servesAttempted) * 100) : 0;
    const srvPct2 = s2.servesAttempted ? Math.round((s2.servesWon / s2.servesAttempted) * 100) : 0;

    // 1. Set-by-set commercial broadcast scoreline grid
    if (rules) {
      const totalSets = rules.format.id === 'arcade' ? 1 : rules.format.setsToWin * 2 - 1;
      const colsTemplate = `1fr repeat(${totalSets}, 34px) 46px`;
      const gameHeaders = Array.from({ length: totalSets }, (_, i) => `<span class="sl-cell">G${i + 1}</span>`).join('');

      const buildSetCells = (playerIdx) => {
        const cells = [];
        for (let g = 1; g <= totalSets; g++) {
          const hist = rules.setHistory.find((h) => h.set === g);
          if (hist) {
            const val = playerIdx === 1 ? hist.p1 : hist.p2;
            const won = hist.winner === playerIdx;
            cells.push(`<span class="sl-cell ${won ? 'won' : ''}">${val}</span>`);
          } else if (g === rules.currentSet) {
            cells.push(`<span class="sl-cell won">${rules.scores[playerIdx]}</span>`);
          } else {
            cells.push('<span class="sl-cell">-</span>');
          }
        }
        return cells.join('');
      };

      this.el.statsScoreline.innerHTML = `
        <div class="sl-row head" style="grid-template-columns:${colsTemplate}">
          <span>PLAYER</span>${gameHeaders}<span class="sl-cell">SETS</span>
        </div>
        <div class="sl-row" style="grid-template-columns:${colsTemplate}">
          <span class="sl-name"><span class="sl-tag p1"></span>${p1Name}</span>
          ${buildSetCells(1)}
          <span class="sl-cell sets-col">${rules.sets[1]}</span>
        </div>
        <div class="sl-row" style="grid-template-columns:${colsTemplate}">
          <span class="sl-name"><span class="sl-tag p2"></span>${p2Name}</span>
          ${buildSetCells(2)}
          <span class="sl-cell sets-col">${rules.sets[2]}</span>
        </div>
      `;
    }

    // 2. Clean statistical comparison rows with proportional split bars
    const rows = [
      [s1.pointsWon, 'Points Won', s2.pointsWon, s1.pointsWon, s2.pointsWon],
      [s1.winners, 'Winners', s2.winners, s1.winners, s2.winners],
      [s1.aces, 'Service Aces', s2.aces, s1.aces, s2.aces],
      [`${srvPct1}%`, 'Serve Points Won', `${srvPct2}%`, srvPct1, srvPct2],
      [`${Math.round(s1.fastestShotKmh)} km/h`, 'Peak Shot Speed', `${Math.round(s2.fastestShotKmh)} km/h`, s1.fastestShotKmh, s2.fastestShotKmh],
      [`${avg1} km/h`, 'Avg Shot Speed', `${avg2} km/h`, avg1, avg2],
      [s1.topspinShots, 'Topspin Loops', s2.topspinShots, s1.topspinShots, s2.topspinShots],
      [s1.smashes, 'Smashes', s2.smashes, s1.smashes, s2.smashes],
      [s1.chops, 'Defensive Chops', s2.chops, s1.chops, s2.chops],
      [s1.unforcedErrors, 'Unforced Errors', s2.unforcedErrors, s1.unforcedErrors, s2.unforcedErrors],
    ];

    const summaryFooter = `
      <div class="stat-summary-bar">
        <span>LONGEST RALLY <b>${stats.longestRally} SHOTS</b></span>
        <span>PEAK SPEED <b>${Math.round(stats.fastestShotKmh)} KM/H</b></span>
        <span>EDGE BALLS <b>${stats.edgeBalls}</b></span>
      </div>`;

    this.el.statsBody.innerHTML =
      rows
        .map(([disp1, label, disp2, num1, num2]) => {
          const sum = num1 + num2;
          const pct1 = sum > 0 ? Math.round((num1 / sum) * 100) : 50;
          const pct2 = sum > 0 ? 100 - pct1 : 50;
          return `
        <div class="stat-item">
          <div class="stat-top">
            <span class="stat-val p1">${disp1}</span>
            <span class="stat-name">${label}</span>
            <span class="stat-val p2">${disp2}</span>
          </div>
          <div class="stat-bar-track">
            <div class="stat-bar-p1" style="width:${pct1}%"></div>
            <div class="stat-bar-p2" style="width:${pct2}%"></div>
          </div>
        </div>`;
        })
        .join('') + summaryFooter;
  }

  updateScoreboard(rules, p1Name, p2Name, lastShotText) {
    this.el.p1Name.textContent = p1Name;
    this.el.p2Name.textContent = p2Name;
    this.el.p1Score.textContent = String(rules.scores[1]);
    this.el.p2Score.textContent = String(rules.scores[2]);

    if (rules.format.id === 'arcade') {
      this.el.p1Sets.textContent = '∞';
      this.el.p2Sets.textContent = '∞';
      this.el.phaseTag.textContent = 'ENDLESS RALLY';
    } else {
      this.el.p1Sets.textContent = String(rules.sets[1]);
      this.el.p2Sets.textContent = String(rules.sets[2]);
      const deuce = rules.isDeuce() ? ' • DEUCE' : '';
      this.el.phaseTag.textContent = `GAME ${rules.currentSet} • ${rules.format.label.toUpperCase()}${deuce}`;
    }

    this.el.p1ServeDot.classList.toggle('active', rules.server === 1);
    this.el.p2ServeDot.classList.toggle('active', rules.server === 2);

    this.updateTelemetry(rules, p2Name, lastShotText);
  }

  updateTelemetry(rules, p2Name, lastShotText) {
    if (rules.phase === RALLY_PHASE.SERVE_READY) {
      this.el.telemetry.textContent =
        rules.server === 1 ? 'CLICK OR SPACE TO SERVE' : `${p2Name} TO SERVE`;
    } else if (lastShotText) {
      this.el.telemetry.textContent = lastShotText;
    } else {
      this.el.telemetry.textContent = `RALLY • ${rules.currentRallyHits} SHOTS`;
    }
  }

  updateShotCharge(charge01, isChop, isSmash) {
    const pct = Math.round(charge01 * 100);
    if (pct !== this.lastChargePct) {
      this.lastChargePct = pct;
      this.el.chargeFill.style.width = `${pct}%`;
      this.el.chargeWrap.classList.toggle('idle', pct < 6 && !isChop);
    }

    let badge = 'DRIVE';
    let color = '#e5e7eb';
    let fill = '#c5a059';
    if (isChop) {
      badge = 'CHOP';
      color = '#d1d5db';
      fill = '#9ca3af';
    } else if (isSmash || charge01 > 0.55) {
      badge = 'SMASH';
      color = '#dc6b6b';
      fill = '#b84242';
    } else if (charge01 > 0.18) {
      badge = 'TOPSPIN';
      color = '#c5a059';
      fill = '#c5a059';
    }

    if (badge !== this.lastShotBadge) {
      this.lastShotBadge = badge;
      this.el.shotModeBadge.textContent = badge;
      this.el.shotModeBadge.style.color = color;
      this.el.chargeFill.style.backgroundColor = fill;
      if (isChop) this.el.chargeWrap.classList.remove('idle');
    }
  }

  setCameraLabel(label) {
    this.el.cameraLabel.textContent = label;
  }

  setMuted(muted) {
    this.el.soundSvgOn.classList.toggle('hidden', muted);
    this.el.soundSvgOff.classList.toggle('hidden', !muted);
    this.el.btnSound.classList.toggle('muted', muted);
  }

  setPaused(paused) {
    this.el.pauseSvg.classList.toggle('hidden', paused);
    this.el.playSvg.classList.toggle('hidden', !paused);
  }

  showCallout(text, duration = 1350) {
    if (!text) return;
    clearTimeout(this.calloutTimeout);
    this.el.callout.textContent = text;
    this.el.callout.classList.add('visible');
    this.calloutTimeout = setTimeout(() => {
      this.el.callout.classList.remove('visible');
    }, duration);
  }

  setReplayActive(active, label = '') {
    this.el.replayChyron.classList.toggle('hidden', !active);
    if (active && label) {
      this.el.replayLabel.textContent = `SLOW-MO REPLAY • ${label}`;
    }
  }

  showVictory(winnerName, rules) {
    this.el.victoryTitle.textContent = `${winnerName} WINS`;
    const setScores = rules.setHistory.map((s) => `${s.p1}-${s.p2}`).join('  |  ');
    this.el.victorySubtitle.textContent = `Sets: ${rules.sets[1]} - ${rules.sets[2]}${setScores ? `  (${setScores})` : ''}`;

    this.el.victoryStats.innerHTML = `
      <div class="v-card"><strong>${Math.round(rules.stats.fastestShotKmh)} km/h</strong><span>Fastest Shot</span></div>
      <div class="v-card"><strong>${rules.stats.longestRally}</strong><span>Longest Rally</span></div>
      <div class="v-card"><strong>${rules.stats[1].aces + rules.stats[2].aces}</strong><span>Service Aces</span></div>
    `;
    this.el.victoryModal.classList.remove('hidden');
  }
}
