// Emberfall Tactics — game orchestration: campaign flow, initiative turns,
// input (mouse + keyboard), animation, combat resolution and enemy turns.
// Rules maths lives in rules.js, enemy brains in ai.js, drawing in render.js.

import { COLS, ROWS, TILE, BOARD_X, BOARD_Y, MAPS, HERO_ROSTER, DIFFICULTIES } from './data.js';
import {
  key, inBounds, manhattan, terrainAt, living, unitAt, reachableTiles, pathTo,
  canAttackFrom, forecastAttack, initiativeOrder, makeUnit, rangeFrom,
} from './rules.js';
import { planEnemyTurn, makeRng } from './ai.js';
import { drawGame, layoutButtons, W, H } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const rng = makeRng(Number(params.get('seed')) || 20261213);

const G = {
  screen: 'title', mapIndex: 0, map: MAPS[0], units: [], queue: [], queuePos: 0,
  round: 1, active: null, inspect: null, phase: 'move', mode: null,
  reach: null, targetTiles: new Set(), rangeTiles: new Set(), aoeTiles: null,
  hover: null, cursor: null, hoverPath: null, hoverButton: null, preview: null,
  prompt: '', log: [], floaters: [], particles: [], projectiles: [], tweens: [],
  time: 0, banner: null, help: false, muted: false, canUndo: false,
  difficulty: DIFFICULTIES[1], stats: { kills: 0 }, stars: 0, endText: '',
  heroState: HERO_ROSTER.map(() => ({ level: 1, hpFrac: 1 })),
  titleHeroes: HERO_ROSTER.map((h, i) => makeUnit(h.cls, h.name, i, 0, { id: 'title' + i })),
  battleId: 0, reinforcementsDone: false, frozen: false,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, G.frozen ? 0 : ms));
const heroes = () => living(G.units).filter((u) => u.team === 'hero');
const foes = () => living(G.units).filter((u) => u.team === 'enemy');
const tileCenter = (x, y) => ({ x: BOARD_X + x * TILE + TILE / 2, y: BOARD_Y + y * TILE + TILE / 2 });

function log(text, color) {
  G.log.push({ text, color });
  if (G.log.length > 30) G.log.shift();
}

function banner(title, sub, seconds = 1.6) {
  G.banner = { title, sub, until: G.time + seconds };
}

function floater(x, y, text, color = '#ffffff', size = 24) {
  const c = tileCenter(x, y);
  G.floaters.push({ x: c.x, y: c.y - 34, text, color, size, life: 1.25 });
}

function burst(x, y, color, count = 16, speed = 130) {
  const c = tileCenter(x, y);
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const v = speed * (0.35 + rng() * 0.85);
    G.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 55,
      r: 2 + rng() * 3.6, color, life: 0.55 + rng() * 0.5,
    });
  }
}

function tween(duration, apply) {
  return new Promise((resolve) => {
    if (G.frozen || duration <= 0) { apply(1); resolve(); return; }
    G.tweens.push({ elapsed: 0, duration, apply, resolve });
  });
}

async function animateMove(unit, path) {
  for (const step of path) {
    const fromX = unit.px, fromY = unit.py;
    sfx.move();
    await tween(0.16, (t) => {
      unit.px = fromX + (step.x - fromX) * t;
      unit.py = fromY + (step.y - fromY) * t - Math.sin(t * Math.PI) * 0.09;
    });
    unit.x = step.x; unit.y = step.y;
    unit.px = step.x; unit.py = step.y;
  }
}

async function animateAttack(attacker, target, kind) {
  const a = tileCenter(attacker.px, attacker.py);
  const b = tileCenter(target.x, target.y);
  const ranged = manhattan(attacker, target) > 1 || kind === 'volley' || kind === 'nova';
  if (ranged) {
    if (kind === 'nova' || attacker.cls === 'pyreling') sfx.fire();
    else sfx.bow();
    const projectile = { x: a.x, y: a.y - 22, vx: 0, vy: 0, color: kind === 'nova' ? '#fb8500' : '#ffe9bd' };
    G.projectiles.push(projectile);
    await tween(0.34, (t) => {
      projectile.x = a.x + (b.x - a.x) * t;
      projectile.y = (a.y - 22) + (b.y - 22 - (a.y - 22)) * t - Math.sin(t * Math.PI) * 46;
      projectile.vx = (b.x - a.x) * 2.4;
      projectile.vy = (b.y - a.y) * 2.4;
    });
    G.projectiles = G.projectiles.filter((p) => p !== projectile);
  } else {
    sfx.swing();
    const fromX = attacker.px, fromY = attacker.py;
    const dx = Math.sign(target.x - attacker.x) * 0.34;
    const dy = Math.sign(target.y - attacker.y) * 0.34;
    await tween(0.13, (t) => { attacker.px = fromX + dx * t; attacker.py = fromY + dy * t; });
    await tween(0.16, (t) => { attacker.px = fromX + dx * (1 - t); attacker.py = fromY + dy * (1 - t); });
    attacker.px = fromX; attacker.py = fromY;
  }
}

