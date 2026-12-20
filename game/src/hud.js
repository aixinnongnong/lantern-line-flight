// Lantern Line — the cockpit: compass tape, airspeed and altitude tapes,
// attitude ball, heading gyro, fuel and hull gauges, throttle, G meter,
// minimap and the objective card. Instruments are lit glass: dark panels,
// amber and cyan phosphor, readable at a glance in a shrunk screenshot.

import { clamp, lerp, TAU, wrapAngle } from './world.js';

export const INK = '#f4e9d4';
export const AMBER = '#ffc45c';
export const CYAN = '#8fe3ff';
export const PANEL = 'rgba(13,17,30,0.72)';
export const PANEL_LINE = 'rgba(255,196,92,0.35)';

export function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

export function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600, spacing = 0) {
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

const knots = (ms) => Math.round(ms * 1.944);
const feet = (m) => Math.round(m * 3.281);
export const headingDeg = (rad) => ((Math.round(rad * 180 / Math.PI) % 360) + 360) % 360;
export function compassPoint(deg) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
}
export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function fmtDist(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

export function drawHUD(ctx, view) {
  const { w, h, plane: p, objective, mission, elapsed, proj, map, landmarks } = view;
  const u = Math.min(w / 1280, h / 800);
  drawCompassTape(ctx, view, u);
  drawSpeedTape(ctx, view, u);
  drawAltitudeTape(ctx, view, u);
  drawObjectiveCard(ctx, view, u);
  drawMinimap(ctx, view, u);
  drawInstrumentCluster(ctx, view, u);
  drawFlightPathMarker(ctx, view, u);
  if (objective) drawObjectiveArrow(ctx, view, u);
  if (p.warning) {
    const blink = Math.sin(view.time * 9) > -0.25;
    if (blink) {
      const label = p.warning;
      ctx.font = `800 ${30 * u}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      const tw = ctx.measureText(label).width + 56 * u;
      panel(ctx, w / 2 - tw / 2, h * 0.21, tw, 52 * u, 10 * u);
      text(ctx, label, w / 2, h * 0.21 + 27 * u, 30 * u, '#ff7a5c', 'center', 800, 2);
    }
  }
  if (view.banner && view.bannerT > 0) {
    const a = clamp(view.bannerT / 0.6, 0, 1);
    ctx.globalAlpha = a;
    text(ctx, view.banner, w / 2, h * 0.30, 40 * u, AMBER, 'center', 800, 3);
    if (view.bannerSub) text(ctx, view.bannerSub, w / 2, h * 0.30 + 38 * u, 19 * u, INK, 'center', 600);
    ctx.globalAlpha = 1;
  }
  // bottom corners: sortie identity + fading control reminder
  text(ctx, `${p.def.name}  ·  ${mission ? mission.name : 'Free Flight'}`, 22 * u, h - 24 * u, 16 * u, 'rgba(244,233,212,0.85)', 'left', 600);
  text(ctx, fmtClock(elapsed), w - 22 * u, h - 24 * u, 18 * u, 'rgba(244,233,212,0.9)', 'right', 700);
  if (elapsed < 26) {
    ctx.globalAlpha = clamp(1 - elapsed / 26, 0, 0.92);
    text(ctx, 'W/S throttle · ←→ bank · ↑↓ pitch · F drop crate · C camera · P pause',
      w / 2, h - 24 * u, 15.5 * u, 'rgba(244,233,212,0.95)', 'center', 600);
    ctx.globalAlpha = 1;
  }
  void proj; void map; void landmarks;
}

function drawCompassTape(ctx, view, u) {
  const { w, plane: p } = view;
  const tw = 430 * u, th = 46 * u, x = w / 2 - tw / 2, y = 16 * u;
  panel(ctx, x, y, tw, th, 10 * u);
  const deg = headingDeg(p.heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 3, tw - 8, th - 6, 8 * u); ctx.clip();
  const pxPerDeg = tw / 110;
  const startDeg = Math.floor((deg - 70) / 5) * 5;
  for (let abs = startDeg; abs <= deg + 70; abs += 5) {
    const hd = ((abs % 360) + 360) % 360;
    const tx = w / 2 + (abs - deg) * pxPerDeg;
    const major = hd % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(244,233,212,0.55)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, y + th - 8 * u);
    ctx.lineTo(tx, y + th - (major ? 20 : 14) * u);
    ctx.stroke();
    if (major) text(ctx, compassPoint(hd), tx, y + 15 * u, 16 * u, hd === 0 ? AMBER : INK, 'center', 800);
    else if (hd % 30 === 0) text(ctx, String(hd / 10), tx, y + 15 * u, 12.5 * u, 'rgba(244,233,212,0.75)', 'center', 600);
  }
  ctx.restore();
  // lubber line + digital heading
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8 * u, y + th + 2);
  ctx.lineTo(w / 2 + 8 * u, y + th + 2);
  ctx.lineTo(w / 2, y + th - 10 * u);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(deg).padStart(3, '0')}°`, w / 2, y + th + 20 * u, 17 * u, AMBER, 'center', 800);
}

function tape(ctx, x, y, wdt, hgt, value, step, fmt, label, color, u, dangerBelow = null) {
  panel(ctx, x, y, wdt, hgt, 10 * u);
  text(ctx, label, x + wdt / 2, y + 15 * u, 12.5 * u, 'rgba(244,233,212,0.75)', 'center', 700, 1.5);
  const cy = y + hgt / 2 + 8 * u;
  const pxPerUnit = (hgt * 0.72) / (step * 4);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 26 * u, wdt - 6, hgt - 34 * u, 7 * u); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    if (v < 0) continue;
    const ty = cy + (value - v) * pxPerUnit;
    const danger = dangerBelow !== null && v < dangerBelow;
    ctx.strokeStyle = danger ? '#ff7a5c' : 'rgba(244,233,212,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + wdt - 16 * u, ty); ctx.lineTo(x + wdt - 6 * u, ty);
    ctx.stroke();
    if (Math.abs(ty - cy) > 25 * u && ty > y + 36 * u && ty < y + hgt - 12 * u) {
      text(ctx, fmt(v), x + wdt - 20 * u, ty, 14 * u, danger ? '#ff9a7a' : 'rgba(244,233,212,0.85)', 'right', 600);
    }
  }
  ctx.restore();
  // current value box
  ctx.fillStyle = 'rgba(255,196,92,0.16)';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x + 6 * u, cy - 17 * u, wdt - 12 * u, 34 * u, 7 * u);
  ctx.fill(); ctx.stroke();
  text(ctx, fmt(Math.round(value)), x + wdt / 2, cy + 1, 21 * u, color, 'center', 800);
}

