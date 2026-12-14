// Emberfall Tactics — enemy decision-making. Each Ashen unit scores every tile it
// can reach against every hero it could hit from there, using the same combat
// forecast the player sees, then takes the best line. No cheating, no hidden dice.

import { reachableTiles, canAttackFrom, forecastAttack, terrainAt, living, manhattan } from './rules.js';

// How dangerous is standing on (x, y)? Heroes who could reach-and-hit that tile
// next activation make it expensive, so enemies prefer cover and high ground.
function exposure(map, units, unit, x, y) {
  let danger = 0;
  for (const hero of living(units).filter((u) => u.team === 'hero')) {
    const reach = hero.move + hero.maxRange;
    const dist = Math.abs(hero.x - x) + Math.abs(hero.y - y);
    if (dist <= reach) danger += Math.max(0, hero.atk - unit.def) * 0.55;
    if (dist <= hero.maxRange && dist >= hero.minRange) danger += 3; // already in range
  }
  const t = terrainAt(map, x, y);
  danger -= t.evade * 0.06 + t.def * 1.2; // cover is safety
  if (t.ember) danger += 2.5; // vents burn the careless
  return danger;
}

// Score one candidate: end the move on (x, y), optionally attack `target`.
function scoreLine(map, units, unit, x, y, target) {
  let score = -exposure(map, units, unit, x, y);
  const heroes = living(units).filter((u) => u.team === 'hero');
  const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - x) + Math.abs(h.y - y)));
  score -= nearest * 0.7; // drift toward the fight
  if (target) {
    const f = forecastAttack(map, units, unit, x, y, target);
    const expected = f.dmg * (f.hit / 100) * (1 + f.crit / 200);
    score += expected * 2.2;
    if (f.lethal) score += 26; // finish the wounded
    if (target.hp <= target.maxHp * 0.4) score += 5; // focus fire
    if (target.cls === 'mender') score += 6; // kill the healer first
    if (target.cls === 'pyreling' || target.cls === 'archer') score += 3; // fragile damage dealers
    if (f.counter) score -= f.counter.dmg * (f.counter.hit / 100) * 1.1;
    if (unit.boss) score += expected * 0.8; // the Wraith King feeds on damage dealt
  }
  // Wounded enemies value cover more; the boss never retreats.
  if (unit.hp <= unit.maxHp * 0.3 && !unit.boss) score -= exposure(map, units, unit, x, y) * 0.8;
  return score;
}

// Plan one enemy activation: { moveTo: {x,y}, target: unit|null }.
export function planEnemyTurn(map, units, unit) {
  const reach = reachableTiles(map, units, unit);
  const heroes = living(units).filter((u) => u.team === 'hero');
  let best = null;
  for (const tile of reach.stops.values()) {
    // Option A: move (or stay) without attacking.
    let score = scoreLine(map, units, unit, tile.x, tile.y, null);
    if (!best || score > best.score) best = { score, moveTo: tile, target: null, reach };
    // Option B: attack each hero reachable from this tile.
    for (const hero of heroes) {
      if (!canAttackFrom(map, units, unit, tile.x, tile.y, hero).ok) continue;
      score = scoreLine(map, units, unit, tile.x, tile.y, hero);
      if (score > best.score) best = { score, moveTo: tile, target: hero, reach };
    }
  }
  return best;
}

// A tiny deterministic RNG (mulberry32) so battles are reproducible from a seed
// and screenshots never change between loads.
export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { manhattan };
