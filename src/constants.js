// Real-world ITTF Table Tennis calibration (1 unit = 1 meter, Y-up)
// Player 1 occupies +Z side (+1.37 to +3.2), Opponent / Player 2 occupies -Z side (-1.37 to -3.2)

export const TABLE = {
  LENGTH: 2.74,
  HALF_LENGTH: 1.37,
  WIDTH: 1.525,
  HALF_WIDTH: 0.7625,
  HEIGHT: 0.76,
  THICKNESS: 0.025,
  NET_HEIGHT: 0.1525,
  NET_OVERHANG: 0.1525,
  NET_HALF_WIDTH: 0.7625 + 0.1525,
  LINE_WIDTH: 0.02,
  CENTER_LINE_WIDTH: 0.004,
};

export const BALL = {
  RADIUS: 0.020, // 40mm ITTF 40+ ABS ball
  MASS: 0.0027, // 2.7g
  CROSS_SECTION: Math.PI * 0.020 * 0.020,
  MIN_SPEED: 0.25,
  MAX_SPEED: 38.0, // ~136 km/h extreme smash cap
};

export const RACKET = {
  BLADE_RADIUS: 0.080, // ~160mm head diameter
  BLADE_THICKNESS: 0.0065,
  BLADE_HALF_THICKNESS: 0.00325,
  HANDLE_LENGTH: 0.102,
  HANDLE_WIDTH: 0.029,
  GRIP_OFFSET: 0.125, // Distance from wrist center to blade center
};

export const PHYSICS = {
  FIXED_DT: 1 / 240, // 240 Hz sub-stepped physics for zero tunneling on fast smashes
  MAX_FRAME_DT: 0.05,
  GRAVITY: -9.81,
  AIR_DENSITY: 1.225,
  DRAG_COEFF: 0.44,
  MAGNUS_COEFF: 0.011, // Spin lift/curve acceleration scale (omega x v) for 40mm 2.7g ball
  SPIN_DECAY_AIR: 0.16,
  TABLE_RESTITUTION: 0.885,
  TABLE_FRICTION: 0.27,
  TABLE_SPIN_TRANSFER: 0.42,
  FLOOR_RESTITUTION: 0.68,
  FLOOR_FRICTION: 0.45,
  NET_TAPE_HEIGHT: 0.015,
  NET_TAPE_DAMPING: 0.52,
  NET_MESH_RESTITUTION: 0.22,
  RUBBER_RESTITUTION: 0.86,
  RUBBER_FRICTION: 0.82,
  MAX_SPIN: 145.0, // rad/s (~23 rev/s / ~1380 rpm realistic pro loop)
};

export const COURT = {
  PLAY_HALF_WIDTH: 3.4,
  PLAY_HALF_LENGTH: 6.2,
  PLAYER_MIN_X: -1.65,
  PLAYER_MAX_X: 1.65,
  P1_MIN_Z: 1.48,
  P1_MAX_Z: 2.95,
  P2_MIN_Z: -2.95,
  P2_MAX_Z: -1.48,
  P1_READY_Z: 1.88,
  P2_READY_Z: -1.88,
};

export const SHOT_TYPES = {
  DRIVE: 'drive',
  TOPSPIN: 'topspin',
  SMASH: 'smash',
  CHOP: 'chop',
  BLOCK: 'block',
  LOB: 'lob',
  SERVE: 'serve',
};

export const AI_PROFILES = {
  beginner: {
    id: 'beginner',
    label: 'Beginner',
    broadcastName: 'AMATEUR',
    subtitle: 'Club Amateur',
    reactionDelay: 0.16,
    moveSpeed: 3.2,
    acceleration: 13.0,
    predictionNoise: 0.075,
    spinReadAccuracy: 0.45,
    smashChance: 0.25,
    topspinPower: 0.48,
    cornerAggression: 0.28,
    errorRate: 0.04,
    serveVariety: 0.25,
  },
  intermediate: {
    id: 'intermediate',
    label: 'Intermediate',
    broadcastName: 'CLUB PRO',
    subtitle: 'League Regular',
    reactionDelay: 0.10,
    moveSpeed: 4.4,
    acceleration: 18.0,
    predictionNoise: 0.04,
    spinReadAccuracy: 0.72,
    smashChance: 0.62,
    topspinPower: 0.75,
    cornerAggression: 0.54,
    errorRate: 0.018,
    serveVariety: 0.60,
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    broadcastName: 'MASTER',
    subtitle: 'National Master',
    reactionDelay: 0.055,
    moveSpeed: 5.5,
    acceleration: 24.0,
    predictionNoise: 0.018,
    spinReadAccuracy: 0.90,
    smashChance: 0.86,
    topspinPower: 0.94,
    cornerAggression: 0.78,
    errorRate: 0.005,
    serveVariety: 0.85,
  },
  legend: {
    id: 'legend',
    label: 'Legend',
    broadcastName: 'CHAMPION',
    subtitle: 'World Champion',
    reactionDelay: 0.025,
    moveSpeed: 6.5,
    acceleration: 31.0,
    predictionNoise: 0.005,
    spinReadAccuracy: 0.98,
    smashChance: 0.96,
    topspinPower: 1.0,
    cornerAggression: 0.92,
    errorRate: 0.0,
    serveVariety: 0.98,
  },
};

export const CAMERA_PRESETS = [
  { id: 'behind', label: 'Pro Behind' },
  { id: 'broadcast', label: 'TV Broadcast' },
  { id: 'sideline', label: 'Court Side' },
  { id: 'dynamic', label: 'Dynamic Action' },
];

export const MATCH_FORMATS = {
  bo3: { id: 'bo3', label: 'Best of 3', setsToWin: 2, pointsPerSet: 11 },
  bo5: { id: 'bo5', label: 'Best of 5', setsToWin: 3, pointsPerSet: 11 },
  arcade: { id: 'arcade', label: 'Endless Rally', setsToWin: 999, pointsPerSet: 999999 },
};
