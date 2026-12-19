// Lantern Line — the flight model: throttle and turn discipline, stall,
// fuel, hull damage, thermals, wind, cargo drops and honest landings.
//
// Arcade in the hands, physical in the consequences: speed bleeds in a
// climb and builds in a dive, a steep bank turns fast but sinks, the
// stall drops the nose, and a landing is judged on sink rate, speed,
// bank and alignment — gentle on the strip, or the hull pays.

import { clamp, lerp, wrapAngle, groundHeight, onRunway, WORLD_R } from './world.js';

export function createPlane(def, spawn) {
  return {
    def,
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading, pitch: spawn.pitch || 0, roll: 0,
    speed: spawn.speed || 0, throttle: spawn.throttle || 0,
    vy: 0, gForce: 1, stalled: false, onGround: !!spawn.onGround,
    fuel: def.fuel, hull: def.hull, cargo: def.cargo,
    propPhase: 0, shake: 0, warning: '', warningT: 0,
    crates: [], distanceFlown: 0, maxAlt: spawn.y, landings: 0,
    touchdown: null, crashed: false, splashdown: false,
    thermalLift: 0, inThermal: false,
  };
}

export function forwardVector(p) {
  return {
    x: Math.sin(p.heading) * Math.cos(p.pitch),
    y: Math.sin(p.pitch),
    z: -Math.cos(p.heading) * Math.cos(p.pitch),
  };
}

export function dropCrate(p) {
  if (p.cargo <= 0 || p.onGround) return null;
  p.cargo -= 1;
  const f = forwardVector(p);
  const crate = {
    x: p.x, y: p.y - 2, z: p.z,
    vx: f.x * p.speed * 0.92, vy: f.y * p.speed * 0.5, vz: f.z * p.speed * 0.92,
    landed: false, chute: 0,
  };
  p.crates.push(crate);
  return crate;
}

