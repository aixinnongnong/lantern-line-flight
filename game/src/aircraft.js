// Lantern Line — the fleet: four aircraft with distinct handling, drawn as
// built machines (fuselage, wings, struts, prop blur, nav lights) for the
// chase camera, and in profile for the hangar board.
//
// Stats are real flight-model numbers, not decoration: maxSpeed and stall
// bound the envelope, climb and turn shape how a sortie is flown, fuel and
// cargo decide which missions each airframe can honestly attempt.

export const AIRCRAFT = [
  {
    id: 'moth', name: 'Moth Biplane', role: 'The keeper\'s own. Forgiving, honest, slow.',
    maxSpeed: 62, stall: 17, climb: 9.5, turn: 1.0, accel: 7.5,
    fuel: 100, burn: 0.55, cargo: 2, hull: 100, gear: 'fixed',
    body: '#c94f38', wing: '#e8b34b', trim: '#7a2d20', canopy: '#bfe3ef',
    wings: 'biplane', propR: 1.05, span: 11.5,
  },
  {
    id: 'gull', name: 'Harbour Gull', role: 'Seaplane. Lands on water, carries the medicine.',
    maxSpeed: 56, stall: 15, climb: 8.0, turn: 0.88, accel: 6.4,
    fuel: 130, burn: 0.5, cargo: 4, hull: 115, gear: 'floats',
    body: '#2e7d8c', wing: '#f2ead8', trim: '#1c4e59', canopy: '#cfeef2',
    wings: 'parasol', propR: 1.1, span: 13.5,
  },
  {
    id: 'dart', name: 'Canyon Dart', role: 'Racer. Fast, twitchy, thirsty. Thread the storm.',
    maxSpeed: 96, stall: 26, climb: 15.5, turn: 1.28, accel: 12.5,
    fuel: 80, burn: 0.95, cargo: 1, hull: 80, gear: 'fixed',
    body: '#31456e', wing: '#e4572e', trim: '#f2c14e', canopy: '#a8d8f0',
    wings: 'low', propR: 0.95, span: 9.2,
  },
  {
    id: 'owl', name: 'Night Owl', role: 'Long-wing night flyer. Sips fuel, rides thermals.',
    maxSpeed: 58, stall: 13, climb: 7.2, turn: 0.8, accel: 5.6,
    fuel: 170, burn: 0.34, cargo: 2, hull: 95, gear: 'fixed',
    body: '#4a3f6b', wing: '#8f7fc0', trim: '#ffd97a', canopy: '#d8e6ff',
    wings: 'glider', propR: 0.9, span: 17.5,
  },
];

export function aircraftById(id) {
  return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
}