// Apply damage, handle death, XP and floating feedback. Returns true if target died.
function dealDamage(source, target, amount, label) {
  target.hp -= amount;
  target.flash = 0.85;
  target.shake = 9;
  floater(target.x, target.y, '-' + amount + (label ? ' ' + label : ''), label === 'CRIT!' ? '#ffd166' : '#ff8fa3', label ? 28 : 24);
  burst(target.x, target.y, target.team === 'hero' ? '#7bd3f7' : '#ffb703', 14);
  if (target.hp <= 0 && !target.dead) {
    target.hp = 0;
    target.dead = true;
    target.deathT = 1;
    sfx.death();
    burst(target.x, target.y, '#e0aaff', 26, 170);
    floater(target.x, target.y, target.name + ' falls!', '#e0aaff', 21);
    log(target.name + ' (' + target.cls + ') is defeated.', target.team === 'hero' ? '#ff8fa3' : '#a7f3d0');
    if (source && source.team === 'hero' && target.team === 'enemy') {
      source.kills++;
      source.xp += target.boss ? 60 : 25;
      G.stats.kills++;
    }
    return true;
  }
  return false;
}

// One resolved attack roll. The forecast is the contract: same numbers the
// preview showed, with the miss reason spoken aloud when the dice say no.
async function resolveAttack(attacker, target, opts = {}) {
  const forecast = forecastAttack(G.map, G.units, attacker, attacker.x, attacker.y, target, opts);
  await animateAttack(attacker, target, opts.kind);
  const roll = rng() * 100;
  if (roll >= forecast.hit) {
    sfx.miss();
    const cover = forecast.reasons.find((r) => r.includes('cover'));
    floater(target.x, target.y, cover ? 'MISS — cover!' : 'MISS!', '#cbd5e1', 23);
    log(attacker.name + ' misses ' + target.name + ' (' + forecast.hit + '% to hit' + (cover ? ', ' + cover.toLowerCase() : '') + ').', '#cbd5e1');
    return { hit: false, died: false };
  }
  const crit = rng() * 100 < forecast.crit;
  const dmg = crit ? Math.ceil(forecast.dmg * 1.5) : forecast.dmg;
  if (crit) sfx.crit(); else sfx.hit();
  const died = dealDamage(attacker, target, dmg, crit ? 'CRIT!' : '');
  log(attacker.name + ' hits ' + target.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.', attacker.team === 'hero' ? '#a7f3d0' : '#ff8fa3');
  if (attacker.boss && !died) {
    const drained = Math.min(6, attacker.maxHp - attacker.hp);
    if (drained > 0) {
      attacker.hp += drained;
      floater(attacker.x, attacker.y, '+' + drained + ' drained', '#c77dff', 19);
    }
  }
  if (opts.stun && !died) {
    target.stunned = true;
    sfx.stun();
    floater(target.x, target.y, 'STUNNED!', '#cdb4ff', 22);
    log(target.name + ' is stunned and will skip its next turn.', '#cdb4ff');
  }
  // Counterattack at half strength, if the defender survives and can reach.
  if (!died && forecast.counter && attacker.hp > 0 && !opts.noCounter) {
    await sleep(260);
    const back = forecastAttack(G.map, G.units, target, target.x, target.y, attacker, { noCounter: true });
    await animateAttack(target, attacker);
    if (rng() * 100 < back.hit) {
      sfx.hit();
      dealDamage(target, attacker, Math.max(1, Math.ceil(back.dmg / 2)), 'counter');
      log(target.name + ' counters ' + attacker.name + '.', '#f2b134');
    } else {
      sfx.miss();
      floater(attacker.x, attacker.y, 'Counter misses!', '#cbd5e1', 19);
    }
  }
  return { hit: true, died };
}

// ---- Campaign and battle setup ----

function startCampaign() {
  G.heroState = HERO_ROSTER.map(() => ({ level: 1, hpFrac: 1 }));
  G.stats = { kills: 0 };
  startMap(0);
}

function startMap(index) {
  G.battleId++;
  G.mapIndex = index;
  G.map = MAPS[index];
  G.screen = 'battle';
  G.round = 1;
  G.log = [];
  G.floaters = []; G.particles = []; G.projectiles = []; G.tweens = [];
  G.reinforcementsDone = false;
  G.units = [];
  HERO_ROSTER.forEach((hero, i) => {
    const state = G.heroState[i];
    const unit = makeUnit(hero.cls, hero.name, G.map.heroes[i][0], G.map.heroes[i][1],
      { id: 'hero' + i, level: state.level });
    unit.hp = Math.max(1, Math.round(unit.maxHp * state.hpFrac));
    G.units.push(unit);
  });
  G.map.enemies.forEach((enemy, i) => {
    G.units.push(makeUnit(enemy.cls, enemy.name, enemy.at[0], enemy.at[1], {
      id: 'foe' + index + '-' + i,
      hpMul: G.difficulty.hpMul, atkBonus: G.difficulty.atkBonus,
    }));
  });
  log(G.map.name + ' — ' + G.map.objective + '.', '#f2b134');
  banner(G.map.name, G.map.intro, 2.4);
  beginRound();
  statusEl.textContent = G.map.name + '. ' + G.map.objective;
}

function beginRound() {
  const reinforcements = G.map.reinforcements;
  if (reinforcements && !G.reinforcementsDone && G.round >= reinforcements.round) {
    G.reinforcementsDone = true;
    reinforcements.units.forEach((enemy, i) => {
      if (!unitAt(G.units, enemy.at[0], enemy.at[1])) {
        G.units.push(makeUnit(enemy.cls, enemy.name, enemy.at[0], enemy.at[1], {
          id: 'reinf' + i, hpMul: G.difficulty.hpMul, atkBonus: G.difficulty.atkBonus,
        }));
        burst(enemy.at[0], enemy.at[1], '#c77dff', 18);
      }
    });
    banner('Reinforcements!', reinforcements.note, 2);
    log(reinforcements.note, '#ff8fa3');
    sfx.turn();
  }
  for (const unit of G.units) unit.acted = false;
  G.queue = initiativeOrder(G.units);
  G.queuePos = 0;
  activateNext();
}

function checkBattleEnd() {
  if (G.screen !== 'battle') return true;
  const boss = G.units.find((u) => u.boss);
  const won = G.map.bossObjective ? boss && boss.hp <= 0 : foes().length === 0;
  if (won) {
    const standing = heroes().length;
    G.stars = standing === 5 && G.round <= 7 ? 3 : standing >= 4 ? 2 : 1;
    // Heroes level up and recover half their HP between maps.
    HERO_ROSTER.forEach((hero, i) => {
      const unit = G.units.find((u) => u.id === 'hero' + i);
      const nextLevel = G.heroState[i].level + 1;
      const frac = unit && unit.hp > 0 ? Math.min(1, unit.hp / unit.maxHp + 0.5) : 0.6;
      G.heroState[i] = { level: nextLevel, hpFrac: frac };
    });
    G.screen = G.mapIndex >= MAPS.length - 1 ? 'campaign' : 'victory';
    G.endText = G.screen === 'campaign'
      ? 'The Wraith King shatters into embers. Bram, Sable, Wren, Pip and Odile relight every lantern on the road home.'
      : 'The Ashen Court breaks and scatters. The lantern road runs clear — for now. The next map is already smouldering.';
    G.prompt = G.screen === 'campaign' ? 'Campaign complete. Thank you for playing Emberfall Tactics.' : 'Victory! Your heroes grow stronger.';
    sfx.victory();
    log('Victory on ' + G.map.name + ' in round ' + G.round + '.', '#f2b134');
    return true;
  }
  if (heroes().length === 0) {
    G.screen = 'defeat';
    G.endText = 'The last lantern gutters out on ' + G.map.name + '. Rework your positioning: use cover, flank, stun the brute, and keep Odile behind the line.';
    G.prompt = 'Defeat. Retry the map with heroes restored.';
    // Retry restores the party that entered this map.
    G.heroState = G.heroState.map((s) => ({ level: s.level, hpFrac: 1 }));
    sfx.defeat();
    return true;
  }
  return false;
}

async function activateNext() {
  if (G.setupMode) return; // screenshot setups place units by hand after startMap
  if (checkBattleEnd()) return;
  while (G.queuePos < G.queue.length) {
    const unit = G.queue[G.queuePos];
    if (unit.hp > 0 && !unit.acted) break;
    G.queuePos++;
  }
  if (G.queuePos >= G.queue.length) {
    G.round++;
    banner('Round ' + G.round, heroes().length + ' heroes vs ' + foes().length + ' Ashen Court', 1.3);
    sfx.turn();
    beginRound();
    return;
  }
  const unit = G.queue[G.queuePos];
  G.active = unit;
  G.inspect = unit;
  G.mode = null;
  G.targetTiles = new Set();
  G.aoeTiles = null;
  G.preview = null;
  G.canUndo = false;
  unit.moved = false;
  unit.guarding = false;
  if (unit.cooldown > 0) unit.cooldown--;
  G.cursor = { x: unit.x, y: unit.y };
  statusEl.textContent = unit.name + ' (' + unit.cls + ') to act. Round ' + G.round + '.';

  // Burn ticks at the start of the victim's own activation.
  if (unit.burn > 0) {
    unit.burn--;
    G.phase = 'anim';
    floater(unit.x, unit.y, 'Burning! -3', '#fb8500', 21);
    await sleep(420);
    dealDamage(null, unit, 3, 'burn');
    log(unit.name + ' takes 3 burn damage.', '#fb8500');
    if (checkBattleEnd()) return;
    if (unit.hp <= 0) { endActivation(unit); return; }
  }
  if (unit.stunned) {
    unit.stunned = false;
    G.phase = 'anim';
    G.prompt = unit.name + ' is stunned and loses this turn!';
    floater(unit.x, unit.y, 'STUNNED — turn skipped', '#cdb4ff', 20);
    log(unit.name + ' is stunned and skips its turn.', '#cdb4ff');
    sfx.stun();
    await sleep(750);
    endActivation(unit);
    return;
  }
  if (unit.team === 'hero') {
    G.phase = 'move';
    G.reach = reachableTiles(G.map, G.units, unit);
    G.prompt = unit.name + ' the ' + unit.cls + ' — click a teal tile to move, a foe in range to attack, or Wait to guard.';
    sfx.select();
  } else {
    G.phase = 'anim';
    G.reach = null;
    G.prompt = unit.name + ' (' + unit.cls + ') is moving… watch the Ashen Court.';
    await sleep(480);
    await enemyActivation(unit);
  }
}

function endActivation(unit) {
  unit.acted = true;
  // Attacking from an ember vent burns the attacker at the end of its turn.
  if (unit.emberBurn && unit.hp > 0) {
    unit.emberBurn = false;
    floater(unit.x, unit.y, 'Ember burn -2', '#fb8500', 19);
    dealDamage(null, unit, 2, 'ember');
    log(unit.name + ' is singed by the ember vent (-2).', '#fb8500');
  }
  G.queuePos++;
  G.mode = null;
  G.targetTiles = new Set();
  G.aoeTiles = null;
  G.preview = null;
  G.reach = null;
  if (!checkBattleEnd()) activateNext();
}

async function enemyActivation(unit) {
  const battleId = G.battleId;
  const plan = planEnemyTurn(G.map, G.units, unit);
  if (!plan) { endActivation(unit); return; }
  if (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y) {
    await animateMove(unit, pathTo(plan.reach, unit, plan.moveTo.x, plan.moveTo.y));
    unit.moved = true;
  }
  if (battleId !== G.battleId) return;
  if (plan.target && plan.target.hp > 0) {
    if (terrainAt(G.map, unit.x, unit.y).ember) unit.emberBurn = true;
    await resolveAttack(unit, plan.target);
  } else {
    unit.guarding = true;
    floater(unit.x, unit.y, 'Guarding', '#a9d6ff', 17);
    log(unit.name + ' advances and guards.', '#a7b0d0');
    await sleep(320);
  }
  if (battleId !== G.battleId) return;
  endActivation(unit);
}

// ---- Player actions ----

async function playerMoveTo(x, y) {
  const unit = G.active;
  const path = pathTo(G.reach, unit, x, y);
  G.undoFrom = { x: unit.x, y: unit.y };
  G.phase = 'anim';
  G.hoverPath = null;
  await animateMove(unit, path);
  unit.moved = true;
  G.canUndo = true;
  G.reach = null;
  G.phase = 'action';
  const targets = attackTargets(unit);
  if (targets.length) {
    setMode('attack');
    G.prompt = unit.name + ' moved. Click a foe in the red brackets to attack (hover previews damage), use an ability, or Wait.';
  } else {
    G.prompt = unit.name + ' moved — no foe in weapon range. Use an ability, Undo Move, or Wait to guard.';
  }
  updatePreview();
}

function attackTargets(unit, opts = {}) {
  return foes().filter((foe) => canAttackFrom(G.map, G.units, unit, unit.x, unit.y, foe, opts).ok);
}

function abilityTargets(unit) {
  if (!unit.ability) return [];
  const kind = unit.ability.kind;
  if (kind === 'stun' || kind === 'pierce') return foes().filter((f) => manhattan(unit, f) === 1);
  if (kind === 'volley') return foes().filter((f) => { const d = manhattan(unit, f); return d >= 2 && d <= 4; });
  if (kind === 'mend') return heroes().filter((h) => manhattan(unit, h) <= 3);
  return []; // nova targets a tile, not a unit
}

function setMode(mode) {
  const unit = G.active;
  G.mode = mode;
  G.aoeTiles = null;
  G.targetTiles = new Set();
  G.rangeTiles = new Set();
  if (!unit) return;
  if (mode === 'attack') {
    const range = rangeFrom(G.map, unit, unit.x, unit.y);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const dist = Math.abs(x - unit.x) + Math.abs(y - unit.y);
      if (dist >= range.min && dist <= range.max) G.rangeTiles.add(key(x, y));
    }
    for (const foe of attackTargets(unit)) G.targetTiles.add(key(foe.x, foe.y));
    G.prompt = 'Attack: hover a foe for the exact forecast, click to strike. Esc cancels.';
  } else if (mode === 'ability' && unit.ability) {
    if (unit.ability.kind === 'nova') {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (Math.abs(x - unit.x) + Math.abs(y - unit.y) <= 3) G.targetTiles.add(key(x, y));
      }
      G.prompt = 'Ember Nova: hover to see the 3x3 blast, click to detonate. Friendly fire is real!';
    } else {
      for (const target of abilityTargets(unit)) G.targetTiles.add(key(target.x, target.y));
      G.prompt = unit.ability.name + ': ' + unit.ability.blurb + ' Click a highlighted target.';
    }
  }
  updatePreview();
}

