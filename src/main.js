import { TableTennisGame } from './game/TableTennisGame.js';

// Load preserved custom font from assets/MyFont.ttf
const customFont = new FontFace('MyCustomFont', 'url(assets/MyFont.ttf)');
customFont
  .load()
  .then((font) => {
    document.fonts.add(font);
  })
  .catch(() => {
    // Fallback font already specified in CSS
  });

const canvas = document.getElementById('pongCanvas');
const game = new TableTennisGame(canvas);

// Expose instance on window for optional inspection/debugging
window.__PING_PONG_GAME__ = game;
