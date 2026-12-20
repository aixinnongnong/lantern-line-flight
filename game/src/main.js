// Lantern Line — The Last Lighthouse Keeper of the Sky.
//
// You are the keeper of the sky-lighthouses: at dusk you take off in a
// little lantern-lit aeroplane and relight the beacons over three
// archipelagos, drop medicine to island villages, thread storm rings,
// photograph summits and land on cliff strips before dark.
//
// Four aircraft, three archipelagos, twelve sorties, forty-seven
// objectives, six objective kinds, twenty-four sky-lighthouses in the
// keeper's log, dawn/noon/dusk/night, clear skies to full storm.
// Keyboard and mouse, offline, no assets but code.
//
// This file is the conductor: screens (title, hangar, sortie board,
// briefing, free flight, help, settings), input, cameras, objective
// judging, traffic, particles and the save file. The world, flight model,
// renderer, HUD and audio live in their own modules beside it.

import { MAPS, TIMES, WEATHERS, buildLandmarks, groundHeight, clamp, lerp, wrapAngle, TAU } from './world.js';
import { AIRCRAFT, aircraftById, drawPlaneChase, drawPlaneSide } from './aircraft.js';
import { MISSIONS, missionsForMap, buildObjectives, scoreSortie, totalObjectives } from './missions.js';
import { createPlane, stepFlight, dropCrate, objectiveReached } from './flight.js';
import { Camera, Particles, drawScene } from './render.js';
import { drawHUD, drawButton, panel, text, INK, AMBER, CYAN, fmtClock, fmtDist } from './hud.js';
import { LanternAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new LanternAudio();

const SAVE_KEY = 'lantern-line-save-v1';
const save = loadSave();

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { stars: {}, lit: {}, log: { sorties: 0, seconds: 0 }, plane: 'moth', settings: {}, ...JSON.parse(raw) };
  } catch { /* fresh keeper */ }
  return { stars: {}, lit: {}, log: { sorties: 0, seconds: 0 }, plane: 'moth', settings: {} };
}
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

const settings = {
  invertY: false, mouseSteer: true, sound: true, quality: 'high', shake: true,
  ...save.settings,
};
audio.setEnabled(settings.sound);

const game = {
  screen: 'title',
  time: 0,
  buttons: [],
  mouse: { x: -99, y: -99, down: false, movedAt: -9 },
  keys: new Set(),
  map: MAPS[0],
  landmarks: buildLandmarks(MAPS[0]),
  palette: TIMES.dusk,
  weather: WEATHERS.clear,
  plane: null,
  cam: new Camera(),
  particles: new Particles(),
  traffic: [],
  mission: null,
  objectives: [],
  objectiveIndex: 0,
  elapsed: 0,
  drops: 0, dropHits: 0,
  photoHold: 0,
  escortHold: 0,
  banner: '', bannerSub: '', bannerT: 0,
  flash: 0, damageFlash: 0,
  cameraMode: 'chase',
  result: null,
  freeConfig: { map: 'ember', time: 'dusk', weather: 'clear', plane: save.plane || 'moth' },
  briefingMission: null,
  briefingPlane: 'moth',
  autopilot: true,
  shotMode: null,
  warnBeepAt: 0,
};

function setWorld(mapId, timeId, weatherId) {
  game.map = MAPS.find((m) => m.id === mapId) || MAPS[0];
  game.landmarks = buildLandmarks(game.map);
  game.palette = TIMES[timeId] || TIMES.dusk;
  game.weather = WEATHERS[weatherId] || WEATHERS.clear;
  spawnTraffic();
}

function spawnTraffic() {
  const defs = [AIRCRAFT[0], AIRCRAFT[1], AIRCRAFT[3]];
  game.traffic = game.landmarks.beacons.slice(0, 3).map((b, i) => ({
    def: defs[i], cx: b.x, cz: b.z, r: 620 + i * 240,
    y: b.y + 330 + i * 90, angle: i * 2.1, speed: 34 + i * 5,
    x: b.x, z: b.z, roll: 0.42,
  }));
}

function updateTraffic(dt) {
  for (const ai of game.traffic) {
    ai.angle += (ai.speed / ai.r) * dt;
    ai.x = ai.cx + Math.cos(ai.angle) * ai.r;
    ai.z = ai.cz + Math.sin(ai.angle) * ai.r;
    ai.y += Math.sin(game.time * 0.4 + ai.r) * dt * 2.2;
  }
}

// ------------------------------------------------------------ sortie setup
function startSortie(mission, planeId) {
  setWorld(mission.map, mission.time, mission.weather);
  const def = aircraftById(planeId);
  game.mission = mission;
  game.objectives = buildObjectives(mission, game.landmarks);
  game.objectiveIndex = 0;
  game.elapsed = 0;
  game.drops = 0; game.dropHits = 0;
  game.photoHold = 0;
  game.escortHold = 0;
  game.result = null;
  game.particles = new Particles();

  let spawn;
  if (mission.start === 'runway') {
    const strip = game.landmarks.runways[0];
    const fx = Math.sin(strip.heading), fz = -Math.cos(strip.heading);
    spawn = {
      x: strip.x - fx * (strip.len / 2 - 60), z: strip.z - fz * (strip.len / 2 - 60),
      y: strip.y + 1.25, heading: strip.heading, speed: 0, throttle: 0, onGround: true,
    };
    banner('CLEARED FOR TAKEOFF', 'W for full throttle, ↑ to lift her off');
  } else {
    const home = game.map.home;
    const first = game.objectives[0];
    const heading = Math.atan2(first.x - home.x, -(first.z - home.z));
    spawn = {
      x: home.x, z: home.z, y: Math.max(430, first.y + 60),
      heading, speed: def.maxSpeed * 0.62, throttle: 0.72, onGround: false,
    };
    banner(mission.name.toUpperCase(), game.objectives[0].label);
  }
  game.plane = createPlane(def, spawn);
  game.cameraMode = 'chase';
  game.screen = 'flying';
  snapCamera();
}

function startFreeFlight() {
  const cfg = game.freeConfig;
  setWorld(cfg.map, cfg.time, cfg.weather);
  const def = aircraftById(cfg.plane);
  game.mission = null;
  game.objectives = [];
  game.objectiveIndex = 0;
  game.elapsed = 0;
  game.drops = 0; game.dropHits = 0;
  game.result = null;
  game.particles = new Particles();
  const home = game.map.home;
  game.plane = createPlane(def, {
    x: home.x, z: home.z, y: 460, heading: home.heading,
    speed: def.maxSpeed * 0.65, throttle: 0.75, onGround: false,
  });
  game.cameraMode = 'chase';
  game.screen = 'flying';
  banner('FREE FLIGHT', `${game.map.name} · ${game.palette.label} · ${game.weather.label}`);
  snapCamera();
}

// Menu backdrop: the keeper's Moth flying her evening circuit on autopilot.
function menuScene() {
  if (!game.plane || game.screen === 'title') {
    if (!game.menuPlane) {
      setWorld('ember', 'dusk', 'clear');
      // evening circuit over open water, flying into the sunset with the
      // lit islands off the starboard wing
      game.menuPlane = createPlane(AIRCRAFT[0], {
        x: -350, z: 3750, y: 560, heading: -1.02, speed: 45, throttle: 0.72,
      });
      game.plane = game.menuPlane;
      // two beacons already lit for the backdrop
      game.landmarks.beacons[0].lit = true;
      game.landmarks.beacons[3].lit = true;
    }
    game.plane = game.menuPlane;
  }
}

function banner(main, sub = '') {
  game.banner = main;
  game.bannerSub = sub;
  game.bannerT = 3.4;
}

function currentObjective() {
  return game.objectives[game.objectiveIndex] || null;
}