async function playerAttack(target) {
  const unit = G.active;
  G.phase = 'anim';
  G.targetTiles = new Set();
  G.preview = null;
  if (terrainAt(G.map, unit.x, unit.y).ember) unit.emberBurn = true;
  await resolveAttack(unit, target);
  endActivation(unit);
}

async function playerAbility(x, y) {
  const unit = G.active;
  const kind = unit.ability.kind;
  const target = unitAt(G.units, x, y);
  G.phase = 'anim';
  G.targetTiles = new Set();
  G.aoeTiles = null;
  G.preview = null;
  unit.cooldown = unit.ability.cooldown + 1; // ticks down at own activation starts
  if (terrainAt(G.map, unit.x, unit.y).ember) unit.emberBurn = true;
  log(unit.name + ' uses ' + unit.ability.name + '!', '#f2b134');

  if (kind === 'stun' && target) {
    await resolveAttack(unit, target, { kind, stun: true, dmgBonus: 2 });
  } else if (kind === 'pierce' && target) {
    const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
    const behind = unitAt(G.units, target.x + dx, target.y + dy);
    await resolveAttack(unit, target, { kind, dmgBonus: 1 });
    if (behind && behind.team === 'enemy' && behind.hp > 0) {
      floater(behind.x, behind.y, 'Pierced through!', '#ffd166', 19);
      dealDamage(unit, behind, Math.max(1, unit.atk - behind.def), 'pierce');
    }
  } else if (kind === 'volley' && target) {
    await resolveAttack(unit, target, { kind, ignoreCover: true, hitBonus: 10, range: { min: 2, max: 4 } });
  } else if (kind === 'mend' && target) {
    sfx.heal();
    const healed = Math.min(13, target.maxHp - target.hp);
    target.hp += healed;
    target.burn = 0;
    target.stunned = false;
    burst(target.x, target.y, '#a7f3d0', 20, 90);
    floater(target.x, target.y, '+' + healed + ' HP', '#57cc5e', 24);
    log(unit.name + ' mends ' + target.name + ' for ' + healed + ' HP and cleanses them.', '#a7f3d0');
    await sleep(520);
  } else if (kind === 'nova') {
    await animateAttack(unit, { x, y }, 'nova');
    sfx.fire();
    burst(x, y, '#fb8500', 42, 220);
    burst(x, y, '#ffd166', 24, 150);
    const victims = living(G.units).filter((u) => Math.abs(u.x - x) <= 1 && Math.abs(u.y - y) <= 1);
    for (const victim of victims) {
      const dmg = Math.max(1, unit.atk + 2 - victim.def);
      const died = dealDamage(unit, victim, dmg, 'nova');
      if (!died && victim.team === 'enemy') victim.burn = 2;
      if (!died && victim.team === 'enemy') floater(victim.x, victim.y, 'Burning!', '#fb8500', 18);
    }
    if (!victims.length) log('Ember Nova scorches empty ground.', '#a7b0d0');
    await sleep(480);
  }
  endActivation(unit);
}

