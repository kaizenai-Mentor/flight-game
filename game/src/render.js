// The scene renderer: a chase camera over a projected heightfield.
// Terrain is drawn as rows of quads marching away from the camera, so the
// archipelago, sea, runway and rings all share one honest 3D projection.

import { WORLD } from './config.js';
import { clamp, lerp, cellHash } from './random.js';
import { terrainColour } from './world.js';

const SUN = { azimuth: -0.85, elevation: 0.34 }; // low dusk sun, west-northwest
const HORIZON = [244, 178, 128];
const ROWS = 46, COLS = 54;

export function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const particles = [];
  const trails = { left: [], right: [] };

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  addEventListener('resize', resize);
  resize();

  function spawnBurst(x, y, z, colour, count = 26, speed = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - 0.4;
      particles.push({
        x, y, z,
        vx: Math.cos(a) * Math.cos(e) * speed * Math.random(),
        vy: Math.abs(Math.sin(e)) * speed * 0.8,
        vz: Math.sin(a) * Math.cos(e) * speed * Math.random(),
        life: 0.9 + Math.random() * 0.7, age: 0, colour,
      });
    }
  }

  // Camera basis from yaw/pitch/roll; project() returns screen + depth.
  function makeCamera(cam) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const fwd = [sy * cp, sp, cy * cp];
    let right = [cy, 0, -sy];
    let up = [
      fwd[1] * right[2] - fwd[2] * right[1],
      fwd[2] * right[0] - fwd[0] * right[2],
      fwd[0] * right[1] - fwd[1] * right[0],
    ];
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    const r2 = right.map((v, i) => v * cr + up[i] * sr);
    const u2 = up.map((v, i) => up[i] * cr - right[i] * sr);
    right = r2; up = u2;
    const focal = (H / 2) / Math.tan(0.54); // ~62 degree vertical fov
    return {
      pos: cam, fwd, right, up, focal,
      project(x, y, z) {
        const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
        const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
        if (cz < 1.5) return null;
        const cx = dx * right[0] + dy * right[1] + dz * right[2];
        const cyy = dx * up[0] + dy * up[1] + dz * up[2];
        return { x: W / 2 + (cx / cz) * focal, y: H / 2 - (cyy / cz) * focal, z: cz };
      },
    };
  }

  function fogged(rgb, dist) {
    const t = clamp((dist - WORLD.fogStart) / (WORLD.viewDistance - WORLD.fogStart), 0, 1);
    const f = t * t * 0.92;
    return `rgb(${Math.round(lerp(rgb[0], HORIZON[0], f))},${Math.round(lerp(rgb[1], HORIZON[1], f))},${Math.round(lerp(rgb[2], HORIZON[2], f))})`;
  }

  function drawSky(cam, time) {
    const horizonY = H / 2 + Math.tan(cam.pitch) * (H / 2) / Math.tan(0.54);
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
    grad.addColorStop(0, '#27406e');
    grad.addColorStop(0.45, '#5d7fb4');
    grad.addColorStop(0.78, '#e8a06a');
    grad.addColorStop(1, '#f7c489');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Sun disc and glow, projected from its fixed direction.
    const camera = makeCamera(cam);
    const sx = cam.x + Math.sin(SUN.azimuth) * Math.cos(SUN.elevation) * 8000;
    const sy = cam.y + Math.sin(SUN.elevation) * 8000;
    const sz = cam.z + Math.cos(SUN.azimuth) * Math.cos(SUN.elevation) * 8000;
    const sun = camera.project(sx, sy, sz);
    if (sun) {
      const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, H * 0.42);
      glow.addColorStop(0, 'rgba(255,214,150,0.85)');
      glow.addColorStop(0.25, 'rgba(255,170,100,0.35)');
      glow.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath(); ctx.arc(sun.x, sun.y, H * 0.032, 0, Math.PI * 2); ctx.fill();
    }
    return camera;
  }

  function drawTerrain(camera, world, cam) {
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const tanH = (W / 2) / camera.focal;
    // Sample the height grid once; quads share corners.
    const grid = [];
    for (let i = 0; i <= ROWS; i++) {
      const dist = 26 * Math.pow(WORLD.viewDistance / 26, i / ROWS);
      const cxp = cam.x + sy * dist, czp = cam.z + cy * dist;
      const half = dist * tanH * 1.25 + 30;
      const row = [];
      for (let j = 0; j <= COLS; j++) {
        const off = (j / COLS - 0.5) * 2 * half;
        const x = cxp + cy * off, z = czp - sy * off;
        row.push({ x, z, h: world.heightAt(x, z), dist });
      }
      grid.push(row);
    }
    for (let i = ROWS - 1; i >= 0; i--) {
      const near = grid[i], far = grid[i + 1];
      for (let j = 0; j < COLS; j++) {
        const a = near[j], b = near[j + 1], c = far[j + 1], d = far[j];
        const pa = camera.project(a.x, Math.max(a.h, 0), a.z);
        const pb = camera.project(b.x, Math.max(b.h, 0), b.z);
        const pc = camera.project(c.x, Math.max(c.h, 0), c.z);
        const pd = camera.project(d.x, Math.max(d.h, 0), d.z);
        if (!pa || !pb || !pc || !pd) continue;
        if (pa.y < -80 && pb.y < -80 && pc.y < -80 && pd.y < -80) continue;
        const hAvg = (a.h + b.h + c.h + d.h) / 4;
        const slope = Math.abs(b.h - a.h) / Math.max(8, Math.hypot(b.x - a.x, b.z - a.z)) +
                      Math.abs(d.h - a.h) / Math.max(8, Math.hypot(d.x - a.x, d.z - a.z));
        let rgb = terrainColour(hAvg, slope);
        // Sun shading from the east-west height step, plus row banding so
        // the mesh reads as land rather than flat colour.
        const band = hAvg < 1.5 ? 0 : ((i + j) % 2) * 0.035;
        const shade = clamp(0.82 + (a.h - b.h) * 0.012 + band, 0.55, 1.18);
        rgb = rgb.map((v) => clamp(v * shade, 0, 255));
        if (hAvg < 1.5) {
          // Water: one calm tone with a whisper of sun glint, no checker.
          const glint = Math.max(0, 1 - Math.abs(((a.x * 0.004 + a.z * 0.005) % 1)) * 5);
          rgb = [40 + glint * 14, 98 + glint * 16, 130 + glint * 14];
        }
        const fill = fogged(rgb, a.dist);
        ctx.fillStyle = fill;
        ctx.strokeStyle = fill;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
        ctx.lineTo(pc.x, pc.y); ctx.lineTo(pd.x, pd.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }

  function quad(camera, pts, fill) {
    const ps = pts.map((p) => camera.project(p[0], p[1], p[2]));
    if (ps.some((p) => !p)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(ps[0].x, ps[0].y);
    for (let i = 1; i < ps.length; i++) ctx.lineTo(ps[i].x, ps[i].y);
    ctx.closePath(); ctx.fill();
  }

  function drawRunway(camera, world, time) {
    const rw = WORLD.runway, y = rw.height + 0.35;
    // Asphalt in segments so perspective bends it correctly.
    for (let z = rw.zNear; z < rw.zFar; z += 72) {
      quad(camera, [
        [rw.x - rw.halfWidth, y, z], [rw.x + rw.halfWidth, y, z],
        [rw.x + rw.halfWidth, y, z + 72], [rw.x - rw.halfWidth, y, z + 72],
      ], '#33373d');
    }
    // Threshold bars and centreline dashes.
    for (const zEnd of [rw.zNear + 26, rw.zFar - 26]) {
      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        quad(camera, [
          [rw.x + k * 6 - 1.6, y + 0.05, zEnd - 16], [rw.x + k * 6 + 1.6, y + 0.05, zEnd - 16],
          [rw.x + k * 6 + 1.6, y + 0.05, zEnd + 16], [rw.x + k * 6 - 1.6, y + 0.05, zEnd + 16],
        ], '#e8e6da');
      }
    }
    for (let z = rw.zNear + 70; z < rw.zFar - 60; z += 64) {
      quad(camera, [
        [rw.x - 0.9, y + 0.05, z], [rw.x + 0.9, y + 0.05, z],
        [rw.x + 0.9, y + 0.05, z + 34], [rw.x - 0.9, y + 0.05, z + 34],
      ], '#f2e9c8');
    }
    // Edge lights, warm at dusk.
    ctx.fillStyle = 'rgba(255,196,96,0.95)';
    for (let z = rw.zNear; z <= rw.zFar; z += 86) {
      for (const side of [-1, 1]) {
        const p = camera.project(rw.x + side * (rw.halfWidth + 3), y + 1.2, z);
        if (p && p.z < 2600) {
          const r = clamp(90 / p.z, 1, 4.5);
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // A small terminal and hangar beside the apron.
    drawBuilding(camera, world, 78, -120, 44, 13, 30, '#b8a58c', '#7a4a3a');
    drawBuilding(camera, world, 96, 40, 52, 16, 38, '#9aa4a8', '#5d6a72');
    drawBuilding(camera, world, -84, 190, 30, 10, 24, '#c4b096', '#8a5a40');
    drawLighthouse(camera, world, time);
  }

  function drawBuilding(camera, world, x, z, w, hgt, d, wall, roof) {
    const base = Math.max(world.heightAt(x, z), WORLD.runway.height);
    const corners = [
      [x - w / 2, z - d / 2], [x + w / 2, z - d / 2],
      [x + w / 2, z + d / 2], [x - w / 2, z + d / 2],
    ];
    for (let i = 0; i < 4; i++) {
      const [x1, z1] = corners[i], [x2, z2] = corners[(i + 1) % 4];
      quad(camera, [[x1, base, z1], [x2, base, z2], [x2, base + hgt, z2], [x1, base + hgt, z1]], wall);
    }
    quad(camera, corners.map(([cx, cz]) => [cx, base + hgt, cz]), roof);
    // Lit windows on the apron side.
    ctx.fillStyle = 'rgba(255,214,140,0.9)';
    for (let k = 0; k < 5; k++) {
      const p = camera.project(x - w / 2 + (k + 0.5) * (w / 5), base + hgt * 0.55, z - d / 2 - 0.4);
      if (p && p.z < 1800) ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
  }

  function drawLighthouse(camera, world, time) {
    const x = 235, z = 640;
    const base = Math.max(world.heightAt(x, z), 2);
    const top = camera.project(x, base + 46, z);
    const foot = camera.project(x, base, z);
    if (!top || !foot || top.z > 4200) return;
    const wdt = clamp(900 / top.z, 2, 16);
    for (let band = 0; band < 4; band++) {
      const y1 = lerp(foot.y, top.y, band / 4), y2 = lerp(foot.y, top.y, (band + 1) / 4);
      ctx.fillStyle = band % 2 ? '#c8433c' : '#f0ead8';
      ctx.fillRect(foot.x - wdt / 2, y2, wdt, y1 - y2);
    }
    // Rotating beam.
    const ang = time * 0.5;
    const beamEnd = camera.project(x + Math.sin(ang) * 700, base + 44, z + Math.cos(ang) * 700);
    if (beamEnd) {
      const grad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, 'rgba(255,236,170,0.5)');
      grad.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = clamp(1400 / top.z, 2, 22);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(beamEnd.x, beamEnd.y); ctx.stroke();
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(top.x, top.y, clamp(160 / top.z, 1.5, 6), 0, Math.PI * 2); ctx.fill();
  }

  function drawScenery(camera, world, cam) {
    // Trees on land, boats on water: deterministic per 110 m cell, only
    // near enough to read.
    const cell = 110, reach = 1150;
    const ci = Math.floor(cam.x / cell), cj = Math.floor(cam.z / cell);
    const span = Math.ceil(reach / cell);
    const items = [];
    for (let i = ci - span; i <= ci + span; i++) {
      for (let j = cj - span; j <= cj + span; j++) {
        const hsh = cellHash(i, j, world.seed);
        if (hsh > 0.42) continue;
        const x = (i + cellHash(i, j, 5)) * cell;
        const z = (j + cellHash(i, j, 9)) * cell;
        const dist = Math.hypot(x - cam.x, z - cam.z);
        if (dist > reach || dist < 40) continue;
        const h = world.heightAt(x, z);
        if (h > 7 && h < 125 && !world.onRunway(x, z)) items.push({ x, z, h, dist, kind: 'tree', s: 0.8 + hsh });
        else if (h < -3 && hsh < 0.07) items.push({ x, z, h: 0, dist, kind: 'boat', s: 1 });
      }
    }
    items.sort((a, b) => b.dist - a.dist);
    for (const it of items) {
      const p = camera.project(it.x, it.h, it.z);
      if (!p) continue;
      const scale = camera.focal / p.z;
      if (it.kind === 'tree') {
        const th = 13 * it.s * scale, tw = 5.2 * it.s * scale;
        if (th < 2) continue;
        ctx.fillStyle = '#5a4230';
        ctx.fillRect(p.x - tw * 0.08, p.y - th * 0.22, tw * 0.16, th * 0.22);
        ctx.fillStyle = it.dist > 700 ? '#4a6a58' : '#2e5c3a';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - th);
        ctx.lineTo(p.x - tw / 2, p.y - th * 0.18);
        ctx.lineTo(p.x + tw / 2, p.y - th * 0.18);
        ctx.closePath(); ctx.fill();
      } else {
        const bw = 16 * scale, bh = 7 * scale;
        if (bw < 3) continue;
        ctx.fillStyle = '#e8e2d2';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - bh * 2.1);
        ctx.lineTo(p.x, p.y - bh * 0.3);
        ctx.lineTo(p.x + bw * 0.42, p.y - bh * 0.3);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#8a4a3a';
        ctx.fillRect(p.x - bw / 2, p.y - bh * 0.32, bw, bh * 0.32);
      }
    }
  }

  function drawClouds(camera, world, cam) {
    const sorted = world.clouds
      .map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.z - cam.z) }))
      .filter((o) => o.d < 6800 && o.d > 650)
      .sort((a, b) => b.d - a.d);
    for (const { c, d } of sorted) {
      const p = camera.project(c.x, c.y, c.z);
      if (!p) continue;
      const wdt = (c.size * camera.focal) / p.z;
      if (wdt < 14) continue;
      const alpha = clamp(0.95 - d / 6200, 0.1, 0.62);
      ctx.fillStyle = `rgba(252,240,228,${alpha})`;
      for (let k = 0; k < 5; k++) {
        const off = (cellHash(Math.round(c.seed), k, 3) - 0.5) * wdt * 0.85;
        const lift = (cellHash(Math.round(c.seed), k, 7) - 0.5) * wdt * 0.16;
        const r = wdt * (0.2 + cellHash(Math.round(c.seed), k, 11) * 0.17);
        ctx.beginPath();
        ctx.ellipse(p.x + off, p.y + lift, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(214,150,120,${alpha * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + wdt * 0.07, wdt * 0.42, wdt * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRings(camera, rings, nextIndex, time) {
    // Far gates first so the next gate paints over them.
    const order = rings.map((r, i) => ({ r, i, d: Math.hypot(r.x - camera.pos.x, r.z - camera.pos.z) }))
      .sort((a, b) => b.d - a.d);
    for (const { r, i } of order) {
      const rx = Math.cos(r.heading), rz = -Math.sin(r.heading); // ring's right vector
      const pts = [];
      for (let k = 0; k <= 30; k++) {
        const a = (k / 30) * Math.PI * 2;
        const px = r.x + rx * Math.cos(a) * r.radius;
        const pz = r.z + rz * Math.cos(a) * r.radius;
        const py = r.y + Math.sin(a) * r.radius;
        pts.push(camera.project(px, py, pz));
      }
      if (pts.some((p) => !p)) continue;
      const isNext = i === nextIndex;
      const depth = pts[0].z;
      const width = clamp((isNext ? 260 : 150) / depth, 1.2, 13);
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
      ctx.lineJoin = 'round';
      const stroke = (style, w) => {
        ctx.strokeStyle = style; ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.stroke();
      };
      if (r.taken) {
        stroke('rgba(110,220,150,0.4)', width * 0.7);
      } else if (isNext) {
        // Beacon column so the gate reads across the archipelago.
        const top = camera.project(r.x, r.y + 320, r.z);
        const bot = camera.project(r.x, r.y - r.radius, r.z);
        if (top && bot) {
          const grad = ctx.createLinearGradient(0, top.y, 0, bot.y);
          grad.addColorStop(0, 'rgba(255,205,90,0)');
          grad.addColorStop(1, `rgba(255,205,90,${0.22 * pulse})`);
          ctx.fillStyle = grad;
          const bw = clamp(1500 / depth, 2, 26);
          ctx.fillRect(bot.x - bw / 2, top.y, bw, bot.y - top.y);
        }
        stroke(`rgba(255,176,64,${0.5 * pulse})`, width * 2.6);
        stroke('#ffc95e', width * 1.5);
        stroke('#fff6dd', width * 0.62);
      } else {
        stroke('rgba(140,210,235,0.55)', width);
        stroke('rgba(235,250,255,0.8)', width * 0.4);
      }
    }
  }

  function drawParticles(camera, dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age > p.life) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 6 * dt;
      const s = camera.project(p.x, p.y, p.z);
      if (!s) continue;
      const fade = 1 - p.age / p.life;
      ctx.fillStyle = p.colour.replace('A', String(0.75 * fade));
      const r = clamp(140 / s.z, 1, 6) * (0.6 + fade * 0.6);
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // The aeroplane from behind: built shapes, banking with the roll, prop
  // disc, blinking nav lights, wingtip trails under load.
  function drawPlane(camera, plane, time, dt, cockpit) {
    // Wingtip trails live in world space.
    const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
    const span = 7.4;
    const tipL = { x: plane.x - rx * span, y: plane.y + Math.sin(plane.roll) * span * 0.4, z: plane.z - rz * span };
    const tipR = { x: plane.x + rx * span, y: plane.y - Math.sin(plane.roll) * span * 0.4, z: plane.z + rz * span };
    if (plane.gLoad > 1.32 && !plane.landed && !plane.crashed) {
      trails.left.push({ ...tipL, age: 0 });
      trails.right.push({ ...tipR, age: 0 });
    }
    for (const trail of [trails.left, trails.right]) {
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].age += dt;
        if (trail[i].age > 1.4) trail.splice(i, 1);
      }
      if (trail.length > 1) {
        ctx.strokeStyle = 'rgba(245,248,252,0.5)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        let started = false;
        for (const t of trail) {
          const p = camera.project(t.x, t.y, t.z);
          if (!p) continue;
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }

    const centre = camera.project(plane.x, plane.y, plane.z);
    if (!centre) return;
    const s = clamp(camera.focal / centre.z, 2.2, 30); // px per metre
    if (cockpit) {
      // Nose and glareshield; instruments live on the HUD.
      ctx.fillStyle = '#232a33';
      ctx.beginPath();
      ctx.moveTo(W * 0.18, H);
      ctx.quadraticCurveTo(W * 0.5, H * 0.8, W * 0.82, H);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#39434e';
      ctx.beginPath();
      ctx.ellipse(W / 2, H * 0.965, W * 0.085, H * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.save();
    ctx.translate(centre.x, centre.y);
    ctx.rotate(plane.roll * 0.88);
    const u = s; // one metre in px at the plane
    // Tailplane and fin first (behind the fuselage from this angle).
    ctx.fillStyle = '#b8433a';
    ctx.beginPath(); // tailplane
    ctx.moveTo(-2.5 * u, 0.55 * u); ctx.lineTo(2.5 * u, 0.55 * u);
    ctx.lineTo(2.1 * u, 0.95 * u); ctx.lineTo(-2.1 * u, 0.95 * u);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); // fin
    ctx.moveTo(-0.16 * u, 0.4 * u); ctx.lineTo(0.16 * u, 0.4 * u);
    ctx.lineTo(0.1 * u, -1.7 * u); ctx.lineTo(-0.42 * u, -1.7 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f3ead6';
    ctx.fillRect(-0.42 * u, -1.7 * u, 0.52 * u, 0.34 * u);
    // Main wing with dihedral and cream tips.
    const wing = (side) => {
      ctx.beginPath();
      ctx.moveTo(side * 0.5 * u, -0.1 * u);
      ctx.lineTo(side * 7.4 * u, -0.85 * u);
      ctx.lineTo(side * 7.4 * u, -0.28 * u);
      ctx.lineTo(side * 0.5 * u, 0.62 * u);
      ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = '#c84b40';
    wing(-1); wing(1);
    ctx.fillStyle = '#f3ead6';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 6.1 * u, -0.72 * u);
      ctx.lineTo(side * 7.4 * u, -0.85 * u);
      ctx.lineTo(side * 7.4 * u, -0.28 * u);
      ctx.lineTo(side * 6.1 * u, -0.2 * u);
      ctx.closePath(); ctx.fill();
    }
    // Fuselage: shaded barrel with a cream cheatline.
    const body = ctx.createLinearGradient(0, -1.3 * u, 0, 1.2 * u);
    body.addColorStop(0, '#e8dfca');
    body.addColorStop(0.55, '#d9cbae');
    body.addColorStop(1, '#8d7c62');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.95 * u, 1.25 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c84b40';
    ctx.beginPath();
    ctx.ellipse(0, 0.52 * u, 0.95 * u, 0.34 * u, 0, 0, Math.PI);
    ctx.fill();
    // Canopy glint.
    ctx.fillStyle = 'rgba(38,58,84,0.92)';
    ctx.beginPath();
    ctx.ellipse(0, -0.62 * u, 0.52 * u, 0.42 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(190,225,250,0.75)';
    ctx.beginPath();
    ctx.ellipse(-0.16 * u, -0.76 * u, 0.2 * u, 0.13 * u, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // Propeller disc and blades ahead of the nose (seen edge-on from behind
    // as a shimmering ellipse over the cowling).
    if (!plane.crashed && plane.fuel > 0) {
      ctx.strokeStyle = 'rgba(30,30,36,0.35)';
      ctx.lineWidth = Math.max(1.4, 0.14 * u);
      ctx.beginPath();
      ctx.ellipse(0, -0.1 * u, 1.65 * u, 0.5 * u, 0, 0, Math.PI * 2);
      ctx.stroke();
      const pa = plane.propAngle;
      ctx.strokeStyle = 'rgba(24,24,30,0.8)';
      ctx.lineWidth = Math.max(1.6, 0.2 * u);
      ctx.beginPath();
      ctx.moveTo(Math.cos(pa) * 1.6 * u, -0.1 * u + Math.sin(pa) * 0.48 * u);
      ctx.lineTo(-Math.cos(pa) * 1.6 * u, -0.1 * u - Math.sin(pa) * 0.48 * u);
      ctx.stroke();
    }
    // Nav lights: red port, green starboard, white strobe.
    const blink = (time % 1.2) < 0.12;
    ctx.fillStyle = '#ff4a42';
    ctx.beginPath(); ctx.arc(-7.4 * u, -0.55 * u, Math.max(1.6, 0.17 * u), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3fe07a';
    ctx.beginPath(); ctx.arc(7.4 * u, -0.55 * u, Math.max(1.6, 0.17 * u), 0, Math.PI * 2); ctx.fill();
    if (blink) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(0, -1.72 * u, Math.max(1.8, 0.2 * u), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawShadow(camera, world, plane) {
    const ground = Math.max(world.heightAt(plane.x, plane.z), 0);
    const alt = plane.y - ground;
    if (alt > 260 || plane.landed) return;
    const p = camera.project(plane.x, ground + 0.4, plane.z);
    if (!p) return;
    const r = clamp((camera.focal / p.z) * 6.5, 3, 90);
    ctx.fillStyle = `rgba(20,26,34,${clamp(0.42 - alt / 700, 0.05, 0.42)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    get width() { return W; },
    get height() { return H; },
    spawnBurst,
    clearTrails() { trails.left.length = 0; trails.right.length = 0; particles.length = 0; },
    draw(scene, dt) {
      const { world, plane, rings, nextRing, cam, time, cockpit } = scene;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const camera = drawSky(cam, time);
      drawTerrain(camera, world, cam);
      drawRunway(camera, world, time);
      drawScenery(camera, world, cam);
      drawRings(camera, rings, nextRing, time);
      drawShadow(camera, world, plane);
      drawClouds(camera, world, cam);
      drawParticles(camera, dt);
      drawPlane(camera, plane, time, dt, cockpit);
      return camera;
    },
  };
}
