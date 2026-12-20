// Instruments and screens: altitude, speed and heading tapes, artificial
// horizon, fuel and hull, the mission panel, and the title / debrief
// overlays. Everything is drawn, nothing is an image.

import { clamp, lerp, angleDelta } from './random.js';
import { KEYS_HELP } from './config.js';

const INK = '#f4ecd8';
const DIM = 'rgba(244,236,216,0.72)';
const PANEL = 'rgba(13,22,38,0.58)';
const GOLD = '#ffc95e';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,236,216,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

const KT = 1.94384, FT = 3.28084;

function tape(ctx, x, y, h, value, step, format, label, colour) {
  panel(ctx, x, y, 74, h, 8);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, 74, h, 8); ctx.clip();
  const pxPerUnit = h / (step * 6);
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    if (yy < y + 6 || yy > y + h - 6) continue;
    ctx.strokeStyle = 'rgba(244,236,216,0.5)';
    ctx.beginPath(); ctx.moveTo(x + 52, yy); ctx.lineTo(x + 66, yy); ctx.stroke();
    text(ctx, format(v), x + 48, yy, 13, DIM, 'right', 500);
  }
  ctx.restore();
  // Current value window.
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + 74, y + h / 2 - 13); ctx.lineTo(x + 88, y + h / 2); ctx.lineTo(x + 74, y + h / 2 + 13);
  ctx.closePath(); ctx.fill();
  panel(ctx, x + 6, y + h / 2 - 15, 62, 30, 6);
  text(ctx, format(Math.round(value)), x + 37, y + h / 2 + 1, 17, INK, 'center', 700);
  text(ctx, label, x + 37, y + h + 14, 11, DIM, 'center', 600);
}

