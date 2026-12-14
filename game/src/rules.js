// Emberfall Tactics — pure battle rules: pathfinding, line of sight, combat maths.
// No DOM, no canvas: every function takes plain state and returns plain answers,
// so the damage preview, the enemy AI and the real attack all share one truth.

import { COLS, ROWS, TERRAIN, CLASSES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const terrainAt = (map, x, y) => TERRAIN[map.rows[y][x]];
export const living = (units) => units.filter((u) => u.hp > 0);
export const unitAt = (units, x, y) => living(units).find((u) => u.x === x && u.y === y) || null;

// Dijkstra over terrain costs. Enemy-occupied tiles are walls; allies may be passed
// through but not stopped on. Entering a tile next to a living enemy costs +2
// (zone of control), which makes slipping past a front line a real decision.
export function reachableTiles(map, units, unit) {
  const start = key(unit.x, unit.y);
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  const foes = living(units).filter((u) => u.team !== unit.team);
  const inZoC = (x, y) => foes.some((f) => Math.abs(f.x - x) + Math.abs(f.y - y) === 1);
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > dist.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const terrain = terrainAt(map, nx, ny);
      if (!isFinite(terrain.cost)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.team !== unit.team) continue;
      let step = terrain.cost + (inZoC(nx, ny) && !(nx === unit.x && ny === unit.y) ? 2 : 0);
      const total = cur.cost + step;
      if (total > unit.move) continue;
      if (total < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), total);
        prev.set(key(nx, ny), key(cur.x, cur.y));
        queue.push({ x: nx, y: ny, cost: total });
      }
    }
  }
  // Tiles the unit may actually end its move on.
  const stops = new Map();
  for (const [k, cost] of dist) {
    const [x, y] = k.split(',').map(Number);
    const occupant = unitAt(units, x, y);
    if (!occupant || occupant === unit) stops.set(k, { x, y, cost });
  }
  return { stops, prev };
}

// Rebuild the walked path (list of tiles) from a reachableTiles result.
export function pathTo(reach, unit, x, y) {
  const path = [];
  let k = key(x, y);
  const start = key(unit.x, unit.y);
  while (k && k !== start) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
    k = reach.prev.get(k);
  }
  return path;
}

// Bresenham line of sight for ranged attacks. Pinewood and ruins block the shot
// unless the attacker stands on high ground and shoots over them.
export function hasLineOfSight(map, from, to) {
  if (terrainAt(map, from.x, from.y).highGround) return true;
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - from.x), dy = Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1, sy = from.y < to.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (!(x === to.x && y === to.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === to.x && y === to.y) break;
    if (terrainAt(map, x, y).blocksSight) return false;
  }
  return true;
}

// Effective attack range from a tile: hills stretch a ranged unit's reach by one.
export function rangeFrom(map, unit, x, y) {
  const bonus = unit.maxRange > 1 ? (terrainAt(map, x, y).rangeBonus || 0) : 0;
  return { min: unit.minRange, max: unit.maxRange + bonus };
}

// Can `unit`, standing at (x,y), legally attack `target` right now?
export function canAttackFrom(map, units, unit, x, y, target, opts = {}) {
  const dist = Math.abs(x - target.x) + Math.abs(y - target.y);
  const range = opts.range || rangeFrom(map, unit, x, y);
  if (dist < range.min || dist > range.max) return { ok: false, why: dist < range.min ? 'Too close for this weapon' : 'Out of range' };
  if (range.max > 1 && !opts.ignoreSight && !hasLineOfSight(map, { x, y }, target)) {
    return { ok: false, why: 'No line of sight — pinewood/ruin blocks the shot' };
  }
  return { ok: true, why: '' };
}

// A flanking ally (another friendly unit next to the target) opens the guard.
export function isFlanked(units, attacker, target) {
  return living(units).some((u) =>
    u !== attacker && u.team === attacker.team &&
    Math.abs(u.x - target.x) + Math.abs(u.y - target.y) === 1);
}

// The one combat forecast used by the preview panel, the AI and resolution.
// Returns hit %, damage, crit %, and human-readable reasons for every modifier,
// so the player always knows why a shot landed, missed, or hurt.
export function forecastAttack(map, units, attacker, ax, ay, target, opts = {}) {
  const atkTerrain = terrainAt(map, ax, ay);
  const defTerrain = terrainAt(map, target.x, target.y);
  const reasons = [];
  let hit = 88;
  let dmg = attacker.atk + (opts.dmgBonus || 0);
  if (opts.ignoreCover) reasons.push('Sky Volley ignores cover');
  else if (defTerrain.evade) { hit -= defTerrain.evade; reasons.push(defTerrain.name + ' cover: -' + defTerrain.evade + '% hit'); }
  if (atkTerrain.highGround) { hit += 10; dmg += 2; reasons.push('High ground: +10% hit, +2 dmg'); }
  if (atkTerrain.ember) { dmg += 3; reasons.push('Ember vent: +3 dmg (you burn for 2)'); }
  if (isFlanked(units, attacker, target)) { hit += 10; dmg += 2; reasons.push('Flanked: +10% hit, +2 dmg'); }
  if (target.guarding) { dmg = Math.ceil(dmg / 2); reasons.push('Guarding: damage halved'); }
  const soak = target.def + (opts.ignoreCover ? 0 : defTerrain.def);
  if (soak) reasons.push('Armour/terrain soaks ' + soak);
  dmg = Math.max(1, dmg - soak);
  hit = Math.max(30, Math.min(100, hit + (opts.hitBonus || 0)));
  const crit = 10 + (isFlanked(units, attacker, target) ? 10 : 0);
  // Counterattack forecast: defender strikes back at half strength if it can reach.
  let counter = null;
  if (!opts.noCounter && target.hp > dmg) {
    const back = canAttackFrom(map, units, target, target.x, target.y, { x: ax, y: ay });
    if (back.ok) {
      const cf = forecastAttack(map, units, target, target.x, target.y,
        { ...attacker, x: ax, y: ay }, { noCounter: true });
      counter = { hit: cf.hit, dmg: Math.max(1, Math.ceil(cf.dmg / 2)) };
    }
  }
  return { hit, dmg, crit, reasons, counter, lethal: dmg >= target.hp };
}

// Initiative order for a round: fastest first, heroes win ties, then roster order.
export function initiativeOrder(units) {
  return living(units)
    .map((u, i) => ({ u, i }))
    .sort((a, b) => b.u.speed - a.u.speed || (a.u.team === b.u.team ? a.i - b.i : a.u.team === 'hero' ? -1 : 1))
    .map((e) => e.u);
}

// Fresh unit instance from a class definition, with difficulty and level scaling.
export function makeUnit(cls, name, x, y, opts = {}) {
  const base = CLASSES[cls];
  const hpMul = opts.hpMul || 1;
  const level = opts.level || 1;
  const maxHp = Math.round(base.hp * hpMul) + (level - 1) * 3;
  return {
    id: opts.id, cls, name, team: base.team, shape: base.shape,
    color: base.color, accent: base.accent, boss: !!base.boss,
    x, y, px: x, py: y, // px/py are the animated pixel-grid position
    maxHp, hp: opts.hp ?? maxHp,
    move: base.move, atk: base.atk + (opts.atkBonus || 0) + (level - 1),
    def: base.def, minRange: base.minRange, maxRange: base.maxRange,
    speed: base.speed, ability: base.ability, blurb: base.blurb,
    cooldown: 0, burn: 0, stunned: false, guarding: false,
    acted: false, moved: false, level, xp: opts.xp || 0, kills: 0,
    flash: 0, shake: 0, dead: false, deathT: 0,
  };
}
