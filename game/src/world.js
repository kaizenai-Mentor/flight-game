// The archipelago: a seeded heightfield of islands in open sea, one home
// runway flattened into its plateau, and the ring courses the missions fly.

import { WORLD } from './config.js';
import { makeRng, cellHash, clamp, lerp, smoothstep } from './random.js';

// Value noise with smooth interpolation; fbm stacks octaves for ridges.
function noise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = cellHash(ix, iz, seed), b = cellHash(ix + 1, iz, seed);
  const c = cellHash(ix, iz + 1, seed), d = cellHash(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

function fbm(x, z, seed) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += amp * noise2(x * freq, z * freq, seed + o * 131);
    norm += amp; amp *= 0.52; freq *= 2.13;
  }
  return sum / norm;
}

export function makeWorld(seed) {
  const rng = makeRng(seed);
  // Island centres scattered around the home field; each is a smooth cone
  // roughened by fbm so coastlines look eroded rather than stamped.
  const islands = [];
  for (let i = 0; i < 26; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 900 + rng() * 5200;
    islands.push({
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      radius: 480 + rng() * 950,
      peak: 60 + rng() * (WORLD.islandPeak - 60),
    });
  }
  // The home island carries the runway.
  islands.push({ x: 0, z: 0, radius: 1150, peak: 92 });

  function rawHeight(x, z) {
    let h = -26; // seabed
    for (const isl of islands) {
      const dx = x - isl.x, dz = z - isl.z;
      const d = Math.sqrt(dx * dx + dz * dz) / isl.radius;
      if (d > 1.6) continue;
      const cone = Math.pow(clamp(1 - d, 0, 1), 1.55);
      const rough = 0.62 + 0.75 * fbm(x / 620 + 7, z / 620 - 3, seed);
      h = Math.max(h, -14 + isl.peak * cone * rough);
    }
    // Gentle swell far out so the horizon is not a billiard table.
    h += 10 * fbm(x / 2400, z / 2400, seed + 977) - 5;
    return h;
  }

  const rw = WORLD.runway;
  function heightAt(x, z) {
    let h = rawHeight(x, z);
    // Flatten a plateau for the strip and its apron, feathered at the edges.
    const dx = Math.abs(x - rw.x);
    const dz = z < rw.zNear ? rw.zNear - z : z > rw.zFar ? z - rw.zFar : 0;
    const edge = Math.max(dx - rw.halfWidth - 26, dz - 60);
    const flat = 1 - smoothstep(0, 260, edge);
    if (flat > 0) h = lerp(h, rw.height, flat);
    return h;
  }

  function onRunway(x, z) {
    return Math.abs(x - rw.x) <= rw.halfWidth && z >= rw.zNear && z <= rw.zFar;
  }

  // A ring course: gates strung between islands, each facing the next so
  // the pilot flies a readable line. Altitudes keep the course honest:
  // some gates hug the coast, some ask for a climb.
  function makeCourse(ringCount, courseSeed, lowBand) {
    const r = makeRng(courseSeed);
    const rings = [];
    let px = 0, pz = 900, heading = 0; // depart north of the field
    for (let i = 0; i < ringCount; i++) {
      heading += (r() - 0.5) * 1.5;
      const leg = 950 + r() * 800;
      px += Math.sin(heading) * leg;
      pz += Math.cos(heading) * leg;
      // Pull the course back toward the archipelago if it wanders off.
      const home = Math.hypot(px, pz);
      if (home > 4200) { px *= 4200 / home; pz *= 4200 / home; }
      const ground = Math.max(heightAt(px, pz), 0);
      const clearance = lowBand ? 55 + r() * 70 : 90 + r() * 170;
      rings.push({
        x: px, z: pz,
        y: ground + clearance,
        heading,               // direction of travel through the gate
        radius: 34,
        taken: false,
      });
    }
    return rings;
  }

  // Clouds: fixed puffs the renderer billboards; seeded once per world.
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    const ang = rng() * Math.PI * 2, dist = 600 + rng() * 5600;
    clouds.push({
      x: Math.cos(ang) * dist, z: Math.sin(ang) * dist,
      y: 330 + rng() * 260, size: 130 + rng() * 260, seed: rng() * 100,
    });
  }

  return { seed, islands, clouds, heightAt, onRunway, makeCourse };
}

// Terrain colour by height and steepness, in the game's dusk palette.
// Returns [r,g,b] 0..255; the renderer adds fog and sun shading.
export function terrainColour(h, slope) {
  if (h < 1.5) return [38, 96, 128];                    // shallows
  if (h < 4.2) return [216, 190, 138];                    // sand
  if (h < 46) return slope > 0.55 ? [96, 110, 74] : [74, 128, 72];   // grass
  if (h < 110) return slope > 0.5 ? [110, 102, 92] : [58, 104, 62];  // forest / rock
  if (h < 175) return [128, 118, 108];                  // high rock
  return [232, 236, 240];                               // snow caps
}