function drawSpeedTape(ctx, view, u) {
  const p = view.plane;
  tape(ctx, 18 * u, view.h / 2 - 150 * u, 96 * u, 300 * u,
    knots(p.speed), 20, (v) => String(v), 'KNOTS', p.stalled ? '#ff7a5c' : CYAN, u,
    knots(p.def.stall * 1.15));
}

function drawAltitudeTape(ctx, view, u) {
  const p = view.plane;
  const x = view.w - 114 * u;
  tape(ctx, x, view.h / 2 - 150 * u, 96 * u, 300 * u,
    feet(p.y), 200, (v) => v.toLocaleString('en-US'), 'ALT FT', CYAN, u);
  // vertical speed needle under the tape
  const vyFpm = Math.round(p.vy * 196.85 / 50) * 50;
  text(ctx, `${vyFpm > 0 ? '▲' : vyFpm < 0 ? '▼' : '■'} ${Math.abs(vyFpm).toLocaleString('en-US')} fpm`,
    x + 48 * u, view.h / 2 + 168 * u, 14.5 * u, p.vy < -6 ? '#ff9a7a' : 'rgba(143,227,255,0.9)', 'center', 700);
  const agl = Math.max(0, feet(p.y - view.groundBelow));
  text(ctx, `AGL ${agl.toLocaleString('en-US')} ft`, x + 48 * u, view.h / 2 + 190 * u, 13.5 * u,
    agl < 300 ? AMBER : 'rgba(244,233,212,0.7)', 'center', 600);
}