// Chase view: the aircraft seen from behind-above, banking with roll and
// pitching against the horizon. Drawn around (0,0) at the given pixel span.
export function drawPlaneChase(ctx, def, spanPx, roll, pitch, propPhase, opts = {}) {
  const s = spanPx / def.span;
  ctx.save();
  ctx.rotate(roll * 0.92);
  ctx.translate(0, pitch * spanPx * 0.16);
  const dihedral = def.wings === 'glider' ? 0.16 : def.wings === 'parasol' ? 0.05 : -0.03;
  const wingY = def.wings === 'low' ? 0.55 * s : -0.55 * s;
  const half = spanPx / 2;

  // tailplane + fin (behind, drawn first)
  ctx.fillStyle = def.wing;
  ctx.beginPath();
  ctx.moveTo(-2.1 * s, 1.15 * s); ctx.lineTo(2.1 * s, 1.15 * s);
  ctx.lineTo(1.7 * s, 1.75 * s); ctx.lineTo(-1.7 * s, 1.75 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = def.trim;
  ctx.beginPath();
  ctx.moveTo(-0.16 * s, 1.7 * s); ctx.lineTo(0.16 * s, 1.7 * s);
  ctx.lineTo(0.34 * s, -0.5 * s); ctx.lineTo(-0.34 * s, -0.5 * s);
  ctx.closePath(); ctx.fill();
  // lantern on the fin — the keeper's mark
  const glow = ctx.createRadialGradient(0, -0.75 * s, 0, 0, -0.75 * s, 1.5 * s);
  glow.addColorStop(0, 'rgba(255,196,92,0.95)');
  glow.addColorStop(0.35, 'rgba(255,160,60,0.45)');
  glow.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, -0.75 * s, 1.5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath(); ctx.arc(0, -0.75 * s, 0.2 * s, 0, Math.PI * 2); ctx.fill();

  // main wing(s)
  const drawWing = (y, spanScale, chord) => {
    const h = half * spanScale;
    const tipY = y - Math.abs(h) * dihedral;
    const wingGrad = ctx.createLinearGradient(0, y - chord * 0.5 * s, 0, y + chord * s);
    wingGrad.addColorStop(0, shade(def.wing, 34));
    wingGrad.addColorStop(0.55, def.wing);
    wingGrad.addColorStop(1, shade(def.wing, -38));
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-h + chord * 0.4 * s, tipY);
    ctx.lineTo(-0.8 * s, y - chord * 0.42 * s);
    ctx.lineTo(0.8 * s, y - chord * 0.42 * s);
    ctx.lineTo(h - chord * 0.4 * s, tipY);
    ctx.quadraticCurveTo(h, tipY + chord * 0.18 * s, h - chord * 0.32 * s, tipY + chord * 0.78 * s);
    ctx.lineTo(0.8 * s, y + chord * 0.78 * s);
    ctx.lineTo(-0.8 * s, y + chord * 0.78 * s);
    ctx.lineTo(-h + chord * 0.32 * s, tipY + chord * 0.78 * s);
    ctx.quadraticCurveTo(-h, tipY + chord * 0.18 * s, -h + chord * 0.4 * s, tipY);
    ctx.closePath(); ctx.fill();
    // rib lines across the wing
    ctx.strokeStyle = 'rgba(90,50,20,0.20)';
    ctx.lineWidth = Math.max(1, 0.055 * s);
    for (let i = 1; i < 9; i++) {
      const fx = -h + (i / 9) * spanPx * spanScale;
      if (Math.abs(fx) < 1.1 * s) continue;
      const ry = y - Math.abs(fx) * dihedral;
      ctx.beginPath();
      ctx.moveTo(fx, ry - chord * 0.3 * s);
      ctx.lineTo(fx, ry + chord * 0.72 * s);
      ctx.stroke();
    }
    // aileron shading + tip stripes
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(-h, tipY + chord * s * 0.72, h * 0.52, chord * s * 0.28);
    ctx.fillRect(h * 0.48, tipY + chord * s * 0.72, h * 0.52, chord * s * 0.28);
    ctx.fillStyle = def.trim;
    ctx.fillRect(-h, tipY, h * 0.13, chord * s);
    ctx.fillRect(h * 0.87, tipY, h * 0.13, chord * s);
  };
  if (def.wings === 'biplane') {
    drawWing(wingY + 1.3 * s, 0.94, 1.3);
    // struts
    ctx.strokeStyle = 'rgba(40,26,18,0.85)';
    ctx.lineWidth = Math.max(1, 0.09 * s);
    for (const fx of [-0.62, -0.34, 0.34, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(fx * spanPx, wingY + 0.2 * s);
      ctx.lineTo(fx * spanPx * 0.94, wingY + 1.35 * s);
      ctx.stroke();
    }
    drawWing(wingY, 1.0, 1.38);
  } else {
    drawWing(wingY, 1.0, def.wings === 'glider' ? 0.85 : 1.32);
  }

  // fuselage: tapered body seen from astern, canopy bubble, spine stripe
  const bodyGrad = ctx.createLinearGradient(-0.85 * s, 0, 0.85 * s, 0);
  bodyGrad.addColorStop(0, shade(def.body, -34));
  bodyGrad.addColorStop(0.5, shade(def.body, 26));
  bodyGrad.addColorStop(1, shade(def.body, -30));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -1.7 * s);
  ctx.bezierCurveTo(0.98 * s, -1.3 * s, 1.04 * s, 0.35 * s, 0.6 * s, 1.5 * s);
  ctx.bezierCurveTo(0.4 * s, 2.0 * s, -0.4 * s, 2.0 * s, -0.6 * s, 1.5 * s);
  ctx.bezierCurveTo(-1.04 * s, 0.35 * s, -0.98 * s, -1.3 * s, 0, -1.7 * s);
  ctx.fill();
  ctx.fillStyle = def.trim;
  ctx.fillRect(-0.13 * s, -0.4 * s, 0.26 * s, 2.1 * s);
  // canopy with a pilot's head silhouette
  const canGrad = ctx.createLinearGradient(0, -1.5 * s, 0, -0.1 * s);
  canGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
  canGrad.addColorStop(0.45, def.canopy);
  canGrad.addColorStop(1, shade(def.canopy, -52));
  ctx.fillStyle = canGrad;
  ctx.beginPath();
  ctx.ellipse(0, -0.78 * s, 0.58 * s, 0.86 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(52,36,28,0.85)';
  ctx.beginPath(); ctx.arc(0, -0.55 * s, 0.27 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8b34b';
  ctx.beginPath(); ctx.arc(0, -0.66 * s, 0.29 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();

  // undercarriage: floats for the Gull, spatted wheels for the rest
  if (def.gear === 'floats') {
    ctx.fillStyle = shade(def.body, -18);
    for (const fx of [-1.05, 1.05]) {
      ctx.beginPath();
      ctx.ellipse(fx * s, 1.72 * s, 0.34 * s, 0.95 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,30,34,0.8)';
      ctx.lineWidth = Math.max(1, 0.1 * s);
      ctx.beginPath();
      ctx.moveTo(fx * s, 1.0 * s); ctx.lineTo(fx * 0.5 * s, 0.55 * s);
      ctx.stroke();
    }
  } else if (opts.gearDown !== false) {
    ctx.strokeStyle = 'rgba(30,30,34,0.9)';
    ctx.lineWidth = Math.max(1, 0.12 * s);
    for (const fx of [-0.95, 0.95]) {
      ctx.beginPath();
      ctx.moveTo(fx * 0.45 * s, 0.75 * s); ctx.lineTo(fx * s, 1.62 * s);
      ctx.stroke();
      ctx.fillStyle = '#23242a';
      ctx.beginPath(); ctx.ellipse(fx * s, 1.82 * s, 0.3 * s, 0.42 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = def.trim;
      ctx.beginPath(); ctx.arc(fx * s, 1.82 * s, 0.13 * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // propeller blur disc at the nose (seen edge-on from astern, a bright arc)
  if (opts.engineOn !== false) {
    ctx.save();
    ctx.translate(0, -1.62 * s);
    ctx.scale(1, 0.16);
    const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, def.propR * s * 1.9);
    disc.addColorStop(0, 'rgba(240,230,210,0.05)');
    disc.addColorStop(0.8, 'rgba(240,230,210,0.20)');
    disc.addColorStop(1, 'rgba(240,230,210,0)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(0, 0, def.propR * s * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(propPhase);
    ctx.fillStyle = 'rgba(46,32,22,0.75)';
    ctx.fillRect(-0.09 * s, -def.propR * s * 1.9, 0.18 * s, def.propR * s * 3.8);
    ctx.restore();
  }

  // navigation lights: red port, green starboard, white tail strobe
  const blink = (opts.time || 0) % 1.4 < 0.12;
  lightDot(ctx, -half + 2, wingY - half * dihedral + 0.4 * s, '#ff4b3e', 0.16 * s);
  lightDot(ctx, half - 2, wingY - half * dihedral + 0.4 * s, '#3eff7a', 0.16 * s);
  if (blink) lightDot(ctx, 0, 1.8 * s, '#ffffff', 0.3 * s);
  if (opts.landingLight) {
    const beam = ctx.createRadialGradient(0, 0.6 * s, 0, 0, 0.6 * s, 3.4 * s);
    beam.addColorStop(0, 'rgba(255,240,200,0.5)');
    beam.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.arc(0, 0.6 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function lightDot(ctx, x, y, color, r) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, Math.max(1, r * 0.55), 0, Math.PI * 2); ctx.fill();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

// Profile view for the hangar board: nose right, sun-side shading.
export function drawPlaneSide(ctx, def, w, propPhase = 0.6) {
  const s = w / 13;
  ctx.save();
  ctx.translate(0, 0);
  // tail
  ctx.fillStyle = def.wing;
  ctx.beginPath();
  ctx.moveTo(-5.4 * s, 0.2 * s); ctx.lineTo(-6.3 * s, -1.9 * s);
  ctx.lineTo(-5.2 * s, -2.0 * s); ctx.lineTo(-4.4 * s, -0.2 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = def.trim;
  ctx.fillRect(-6.35 * s, -2.05 * s, 1.2 * s, 0.34 * s);
  // fuselage
  const grad = ctx.createLinearGradient(0, -1.1 * s, 0, 1.1 * s);
  grad.addColorStop(0, shade(def.body, 30));
  grad.addColorStop(0.55, def.body);
  grad.addColorStop(1, shade(def.body, -36));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-6.1 * s, -0.15 * s);
  ctx.bezierCurveTo(-3.4 * s, -0.95 * s, 1.6 * s, -1.05 * s, 4.6 * s, -0.72 * s);
  ctx.bezierCurveTo(6.0 * s, -0.5 * s, 6.15 * s, 0.35 * s, 5.2 * s, 0.72 * s);
  ctx.bezierCurveTo(2.2 * s, 1.12 * s, -3.6 * s, 0.95 * s, -6.1 * s, 0.32 * s);
  ctx.closePath(); ctx.fill();
  // cheatline + roundel
  ctx.fillStyle = def.trim;
  ctx.fillRect(-5.6 * s, 0.28 * s, 10.6 * s, 0.3 * s);
  ctx.beginPath(); ctx.arc(-3.4 * s, -0.18 * s, 0.52 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath(); ctx.arc(-3.4 * s, -0.18 * s, 0.3 * s, 0, Math.PI * 2); ctx.fill();
  // canopy
  ctx.fillStyle = def.canopy;
  ctx.beginPath();
  ctx.moveTo(0.4 * s, -0.92 * s);
  ctx.bezierCurveTo(1.1 * s, -1.85 * s, 2.5 * s, -1.8 * s, 3.1 * s, -0.86 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(52,36,28,0.85)';
  ctx.beginPath(); ctx.arc(1.85 * s, -1.28 * s, 0.34 * s, 0, Math.PI * 2); ctx.fill();
  // wings in profile
  ctx.fillStyle = def.wing;
  if (def.wings === 'biplane') {
    ctx.beginPath();
    ctx.moveTo(0.2 * s, -1.95 * s); ctx.lineTo(3.3 * s, -1.95 * s);
    ctx.lineTo(3.6 * s, -1.55 * s); ctx.lineTo(0.5 * s, -1.55 * s);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,18,0.8)';
    ctx.lineWidth = Math.max(1, 0.09 * s);
    for (const fx of [0.8, 2.9]) {
      ctx.beginPath(); ctx.moveTo(fx * s, -1.6 * s); ctx.lineTo((fx + 0.25) * s, 0.75 * s); ctx.stroke();
    }
  }
  const wingY = def.wings === 'low' ? 0.62 : def.wings === 'parasol' ? -1.7 : 0.55;
  ctx.beginPath();
  ctx.moveTo(0.1 * s, wingY * s); ctx.lineTo(3.5 * s, wingY * s);
  ctx.lineTo(3.85 * s, (wingY + 0.42) * s); ctx.lineTo(0.45 * s, (wingY + 0.42) * s);
  ctx.closePath(); ctx.fill();
  // gear / floats
  ctx.strokeStyle = 'rgba(30,30,34,0.9)';
  ctx.lineWidth = Math.max(1, 0.13 * s);
  if (def.gear === 'floats') {
    ctx.beginPath(); ctx.moveTo(1.4 * s, 0.9 * s); ctx.lineTo(1.7 * s, 2.0 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3.6 * s, 0.8 * s); ctx.lineTo(3.4 * s, 2.0 * s); ctx.stroke();
    ctx.fillStyle = shade(def.body, -16);
    ctx.beginPath();
    ctx.moveTo(-0.6 * s, 2.0 * s); ctx.lineTo(4.9 * s, 2.0 * s);
    ctx.lineTo(5.6 * s, 2.45 * s); ctx.lineTo(4.6 * s, 2.7 * s);
    ctx.lineTo(-0.4 * s, 2.7 * s); ctx.closePath(); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(2.2 * s, 0.95 * s); ctx.lineTo(2.7 * s, 2.15 * s); ctx.stroke();
    ctx.fillStyle = '#23242a';
    ctx.beginPath(); ctx.arc(2.85 * s, 2.5 * s, 0.52 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = def.trim;
    ctx.beginPath(); ctx.arc(2.85 * s, 2.5 * s, 0.22 * s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-5.5 * s, 0.85 * s, 0.3 * s, 0, Math.PI * 2); ctx.fill();
  }
  // propeller
  ctx.save();
  ctx.translate(6.25 * s, -0.05 * s);
  ctx.rotate(propPhase);
  ctx.fillStyle = 'rgba(46,32,22,0.9)';
  ctx.beginPath();
  ctx.ellipse(0, -def.propR * s * 0.95, 0.17 * s, def.propR * s * 0.95, 0, 0, Math.PI * 2);
  ctx.ellipse(0, def.propR * s * 0.95, 0.17 * s, def.propR * s * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = def.trim;
  ctx.beginPath(); ctx.arc(6.25 * s, -0.05 * s, 0.3 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
