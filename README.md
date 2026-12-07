# Ping-Pong Pro — 3D Table Tennis

An immersive, ultra-realistic 3D table tennis championship experience built with **Three.js (WebGL2 PBR)**, **240Hz fixed-timestep spin physics**, **articulated human athletes**, **adaptive AI opponents**, **cinematic slow-motion replays**, and **synthesized Web Audio acoustics**, while preserving the original interactive logo reset flow, custom font (`MyFont.ttf`), and intuitive mouse accessibility.

---

## Key Features

- **Realistic 3D Rackets & Articulated Human Players**: Hierarchical skeletal player rigs with smooth 2-bone analytical arm IK, athletic stance & footwork gait, torso wind-up, non-playing balance & serve-toss arm, and 5-ply laminated wood/carbon rackets with micro-pimpled red/black rubber.
- **Championship 3D Arena**: ITTF-calibrated table (`2.74m × 1.525m × 0.76m`), deformable nylon net mesh, overhead lighting rig with soft shadows, volumetric spotlight beams, glossy court flooring with planar reflections, LED stadium scoreboard, and animated instanced spectators.
- **True 240Hz Ball Physics & Spin**: Gravity, quadratic aerodynamic drag, Magnus spin lift/curve (topspin dip, backspin float, sidespin curve), hollow-sphere Coulomb bounce friction, edge-ball deflections, and net-tape clips.
- **Intelligent AI & Adaptive Difficulty**: 4 distinct tiers (`Beginner`, `Intermediate`, `Pro`, `Legend`) plus `Adaptive` mode that scales reaction latency, spin reading, corner placement, smashes, and defensive chops in real time.
- **Shot Variety & Serving**: Forehand loops, backhand drives, high smashes, defensive backspin chops, sidespin curves, and authentic 2-bounce ITTF serving with net **LET** detection.
- **Camera Angles & Slow-Motion Replays**: 4 camera presets (`Pro Behind`, `TV Broadcast`, `Court Side`, `Dynamic Action`) with live ball tracking and automatic `0.30x` slow-motion replays for smashes, edge balls, long rallies, and match points.
- **Synthesized Web Audio**: Velocity-scaled racket knocks & rubber brushes, stereo-panned table bounces, net clips, stadium ambience, and dynamic crowd reactions.
- **Minimalist Broadcast HUD & Local 2P Multiplayer**: Live set/point scoreboard, service indicator, shot speed telemetry, match statistics drawer, reset confirmation via interactive top-left logo, and `1P vs AI` or `2P Local` modes.

---

## Controls

### 1P vs AI
- **Move**: Mouse (or `W A S D`)
- **Topspin / Power Smash**: Hold/Release Left Click or `Space` (or fast mouse flick)
- **Defensive Backspin Chop**: Hold Right Click or `Shift` / `E`
- **Sidespin**: `Q` / `R` (or lateral mouse flick)
- **Serve**: Click or `Space`

### 2P Local Multiplayer
- **Player 1**: `W A S D` + `Space` (Smash/Serve) / `Left Shift` (Chop)
- **Player 2**: `Arrow Keys` + `Enter` or `/` (Smash/Serve) / `Right Shift` or `.` (Chop)

### Shortcuts
- `C`: Cycle Camera Angle (`Pro Behind` / `TV Broadcast` / `Court Side` / `Dynamic Action`)
- `M`: Mute / Unmute Audio
- `P` or `Esc`: Pause / Resume

---

## Getting Started

```bash
npm install
npm start
```

Open the local URL printed by Vite (typically `http://localhost:5173/`).

### Scripts
- `npm start` / `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build locally
- `npm test` — Run physics, rules, AI, and simulation tests (Vitest)