function drawObjectiveCard(ctx, view, u) {
  const { objective, plane: p, mission, objectiveIndex, objectiveTotal } = view;
  const x = 18 * u, y = 16 * u, wdt = 330 * u, hgt = objective ? 116 * u : 62 * u;
  panel(ctx, x, y, wdt, hgt, 12 * u);
  text(ctx, mission ? `${mission.name.toUpperCase()} · ${objectiveIndex + 1}/${objectiveTotal}` : 'FREE FLIGHT',
    x + 16 * u, y + 20 * u, 13 * u, AMBER, 'left', 800, 1.6);
  if (!objective) {
    text(ctx, 'The sky is yours, keeper.', x + 16 * u, y + 44 * u, 16.5 * u, INK, 'left', 600);
    return;
  }
  ctx.font = `700 ${19.5 * u}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const labelW = ctx.measureText(objective.label).width;
  const labelSize = labelW > wdt - 104 * u ? 19.5 * u * ((wdt - 104 * u) / labelW) : 19.5 * u;
  text(ctx, objective.label, x + 16 * u, y + 46 * u, labelSize, INK, 'left', 700);
  const dist = Math.hypot(p.x - objective.x, p.z - objective.z);
  const bearing = Math.atan2(objective.x - p.x, -(objective.z - p.z));
  const rel = wrapAngle(bearing - p.heading);
  // bearing arrow in a little dial
  const cx = x + wdt - 42 * u, cy = y + 52 * u, r = 27 * u;
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.78); ctx.lineTo(r * 0.34, r * 0.5); ctx.lineTo(0, r * 0.24); ctx.lineTo(-r * 0.34, r * 0.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // verb + distance, shrunk to fit clear of the bearing dial
  const verbLine = `${objective.verb} · ${fmtDist(dist)}`;
  ctx.font = `600 ${14.5 * u}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const verbW = ctx.measureText(verbLine).width;
  const verbSize = verbW > wdt - 104 * u ? 14.5 * u * ((wdt - 104 * u) / verbW) : 14.5 * u;
  text(ctx, verbLine, x + 16 * u, y + 74 * u, verbSize, 'rgba(143,227,255,0.95)', 'left', 600);
  const progress = objective.type === 'photo' ? (view.photoProgress || 0)
    : objective.type === 'escort' ? (view.escortProgress || 0) : 0;
  if (progress > 0) {
    text(ctx, objective.type === 'escort' ? 'SHE TRUSTS THE LIGHT…' : 'HOLD HER STEADY…',
      x + 16 * u, y + 94 * u, 11 * u, 'rgba(255,196,92,0.9)', 'left', 800, 1.2);
    ctx.fillStyle = 'rgba(143,227,255,0.25)';
    ctx.fillRect(x + 16 * u, y + hgt - 11 * u, (wdt - 32 * u) * clamp(progress, 0, 1), 5 * u);
  }
}