function playerWait() {
  const unit = G.active;
  unit.guarding = true;
  floater(unit.x, unit.y, 'Guarding — damage halved', '#a9d6ff', 18);
  log(unit.name + ' waits and guards.', '#a7b0d0');
  sfx.select();
  endActivation(unit);
}

function playerUndo() {
  const unit = G.active;
  if (!G.canUndo || !G.undoFrom) return;
  unit.x = G.undoFrom.x; unit.y = G.undoFrom.y;
  unit.px = unit.x; unit.py = unit.y;
  unit.moved = false;
  G.canUndo = false;
  G.mode = null;
  G.targetTiles = new Set();
  G.phase = 'move';
  G.reach = reachableTiles(G.map, G.units, unit);
  G.prompt = unit.name + ' steps back. Choose a new tile, attack from here, or Wait.';
  sfx.select();
  updatePreview();
}

// ---- Damage preview: the exact forecast, with every modifier explained. ----

function updatePreview() {
  G.preview = null;
  G.aoeTiles = null;
  const unit = G.active;
  if (!unit || unit.team !== 'hero' || !G.hover || G.phase === 'anim' || G.screen !== 'battle') return;
  const { x, y } = G.hover;
  const target = unitAt(G.units, x, y);

  if (G.mode === 'ability' && unit.ability && unit.ability.kind === 'nova') {
    if (Math.abs(x - unit.x) + Math.abs(y - unit.y) > 3) return;
    G.aoeTiles = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (inBounds(x + dx, y + dy)) G.aoeTiles.push({ x: x + dx, y: y + dy });
    }
    const victims = living(G.units).filter((u) => Math.abs(u.x - x) <= 1 && Math.abs(u.y - y) <= 1);
    G.preview = {
      title: 'Ember Nova → 3x3 blast',
      big: (unit.atk + 2) + ' dmg + Burn',
      lines: victims.length
        ? victims.map((v) => (v.team === 'hero' ? '⚠ FRIENDLY: ' : 'Hits ') + v.name + ' (' + v.hp + ' HP)' + (unit.atk + 2 - v.def >= v.hp ? ' — LETHAL' : '')).slice(0, 4)
        : ['No units in the blast. Pick a crowded tile!'],
    };
    return;
  }

  if (!target || target.team !== 'enemy') {
    if (G.mode === 'ability' && unit.ability && unit.ability.kind === 'mend' && target && target.team === 'hero') {
      G.preview = {
        title: 'Lantern Mend → ' + target.name,
        big: '+' + Math.min(13, target.maxHp - target.hp) + ' HP',
        lines: ['Heals 13 HP and cleanses Burn/Stun.', target.name + ' is at ' + target.hp + ' / ' + target.maxHp + ' HP.'],
      };
    }
    return;
  }

  const kind = G.mode === 'ability' && unit.ability ? unit.ability.kind : 'attack';
  let opts = {};
  let legal = canAttackFrom(G.map, G.units, unit, unit.x, unit.y, target);
  if (kind === 'volley') { opts = { ignoreCover: true, hitBonus: 10, range: { min: 2, max: 4 } }; legal = { ok: manhattan(unit, target) >= 2 && manhattan(unit, target) <= 4, why: 'Volley needs range 2-4' }; }
  if (kind === 'stun') { opts = { dmgBonus: 2 }; legal = { ok: manhattan(unit, target) === 1, why: 'Aegis Slam needs an adjacent foe' }; }
  if (kind === 'pierce') { opts = { dmgBonus: 1 }; legal = { ok: manhattan(unit, target) === 1, why: 'Piercing Charge needs an adjacent foe' }; }
  if (kind === 'mend') return;

  const f = forecastAttack(G.map, G.units, unit, unit.x, unit.y, target, opts);
  const lines = [];
  if (!legal.ok) lines.push('✕ ' + legal.why + ' — move closer first.');
  lines.push(...f.reasons.slice(0, 2));
  if (kind === 'stun') lines.push('On hit: target is STUNNED (skips next turn).');
  if (kind === 'pierce') {
    const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
    const behind = unitAt(G.units, target.x + dx, target.y + dy);
    lines.push(behind && behind.team === 'enemy' ? 'Pierces through into ' + behind.name + ' behind!' : 'No foe behind the target to pierce.');
  }
  if (f.counter) lines.push('Counter: ' + f.counter.hit + '% to hit you for ' + f.counter.dmg + '.');
  else if (legal.ok) lines.push('No counterattack — they cannot reach you.');
  G.preview = {
    title: unit.name + ' → ' + target.name + ' (' + target.hp + ' HP)',
    big: f.hit + '% · ' + f.dmg + ' dmg' + (f.lethal ? ' · LETHAL' : ''),
    lines: ['Crit ' + f.crit + '% (x1.5 damage)' + (legal.ok ? ' — click to strike' : ''), ...lines].slice(0, 4),
  };
}