function completeObjective(note) {
  const obj = currentObjective();
  if (!obj) return;
  if (obj.type === 'beacon' && obj.ref) {
    obj.ref.lit = true;
    // the keeper's log remembers every lantern ever relit, even though
    // each night they all go dark again and want relighting
    save.lit[`${game.map.id}:${obj.ref.name}`] = true;
    persist();
    audio.beaconLit();
    game.particles.burst(obj.x, obj.y, obj.z, 64, 30, 1.7, 5.5, 'rgba(255,205,120,A)');
    game.particles.ring(obj.x, obj.y, obj.z, 'rgba(255,205,120,A)');
    banner(`${obj.ref.name.toUpperCase()} LIT`, note || 'The light walks the water again');
  } else if (obj.type === 'escort') {
    audio.chime();
    game.particles.burst(obj.x, obj.y, obj.z, 40, 20, 1.3, 5, 'rgba(160,235,255,A)');
    banner('SHE HAS THE ROUTE', note || 'The post plane waggles her wings and turns for home');
  } else {
    audio.chime();
    game.particles.burst(game.plane.x, game.plane.y, game.plane.z, 30, 18, 1.1, 4.5, 'rgba(160,235,255,A)');
    banner('OBJECTIVE COMPLETE', note || obj.label);
  }
  game.objectiveIndex += 1;
  game.photoHold = 0;
  game.escortHold = 0;
  if (game.objectiveIndex >= game.objectives.length) {
    finishSortie(true);
  } else {
    const next = currentObjective();
    setTimeout(() => { if (game.screen === 'flying') banner(next.label.toUpperCase(), next.verb); }, 2600);
  }
}

function finishSortie(success, reason = '') {
  const p = game.plane;
  if (game.mission && success) {
    const score = scoreSortie(game.mission, {
      seconds: game.elapsed, hull: p.hull,
      fuelLeft: (p.fuel / p.def.fuel) * 100,
      drops: game.drops, dropHits: game.dropHits,
    });
    const prev = save.stars[game.mission.id] || 0;
    save.stars[game.mission.id] = Math.max(prev, score.stars);
    save.log.sorties += 1;
    save.log.seconds += Math.round(game.elapsed);
    persist();
    game.result = { success, score, reason };
    audio.fanfare();
  } else {
    game.result = { success, score: null, reason };
    if (!success) audio.thud(true);
  }
  game.screen = 'debrief';
}

// ------------------------------------------------------------------- input
const KEYMAP = {
  KeyW: 'throttleUp', ShiftLeft: 'throttleUp', ShiftRight: 'throttleUp',
  KeyS: 'throttleDown', ControlLeft: 'throttleDown',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', ArrowDown: 'down',
  Space: 'brake', KeyB: 'brake',
};

window.addEventListener('keydown', (e) => {
  audio.ensure();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  game.keys.add(e.code);
  if (game.screen === 'flying') {
    if (e.code === 'KeyF') tryDrop();
    if (e.code === 'KeyC') cycleCamera();
    if (e.code === 'KeyP' || e.code === 'Escape') game.screen = 'paused';
    if (e.code === 'KeyR') recoverPlane();
    if (e.code === 'KeyL') game.landingLight = !game.landingLight;
    if (e.code === 'KeyM') audio.setEnabled(!audio.enabled);
  } else if (game.screen === 'paused') {
    if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Enter') game.screen = 'flying';
  } else if (e.code === 'Escape') {
    goBack();
  } else if (e.code === 'Enter' && game.screen === 'title') {
    game.screen = 'missions';
  }
});
window.addEventListener('keyup', (e) => game.keys.delete(e.code));

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  game.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
  game.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  game.mouse.movedAt = game.time;
});
canvas.addEventListener('mousedown', () => {
  audio.ensure();
  game.mouse.down = true;
  const b = game.buttons.find((btn) =>
    game.mouse.x >= btn.x && game.mouse.x <= btn.x + btn.w &&
    game.mouse.y >= btn.y && game.mouse.y <= btn.y + btn.h);
  if (b) { audio.click(); b.action(); }
});
window.addEventListener('mouseup', () => { game.mouse.down = false; });

function goBack() {
  if (['hangar', 'missions', 'freeflight', 'help', 'settings', 'log'].includes(game.screen)) game.screen = 'title';
  else if (game.screen === 'briefing') game.screen = 'missions';
  else if (game.screen === 'debrief') game.screen = game.mission ? 'missions' : 'title';
}

function cycleCamera() {
  const modes = ['chase', 'cockpit', 'wing'];
  game.cameraMode = modes[(modes.indexOf(game.cameraMode) + 1) % modes.length];
  banner(`${game.cameraMode.toUpperCase()} VIEW`, '');
  game.bannerT = 1.4;
}

function tryDrop() {
  const p = game.plane;
  const crate = dropCrate(p);
  if (crate) {
    game.drops += 1;
    banner('CRATE AWAY', `${p.cargo} left aboard`);
    game.bannerT = 1.6;
    audio.tone(520, 0.25, 0.05, 'triangle');
  } else if (p.cargo <= 0) {
    banner('NO CRATES LEFT', 'The hold is empty');
    game.bannerT = 1.6;
  }
}

function recoverPlane() {
  const p = game.plane;
  if (!p || p.crashed) return;
  const obj = currentObjective();
  const tx = obj ? obj.x : game.map.home.x;
  const tz = obj ? obj.z : game.map.home.z;
  const heading = Math.atan2(tx - p.x, -(tz - p.z));
  p.x -= Math.sin(heading) * 900;
  p.z += Math.cos(heading) * 900;
  p.y = Math.max(p.y, (obj ? obj.y : 420) + 160);
  p.heading = heading;
  p.pitch = 0; p.roll = 0;
  p.speed = Math.max(p.speed, p.def.stall * 1.7);
  p.onGround = false;
  p.hull = Math.max(5, p.hull - 6);
  banner('RECOVERED', 'Back on the route, hull −6');
}

function readInput() {
  const k = game.keys;
  const has = (name) => [...k].some((code) => KEYMAP[code] === name);
  let pitch = (has('up') ? 1 : 0) - (has('down') ? 1 : 0);
  let roll = (has('right') ? 1 : 0) - (has('left') ? 1 : 0);
  if (settings.invertY) pitch = -pitch;
  // mouse steering: offset from centre banks and pitches her
  if (settings.mouseSteer && game.time - game.mouse.movedAt < 4 && game.screen === 'flying') {
    const mx = (game.mouse.x / canvas.width - 0.5) * 2;
    const my = (game.mouse.y / canvas.height - 0.5) * 2;
    if (Math.abs(mx) > 0.14) roll += clamp(mx * 1.5, -1, 1);
    if (Math.abs(my) > 0.16) pitch += clamp(-my * 1.3, -1, 1) * (settings.invertY ? -1 : 1);
  }
  return {
    pitch: clamp(pitch, -1, 1),
    roll: clamp(roll, -1, 1),
    throttle: (has('throttleUp') ? 1 : 0) - (has('throttleDown') ? 1 : 0),
    brake: has('brake'),
  };
}

// ------------------------------------------------------------------ update
function windVector() {
  const dir = 2.35 + Math.sin(game.time * 0.013) * 0.5; // prevailing westerly, veering
  return {
    x: Math.sin(dir) * game.weather.wind,
    z: -Math.cos(dir) * game.weather.wind,
  };
}

function updateFlying(dt) {
  const p = game.plane;
  game.elapsed += dt;
  const env = {
    map: game.map, landmarks: game.landmarks,
    wind: windVector(), gust: game.weather.gust, time: game.time,
  };
  const input = game.shotMode ? autopilotInput(p) : readInput();
  const steps = 2;
  for (let i = 0; i < steps; i++) {
    const events = stepFlight(p, input, env, dt / steps);
    for (const ev of events) handleFlightEvent(ev);
  }
  updateTraffic(dt);
  game.particles.step(dt);
  emitPlaneParticles(dt);
  audio.flight(p, game.weather, dt);

  if (p.warning && game.time - game.warnBeepAt > 1.15 && !p.onGround) {
    game.warnBeepAt = game.time;
    audio.warningBeep();
  }
  // storm lightning
  if (game.weather === WEATHERS.storm && Math.random() < dt * 0.16) {
    game.flash = 0.7 + Math.random() * 0.5;
    setTimeout(() => audio.tone(52, 1.6, 0.14, 'sine'), 350 + Math.random() * 700);
  }
  game.flash = Math.max(0, game.flash - dt * 3.2);
  game.damageFlash = Math.max(0, game.damageFlash - dt * 1.8);
  game.bannerT = Math.max(0, game.bannerT - dt);

  updateEscort(dt);
  judgeObjective(dt);
  updateCamera(dt);

  if (p.crashed && game.screen === 'flying') {
    finishSortie(false, p.splashdown
      ? 'She went into the sea. The lanterns will wait for a calmer keeper.'
      : 'The airframe gave out. The route will still be there tomorrow.');
  } else if (p.onGround && p.speed < 1.5 && p.fuel <= 0 && game.mission) {
    const obj = currentObjective();
    if (!obj || obj.type !== 'land') {
      finishSortie(false, 'Out of fuel on the ground, short of the last lantern.');
    }
  }
}

