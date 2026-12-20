// Skyward Courier: fly the mail through the gates over a dusk archipelago
// and land it home. This module owns the game state and loop; the world,
// flight model, renderer, instruments and sound live in their own files.

import { SCORE } from './config.js';
import { makeWorld } from './world.js';
import { MISSIONS } from './missions.js';
import { makePlane, resetForMission, stepPlane, ringCrossing } from './plane.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { makeRenderer } from './render.js';
import { drawHud, drawTitle, drawDebrief, drawPaused } from './hud.js';
import { clamp, lerp, angleDelta } from './random.js';

const canvas = document.getElementById('sky');
const statusEl = document.getElementById('status');
const renderer = makeRenderer(canvas);
const ctx = canvas.getContext('2d');
const input = makeInput(canvas);
const audio = makeAudio();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261220;
const shotMode = params.get('shot');

const world = makeWorld(seed);
const plane = makePlane();
let mission = MISSIONS[0];
let selected = 0;
let rings = [];
let nextRing = 0;
let state = 'title'; // title | flying | paused | debrief
let score = 0, elapsed = 0, time = 0;
let message = null;
let result = null;
let cockpit = false;
let stallBeepAt = 0;
const best = JSON.parse(localStorage.getItem('skyward-best') || '{}');

const cam = { x: 0, y: 160, z: -960, yaw: 0, pitch: 0, roll: 0 };

function say(text, seconds = 3.2) {
  message = { text, until: performance.now() + seconds * 1000 };
  statusEl.textContent = text;
}

function startMission(index) {
  selected = index;
  mission = MISSIONS[index];
  rings = world.makeCourse(mission.rings, mission.courseSeed + seed % 997, mission.lowBand);
  nextRing = 0;
  score = 0; elapsed = 0; result = null;
  resetForMission(plane, mission);
  renderer.clearTrails();
  snapCamera();
  state = 'flying';
  say(`${mission.name}: ${mission.rings} gates, then land at the home field.`, 4.5);
}

function snapCamera() {
  cam.x = plane.x - Math.sin(plane.heading) * 27;
  cam.z = plane.z - Math.cos(plane.heading) * 27;
  cam.y = plane.y + 9;
  cam.yaw = plane.heading;
  cam.pitch = plane.pitch * 0.55 - 0.04;
  cam.roll = plane.roll * 0.45;
}

function updateCamera(dt) {
  const back = cockpit ? 2.5 : 27;
  const up = cockpit ? 1.6 : 8;
  const tx = plane.x - Math.sin(plane.heading) * back;
  const tz = plane.z - Math.cos(plane.heading) * back;
  const ty = Math.max(plane.y + up, world.heightAt(tx, tz) + 4);
  const k = 1 - Math.exp(-dt * (cockpit ? 18 : 4.2));
  cam.x = lerp(cam.x, tx, k);
  cam.z = lerp(cam.z, tz, k);
  cam.y = lerp(cam.y, ty, k);
  cam.yaw += angleDelta(cam.yaw, plane.heading) * (1 - Math.exp(-dt * 5));
  cam.pitch = lerp(cam.pitch, plane.pitch * 0.55 - 0.045, 1 - Math.exp(-dt * 4));
  cam.roll = lerp(cam.roll, plane.roll * 0.26, 1 - Math.exp(-dt * 4));
}

// A gentle autopilot for the title backdrop: circle the home island.
function autopilotControls() {
  const targetBearing = Math.atan2(0 - plane.x, 0 - plane.z) + 1.25;
  const rel = angleDelta(plane.heading, targetBearing);
  return {
    pitch: clamp((210 - plane.y) / 90, -0.5, 0.6),
    roll: clamp(rel * 1.4, -0.75, 0.75),
    throttleDelta: plane.throttle < 0.6 ? 0.4 : 0,
    brake: false,
  };
}

function windNow() {
  if (!mission.wind) return { x: 0, z: 0 };
  const gust = 1 + 0.55 * Math.sin(time * 0.7) * Math.sin(time * 0.23 + 2);
  return { x: mission.wind * gust, z: mission.wind * 0.35 * Math.cos(time * 0.31) };
}