// ---- Input ----

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (W / rect.width),
    y: (event.clientY - rect.top) * (H / rect.height),
  };
}

function tileAtPoint(p) {
  const x = Math.floor((p.x - BOARD_X) / TILE);
  const y = Math.floor((p.y - BOARD_Y) / TILE);
  return inBounds(x, y) ? { x, y } : null;
}

function buttonAtPoint(p) {
  return layoutButtons(G).find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) || null;
}

function pressButton(id) {
  if (id.startsWith('diff:')) {
    G.difficulty = DIFFICULTIES.find((d) => d.id === id.slice(5)) || DIFFICULTIES[1];
    sfx.select();
  } else if (id === 'start') {
    sfx.turn();
    startCampaign();
  } else if (id === 'sound') {
    G.muted = !G.muted;
    setMuted(G.muted);
    if (!G.muted) sfx.select();
  } else if (id === 'help') {
    G.help = true;
    sfx.select();
  } else if (id === 'closehelp') {
    G.help = false;
    sfx.select();
  } else if (id === 'attack' && G.active) {
    setMode(G.mode === 'attack' ? null : 'attack');
    if (!G.mode) G.prompt = G.active.name + ' to act: move, attack, ability, or Wait.';
    sfx.select();
  } else if (id === 'ability' && G.active && G.active.cooldown <= 0) {
    setMode(G.mode === 'ability' ? null : 'ability');
    sfx.select();
  } else if (id === 'wait' && G.active) {
    playerWait();
  } else if (id === 'undo') {
    playerUndo();
  } else if (id === 'next') {
    sfx.turn();
    if (G.screen === 'victory') startMap(G.mapIndex + 1);
    else if (G.screen === 'campaign') { G.screen = 'title'; }
    else startMap(G.mapIndex); // defeat: retry
  }
}