function drawMinimap(ctx, view, u) {
  const { w, map, landmarks, plane: p, objective } = view;
  const r = 88 * u;
  const cx = w - r - 20 * u, cy = r + 20 * u;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.fillStyle = map.id === 'saffron' ? '#3d2c22' : '#17344f';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 5200;
  const toMap = (x, z) => [cx + x * scale, cy + z * scale];
  // landmasses
  ctx.fillStyle = map.id === 'saffron' ? '#8a5a3c' : map.id === 'frostmere' ? '#7d8ea3' : '#4d7a52';
  if (map.kind === 'canyon') {
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.strokeStyle = '#4d8a7a';
    ctx.lineWidth = 7 * u;
    ctx.beginPath();
    for (let z = -5200; z <= 5200; z += 260) {
      const riverX = Math.sin(z * 0.00042) * 1500 + Math.sin(z * 0.0011 + 1.7) * 420;
      const [mx, my] = toMap(riverX, z);
      if (z === -5200) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    }
    ctx.stroke();
  } else {
    for (const [ix, iz, ir] of map.islands) {
      const [mx, my] = toMap(ix, iz);
      ctx.beginPath(); ctx.arc(mx, my, ir * scale * 0.66, 0, TAU); ctx.fill();
    }
    if (map.id === 'frostmere') {
      const [lx, ly] = toMap(200, 100);
      ctx.fillStyle = '#b9d4e8';
      ctx.beginPath(); ctx.arc(lx, ly, 900 * scale, 0, TAU); ctx.fill();
    }
  }
  // runways, beacons, objective, plane
  ctx.fillStyle = '#f4e9d4';
  for (const s of landmarks.runways) {
    const [mx, my] = toMap(s.x, s.z);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(s.heading);
    ctx.fillRect(-2 * u, -9 * u, 4 * u, 18 * u);
    ctx.restore();
  }
  for (const b of landmarks.beacons) {
    const [mx, my] = toMap(b.x, b.z);
    ctx.fillStyle = b.lit ? '#ffd97a' : 'rgba(255,150,90,0.55)';
    ctx.beginPath(); ctx.arc(mx, my, (b.lit ? 4.4 : 3.2) * u, 0, TAU); ctx.fill();
    if (b.lit) {
      ctx.strokeStyle = 'rgba(255,217,122,0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(mx, my, 8 * u, 0, TAU); ctx.stroke();
    }
  }
  if (objective) {
    const [mx, my] = toMap(objective.x, objective.z);
    const pulse = 7 + Math.sin(view.time * 4) * 2.4;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(mx, my, pulse * u, 0, TAU); ctx.stroke();
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(mx, my, 3 * u, 0, TAU); ctx.fill();
  }
  const [px, py] = toMap(p.x, p.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(p.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,14,24,0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -10 * u); ctx.lineTo(6.5 * u, 7 * u); ctx.lineTo(0, 3.4 * u); ctx.lineTo(-6.5 * u, 7 * u);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  text(ctx, 'N', cx, cy - r - 12 * u, 14 * u, AMBER, 'center', 800);
}

function gauge(ctx, cx, cy, r, frac, label, value, color, u, dangerFrac = 0.18) {
  ctx.strokeStyle = 'rgba(244,233,212,0.22)';
  ctx.lineWidth = 6.5 * u;
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
  ctx.strokeStyle = frac < dangerFrac ? '#ff7a5c' : color;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5);
  ctx.stroke();
  ctx.lineCap = 'butt';
  text(ctx, value, cx, cy - 2 * u, 17 * u, INK, 'center', 800);
  text(ctx, label, cx, cy + r * 0.62, 11 * u, 'rgba(244,233,212,0.72)', 'center', 700, 1.4);
}