function handleFlightEvent(ev) {
  const p = game.plane;
  if (ev.type === 'takeoff') { banner('AIRBORNE', 'Climb away, keeper'); game.bannerT = 1.8; }
  else if (ev.type === 'touchdown') {
    audio.thud(false);
    banner(`${ev.quality.toUpperCase()} TOUCHDOWN`, ev.strip);
    game.particles.burst(p.x, p.y - 1, p.z, 16, 7, 0.8, 4, 'rgba(220,200,170,A)');
  } else if (ev.type === 'touchdown-hard') {
    audio.thud(true);
    game.damageFlash = 0.8;
    banner('HARD ARRIVAL', `Hull −${ev.damage} · ${ev.strip || 'rough ground'}`);
    game.particles.burst(p.x, p.y - 1, p.z, 30, 11, 1, 5, 'rgba(200,170,140,A)');
  } else if (ev.type === 'crash') {
    audio.thud(true);
    game.damageFlash = 1;
    game.particles.burst(p.x, p.y, p.z, 60, 16, 1.6, 6, 'rgba(255,150,90,A)');
  } else if (ev.type === 'splash') {
    audio.splash();
    game.particles.burst(p.x, p.y, p.z, 70, 13, 1.4, 5, 'rgba(190,225,245,A)');
  } else if (ev.type === 'stall') {
    banner('STALL', 'Nose down, throttle up');
    game.bannerT = 1.5;
  } else if (ev.type === 'fuel-empty') {
    banner('TANKS DRY', 'Glide her home, keeper');
  } else if (ev.type === 'crate-landed') {
    judgeCrate(ev.crate);
  }
}

function judgeCrate(crate) {
  const obj = currentObjective();
  if (!obj || obj.type !== 'drop') {
    banner('CRATE DOWN', 'Not where it was needed, but down safe');
    return;
  }
  const dist = Math.hypot(crate.x - obj.x, crate.z - obj.z);
  if (dist <= obj.r) {
    game.dropHits += 1;
    completeObjective(dist < 45 ? 'Dead centre on the green' : `${Math.round(dist)} m from the lantern pole`);
  } else {
    banner('CRATE MISSED', `${Math.round(dist)} m off — ${game.plane.cargo} left aboard`);
    if (game.plane.cargo <= 0) {
      setTimeout(() => {
        if (game.screen === 'flying' && currentObjective()?.type === 'drop') {
          finishSortie(false, 'The last crate fell wide of the village. The fever waits another night.');
        }
      }, 1800);
    }
  }
}

// The lost post plane: she circles her dark lantern at a frightened
// 34 m/s, porpoising a little, until the keeper has flown close beside
// her long enough that she trusts the route again.
function updateEscort(dt) {
  const obj = currentObjective();
  if (!obj || obj.type !== 'escort') return;
  obj.angle += (34 / obj.orbitR) * dt;
  obj.x = obj.cx + Math.cos(obj.angle) * obj.orbitR;
  obj.z = obj.cz + Math.sin(obj.angle) * obj.orbitR;
  obj.y = obj.cy + Math.sin(game.time * 0.7) * 14;
  obj.heading = Math.atan2(-Math.sin(obj.angle), -Math.cos(obj.angle));
}

function judgeObjective(dt) {
  const obj = currentObjective();
  const p = game.plane;
  if (!obj || game.screen !== 'flying') return;
  if (obj.type === 'escort') {
    const d = Math.hypot(p.x - obj.x, p.y - obj.y, p.z - obj.z);
    const close = d < obj.r && !p.onGround;
    game.escortHold = close
      ? game.escortHold + dt
      : Math.max(0, game.escortHold - dt * 0.45);
    if (game.escortHold >= 8) completeObjective();
    return;
  }
  if (obj.type === 'ring' || obj.type === 'beacon') {
    if (!p.onGround && objectiveReached(p, obj)) completeObjective();
  } else if (obj.type === 'photo') {
    const d = Math.hypot(p.x - obj.x, p.z - obj.z);
    const inFrame = d < obj.r && Math.abs(p.y - obj.y) < 190 && !p.onGround;
    game.photoHold = inFrame ? game.photoHold + dt : Math.max(0, game.photoHold - dt * 1.6);
    if (game.photoHold >= 1.6) {
      audio.shutter();
      completeObjective('One for the almanac');
    }
  } else if (obj.type === 'land') {
    if (p.onGround && p.speed < 6 && p.touchdown && p.touchdown.strip === obj.ref.name) {
      completeObjective(`Down safe at ${obj.ref.name}`);
    }
  }
}

function emitPlaneParticles(dt) {
  const p = game.plane;
  if (!p) return;
  const back = {
    x: p.x - Math.sin(p.heading) * 6,
    y: p.y - 0.5,
    z: p.z + Math.cos(p.heading) * 6,
  };
  if (p.throttle > 0.15 && p.fuel > 0 && Math.random() < dt * 26) {
    game.particles.spawn(back.x, back.y, back.z,
      -Math.sin(p.heading) * 9, -1.2, Math.cos(p.heading) * 9,
      0.5, 1.55, 'rgba(235,230,220,A)', 1.4, 0.8);
  }
  if (p.gForce > 2.15 && !p.onGround && Math.random() < dt * 40) {
    const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
    for (const side of [-1, 1]) {
      game.particles.spawn(
        p.x + rx * side * p.def.span * 0.48, p.y, p.z + rz * side * p.def.span * 0.48,
        0, -0.6, 0, 0.7, 2.6, 'rgba(255,255,255,A)', 0, 0.4);
    }
  }
  // lantern ribbons off both wingtips whenever the light is low: the
  // keeper's signature written across the dusk
  if (!p.onGround && game.palette.ambient < 0.85 && p.speed > 18) {
    const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
    for (const side of [-1, 1]) {
      if (Math.random() < dt * 34) {
        game.particles.spawn(
          p.x + rx * side * p.def.span * 0.5, p.y - 0.4, p.z + rz * side * p.def.span * 0.5,
          -Math.sin(p.heading) * 3, -0.9, Math.cos(p.heading) * 3,
          0.85, 1.15, side < 0 ? 'rgba(255,190,100,A)' : 'rgba(150,225,255,A)', -0.7, 0.5);
      }
    }
  }
  if (p.onGround && p.speed > 14 && Math.random() < dt * 30) {
    game.particles.spawn(p.x, p.y - 1, p.z,
      (Math.random() - 0.5) * 6, 2.4, (Math.random() - 0.5) * 6,
      0.9, 4.5, 'rgba(216,196,164,A)', -1, 0.7);
  }
}

// Gentle autopilot for menu backdrop and screenshot staging: holds a
// circuit, or steers at the current objective when one is set.
function autopilotInput(p) {
  const obj = currentObjective();
  let targetHeading, targetAlt;
  if (obj && game.shotMode) {
    targetHeading = Math.atan2(obj.x - p.x, -(obj.z - p.z));
    targetAlt = obj.y;
  } else {
    // menu backdrop: a long lazy S-turn into the sunset, wrapping home
    if (p.x < -4300 || p.z < -2600) { p.x = -350; p.z = 3750; }
    targetHeading = -1.02 + Math.sin(game.time * 0.07) * 0.38;
    targetAlt = 560 + Math.sin(game.time * 0.13) * 55;
  }
  const rel = wrapAngle(targetHeading - p.heading);
  const roll = clamp(rel * 1.5, -0.75, 0.75) - p.roll * 0.55;
  const pitch = clamp((targetAlt - p.y) * 0.004 - p.pitch * 0.8, -0.7, 0.7);
  const throttle = p.speed < p.def.maxSpeed * 0.68 ? 0.5 : -0.4;
  return { pitch, roll: clamp(roll, -1, 1), throttle, brake: false };
}