function clickTile(x, y) {
  if (G.screen !== 'battle' || G.help || G.phase === 'anim') return;
  const unit = G.active;
  if (!unit || unit.team !== 'hero') return;
  const target = unitAt(G.units, x, y);
  G.cursor = { x, y };

  if (G.mode === 'ability' && unit.ability) {
    const kind = unit.ability.kind;
    if (kind === 'nova' && Math.abs(x - unit.x) + Math.abs(y - unit.y) <= 3) { playerAbility(x, y); return; }
    if (target && abilityTargets(unit).includes(target)) { playerAbility(x, y); return; }
    sfx.denied();
    G.prompt = unit.ability.name + ' cannot target there. ' + unit.ability.blurb;
    return;
  }
  if (target && target.team === 'enemy') {
    if (canAttackFrom(G.map, G.units, unit, unit.x, unit.y, target).ok) { playerAttack(target); return; }
    G.inspect = target;
    const why = canAttackFrom(G.map, G.units, unit, unit.x, unit.y, target).why;
    G.prompt = target.name + ' (' + target.cls + ', ' + target.hp + ' HP): ' + why + '. Move into range first.';
    sfx.denied();
    updatePreview();
    return;
  }
  if (target && target.team === 'hero' && target !== unit) {
    G.inspect = target;
    G.prompt = target.name + ' the ' + target.cls + ' — ' + target.hp + '/' + target.maxHp + ' HP. ' + target.blurb;
    sfx.select();
    return;
  }
  if (G.phase === 'move' && G.reach && G.reach.stops.has(key(x, y)) && !(x === unit.x && y === unit.y)) {
    playerMoveTo(x, y);
    return;
  }
  if (x === unit.x && y === unit.y) {
    G.inspect = unit;
    G.prompt = unit.name + ' holds position. Attack, use ' + (unit.ability ? unit.ability.name : 'an ability') + ', or Wait to guard.';
  }
}