function drawInstrumentCluster(ctx, view, u) {
  const { w, h, plane: p } = view;
  const pw = 560 * u, ph = 138 * u;
  const x = w / 2 - pw / 2, y = h - ph - 14 * u;
  panel(ctx, x, y, pw, ph, 16 * u);

  // attitude ball
  const ax = x + 86 * u, ay = y + ph / 2, ar = 54 * u;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-p.roll);
  const pitchPx = clamp(p.pitch, -0.7, 0.7) * ar * 1.15;
  ctx.fillStyle = '#3d6ea8';
  ctx.fillRect(-ar * 1.6, -ar * 1.6 + pitchPx, ar * 3.2, ar * 1.6);
  ctx.fillStyle = '#7a5a38';
  ctx.fillRect(-ar * 1.6, pitchPx, ar * 3.2, ar * 1.6);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-ar * 1.6, pitchPx); ctx.lineTo(ar * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.2;
  for (const d of [-30, -15, 15, 30]) {
    const ly = pitchPx - d * ar * 0.02;
    ctx.beginPath(); ctx.moveTo(-ar * 0.34, ly); ctx.lineTo(ar * 0.34, ly); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(ax, ay, ar, 0, TAU); ctx.stroke();
  // fixed aircraft symbol
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.2 * u;
  ctx.beginPath();
  ctx.moveTo(ax - ar * 0.62, ay); ctx.lineTo(ax - ar * 0.2, ay); ctx.lineTo(ax - ar * 0.2, ay + ar * 0.14);
  ctx.moveTo(ax + ar * 0.62, ay); ctx.lineTo(ax + ar * 0.2, ay); ctx.lineTo(ax + ar * 0.2, ay + ar * 0.14);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(ax, ay, 3.4 * u, 0, TAU); ctx.fill();
  text(ctx, 'ATTITUDE', ax, y + ph - 13 * u, 10.5 * u, 'rgba(244,233,212,0.65)', 'center', 700, 1.4);

  gauge(ctx, x + 196 * u, ay - 6 * u, 40 * u, p.fuel / p.def.fuel, 'FUEL', String(Math.round(p.fuel)), AMBER, u);
  gauge(ctx, x + 292 * u, ay - 6 * u, 40 * u, p.hull / p.def.hull, 'HULL', `${Math.round(p.hull)}%`, CYAN, u, 0.3);

  // throttle quadrant + G + cargo
  const tx = x + 356 * u;
  text(ctx, 'THROTTLE', tx + 44 * u, y + 24 * u, 11 * u, 'rgba(244,233,212,0.72)', 'center', 700, 1.4);
  ctx.fillStyle = 'rgba(244,233,212,0.14)';
  ctx.beginPath(); ctx.roundRect(tx, y + 36 * u, 88 * u, 15 * u, 7 * u); ctx.fill();
  const thrGrad = ctx.createLinearGradient(tx, 0, tx + 88 * u, 0);
  thrGrad.addColorStop(0, '#7fd08a');
  thrGrad.addColorStop(0.75, AMBER);
  thrGrad.addColorStop(1, '#ff7a5c');
  ctx.fillStyle = thrGrad;
  ctx.beginPath(); ctx.roundRect(tx, y + 36 * u, 88 * u * p.throttle, 15 * u, 7 * u); ctx.fill();
  text(ctx, `${p.gForce.toFixed(1)} G`, tx + 44 * u, y + 72 * u, 18 * u,
    p.gForce > 3.4 ? '#ff9a7a' : INK, 'center', 800);
  text(ctx, p.inThermal ? 'THERMAL LIFT ▲' : p.onGround ? 'ON GROUND' : 'AIRBORNE',
    tx + 44 * u, y + 98 * u, 12.5 * u, p.inThermal ? '#7fd08a' : 'rgba(244,233,212,0.75)', 'center', 700, 1);

  const cx2 = x + 492 * u;
  text(ctx, 'CRATES', cx2, y + 24 * u, 11 * u, 'rgba(244,233,212,0.72)', 'center', 700, 1.4);
  for (let i = 0; i < p.def.cargo; i++) {
    const bx = cx2 - (p.def.cargo - 1) * 15 * u + i * 30 * u;
    ctx.fillStyle = i < p.cargo ? '#c98d4b' : 'rgba(244,233,212,0.14)';
    ctx.beginPath(); ctx.roundRect(bx - 11 * u, y + 38 * u, 22 * u, 22 * u, 4 * u); ctx.fill();
    if (i < p.cargo) {
      ctx.fillStyle = '#f4ead2';
      ctx.fillRect(bx - 2.4 * u, y + 42 * u, 4.8 * u, 14 * u);
      ctx.fillRect(bx - 7 * u, y + 46.6 * u, 14 * u, 4.8 * u);
    }
  }
  const wind = view.weather;
  text(ctx, `WIND ${Math.round(wind.wind * 1.944)} KT`, cx2, y + 82 * u, 13.5 * u, 'rgba(143,227,255,0.9)', 'center', 700);
  text(ctx, view.weather.label.toUpperCase(), cx2, y + 104 * u, 12 * u, 'rgba(244,233,212,0.7)', 'center', 600, 1);
}

function drawFlightPathMarker(ctx, view, u) {
  const { w, h, plane: p } = view;
  if (p.onGround) return;
  const x = w / 2 - Math.sin(p.roll) * 60 * u;
  const y = h / 2 + clamp(-p.pitch, -0.6, 0.6) * 150 * u - clamp(p.vy, -12, 12) * 2.2 * u;
  ctx.strokeStyle = 'rgba(143,227,255,0.9)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(x, y, 11 * u, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 24 * u, y); ctx.lineTo(x - 12 * u, y);
  ctx.moveTo(x + 12 * u, y); ctx.lineTo(x + 24 * u, y);
  ctx.moveTo(x, y - 18 * u); ctx.lineTo(x, y - 12 * u);
  ctx.stroke();
}

function drawObjectiveArrow(ctx, view, u) {
  const { w, h, objective, proj } = view;
  const s = proj.point(objective.x, objective.y, objective.z);
  const onScreen = s && s.x > 70 && s.x < w - 70 && s.y > 80 && s.y < h - 190 * u;
  if (onScreen) return;
  const p = view.plane;
  const bearing = Math.atan2(objective.x - p.x, -(objective.z - p.z));
  const rel = wrapAngle(bearing - p.heading);
  const cx = w / 2, cy = h / 2;
  const rx = w / 2 - 130 * u, ry = h / 2 - 170 * u;
  const ax = cx + Math.sin(rel) * rx;
  const ay = cy - Math.cos(rel) * ry * 0.62;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -20 * u); ctx.lineTo(13 * u, 12 * u); ctx.lineTo(0, 4 * u); ctx.lineTo(-13 * u, 12 * u);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  const dist = Math.hypot(p.x - objective.x, p.z - objective.z);
  text(ctx, fmtDist(dist), ax, ay + 30 * u, 15 * u, AMBER, 'center', 800);
}