function updateMenuScene(dt) {
  menuScene();
  const p = game.plane;
  const env = {
    map: game.map, landmarks: game.landmarks,
    wind: windVector(), gust: game.weather.gust, time: game.time,
  };
  stepFlight(p, autopilotInput(p), env, dt);
  updateTraffic(dt);
  game.particles.step(dt);
  emitPlaneParticles(dt);
  audio.menu(dt);
  // slow orbiting chase camera for the backdrop
  const orbit = game.time * 0.055;
  const dist = 33;
  const cx = p.x - Math.sin(p.heading + Math.sin(orbit) * 0.85) * dist;
  const cz = p.z + Math.cos(p.heading + Math.sin(orbit) * 0.85) * dist;
  game.cam.x = lerp(game.cam.x, cx, dt * 1.6);
  game.cam.y = lerp(game.cam.y, p.y + 11 + Math.sin(game.time * 0.21) * 4, dt * 1.6);
  game.cam.z = lerp(game.cam.z, cz, dt * 1.6);
  // aim a little right of her so she sits left of the menu column
  game.cam.heading = Math.atan2(p.x - game.cam.x, -(p.z - game.cam.z)) + 0.44;
  game.cam.pitch = Math.atan2(p.y - game.cam.y, Math.hypot(p.x - game.cam.x, p.z - game.cam.z)) + 0.03;
  game.cam.roll = lerp(game.cam.roll, p.roll * 0.35, dt * 2);
}

function snapCamera() {
  const p = game.plane;
  game.cam.x = p.x - Math.sin(p.heading) * 42;
  game.cam.y = p.y + 12;
  game.cam.z = p.z + Math.cos(p.heading) * 42;
  game.cam.heading = p.heading;
  game.cam.pitch = 0;
  game.cam.roll = 0;
}

function updateCamera(dt) {
  const p = game.plane;
  const shakeAmp = settings.shake ? p.shake * 0.55 : 0;
  const shX = (Math.random() - 0.5) * shakeAmp;
  const shY = (Math.random() - 0.5) * shakeAmp;
  if (game.cameraMode === 'cockpit') {
    game.cam.x = p.x + Math.sin(p.heading) * 2.4;
    game.cam.y = p.y + 2.1;
    game.cam.z = p.z - Math.cos(p.heading) * 2.4;
    game.cam.heading = p.heading;
    game.cam.pitch = p.pitch * 0.92;
    game.cam.roll = p.roll * 0.94;
  } else if (game.cameraMode === 'wing') {
    const side = Math.PI / 2;
    const tx = p.x + Math.sin(p.heading + side) * 34;
    const tz = p.z - Math.cos(p.heading + side) * 34;
    game.cam.x = lerp(game.cam.x, tx, dt * 3.2);
    game.cam.y = lerp(game.cam.y, p.y + 5, dt * 3.2);
    game.cam.z = lerp(game.cam.z, tz, dt * 3.2);
    game.cam.heading = Math.atan2(p.x - game.cam.x, -(p.z - game.cam.z));
    game.cam.pitch = -0.04;
    game.cam.roll = 0;
  } else {
    // chase: behind and above, lagging the turn so she swings in frame
    const lagHeading = wrapAngle(game.cam.heading + wrapAngle(p.heading - game.cam.heading) * Math.min(1, dt * 3.4));
    const dist = 29 + p.speed * 0.105;
    const tx = p.x - Math.sin(lagHeading) * dist;
    const tz = p.z + Math.cos(lagHeading) * dist;
    const ty = p.y + 5.4 - p.pitch * 10;
    game.cam.x = lerp(game.cam.x, tx, Math.min(1, dt * 5.2)) + shX * 0.4;
    game.cam.y = lerp(game.cam.y, ty, Math.min(1, dt * 4.4)) + shY * 0.4;
    game.cam.z = lerp(game.cam.z, tz, Math.min(1, dt * 5.2));
    const lookX = p.x + Math.sin(p.heading) * 60;
    const lookZ = p.z - Math.cos(p.heading) * 60;
    game.cam.heading = Math.atan2(lookX - game.cam.x, -(lookZ - game.cam.z));
    game.cam.pitch = Math.atan2((p.y + 2.5) - game.cam.y,
      Math.hypot(lookX - game.cam.x, lookZ - game.cam.z));
    game.cam.roll = lerp(game.cam.roll, p.roll * 0.42, dt * 3);
  }
}

// ------------------------------------------------------------------- draw
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.floor(window.innerWidth * dpr);
  const h = Math.floor(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function sceneView() {
  return {
    w: canvas.width, h: canvas.height, cam: game.cam,
    map: game.map, landmarks: game.landmarks,
    palette: game.palette, weather: game.weather,
    time: game.time, plane: game.plane,
    objective: game.screen === 'flying' || game.screen === 'paused' ? currentObjective() : null,
    escortDef: AIRCRAFT[0],
    particles: game.particles, traffic: game.traffic,
    quality: settings.quality, flash: game.flash,
  };
}

function drawPlaneInFrame() {
  const p = game.plane;
  const w = canvas.width, h = canvas.height;
  const u = Math.min(w / 1280, h / 800);
  if (game.cameraMode === 'cockpit' && game.screen === 'flying') {
    drawCockpitFrame(u);
    return;
  }
  const proj = game.lastProj;
  if (!proj) return;
  const s = proj.point(p.x, p.y, p.z);
  if (!s) return;
  ctx.save();
  ctx.translate(s.x, s.y);
  const spanPx = clamp(p.def.span * s.scale * 1.12, 30, 700 * u + 260);
  drawPlaneChase(ctx, p.def, spanPx, p.roll * 0.58, p.pitch, p.propPhase, {
    time: game.time, gearDown: p.y - groundHeight(game.map, game.landmarks, p.x, p.z) < 130 || p.onGround,
    engineOn: p.fuel > 0 || p.speed > 4,
    landingLight: game.landingLight,
  });
  ctx.restore();
}

function drawCockpitFrame(u) {
  const w = canvas.width, h = canvas.height;
  const p = game.plane;
  // glareshield + nose + spinning prop arc
  ctx.fillStyle = '#1d212e';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.86);
  ctx.quadraticCurveTo(w * 0.5, h * 0.74, w, h * 0.86);
  ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,92,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.86);
  ctx.quadraticCurveTo(w * 0.5, h * 0.74, w, h * 0.86);
  ctx.stroke();
  // engine cowling
  const grad = ctx.createLinearGradient(0, h * 0.78, 0, h * 0.94);
  grad.addColorStop(0, p.def.body);
  grad.addColorStop(1, '#14161f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.97, w * 0.13, h * 0.19, 0, Math.PI, 0);
  ctx.fill();
  // prop blur
  ctx.save();
  ctx.translate(w / 2, h * 0.80);
  ctx.scale(1, 0.94);
  const disc = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.30);
  disc.addColorStop(0, 'rgba(240,230,210,0.03)');
  disc.addColorStop(0.85, 'rgba(240,230,210,0.13)');
  disc.addColorStop(1, 'rgba(240,230,210,0)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(0, 0, h * 0.30, 0, TAU); ctx.fill();
  ctx.rotate(p.propPhase);
  ctx.fillStyle = 'rgba(46,32,22,0.55)';
  ctx.fillRect(-4 * u, -h * 0.30, 8 * u, h * 0.60);
  ctx.restore();
  // windscreen frame
  ctx.strokeStyle = 'rgba(20,22,32,0.9)';
  ctx.lineWidth = 13 * u;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h * 0.88);
  ctx.quadraticCurveTo(w * 0.10, h * 0.30, w * 0.30, h * 0.06);
  ctx.moveTo(w * 0.94, h * 0.88);
  ctx.quadraticCurveTo(w * 0.90, h * 0.30, w * 0.70, h * 0.06);
  ctx.stroke();
}