// input: { pitch: -1..1 (up positive), roll: -1..1, throttle: -1..1 rate,
//          brake: bool }  env: { map, landmarks, wind: {x,z}, gust, time }
export function stepFlight(p, input, env, dt) {
  const events = [];
  const def = p.def;
  const ground = groundHeight(env.map, env.landmarks, p.x, p.z);
  const agl = p.y - Math.max(ground, env.map.seaLevel);
  p.warningT = Math.max(0, p.warningT - dt);
  if (p.warningT === 0) p.warning = '';

  // throttle + fuel
  p.throttle = clamp(p.throttle + input.throttle * dt * 1.2, 0, 1);
  const enginePower = p.fuel > 0 ? p.throttle : 0;
  if (p.fuel > 0) {
    p.fuel = Math.max(0, p.fuel - enginePower * def.burn * dt * (0.55 + p.speed / def.maxSpeed));
    if (p.fuel === 0) events.push({ type: 'fuel-empty' });
  }
  p.propPhase += dt * (4 + enginePower * 46) * (p.speed > 2 ? 1 : 0.4);

  const authority = clamp(p.speed / (def.stall * 1.6), 0.12, 1);

  if (p.onGround) {
    // rolling: steer with bank keys, brake, rotate at flying speed
    const steer = input.roll * clamp(p.speed / 18, 0, 1) * 0.55;
    p.heading = wrapAngle(p.heading + steer * dt);
    const accel = enginePower * def.accel * 1.02 - 0.0034 * p.speed * p.speed
      - (input.brake ? 7.5 : 0.45);
    p.speed = Math.max(0, p.speed + accel * dt);
    p.pitch = lerp(p.pitch, 0, dt * 3);
    p.roll = lerp(p.roll, 0, dt * 3);
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += -Math.cos(p.heading) * p.speed * dt;
    p.y = Math.max(ground, env.map.seaLevel) + 1.25;
    p.vy = 0;
    p.distanceFlown += p.speed * dt;
    if (p.speed > def.stall * 1.08 && input.pitch > 0.25) {
      p.onGround = false;
      p.pitch = 0.16;
      events.push({ type: 'takeoff' });
    }
    updateCrates(p, env, dt, events);
    return events;
  }

  // ---- airborne controls
  const wasStalled = p.stalled;
  p.stalled = p.speed < def.stall;
  if (p.stalled && !wasStalled) events.push({ type: 'stall' });

  p.roll = clamp(p.roll + input.roll * 2.5 * authority * dt, -1.18, 1.18);
  if (Math.abs(input.roll) < 0.05) p.roll = lerp(p.roll, 0, dt * 0.85); // gentle self-level
  const pitchRate = 0.85 * authority * (p.stalled ? 0.35 : 1);
  p.pitch = clamp(p.pitch + input.pitch * pitchRate * dt, -0.92, 0.72);
  if (p.stalled) p.pitch = lerp(p.pitch, -0.34, dt * 1.7); // nose drops
  if (Math.abs(input.pitch) < 0.05 && !p.stalled) {
    p.pitch = lerp(p.pitch, clamp(p.pitch, -0.06, 0.1), dt * 0.5);
  }

  // coordinated turn: bank makes the turn, speed sets its radius
  const turnRate = Math.tan(clamp(p.roll, -1.05, 1.05)) * 9.81 / Math.max(16, p.speed) * def.turn;
  p.heading = wrapAngle(p.heading + turnRate * dt);
  p.gForce = lerp(p.gForce, 1 / Math.max(0.42, Math.cos(p.roll)) + Math.max(0, input.pitch) * authority * 0.7, dt * 4);

  // ---- energy: thrust, drag, gravity along the flight path
  const drag = def.accel * Math.pow(p.speed / def.maxSpeed, 2) * (1 + Math.abs(p.roll) * 0.22);
  const gravityAlong = 9.81 * Math.sin(p.pitch) * 0.62;
  p.speed = clamp(p.speed + (enginePower * def.accel - drag - gravityAlong) * dt, 0, def.maxSpeed * 1.42);

  // lift and sink: slow flight sinks, the stall sinks hard
  const lift = clamp(p.speed / (def.stall * 1.45), 0, 1);
  let sink = (1 - lift) * 10.5 + Math.max(0, Math.abs(p.roll) - 0.72) * 4.2;
  if (p.stalled) sink += 5.5;

  // thermals: rising air over sun-warmed ground, marked by circling birds
  p.inThermal = false;
  p.thermalLift = 0;
  for (const t of env.landmarks.thermals) {
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    if (d < t.r && agl < 950) {
      const strength = t.lift * (1 - d / t.r) * clamp(1 - agl / 1100, 0.25, 1);
      p.thermalLift = Math.max(p.thermalLift, strength);
      p.inThermal = strength > 0.8;
    }
  }

  const f = forwardVector(p);
  const gustX = Math.sin(env.time * 1.7 + p.z * 0.004) * env.gust;
  const gustZ = Math.cos(env.time * 1.35 + p.x * 0.004) * env.gust;
  p.vy = f.y * p.speed - sink + p.thermalLift;
  p.x += (f.x * p.speed + env.wind.x + gustX) * dt;
  p.z += (f.z * p.speed + env.wind.z + gustZ) * dt;
  p.y += p.vy * dt;
  p.distanceFlown += p.speed * dt;
  p.maxAlt = Math.max(p.maxAlt, p.y);

  // soft chart edge: warn, and a contrary wind leans her home
  const range = Math.hypot(p.x, p.z);
  if (range > WORLD_R) {
    p.warning = 'EDGE OF THE CHART — TURN BACK';
    p.warningT = 0.4;
    p.x -= (p.x / range) * (range - WORLD_R) * dt * 0.5;
    p.z -= (p.z / range) * (range - WORLD_R) * dt * 0.5;
  }
  if (p.stalled) { p.warning = 'STALL'; p.warningT = Math.max(p.warningT, 0.3); }
  else if (agl < 55 && p.vy < -7) { p.warning = 'TERRAIN — PULL UP'; p.warningT = Math.max(p.warningT, 0.3); }
  else if (p.fuel > 0 && p.fuel < 12) { p.warning = 'FUEL LOW'; p.warningT = Math.max(p.warningT, 0.3); }

  p.shake = lerp(p.shake,
    (p.stalled ? 0.55 : 0) + (p.speed > def.maxSpeed * 1.16 ? 0.6 : 0) + env.gust * 0.02, dt * 5);
  if (p.speed > def.maxSpeed * 1.24) {
    p.hull = Math.max(0, p.hull - dt * 2.2);
    p.warning = 'OVERSPEED — EASE OFF';
    p.warningT = Math.max(p.warningT, 0.3);
  }

  // ---- touchdown / crash
  const floorY = Math.max(ground, env.map.seaLevel);
  if (p.y <= floorY + 1.25) {
    const strip = onRunway(env.landmarks, p.x, p.z);
    const overWater = ground < env.map.seaLevel - 2 && !strip;
    const sinkRate = -p.vy;
    const align = strip ? Math.abs(Math.sin(wrapAngle(p.heading - strip.heading))) : 1;
    const gentle = sinkRate < 4.2 && Math.abs(p.roll) < 0.34 && p.speed < def.stall * 2.05;
    p.y = floorY + 1.25;
    if (overWater && def.gear !== 'floats') {
      p.crashed = true; p.splashdown = true;
      p.hull = Math.max(0, p.hull - 55);
      p.speed *= 0.25;
      events.push({ type: 'splash', sinkRate });
    } else if (!gentle || sinkRate > 8.5 || (strip && align > 0.55 && p.speed > 30)) {
      const damage = clamp(14 + (sinkRate - 3) * 9 + Math.abs(p.roll) * 26 + Math.max(0, p.speed - 42) * 0.7, 12, 85);
      p.hull = Math.max(0, p.hull - damage);
      p.crashed = p.hull <= 0 || sinkRate > 11;
      p.onGround = !p.crashed;
      p.speed *= 0.45;
      p.roll = 0; p.pitch = 0;
      events.push({ type: p.crashed ? 'crash' : 'touchdown-hard', damage: Math.round(damage), sinkRate, strip: strip?.name });
    } else {
      p.onGround = true;
      p.landings += 1;
      p.roll = 0; p.pitch = 0;
      const quality = sinkRate < 1.6 ? 'greased' : sinkRate < 2.8 ? 'smooth' : 'firm';
      p.touchdown = { quality, sinkRate, strip: strip?.name || (overWater ? 'open water' : 'rough ground'), at: env.time };
      if (!strip && !overWater) p.hull = Math.max(0, p.hull - 4); // rough-field tax
      events.push({ type: 'touchdown', quality, sinkRate, strip: p.touchdown.strip });
    }
    p.vy = 0;
  }

  updateCrates(p, env, dt, events);
  return events;
}

function updateCrates(p, env, dt, events) {
  for (const c of p.crates) {
    if (c.landed) continue;
    c.chute = Math.min(1, c.chute + dt * 1.6);
    const terminal = lerp(26, 6.5, c.chute);
    c.vy = Math.max(-terminal, c.vy - 9.81 * dt * (1 - c.chute * 0.82));
    c.vx = lerp(c.vx, env.wind.x * 0.85, dt * c.chute * 0.9);
    c.vz = lerp(c.vz, env.wind.z * 0.85, dt * c.chute * 0.9);
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const g = Math.max(groundHeight(env.map, env.landmarks, c.x, c.z), env.map.seaLevel);
    if (c.y <= g + 1) {
      c.y = g + 1;
      c.landed = true;
      events.push({ type: 'crate-landed', crate: c });
    }
  }
}

// Objective proximity test for ring/beacon/photo kinds.
export function objectiveReached(p, obj) {
  const d = Math.hypot(p.x - obj.x, p.y - obj.y, p.z - obj.z);
  return d < obj.r;
}

export function objectiveDistance(p, obj) {
  return Math.hypot(p.x - obj.x, p.z - obj.z);
}