export function drawButton(ctx, x, y, wdt, hgt, label, opts = {}) {
  const { hover = false, primary = false, u = 1, sub = null, size = 20 } = opts;
  ctx.beginPath();
  ctx.roundRect(x, y, wdt, hgt, 13 * u);
  if (primary) {
    const g = ctx.createLinearGradient(x, y, x, y + hgt);
    g.addColorStop(0, hover ? '#ffd97a' : '#ffc45c');
    g.addColorStop(1, hover ? '#f0a83e' : '#e08f2e');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = hover ? 'rgba(46,56,86,0.92)' : 'rgba(18,24,42,0.82)';
  }
  ctx.fill();
  ctx.strokeStyle = primary ? 'rgba(255,240,210,0.9)' : hover ? AMBER : PANEL_LINE;
  ctx.lineWidth = hover ? 2 : 1.3;
  ctx.stroke();
  text(ctx, label, x + wdt / 2, y + hgt / 2 - (sub ? 11 * u : 0), size * u,
    primary ? '#3a2410' : INK, 'center', 800, 1.2);
  if (sub) text(ctx, sub, x + wdt / 2, y + hgt / 2 + 17 * u, 13.5 * u,
    primary ? 'rgba(58,36,16,0.8)' : 'rgba(244,233,212,0.72)', 'center', 600);
}

export { lerp };
