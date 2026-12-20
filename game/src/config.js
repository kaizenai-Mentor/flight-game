// Skyward Courier tuning: one place for the numbers the flight model,
// renderer and HUD all agree on. Distances are metres, speeds metres/second
// inside the sim (the HUD converts to knots and feet for the instruments).

export const WORLD = {
  seaLevel: 0,
  islandPeak: 235,          // tallest terrain the noise can raise
  viewDistance: 4600,       // terrain rows reach this far from the camera
  fogStart: 1400,
  runway: { x: 0, zNear: -430, zFar: 430, halfWidth: 24, height: 6 },
};

export const PLANE = {
  stallSpeed: 26,
  cruiseSpeed: 62,
  maxSpeed: 96,
  minThrottleSpeed: 18,
  turnRate: 0.62,           // radians/second at full bank, scaled by speed
  pitchRate: 0.55,
  rollRate: 2.4,
  maxBank: 1.05,            // ~60 degrees
  maxPitch: 0.62,
  gravitySink: 9.5,         // extra sink when slow or nose-high
  fuelBurn: 0.55,           // units/second at full throttle
  tankSize: 100,
};

export const SCORE = {
  ring: 250,
  ringCentreBonus: 150,
  smoothLanding: 600,
  firmLanding: 300,
  fuelPerUnit: 4,
  hullPerPoint: 6,
  secondSaved: 2,
};

export const KEYS_HELP = [
  ['↑ ↓ or W S', 'pitch (pull to climb, I inverts)'],
  ['← → or A D', 'bank and turn'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Space', 'air brake'],
  ['Mouse drag', 'steer toward the pointer'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause'],
  ['M', 'mute'],
  ['R', 'restart sortie'],
];