function compass(ctx, W, heading, targetBearing) {
  const w = Math.min(460, W * 0.52), x = W / 2 - w / 2, y = 14, h = 40;
  panel(ctx, x, y, w, h, 9);
  const deg = ((heading * 180 / Math.PI) % 360 + 360) % 360;
  const pxPerDeg = w / 120;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.clip();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = Math.floor((deg - 70) / 15) * 15; d < deg + 70; d += 15) {
    const xx = W / 2 + (d - deg) * pxPerDeg;
    const norm = ((d % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(244,236,216,0.55)';
    ctx.beginPath(); ctx.moveTo(xx, y + h - 9); ctx.lineTo(xx, y + h - (norm % 45 === 0 ? 17 : 12)); ctx.stroke();
    if (names[norm]) text(ctx, names[norm], xx, y + 15, 15, norm === 0 ? GOLD : INK, 'center', 700);
    else if (norm % 30 === 0) text(ctx, String(norm / 10), xx, y + 15, 12, DIM, 'center', 500);
  }
  if (targetBearing !== null) {
    const td = ((targetBearing * 180 / Math.PI) % 360 + 360) % 360;
    let off = td - deg;
    if (off > 180) off -= 360; if (off < -180) off += 360;
    const xx = clamp(W / 2 + off * pxPerDeg, x + 12, x + w - 12);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(xx, y + h - 4); ctx.lineTo(xx - 6, y + h - 14); ctx.lineTo(xx + 6, y + h - 14);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h + 2); ctx.lineTo(W / 2 - 7, y + h + 12); ctx.lineTo(W / 2 + 7, y + h + 12);
  ctx.closePath(); ctx.fill();
  text(ctx, String(Math.round(deg)).padStart(3, '0') + '°', W / 2, y + h + 26, 14, INK, 'center', 700);
}

function horizon(ctx, x, y, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-roll);
  const off = clamp(pitch, -0.7, 0.7) * r * 1.15;
  ctx.fillStyle = '#5d84b8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.strokeStyle = 'rgba(244,236,216,0.65)'; ctx.lineWidth = 1.4;
  for (const d of [-0.35, -0.18, 0.18, 0.35]) {
    const yy = off - d * r * 1.15;
    ctx.beginPath(); ctx.moveTo(-r * 0.34, yy); ctx.lineTo(r * 0.34, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(244,236,216,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
}

function bar(ctx, x, y, w, label, frac, colour, warn) {
  text(ctx, label, x, y, 11, DIM, 'left', 700);
  ctx.fillStyle = 'rgba(244,236,216,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 44, y - 6, w, 12, 5); ctx.fill();
  ctx.fillStyle = warn ? '#ff6a5e' : colour;
  const fw = Math.max(0, w * clamp(frac, 0, 1));
  if (fw > 2) { ctx.beginPath(); ctx.roundRect(x + 44, y - 6, fw, 12, 5); ctx.fill(); }
}

function minimap(ctx, x, y, size, world, plane, rings, nextIndex) {
  panel(ctx, x, y, size, size, 10);
  const range = 5200;
  const px = (wx) => x + size / 2 + (wx - plane.x) / range * size;
  const py = (wz) => y + size / 2 - (wz - plane.z) / range * size;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.clip();
  ctx.fillStyle = 'rgba(46,96,128,0.55)';
  ctx.fillRect(x, y, size, size);
  for (const isl of world.islands) {
    const ix = px(isl.x), iy = py(isl.z), r = isl.radius / range * size;
    if (ix < x - r || ix > x + size + r || iy < y - r || iy > y + size + r) continue;
    ctx.fillStyle = 'rgba(96,140,84,0.85)';
    ctx.beginPath(); ctx.ellipse(ix, iy, r, r * 0.82, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  // Runway tick.
  ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(px(0), py(-430)); ctx.lineTo(px(0), py(430));
  ctx.stroke();
  rings.forEach((r, i) => {
    if (r.taken) return;
    ctx.strokeStyle = i === nextIndex ? GOLD : 'rgba(160,220,245,0.8)';
    ctx.lineWidth = i === nextIndex ? 2.6 : 1.6;
    ctx.beginPath(); ctx.arc(px(r.x), py(r.z), i === nextIndex ? 6 : 4, 0, Math.PI * 2); ctx.stroke();
  });
  // Plane arrow.
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N', x + size - 14, y + 14, 12, GOLD, 'center', 700);
}

export function drawHud(ctx, view) {
  const { W, H, plane, world, rings, nextIndex, mission, score, elapsed, message, camera } = view;
  const target = nextIndex < rings.length ? rings[nextIndex] : null;
  const targetBearing = target
    ? Math.atan2(target.x - plane.x, target.z - plane.z)
    : Math.atan2(0 - plane.x, 0 - plane.z);
  compass(ctx, W, plane.heading, targetBearing);

  const tapeH = Math.min(300, H * 0.44), tapeY = H / 2 - tapeH / 2;
  tape(ctx, 18, tapeY, tapeH, plane.speed * KT, 20, (v) => String(v), 'KNOTS', '#7fd4a8');
  tape(ctx, W - 92, tapeY, tapeH, plane.y * FT, 200, (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v), 'FEET', '#8fc3e8');
  // Vertical speed under the altimeter.
  const vs = Math.round(plane.vspeed * FT * 60 / 50) * 50;
  text(ctx, (vs > 0 ? '▲ ' : vs < 0 ? '▼ ' : '') + Math.abs(vs) + ' fpm', W - 55, tapeY + tapeH + 36, 13,
    Math.abs(vs) > 900 ? '#ff9a8a' : DIM, 'center', 600);

  horizon(ctx, 86, H - 92, 52, plane.pitch, plane.roll);

  // Throttle, fuel, hull beside the horizon.
  const bx = 156, bw = 118;
  bar(ctx, bx, H - 128, bw, 'THR', plane.throttle, GOLD, false);
  bar(ctx, bx, H - 104, bw, 'FUEL', plane.fuel / 100, '#7fd4a8', plane.fuel < 18);
  bar(ctx, bx, H - 80, bw, 'HULL', plane.hull / 100, '#8fc3e8', plane.hull < 35);
  text(ctx, 'G ' + plane.gLoad.toFixed(1), bx + 44, H - 54, 12, plane.gLoad > 2.4 ? '#ff9a8a' : DIM, 'left', 600);

  minimap(ctx, W - 176, H - 176, 158, world, plane, rings, nextIndex);

  // Mission panel, top left.
  panel(ctx, 18, 14, 252, 96, 10);
  text(ctx, mission.name.toUpperCase(), 34, 38, 15, GOLD, 'left', 700);
  const mins = Math.floor(elapsed / 60), secs = Math.floor(elapsed % 60);
  text(ctx, `Gates ${rings.filter((r) => r.taken).length}/${rings.length}` +
    (nextIndex >= rings.length ? '  ·  land at home field' : ''),
    34, 64, 14, INK, 'left', 600);
  text(ctx, `Score ${score}   ·   ${mins}:${String(secs).padStart(2, '0')}`, 34, 88, 14, DIM, 'left', 600);

  // Target marker projected on the next gate (or the runway).
  if (camera) {
    const tx = target ? target.x : 0, ty = target ? target.y : 30, tz = target ? target.z : 0;
    const p = camera.project(tx, ty, tz);
    const dist = Math.hypot(tx - plane.x, tz - plane.z);
    if (p && p.x > 30 && p.x < W - 30 && p.y > 70 && p.y < H - 30) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 15); ctx.lineTo(p.x + 11, p.y); ctx.lineTo(p.x, p.y + 15); ctx.lineTo(p.x - 11, p.y);
      ctx.closePath(); ctx.stroke();
      text(ctx, (dist / 1000).toFixed(1) + ' km', p.x, p.y + 30, 13, GOLD, 'center', 700);
    } else {
      // Edge arrow pointing the way to turn.
      const rel = angleDelta(plane.heading, targetBearing);
      const ax = W / 2 + clamp(Math.sin(rel), -1, 1) * (W / 2 - 70);
      const ay = 118;
      ctx.fillStyle = GOLD;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(clamp(rel, -1.4, 1.4));
      ctx.beginPath();
      ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(0, 4); ctx.lineTo(-9, 9);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      text(ctx, (dist / 1000).toFixed(1) + ' km', ax, ay + 26, 13, GOLD, 'center', 700);
    }
  }

  // Centre reticle.
  ctx.strokeStyle = 'rgba(244,236,216,0.65)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 17, 0, Math.PI * 2);
  ctx.moveTo(W / 2 - 30, H / 2); ctx.lineTo(W / 2 - 21, H / 2);
  ctx.moveTo(W / 2 + 21, H / 2); ctx.lineTo(W / 2 + 30, H / 2);
  ctx.stroke();

  if (plane.stalled && !plane.landed) {
    const flash = Math.floor(performance.now() / 280) % 2 === 0;
    if (flash) {
      panel(ctx, W / 2 - 86, H * 0.3, 172, 42, 9);
      text(ctx, 'STALL', W / 2, H * 0.3 + 22, 24, '#ff6a5e', 'center', 800);
    }
  }
  if (message && message.until > performance.now()) {
    ctx.font = '600 17px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const mw = Math.min(W - 60, ctx.measureText(message.text).width + 52);
    panel(ctx, W / 2 - mw / 2, H * 0.72, mw, 44, 10);
    text(ctx, message.text, W / 2, H * 0.72 + 23, 17, INK, 'center', 600);
  }
}

export function drawTitle(ctx, W, H, missions, selected, best) {
  ctx.fillStyle = 'rgba(10,18,34,0.42)';
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  text(ctx, 'SKYWARD COURIER', cx, H * 0.16, Math.min(64, W * 0.07), INK, 'center', 800);
  text(ctx, 'Fly the mail through the gates. Land it home.', cx, H * 0.16 + 46, 19, GOLD, 'center', 600);

  const cardW = Math.min(300, W * 0.28), cardH = 148, gap = 18;
  const totalW = cardW * 3 + gap * 2;
  missions.forEach((m, i) => {
    const x = cx - totalW / 2 + i * (cardW + gap), y = H * 0.34;
    panel(ctx, x, y, cardW, cardH, 12);
    if (i === selected) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 12); ctx.stroke();
    }
    text(ctx, `${m.id}. ${m.name}`, x + 18, y + 30, 19, i === selected ? GOLD : INK, 'left', 700);
    wrapText(ctx, m.brief, x + 18, y + 58, cardW - 36, 15, DIM, 20);
    text(ctx, `${m.rings} gates · fuel ${m.fuel}` + (best[m.id] ? ` · best ${best[m.id]}` : ''),
      x + 18, y + cardH - 20, 13, DIM, 'left', 600);
  });

  text(ctx, 'Press 1, 2 or 3 to choose a sortie — Enter to take off', cx, H * 0.34 + cardH + 42, 18, INK, 'center', 700);
  const helpY = H * 0.34 + cardH + 86;
  KEYS_HELP.forEach(([key, what], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = cx - 480 + col * 335, y = helpY + row * 27;
    text(ctx, key, x, y, 14, GOLD, 'left', 700);
    text(ctx, what, x + 106, y, 13.5, DIM, 'left', 500);
  });
}

function wrapText(ctx, str, x, y, maxW, size, colour, lineH) {
  ctx.font = `500 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, colour, 'left', 500);
      line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, colour, 'left', 500);
}

export function drawDebrief(ctx, W, H, result) {
  ctx.fillStyle = 'rgba(10,18,34,0.5)';
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2, boxW = 520, boxH = 380;
  const x = cx - boxW / 2, y = H / 2 - boxH / 2;
  panel(ctx, x, y, boxW, boxH, 16);
  text(ctx, result.title, cx, y + 52, 34, result.good ? GOLD : '#ff8a7a', 'center', 800);
  wrapText(ctx, result.note, x + 44, y + 96, boxW - 88, 16, DIM, 23);
  let yy = y + 160;
  for (const [label, value] of result.lines) {
    text(ctx, label, x + 52, yy, 16, DIM, 'left', 500);
    text(ctx, value, x + boxW - 52, yy, 16, INK, 'right', 700);
    yy += 30;
  }
  ctx.strokeStyle = 'rgba(244,236,216,0.3)';
  ctx.beginPath(); ctx.moveTo(x + 44, yy - 8); ctx.lineTo(x + boxW - 44, yy - 8); ctx.stroke();
  text(ctx, 'Total', x + 52, yy + 16, 19, INK, 'left', 700);
  text(ctx, String(result.total), x + boxW - 52, yy + 16, 24, GOLD, 'right', 800);
  text(ctx, 'Enter — fly again      Esc — mission board', cx, y + boxH - 30, 15, DIM, 'center', 600);
}

export function drawPaused(ctx, W, H) {
  ctx.fillStyle = 'rgba(10,18,34,0.45)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 16, 42, INK, 'center', 800);
  text(ctx, 'P to resume · R to restart · Esc for the mission board', W / 2, H / 2 + 30, 16, DIM, 'center', 600);
}