function finishSortie() {
  const gates = rings.filter((r) => r.taken).length;
  const lines = [[`Gates flown ${gates}/${rings.length}`, String(score)]];
  let total = score;
  let title, note, good = false;
  if (plane.crashed) {
    title = 'Down in the islands';
    note = plane.crashReason + ' The next courier leaves at dawn — fly it again.';
  } else {
    good = true;
    const q = plane.touchdown ? plane.touchdown.quality : 'firm';
    const landingPts = q === 'smooth' ? SCORE.smoothLanding : q === 'firm' ? SCORE.firmLanding : 80;
    const fuelPts = Math.round(plane.fuel) * SCORE.fuelPerUnit;
    const hullPts = Math.round(plane.hull) * SCORE.hullPerPoint;
    const timePts = Math.max(0, Math.round(mission.parTime - elapsed)) * SCORE.secondSaved;
    lines.push([`Landing (${q})`, String(landingPts)]);
    lines.push(['Fuel in reserve', String(fuelPts)]);
    lines.push(['Airframe intact', String(hullPts)]);
    lines.push(['Ahead of schedule', String(timePts)]);
    total += landingPts + fuelPts + hullPts + timePts;
    title = gates === rings.length ? 'Mail delivered' : 'Home safe';
    note = gates === rings.length
      ? `Every gate flown and the mail is on the ground at the home field. ${mission.name} complete.`
      : `You brought her home with ${rings.length - gates} gate${rings.length - gates === 1 ? '' : 's'} unflown. The mail waits for another sortie.`;
    if (q === 'smooth') note += ' A greaser of a landing, too.';
  }
  result = { title, note, lines, total, good };
  if (good && total > (best[mission.id] || 0)) {
    best[mission.id] = total;
    localStorage.setItem('skyward-best', JSON.stringify(best));
  }
  state = 'debrief';
  audio.bed(0, 0, false);
  if (good) audio.fanfare(); else audio.crash();
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev === 'stall') say('Stall — nose down, let her gather speed.', 2.4);
    else if (ev === 'fuel-empty') say('Tanks dry. Glide her home.', 4);
    else if (ev.startsWith('landed')) {
      audio.thud();
      say(ev === 'landed-smooth' ? 'Touchdown — smooth as silk.' :
          ev === 'landed-firm' ? 'Touchdown. Firm, but she is down.' :
          'Rough arrival. The hull took the worst of it.', 3.5);
    } else if (ev === 'crashed') {
      renderer.spawnBurst(plane.x, plane.y + 2, plane.z, 'rgba(255,150,80,A)', 42, 20);
      renderer.spawnBurst(plane.x, plane.y + 2, plane.z, 'rgba(90,90,100,A)', 30, 10);
    }
  }
}

function stepFlying(dt, controls) {
  elapsed += dt;
  const prev = { x: plane.x, y: plane.y, z: plane.z };
  const events = stepPlane(plane, controls, world, windNow(), dt);
  handleEvents(events);

  if (nextRing < rings.length && !plane.landed && !plane.crashed) {
    const ring = rings[nextRing];
    const hit = ringCrossing(plane, prev, ring);
    if (hit) {
      ring.taken = true;
      const centre = hit.offCentre < 0.38;
      const gained = SCORE.ring + (centre ? SCORE.ringCentreBonus : 0);
      score += gained;
      nextRing += 1;
      audio.ring(centre);
      renderer.spawnBurst(ring.x, ring.y, ring.z, 'rgba(255,214,120,A)', 30, 16);
      say(centre ? `Dead centre! +${gained}` :
          nextRing >= rings.length ? 'Last gate! Bring her home to the strip.' :
          `Gate ${nextRing} of ${rings.length} — +${gained}`, 2.6);
    }
  }

  if (plane.stalled && time > stallBeepAt) {
    audio.stallBeep();
    stallBeepAt = time + 0.85;
  }
  audio.bed(plane.throttle, plane.speed, !plane.landed && !plane.crashed);

  if (plane.crashed) finishSortie();
  else if (plane.landed && plane.speed < 1.5) finishSortie();
}

function handleKeys() {
  const pressed = input.takePressed();
  for (const code of pressed) {
    audio.unlock();
    if (code === 'KeyM') { audio.setMuted(!audio.muted); say(audio.muted ? 'Sound off' : 'Sound on', 1.4); }
    if (state === 'title') {
      if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
        selected = Number(code.slice(-1)) - 1;
        mission = MISSIONS[selected];
        audio.click();
      }
      if (code === 'Enter' || code === 'Space') startMission(selected);
    } else if (state === 'flying') {
      if (code === 'KeyP' || code === 'Escape') state = 'paused';
      if (code === 'KeyC') cockpit = !cockpit;
      if (code === 'KeyR') startMission(selected);
    } else if (state === 'paused') {
      if (code === 'KeyP' || code === 'Enter') state = 'flying';
      if (code === 'KeyR') startMission(selected);
      if (code === 'Escape') toTitle();
    } else if (state === 'debrief') {
      if (code === 'Enter' || code === 'KeyR') startMission(selected);
      if (code === 'Escape') toTitle();
    }
  }
}