canvas.addEventListener('mousemove', (event) => {
  const p = canvasPoint(event);
  const button = buttonAtPoint(p);
  G.hoverButton = button && !button.disabled ? button.id : null;
  canvas.style.cursor = G.hoverButton ? 'pointer' : 'default';
  const tile = tileAtPoint(p);
  G.hover = tile;
  if (tile) G.cursor = tile;
  G.hoverPath = null;
  if (tile && G.phase === 'move' && G.reach && G.active && G.reach.stops.has(key(tile.x, tile.y))) {
    G.hoverPath = pathTo(G.reach, G.active, tile.x, tile.y);
  }
  const hovered = tile ? unitAt(G.units, tile.x, tile.y) : null;
  if (hovered && G.screen === 'battle') G.inspect = hovered;
  else if (G.active) G.inspect = G.active;
  updatePreview();
});

canvas.addEventListener('click', (event) => {
  const p = canvasPoint(event);
  const button = buttonAtPoint(p);
  if (button && !button.disabled) { pressButton(button.id); return; }
  const tile = tileAtPoint(p);
  if (tile) clickTile(tile.x, tile.y);
});

canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  if (G.mode) { setMode(null); G.prompt = 'Targeting cancelled.'; }
});

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (G.screen === 'title') {
    if (k === 'enter' || k === ' ') { event.preventDefault(); pressButton('start'); }
    if (k === '1' || k === '2' || k === '3') pressButton('diff:' + DIFFICULTIES[Number(k) - 1].id);
    return;
  }
  if (k === 'escape') {
    if (G.help) G.help = false;
    else if (G.mode) { setMode(null); G.prompt = 'Targeting cancelled.'; }
    return;
  }
  if (G.screen !== 'battle') {
    if (k === 'enter') pressButton('next');
    return;
  }
  const cursor = G.cursor || { x: 0, y: 0 };
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    event.preventDefault();
    cursor.x = Math.max(0, Math.min(COLS - 1, cursor.x + moves[k][0]));
    cursor.y = Math.max(0, Math.min(ROWS - 1, cursor.y + moves[k][1]));
    G.cursor = cursor;
    G.hover = { ...cursor };
    G.hoverPath = null;
    if (G.phase === 'move' && G.reach && G.active && G.reach.stops.has(key(cursor.x, cursor.y))) {
      G.hoverPath = pathTo(G.reach, G.active, cursor.x, cursor.y);
    }
    const hovered = unitAt(G.units, cursor.x, cursor.y);
    G.inspect = hovered || G.active;
    updatePreview();
  } else if (k === 'enter') {
    event.preventDefault();
    clickTile(cursor.x, cursor.y);
  } else if (k === ' ' && G.active && G.active.team === 'hero' && G.phase !== 'anim') {
    event.preventDefault();
    playerWait();
  } else if (k === 'u') {
    playerUndo();
  } else if (k === 'q' && G.active && G.active.cooldown <= 0 && G.phase !== 'anim') {
    setMode(G.mode === 'ability' ? null : 'ability');
  } else if (k === 'e' && G.active && G.phase !== 'anim') {
    setMode(G.mode === 'attack' ? null : 'attack');
  } else if (k === 'h') {
    G.help = !G.help;
  } else if (k === 'm') {
    pressButton('sound');
  }
});

// ---- Main loop: tweens, particles, floaters, then one draw. ----

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!G.frozen) {
    G.time += dt;
    for (const tweenItem of [...G.tweens]) {
      tweenItem.elapsed += dt;
      const t = Math.min(1, tweenItem.elapsed / tweenItem.duration);
      tweenItem.apply(t * t * (3 - 2 * t));
      if (t >= 1) {
        G.tweens = G.tweens.filter((item) => item !== tweenItem);
        tweenItem.resolve();
      }
    }
    for (const unit of G.units) {
      unit.flash = Math.max(0, unit.flash - dt * 2.2);
      unit.shake = Math.max(0, unit.shake - dt * 42);
      if (unit.dead) unit.deathT = Math.max(0, unit.deathT - dt * 0.8);
    }
    for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const f of G.floaters) { f.y -= 34 * dt; f.life -= dt; }
    G.floaters = G.floaters.filter((f) => f.life > 0);
  }
  drawGame(ctx, G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- Deterministic screenshot setups (?shot=cover|nova|boss|victory). ----
// Each is a real mid-battle state reached through the same setup code as play,
// frozen so the maker's screenshots are stable between loads.

function place(unit, x, y, hp) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp) unit.hp = hp;
}

function forceActive(unit) {
  G.queue = initiativeOrder(G.units);
  G.queuePos = G.queue.indexOf(unit);
  G.queue.forEach((u, i) => { u.acted = i < G.queuePos; });
  G.active = unit;
  G.inspect = unit;
  unit.guarding = false;
  G.cursor = { x: unit.x, y: unit.y };
}

