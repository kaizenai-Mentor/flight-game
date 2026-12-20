// The courier plane and its flight model: throttle and pitch trade speed
// for height, bank turns her, and flying too slowly drops the nose. Fuel
// and hull turn a sortie into decisions, as the brief asks.

import { PLANE, WORLD } from './config.js';
import { clamp, lerp, angleDelta } from './random.js';

export function makePlane() {
  return {
    x: 0, y: 130, z: -900,     // airborne south of the field, heading north
    heading: 0, pitch: 0.02, roll: 0,
    speed: 58, throttle: 0.62,
    fuel: 100, hull: 100,
    vspeed: 0, gLoad: 1, stalled: false,
    landed: false, crashed: false, crashReason: '',
    touchdown: null,           // {quality, sink} once she is down
    propAngle: 0,
  };
}

export function resetForMission(plane, mission) {
  Object.assign(plane, makePlane());
  plane.fuel = mission.fuel;
  return plane;
}

// controls: {pitch: -1..1 (positive climbs), roll: -1..1, throttleDelta,
// brake: bool}. wind: {x, z} m/s. Returns events for sound/messages.
export function stepPlane(plane, controls, world, wind, dt) {
  const events = [];
  if (plane.crashed) return events;
  plane.propAngle += dt * (6 + plane.throttle * 46);

  if (plane.landed) {
    // Roll-out: bleed speed, keep her straight, stop.
    plane.speed = Math.max(0, plane.speed - dt * 9);
    plane.pitch = lerp(plane.pitch, 0, dt * 3);
    plane.roll = lerp(plane.roll, 0, dt * 3);
    plane.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.z += Math.cos(plane.heading) * plane.speed * dt;
    plane.y = world.heightAt(plane.x, plane.z) + 2.2;
    plane.vspeed = 0;
    return events;
  }

  // Throttle and fuel.
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurn * (0.25 + plane.throttle) * dt);
    if (plane.fuel === 0) events.push('fuel-empty');
  }
  const power = plane.fuel > 0 ? plane.throttle : 0;

  // Attitude: pitch and roll chase the stick, with a little inertia.
  // Trim: low throttle settles into a gentle descent, full power climbs,
  // so an approach is flown with the throttle as much as the stick.
  const targetPitch = clamp(controls.pitch, -1, 1) * PLANE.maxPitch + (power - 0.55) * 0.22;
  plane.pitch += clamp(targetPitch - plane.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  const targetRoll = clamp(controls.roll, -1, 1) * PLANE.maxBank;
  plane.roll += clamp(targetRoll - plane.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);

  // Speed: engine pulls toward its setting, climbing bleeds it, diving
  // feeds it, the brake dumps it.
  const engineSpeed = lerp(PLANE.minThrottleSpeed, PLANE.maxSpeed, power);
  plane.speed += (engineSpeed - plane.speed) * dt * 0.32;
  plane.speed -= Math.sin(plane.pitch) * 13.5 * dt;
  if (controls.brake) plane.speed -= 16 * dt;
  plane.speed = clamp(plane.speed, 8, 118);

  // Stall: below the wing's speed the nose falls and she sinks, whatever
  // the stick says, until speed returns.
  const wasStalled = plane.stalled;
  plane.stalled = plane.speed < PLANE.stallSpeed;
  if (plane.stalled && !wasStalled) events.push('stall');
  let pitchEff = plane.pitch;
  if (plane.stalled) pitchEff = lerp(plane.pitch, -0.34, 0.75);

  // Turn: banked lift swings the nose; faster flight turns wider.
  const turn = Math.sin(plane.roll) * PLANE.turnRate * clamp(plane.speed / PLANE.cruiseSpeed, 0.45, 1.25);
  plane.heading += turn * dt;
  plane.gLoad = 1 / Math.max(0.35, Math.cos(plane.roll)) * clamp(plane.speed / PLANE.cruiseSpeed, 0.6, 1.4);

  // Velocity: forward along heading/pitch, plus sink when slow, plus wind.
  const sink = plane.stalled ? 11 : Math.max(0, (34 - plane.speed)) * 0.16;
  const vx = Math.sin(plane.heading) * Math.cos(pitchEff) * plane.speed + wind.x;
  const vz = Math.cos(plane.heading) * Math.cos(pitchEff) * plane.speed + wind.z;
  const vy = Math.sin(pitchEff) * plane.speed - sink;
  plane.vspeed = vy;
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += vy * dt;
  plane.y = Math.min(plane.y, 1400);

  // Ground contact.
  const ground = Math.max(world.heightAt(plane.x, plane.z), WORLD.seaLevel);
  const clearance = plane.y - ground;
  if (clearance <= 2.2) {
    const onStrip = world.onRunway(plane.x, plane.z);
    const aligned = Math.abs(angleDelta(plane.heading, 0)) < 0.35 ||
                    Math.abs(angleDelta(plane.heading, Math.PI)) < 0.35;
    const gentle = vy > -4.2 && Math.abs(plane.roll) < 0.22;
    if (onStrip && aligned && gentle && plane.speed < 74) {
      plane.landed = true;
      plane.y = ground + 2.2;
      const quality = vy > -1.6 && plane.speed < 52 ? 'smooth' : 'firm';
      plane.touchdown = { quality, sink: vy };
      events.push('landed-' + quality);
    } else if (vy > -2.4 && plane.speed < 40 && ground > 1) {
      // A rough field landing: survivable, but the hull pays.
      plane.hull -= 34;
      plane.landed = true;
      plane.y = ground + 2.2;
      plane.touchdown = { quality: 'rough', sink: vy };
      events.push(plane.hull <= 0 ? 'crashed' : 'landed-rough');
      if (plane.hull <= 0) { plane.crashed = true; plane.crashReason = 'The airframe gave up on touchdown.'; }
    } else {
      plane.crashed = true;
      plane.hull = 0;
      plane.y = ground + 1.2;
      plane.crashReason = ground <= 1
        ? 'You ditched in the sea. The mail is wet, the pilot is fine.'
        : onStrip && !aligned
          ? 'You touched down across the strip and ran out of field.'
          : 'You flew into the island. The hill always wins.';
      events.push('crashed');
    }
  }
  return events;
}

// Distance from the plane to a ring's centre, and whether this step crossed
// the ring's disc (the gate plane), with the off-centre fraction.
export function ringCrossing(plane, prev, ring) {
  const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return null;
  const t = dPrev / (dPrev - dNow);
  const cx = lerp(prev.x, plane.x, t), cy = lerp(prev.y, plane.y, t), cz = lerp(prev.z, plane.z, t);
  const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z) / ring.radius;
  return off <= 1 ? { offCentre: off } : null;
}