function toTitle() {
  state = 'title';
  resetForMission(plane, MISSIONS[selected]);
  plane.y = 265; plane.x = 2150; plane.z = -1450; plane.heading = -0.7;
  rings = world.makeCourse(mission.rings, mission.courseSeed + seed % 997, mission.lowBand);
  nextRing = 0;
  snapCamera();
  audio.bed(0, 0, false);
}

// Screenshot staging: ?shot=title|flight|ring|land places the aeroplane in
// a representative moment so the dossier shots are real renders of play.
function stageShot(name) {
  if (name === 'title') { toTitle(); return; }
  startMission(name === 'land' ? 0 : 1);
  if (name === 'flight') {
    // Banking over the coast toward the first gate.
    const r = rings[0];
    plane.x = r.x - Math.sin(r.heading) * 440;
    plane.z = r.z - Math.cos(r.heading) * 440;
    plane.y = r.y + 14;
    plane.heading = r.heading + 0.1;
    plane.roll = 0.46; plane.pitch = 0.05; plane.speed = 66; plane.throttle = 0.72;
    score = 0; elapsed = 74;
  } else if (name === 'ring') {
    // Threading the second gate, first already taken.
    rings[0].taken = true; nextRing = 1; score = 400; elapsed = 168;
    const r = rings[1];
    plane.x = r.x - Math.sin(r.heading) * 150;
    plane.z = r.z - Math.cos(r.heading) * 150;
    plane.y = r.y + 4;
    plane.heading = r.heading;
    plane.roll = -0.3; plane.pitch = 0.02; plane.speed = 61; plane.throttle = 0.66;
  } else if (name === 'land') {
    // Short final over the strip, every gate flown.
    rings.forEach((r) => { r.taken = true; });
    nextRing = rings.length; score = 1750; elapsed = 262;
    plane.x = 6; plane.z = -760; plane.y = 66;
    plane.heading = 0.015; plane.roll = 0.06; plane.pitch = -0.045;
    plane.speed = 44; plane.throttle = 0.34; plane.fuel = 41;
  }
  snapCamera();
  message = null;
  // Settle the camera and trails for a composed frame.
  for (let i = 0; i < 90; i++) {
    time += 1 / 60;
    stepPlane(plane, { pitch: plane.pitch / 0.62, roll: plane.roll / 1.05, throttleDelta: 0, brake: false },
      world, { x: 0, z: 0 }, 1 / 240);
    updateCamera(1 / 60);
  }
  state = 'flying';
}

if (shotMode) stageShot(shotMode);
else toTitle();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  // Staged shots hold the composed moment: the sim freezes, only the
  // clock for pulses and nav lights ticks.
  if (shotMode) dt = 0;
  time += dt || 1 / 60;
  handleKeys();
  const controls = input.read();

  if (state === 'title') {
    stepPlane(plane, autopilotControls(), world, { x: 0, z: 0 }, dt);
    plane.fuel = 100; plane.hull = 100;
    updateCamera(dt);
  } else if (state === 'flying') {
    // Sub-step the physics so fast flight cannot tunnel through a gate.
    const steps = 3;
    for (let i = 0; i < steps && state === 'flying'; i++) stepFlying(dt / steps, controls);
    updateCamera(dt);
  }

  const camera = renderer.draw(
    { world, plane, rings, nextRing, cam, time, cockpit }, dt);

  ctx.setTransform(Math.min(devicePixelRatio || 1, 2), 0, 0, Math.min(devicePixelRatio || 1, 2), 0, 0);
  if (state === 'title') {
    drawTitle(ctx, renderer.width, renderer.height, MISSIONS, selected, best);
  } else {
    drawHud(ctx, {
      W: renderer.width, H: renderer.height, plane, world, rings, nextRing,
      mission, score, elapsed, message, camera,
    });
    if (state === 'paused') drawPaused(ctx, renderer.width, renderer.height);
    if (state === 'debrief' && result) drawDebrief(ctx, renderer.width, renderer.height, result);
  }
}
requestAnimationFrame(frame);

// Exposed for local play-testing in a headless browser.
window.__skyward = { plane, world, startMission, get state() { return state; }, get score() { return score; } };