function setupShot(name) {
  G.frozen = true;
  G.setupMode = true;
  G.time = 2.5;
  if (name === 'title') return;
  if (name === 'cover') {
    startMap(0);
    G.round = 2;
    const [bram, sable, wren, pip, odile] = G.units.filter((u) => u.team === 'hero');
    const foesList = G.units.filter((u) => u.team === 'enemy');
    place(bram, 5, 4, 29); place(sable, 6, 3, 24); place(wren, 4, 1, 23);
    place(pip, 3, 4, 18); place(odile, 2, 5, 25);
    place(foesList[0], 7, 4, 13); place(foesList[1], 7, 5, 20); place(foesList[2], 8, 3, 11);
    place(foesList[3], 7, 2, 18); place(foesList[4], 8, 6, 34);
    log('Sable flanks the Husk at the bridge (+10% hit, +2 dmg).', '#a7f3d0');
    log('Stinger dives on Pip for 7 — Odile, keep him standing!', '#ff8fa3');
    forceActive(wren);
    G.phase = 'move';
    G.reach = reachableTiles(G.map, G.units, wren);
    setMode('attack');
    G.hover = { x: 7, y: 2 };
    G.cursor = { x: 7, y: 2 };
    G.inspect = foesList[3];
    G.prompt = 'Wren on the high hill: teal = move, red brackets = bow range, preview = exact forecast.';
    updatePreview();
  } else if (name === 'nova') {
    G.heroState = G.heroState.map(() => ({ level: 2, hpFrac: 1 }));
    startMap(1);
    G.round = 3;
    G.reinforcementsDone = true;
    const [bram, sable, wren, pip, odile] = G.units.filter((u) => u.team === 'hero');
    const foesList = G.units.filter((u) => u.team === 'enemy');
    place(bram, 4, 4, 31); place(sable, 5, 2, 22); place(wren, 3, 5, 19);
    place(pip, 5, 4, 20); place(odile, 3, 3, 24);
    place(foesList[0], 7, 3, 16); place(foesList[1], 7, 4, 15); place(foesList[2], 7, 5, 36);
    place(foesList[3], 9, 5, 18); place(foesList[4], 8, 6, 20); place(foesList[5], 9, 2, 12);
    // Round-3 reinforcements on the east edge.
    MAPS[1].reinforcements.units.forEach((enemy, i) => {
      G.units.push(makeUnit(enemy.cls, enemy.name, enemy.at[0], enemy.at[1], { id: 'shotreinf' + i }));
    });
    log('Ashen reinforcements pour in from the east!', '#ff8fa3');
    log('Bram holds the ember vent — his next slam hits for +3.', '#a7f3d0');
    forceActive(pip);
    G.phase = 'action';
    G.reach = null;
    setMode('ability');
    G.hover = { x: 7, y: 4 };
    G.cursor = { x: 7, y: 4 };
    G.prompt = 'Pip lines up Ember Nova on three clustered foes — the 3x3 blast also burns survivors.';
    updatePreview();
  } else if (name === 'boss') {
    G.heroState = G.heroState.map(() => ({ level: 3, hpFrac: 1 }));
    startMap(2);
    G.round = 4;
    const [bram, sable, wren, pip, odile] = G.units.filter((u) => u.team === 'hero');
    const foesList = G.units.filter((u) => u.team === 'enemy');
    const wraith = foesList[0];
    place(bram, 7, 3, 24); place(sable, 8, 4, 19); place(wren, 5, 5, 16);
    place(pip, 5, 3, 14); place(odile, 4, 5, 21);
    place(wraith, 8, 3, 21);
    place(foesList[1], 7, 5, 28); place(foesList[2], 9, 1, 12); place(foesList[3], 9, 6, 9);
    place(foesList[4], 7, 2, 8); place(foesList[5], 9, 5, 20);
    wraith.burn = 1;
    log('Ember Nova set the Wraith King burning (-3 each turn).', '#fb8500');
    log('Bram stunned the Brute last round — it loses its turn.', '#cdb4ff');
    forceActive(sable);
    G.phase = 'action';
    G.reach = null;
    setMode('attack');
    G.hover = { x: 8, y: 3 };
    G.cursor = { x: 8, y: 3 };
    G.inspect = wraith;
    G.prompt = 'Sable flanks the Wraith King with Bram — flank bonus, crit chance, and his counter, all previewed.';
    updatePreview();
  } else if (name === 'victory') {
    startMap(0);
    G.round = 5;
    G.stats.kills = 5;
    for (const foe of foes()) { foe.hp = 0; foe.dead = true; foe.deathT = 0; }
    const [bram, sable, wren, pip, odile] = G.units.filter((u) => u.team === 'hero');
    place(bram, 7, 4, 27); place(sable, 8, 3, 22); place(wren, 6, 2, 23);
    place(pip, 6, 5, 15); place(odile, 5, 4, 25);
    log('Sable fells the last Husk — the ford is ours!', '#a7f3d0');
    checkBattleEnd();
  }
  G.banner = null;
  G.setupMode = false;
}

const shot = params.get('shot');
if (shot) setupShot(shot);

// Test/inspection handle (also handy for curious players in devtools).
window.__emberfall = { G, clickTile, pressButton, startCampaign, startMap, setMode };