function addButton(x, y, w, h, label, action, opts = {}) {
  const hover = game.mouse.x >= x && game.mouse.x <= x + w &&
    game.mouse.y >= y && game.mouse.y <= y + h;
  game.buttons.push({ x, y, w, h, action });
  drawButton(ctx, x, y, w, h, label, { hover, u: opts.u || 1, primary: opts.primary, sub: opts.sub, size: opts.size });
  return hover;
}

function starRow(x, y, stars, u, align = 'center') {
  for (let i = 0; i < 3; i++) {
    const sx = align === 'center' ? x + (i - 1) * 26 * u : x + i * 26 * u;
    ctx.fillStyle = i < stars ? AMBER : 'rgba(244,233,212,0.22)';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5;
      const r = (k % 2 ? 5.5 : 12) * u;
      const px = sx + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
}

function drawTitle(u) {
  const w = canvas.width, h = canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(10,12,26,0.42)');
  grad.addColorStop(0.55, 'rgba(10,12,26,0.05)');
  grad.addColorStop(1, 'rgba(10,12,26,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const cx = w / 2;
  text(ctx, 'THE LAST LIGHTHOUSE KEEPER OF THE SKY', cx, h * 0.115, 19 * u, AMBER, 'center', 800, 5);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 26 * u;
  ctx.shadowOffsetY = 5 * u;
  text(ctx, 'LANTERN LINE', cx, h * 0.205, 104 * u, '#fff3da', 'center', 900, 6);
  ctx.restore();
  // lantern rule
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.4 * u;
  ctx.beginPath();
  ctx.moveTo(cx - 300 * u, h * 0.275); ctx.lineTo(cx - 26 * u, h * 0.275);
  ctx.moveTo(cx + 26 * u, h * 0.275); ctx.lineTo(cx + 300 * u, h * 0.275);
  ctx.stroke();
  const lg = ctx.createRadialGradient(cx, h * 0.275, 0, cx, h * 0.275, 30 * u);
  lg.addColorStop(0, 'rgba(255,217,122,0.98)');
  lg.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = lg;
  ctx.beginPath(); ctx.arc(cx, h * 0.275, 30 * u, 0, TAU); ctx.fill();
  text(ctx, 'Relight the sky-lighthouses before dark — medicine, mail and lantern oil, by air.',
    cx, h * 0.322, 21 * u, INK, 'center', 600);
  text(ctx, `4 aircraft · 3 archipelagos · 12 sorties · ${totalObjectives()} objectives · 24 sky-lighthouses`,
    cx, h * 0.362, 17.5 * u, CYAN, 'center', 700, 1.2);

  const bw = 400 * u, bh = 62 * u, bx = cx - bw / 2;
  let by = h * 0.435;
  addButton(bx, by, bw, bh, 'FLY THE SORTIES', () => { game.screen = 'missions'; },
    { u, primary: true, sub: '12 missions · earn your stars' });
  by += bh + 16 * u;
  addButton(bx, by, bw, bh, 'FREE FLIGHT', () => { game.screen = 'freeflight'; },
    { u, sub: 'Any map, any hour, any weather' });
  by += bh + 16 * u;
  const third = (bw - 24 * u) / 3;
  addButton(bx, by, third, 54 * u, 'HANGAR', () => { game.screen = 'hangar'; }, { u, size: 15 });
  addButton(bx + third + 12 * u, by, third, 54 * u, "KEEPER'S LOG", () => { game.screen = 'log'; }, { u, size: 15 });
  addButton(bx + (third + 12 * u) * 2, by, third, 54 * u, 'HOW TO FLY', () => { game.screen = 'help'; }, { u, size: 15 });
  by += 54 * u + 14 * u;
  addButton(bx, by, bw, 46 * u, 'SETTINGS', () => { game.screen = 'settings'; }, { u });

  const totalStars = Object.values(save.stars).reduce((a, b) => a + b, 0);
  const litCount = Object.keys(save.lit).length;
  text(ctx, totalStars > 0 || litCount > 0
    ? `Keeper's record: ${totalStars} of 36 stars · ${litCount} of 24 lanterns relit`
    : 'W/S throttle · arrows bank & pitch · F drops a crate · mouse steers too',
    cx, h - 34 * u, 16.5 * u, 'rgba(244,233,212,0.88)', 'center', 600);
}

function screenHeader(u, title, sub) {
  const w = canvas.width;
  ctx.fillStyle = 'rgba(9,11,22,0.58)';
  ctx.fillRect(0, 0, w, canvas.height);
  text(ctx, title, w / 2, 62 * u, 44 * u, '#fff3da', 'center', 900, 4);
  if (sub) text(ctx, sub, w / 2, 102 * u, 17.5 * u, CYAN, 'center', 600);
  addButton(24 * u, 24 * u, 128 * u, 48 * u, '← BACK', goBack, { u });
}

function statBar(x, y, wdt, label, frac, u) {
  text(ctx, label, x, y, 12.5 * u, 'rgba(244,233,212,0.75)', 'left', 700, 1);
  ctx.fillStyle = 'rgba(244,233,212,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 74 * u, y - 6 * u, wdt, 12 * u, 6 * u); ctx.fill();
  const g = ctx.createLinearGradient(x + 74 * u, 0, x + 74 * u + wdt, 0);
  g.addColorStop(0, '#7fd08a'); g.addColorStop(1, AMBER);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(x + 74 * u, y - 6 * u, wdt * clamp(frac, 0, 1), 12 * u, 6 * u); ctx.fill();
}

function drawHangar(u) {
  const w = canvas.width, h = canvas.height;
  screenHeader(u, 'THE HANGAR', 'Four airframes, four ways to keep the light');
  const cardW = Math.min(292 * u, (w - 90 * u) / 4);
  const cardH = 470 * u;
  const startX = w / 2 - (cardW * 4 + 54 * u) / 2;
  const y = 150 * u;
  AIRCRAFT.forEach((def, i) => {
    const x = startX + i * (cardW + 18 * u);
    const selected = save.plane === def.id;
    const hover = game.mouse.x >= x && game.mouse.x <= x + cardW &&
      game.mouse.y >= y && game.mouse.y <= y + cardH;
    panel(ctx, x, y, cardW, cardH, 16 * u);
    if (selected || hover) {
      ctx.strokeStyle = selected ? AMBER : 'rgba(255,196,92,0.6)';
      ctx.lineWidth = selected ? 3 : 1.8;
      ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 16 * u); ctx.stroke();
    }
    // sky window with the aircraft in profile
    const sky = ctx.createLinearGradient(0, y + 14 * u, 0, y + 168 * u);
    sky.addColorStop(0, '#2c3a68');
    sky.addColorStop(0.7, '#b45a6e');
    sky.addColorStop(1, '#f0915a');
    ctx.fillStyle = sky;
    ctx.beginPath(); ctx.roundRect(x + 12 * u, y + 14 * u, cardW - 24 * u, 154 * u, 12 * u); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,140,0.9)';
    ctx.beginPath(); ctx.arc(x + cardW * 0.76, y + 128 * u, 21 * u, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(x + cardW / 2, y + 92 * u);
    drawPlaneSide(ctx, def, cardW * 0.86, 0.7);
    ctx.restore();
    text(ctx, def.name.toUpperCase(), x + cardW / 2, y + 198 * u, 20 * u, INK, 'center', 800, 1);
    wrapText(def.role, x + cardW / 2, y + 228 * u, cardW - 36 * u, 14.5 * u, 'rgba(244,233,212,0.82)', u);
    const sx = x + 22 * u;
    let sy = y + 282 * u;
    statBar(sx, sy, cardW - 118 * u, 'SPEED', def.maxSpeed / 100, u); sy += 27 * u;
    statBar(sx, sy, cardW - 118 * u, 'CLIMB', def.climb / 17, u); sy += 27 * u;
    statBar(sx, sy, cardW - 118 * u, 'TURN', def.turn / 1.4, u); sy += 27 * u;
    statBar(sx, sy, cardW - 118 * u, 'RANGE', def.fuel / 180, u); sy += 27 * u;
    text(ctx, `Crates ${def.cargo} · Hull ${def.hull} · Stall ${Math.round(def.stall * 1.944)} kt`,
      x + cardW / 2, sy + 8 * u, 13.5 * u, CYAN, 'center', 600);
    game.buttons.push({
      x, y, w: cardW, h: cardH,
      action: () => { save.plane = def.id; game.freeConfig.plane = def.id; persist(); },
    });
    if (selected) text(ctx, '★ KEEPER\'S CHOICE', x + cardW / 2, y + cardH - 24 * u, 14 * u, AMBER, 'center', 800, 1.4);
  });
  text(ctx, 'Click an airframe to make her your default. Every sortie can still be flown in any of them.',
    w / 2, y + cardH + 36 * u, 16 * u, 'rgba(244,233,212,0.85)', 'center', 600);
  void h;
}

function wrapText(str, cx, y, maxW, size, color, u) {
  ctx.font = `600 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, cx, y + i * (size + 5 * u), size, color, 'center', 600));
  return lines.length;
}

function drawMissions(u) {
  const w = canvas.width;
  screenHeader(u, 'THE SORTIE BOARD', 'Twelve flights between dusk and dark — pick your night\'s work');
  const colW = Math.min(392 * u, (w - 80 * u) / 3);
  const startX = w / 2 - (colW * 3 + 36 * u) / 2;
  MAPS.forEach((map, mi) => {
    const x = startX + mi * (colW + 18 * u);
    text(ctx, map.name.toUpperCase(), x + colW / 2, 146 * u, 19 * u, AMBER, 'center', 800, 1.6);
    text(ctx, map.blurb, x + colW / 2, 172 * u, 12 * u, 'rgba(244,233,212,0.72)', 'center', 600);
    missionsForMap(map.id).forEach((mission, i) => {
      const y = 196 * u + i * 128 * u;
      const cardH = 114 * u;
      const hover = game.mouse.x >= x && game.mouse.x <= x + colW &&
        game.mouse.y >= y && game.mouse.y <= y + cardH;
      panel(ctx, x, y, colW, cardH, 14 * u);
      if (hover) {
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(x, y, colW, cardH, 14 * u); ctx.stroke();
      }
      const n = MISSIONS.indexOf(mission) + 1;
      text(ctx, `${String(n).padStart(2, '0')}`, x + 30 * u, y + 34 * u, 24 * u, 'rgba(255,196,92,0.55)', 'center', 900);
      text(ctx, mission.name, x + 62 * u, y + 32 * u, 20.5 * u, INK, 'left', 800);
      starRow(x + colW - 58 * u, y + 32 * u, save.stars[mission.id] || 0, u * 0.82);
      const kindNames = { beacon: 'beacon', ring: 'ring', drop: 'drop', photo: 'photo', escort: 'escort', land: 'land' };
      const kinds = [...new Set(mission.objectives.map((o) => kindNames[o.type]))].join(' · ');
      text(ctx, `${TIMES[mission.time].label} · ${WEATHERS[mission.weather].label} · ${aircraftById(mission.plane).name}`,
        x + 62 * u, y + 60 * u, 13 * u, CYAN, 'left', 600);
      text(ctx, `${mission.objectives.length} objectives — ${kinds} · par ${fmtClock(mission.par)}`,
        x + 62 * u, y + 84 * u, 12.5 * u, 'rgba(244,233,212,0.78)', 'left', 600);
      game.buttons.push({
        x, y, w: colW, h: cardH,
        action: () => {
          game.briefingMission = mission;
          game.briefingPlane = save.plane || mission.plane;
          game.screen = 'briefing';
        },
      });
    });
  });
}

function drawBriefing(u) {
  const w = canvas.width, h = canvas.height;
  const mission = game.briefingMission;
  if (!mission) { game.screen = 'missions'; return; }
  screenHeader(u, mission.name.toUpperCase(),
    `${MAPS.find((m) => m.id === mission.map).name} · ${TIMES[mission.time].label} · ${WEATHERS[mission.weather].label}`);
  const pw = Math.min(860 * u, w - 80 * u);
  const x = w / 2 - pw / 2, y = 150 * u, ph = 330 * u;
  panel(ctx, x, y, pw, ph, 18 * u);
  wrapText(mission.brief, w / 2, y + 52 * u, pw - 110 * u, 19 * u, INK, u);
  // objective list
  const landmarks = buildLandmarks(MAPS.find((m) => m.id === mission.map));
  const objectives = buildObjectives(mission, landmarks);
  objectives.forEach((obj, i) => {
    const oy = y + 132 * u + i * 38 * u;
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(x + 74 * u, oy, 13 * u, 0, TAU); ctx.fill();
    text(ctx, String(i + 1), x + 74 * u, oy + 1, 15 * u, '#3a2410', 'center', 900);
    text(ctx, obj.label, x + 102 * u, oy, 18 * u, INK, 'left', 700);
    text(ctx, obj.verb, x + pw - 48 * u, oy, 14.5 * u, 'rgba(143,227,255,0.9)', 'right', 600);
  });
  text(ctx, `Par ${fmtClock(mission.par)} · stars for time, hull kept, fuel kept and crates on target`,
    w / 2, y + ph - 30 * u, 15 * u, 'rgba(244,233,212,0.78)', 'center', 600);

  // aircraft picker
  const def = aircraftById(game.briefingPlane);
  const py = y + ph + 26 * u;
  panel(ctx, x, py, pw, 118 * u, 16 * u);
  ctx.save();
  ctx.translate(x + 150 * u, py + 58 * u);
  drawPlaneSide(ctx, def, 240 * u, 0.7);
  ctx.restore();
  text(ctx, def.name.toUpperCase(), x + 300 * u, py + 36 * u, 21 * u, INK, 'left', 800, 1);
  text(ctx, def.role, x + 300 * u, py + 66 * u, 15 * u, 'rgba(244,233,212,0.82)', 'left', 600);
  text(ctx, `Suggested: ${aircraftById(mission.plane).name} · crates ${def.cargo} · range ${def.fuel}`,
    x + 300 * u, py + 92 * u, 14 * u, CYAN, 'left', 600);
  const cycle = (dir) => () => {
    const idx = AIRCRAFT.findIndex((a) => a.id === game.briefingPlane);
    game.briefingPlane = AIRCRAFT[(idx + dir + AIRCRAFT.length) % AIRCRAFT.length].id;
  };
  addButton(x + pw - 196 * u, py + 30 * u, 62 * u, 58 * u, '‹', cycle(-1), { u });
  addButton(x + pw - 118 * u, py + 30 * u, 62 * u, 58 * u, '›', cycle(1), { u });

  addButton(w / 2 - 210 * u, py + 142 * u, 420 * u, 68 * u, 'TAKE OFF, KEEPER',
    () => startSortie(mission, game.briefingPlane),
    { u, primary: true, sub: mission.start === 'runway' ? 'You start on the strip' : 'You start airborne, on route' });
  void h;
}

function cycleRow(u, x, y, wdt, label, value, onCycle) {
  panel(ctx, x, y, wdt, 64 * u, 13 * u);
  text(ctx, label, x + 24 * u, y + 32 * u, 15 * u, 'rgba(244,233,212,0.75)', 'left', 800, 1.6);
  text(ctx, value, x + wdt / 2 + 30 * u, y + 32 * u, 19 * u, INK, 'center', 700);
  addButton(x + wdt - 132 * u, y + 10 * u, 52 * u, 44 * u, '‹', () => onCycle(-1), { u });
  addButton(x + wdt - 68 * u, y + 10 * u, 52 * u, 44 * u, '›', () => onCycle(1), { u });
}

function drawFreeFlight(u) {
  const w = canvas.width;
  screenHeader(u, 'FREE FLIGHT', 'No lanterns to light but the ones you fancy');
  const cfg = game.freeConfig;
  const pw = Math.min(720 * u, w - 80 * u);
  const x = w / 2 - pw / 2;
  let y = 156 * u;
  const cycler = (list, key, getId) => (dir) => {
    const idx = list.findIndex((item) => getId(item) === cfg[key]);
    cfg[key] = getId(list[(idx + dir + list.length) % list.length]);
  };
  cycleRow(u, x, y, pw, 'ARCHIPELAGO', MAPS.find((m) => m.id === cfg.map).name,
    cycler(MAPS, 'map', (m) => m.id)); y += 80 * u;
  cycleRow(u, x, y, pw, 'HOUR', TIMES[cfg.time].label,
    cycler(Object.keys(TIMES).map((id) => ({ id })), 'time', (t) => t.id)); y += 80 * u;
  cycleRow(u, x, y, pw, 'WEATHER', WEATHERS[cfg.weather].label,
    cycler(Object.keys(WEATHERS).map((id) => ({ id })), 'weather', (t) => t.id)); y += 80 * u;
  cycleRow(u, x, y, pw, 'AIRCRAFT', aircraftById(cfg.plane).name,
    cycler(AIRCRAFT, 'plane', (a) => a.id)); y += 104 * u;
  ctx.save();
  ctx.translate(w / 2, y + 40 * u);
  drawPlaneSide(ctx, aircraftById(cfg.plane), 330 * u, 0.7);
  ctx.restore();
  addButton(w / 2 - 200 * u, y + 116 * u, 400 * u, 66 * u, 'TAKE OFF', startFreeFlight,
    { u, primary: true, sub: 'Esc or P pauses · R recovers you to the route' });
}

function drawHelp(u) {
  const w = canvas.width;
  screenHeader(u, 'HOW TO FLY', 'Throttle and turn discipline, keeper — the rest is weather');
  const pw = Math.min(880 * u, w - 80 * u);
  const x = w / 2 - pw / 2, y = 140 * u;
  panel(ctx, x, y, pw, 556 * u, 18 * u);
  const rows = [
    ['W / S  (or Shift / Ctrl)', 'Throttle up and down. Speed is life; the stall is not.'],
    ['← →  or  A / D', 'Bank. A steep bank turns fast but sinks — ease her round.'],
    ['↑ / ↓', 'Pitch. Climbing bleeds speed, diving builds it. Watch the tapes.'],
    ['Mouse', 'Steer by offset from centre (toggle in Settings).'],
    ['F', 'Drop a crate. Low and slow over the green, into the wind.'],
    ['Space / B', 'Wheel brakes on the ground.'],
    ['C', 'Camera: chase, cockpit, wing.  L: landing light.  M: mute.'],
    ['R', 'Recover to the route (hull −6).  P / Esc: pause.'],
  ];
  rows.forEach(([key, desc], i) => {
    const ry = y + 48 * u + i * 44 * u;
    text(ctx, key, x + 44 * u, ry, 17 * u, AMBER, 'left', 800);
    text(ctx, desc, x + 330 * u, ry, 16.5 * u, INK, 'left', 600);
  });
  const tips = [
    'Relight a sky-lighthouse by flying through its lantern ring.',
    'Birds circling mark a thermal — ride it up for free altitude.',
    'Land gentle: sink under control, wings level, aligned with the strip.',
    'The Harbour Gull lands on water. Nobody else does. Remember that.',
    'A lost post plane needs you close beside her — stay within 320 m.',
  ];
  tips.forEach((tip, i) => {
    text(ctx, `✦  ${tip}`, x + 44 * u, y + 424 * u + i * 30 * u, 15.5 * u, CYAN, 'left', 600);
  });
}

// The keeper's log: every sky-lighthouse on the three charts, whether
// this keeper has ever relit it, and the record of the work so far.
// The lanterns go dark again each night; the log is what proves the
// route was ever lit at all.
function drawLog(u) {
  const w = canvas.width;
  const litCount = Object.keys(save.lit).length;
  const totalStars = Object.values(save.stars).reduce((a, b) => a + b, 0);
  screenHeader(u, "THE KEEPER'S LOG",
    `${litCount} of 24 lanterns relit · ${totalStars} of 36 stars · ` +
    `${save.log.sorties} sorties flown · ${fmtClock(save.log.seconds)} on the route`);
  const colW = Math.min(392 * u, (w - 80 * u) / 3);
  const startX = w / 2 - (colW * 3 + 36 * u) / 2;
  MAPS.forEach((map, mi) => {
    const x = startX + mi * (colW + 18 * u);
    const landmarks = buildLandmarks(map);
    text(ctx, map.name.toUpperCase(), x + colW / 2, 146 * u, 19 * u, AMBER, 'center', 800, 1.6);
    landmarks.beacons.forEach((b, i) => {
      const y = 186 * u + i * 56 * u;
      const lit = !!save.lit[`${map.id}:${b.name}`];
      panel(ctx, x, y, colW, 46 * u, 11 * u);
      // little striped tower glyph, lamp lit or dark
      const tx = x + 30 * u, ty = y + 23 * u;
      for (let band = 0; band < 3; band++) {
        ctx.fillStyle = band % 2
          ? 'rgba(242,238,228,0.9)'
          : (map.id === 'frostmere' ? '#3e60a8' : '#c44030');
        ctx.fillRect(tx - 6 * u + band * 1.2 * u, ty + 8 * u - band * 9 * u,
          (12 - band * 2.4) * u, 9 * u);
      }
      const glow = ctx.createRadialGradient(tx, ty - 24 * u, 0, tx, ty - 24 * u, 17 * u);
      glow.addColorStop(0, lit ? 'rgba(255,232,170,0.98)' : 'rgba(255,150,80,0.30)');
      glow.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(tx, ty - 24 * u, 17 * u, 0, TAU); ctx.fill();
      text(ctx, b.name, x + 58 * u, ty, 17 * u, lit ? INK : 'rgba(244,233,212,0.55)', 'left', 700);
      text(ctx, lit ? '✦ relit' : 'dark', x + colW - 20 * u, ty, 14 * u,
        lit ? AMBER : 'rgba(244,233,212,0.45)', 'right', 700);
    });
    const done = missionsForMap(map.id)
      .filter((m) => (save.stars[m.id] || 0) > 0).length;
    text(ctx, `${done} of 4 sorties completed on this chart`,
      x + colW / 2, 186 * u + 8 * 56 * u + 16 * u, 14 * u, CYAN, 'center', 600);
  });
}

function drawSettings(u) {
  const w = canvas.width;
  screenHeader(u, 'SETTINGS', 'Rig her how you like her');
  const pw = Math.min(720 * u, w - 80 * u);
  const x = w / 2 - pw / 2;
  let y = 170 * u;
  const toggle = (label, value, action) => {
    cycleRow(u, x, y, pw, label, value, action);
    y += 82 * u;
  };
  toggle('MOUSE STEERING', settings.mouseSteer ? 'On' : 'Off', () => {
    settings.mouseSteer = !settings.mouseSteer; saveSettings();
  });
  toggle('INVERT PITCH', settings.invertY ? 'Inverted' : 'Normal', () => {
    settings.invertY = !settings.invertY; saveSettings();
  });
  toggle('SOUND', settings.sound ? 'On' : 'Off', () => {
    settings.sound = !settings.sound; audio.setEnabled(settings.sound); saveSettings();
  });
  toggle('CAMERA SHAKE', settings.shake ? 'On' : 'Off', () => {
    settings.shake = !settings.shake; saveSettings();
  });
  toggle('DETAIL', settings.quality[0].toUpperCase() + settings.quality.slice(1), (dir) => {
    const list = ['low', 'medium', 'high'];
    const idx = list.indexOf(settings.quality);
    settings.quality = list[(idx + dir + list.length) % list.length];
    saveSettings();
  });
}

function saveSettings() {
  save.settings = { ...settings };
  persist();
}

function drawPaused(u) {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = 'rgba(9,11,22,0.62)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h * 0.30, 52 * u, '#fff3da', 'center', 900, 5);
  text(ctx, game.mission ? game.mission.name : 'Free Flight', w / 2, h * 0.30 + 48 * u, 19 * u, CYAN, 'center', 600);
  const bw = 380 * u, bx = w / 2 - bw / 2;
  let by = h * 0.44;
  addButton(bx, by, bw, 60 * u, 'RESUME', () => { game.screen = 'flying'; }, { u, primary: true });
  by += 76 * u;
  if (game.mission) {
    addButton(bx, by, bw, 56 * u, 'RESTART SORTIE',
      () => startSortie(game.mission, game.plane.def.id), { u });
    by += 72 * u;
  }
  addButton(bx, by, bw, 56 * u, 'ABANDON TO TITLE', () => {
    game.screen = 'title';
    game.menuPlane = null;
    menuScene();
  }, { u });
}

function drawDebrief(u) {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = 'rgba(9,11,22,0.66)';
  ctx.fillRect(0, 0, w, h);
  const result = game.result || { success: false, score: null, reason: '' };
  const p = game.plane;
  text(ctx, result.success ? 'ALL LANTERNS LIT' : 'THE LIGHT WAITS',
    w / 2, h * 0.16, 54 * u, result.success ? AMBER : '#ff9a7a', 'center', 900, 4);
  text(ctx, game.mission ? game.mission.name : 'Free Flight',
    w / 2, h * 0.16 + 52 * u, 20 * u, CYAN, 'center', 700);
  const pw = Math.min(680 * u, w - 80 * u);
  const x = w / 2 - pw / 2, y = h * 0.30;
  panel(ctx, x, y, pw, 300 * u, 18 * u);
  if (result.success && result.score) {
    starRow(w / 2, y + 58 * u, result.score.stars, u * 1.7);
    text(ctx, `${result.score.total} points`, w / 2, y + 112 * u, 30 * u, INK, 'center', 900);
  } else {
    wrapText(result.reason || 'The sortie ended early.', w / 2, y + 58 * u, pw - 100 * u, 18 * u, INK, u);
  }
  const lit = game.landmarks.beacons.filter((b) => b.lit).length;
  const rows = [
    ['Time', `${fmtClock(game.elapsed)}${game.mission ? `  (par ${fmtClock(game.mission.par)})` : ''}`],
    ['Distance flown', fmtDist(p.distanceFlown)],
    ['Highest point', `${Math.round(p.maxAlt * 3.281).toLocaleString('en-US')} ft`],
    ['Hull remaining', `${Math.round(p.hull)}%`],
    ['Fuel remaining', `${Math.round(p.fuel)}`],
    ['Lanterns lit', `${lit} of ${game.landmarks.beacons.length} on this chart`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 158 * u + i * 26 * u;
    text(ctx, label, x + 64 * u, ry, 16 * u, 'rgba(244,233,212,0.75)', 'left', 600);
    text(ctx, value, x + pw - 64 * u, ry, 16.5 * u, INK, 'right', 800);
  });
  const bw = 300 * u;
  const by = y + 330 * u;
  if (game.mission) {
    addButton(w / 2 - bw - 12 * u, by, bw, 60 * u, 'FLY IT AGAIN',
      () => startSortie(game.mission, p.def.id), { u });
    const idx = MISSIONS.indexOf(game.mission);
    const next = MISSIONS[idx + 1];
    if (result.success && next) {
      addButton(w / 2 + 12 * u, by, bw, 60 * u, 'NEXT SORTIE', () => {
        game.briefingMission = next;
        game.briefingPlane = save.plane || next.plane;
        game.screen = 'briefing';
      }, { u, primary: true });
    } else {
      addButton(w / 2 + 12 * u, by, bw, 60 * u, 'SORTIE BOARD',
        () => { game.screen = 'missions'; }, { u, primary: true });
    }
  } else {
    addButton(w / 2 - bw / 2, by, bw, 60 * u, 'BACK TO TITLE', () => {
      game.screen = 'title';
      game.menuPlane = null;
      menuScene();
    }, { u, primary: true });
  }
}

function drawFlying(u) {
  const p = game.plane;
  const groundBelow = Math.max(groundHeight(game.map, game.landmarks, p.x, p.z), game.map.seaLevel);
  drawHUD(ctx, {
    w: canvas.width, h: canvas.height, plane: p,
    objective: currentObjective(), mission: game.mission,
    objectiveIndex: game.objectiveIndex, objectiveTotal: game.objectives.length,
    elapsed: game.elapsed, proj: game.lastProj, map: game.map,
    landmarks: game.landmarks, weather: game.weather, time: game.time,
    banner: game.banner, bannerT: game.bannerT,
    photoProgress: game.photoHold / 1.6,
    escortProgress: game.escortHold / 8, groundBelow,
  });
  if (game.damageFlash > 0.02) {
    ctx.fillStyle = `rgba(255,70,40,${(game.damageFlash * 0.22).toFixed(3)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  void u;
}

// ------------------------------------------------------- screenshot staging
// ?shot=cover|canyon|night|title|hangar|missions stages a real scene of the
// game itself (autopilot flying the actual sortie) for the maker's
// screenshots. No shot mode, no staging: normal play is untouched.
function stageShot(name) {
  game.shotMode = name;
  if (name === 'title' || name === 'hangar' || name === 'missions' || name === 'log') {
    menuScene();
    game.screen = name;
    // settle the backdrop camera instantly
    for (let i = 0; i < 90; i++) updateMenuScene(1 / 30);
    return;
  }
  if (name === 'cover') {
    startSortie(MISSIONS[0], 'moth');
    const p = game.plane;
    const obj = currentObjective();
    p.x = obj.x - 760; p.z = obj.z + 540; p.y = obj.y + 10;
    p.heading = Math.atan2(obj.x - p.x, -(obj.z - p.z));
    p.speed = 47; p.throttle = 0.78; p.onGround = false;
    game.elapsed = 64;
    game.landmarks.beacons[3].lit = true;
    game.landmarks.beacons[7].lit = true;
    snapCamera();
  } else if (name === 'canyon') {
    startSortie(MISSIONS[4], 'dart');
    game.palette = TIMES.noon;
    game.weather = WEATHERS.breeze;
    const p = game.plane;
    const obj = currentObjective();
    p.x = obj.x + 120; p.z = obj.z + 1050; p.y = obj.y + 28;
    p.heading = Math.atan2(obj.x - p.x, -(obj.z - p.z));
    p.speed = 68; p.throttle = 0.82; p.onGround = false;
    game.elapsed = 118;
    snapCamera();
  } else if (name === 'night') {
    startSortie(MISSIONS[10], 'owl');
    const p = game.plane;
    const obj = currentObjective();
    p.x = obj.x - 1050; p.z = obj.z + 760; p.y = obj.y + 34;
    p.heading = Math.atan2(obj.x - p.x, -(obj.z - p.z));
    p.speed = 44; p.throttle = 0.7; p.onGround = false;
    game.elapsed = 203;
    game.landmarks.beacons[1].lit = true;
    game.landmarks.beacons[5].lit = true;
    snapCamera();
  }
  game.banner = '';
  game.bannerT = 0;
}

// -------------------------------------------------------------------- loop
let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  resize();
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  game.time += dt;
  game.buttons = [];
  const u = Math.min(canvas.width / 1280, canvas.height / 800);

  if (game.screen === 'flying') updateFlying(dt);
  else if (game.screen === 'paused' || game.screen === 'debrief') {
    game.particles.step(dt);
    audio.menu(dt);
  } else {
    updateMenuScene(dt);
  }

  game.lastProj = drawScene(ctx, sceneView());
  drawPlaneInFrame();

  if (game.screen === 'title') drawTitle(u);
  else if (game.screen === 'hangar') drawHangar(u);
  else if (game.screen === 'missions') drawMissions(u);
  else if (game.screen === 'briefing') drawBriefing(u);
  else if (game.screen === 'freeflight') drawFreeFlight(u);
  else if (game.screen === 'help') drawHelp(u);
  else if (game.screen === 'log') drawLog(u);
  else if (game.screen === 'settings') drawSettings(u);
  else if (game.screen === 'flying') drawFlying(u);
  else if (game.screen === 'paused') { drawFlying(u); drawPaused(u); }
  else if (game.screen === 'debrief') drawDebrief(u);
}

const params = new URLSearchParams(location.search);
menuScene();
snapCamera();
if (params.get('shot')) stageShot(params.get('shot'));
window.__lanternLineBooted = true;
// small handle for the maker's own playtesting in the console
window.__lantern = { game, startSortie, startFreeFlight, MISSIONS, AIRCRAFT };
requestAnimationFrame(frame);
