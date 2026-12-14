// Emberfall Tactics — all canvas drawing: board, terrain, unit silhouettes,
// overlays, turn-order strip, side panel with damage preview, title and end screens.
// The renderer only reads game state; it never changes it.

import { COLS, ROWS, TILE, BOARD_X, BOARD_Y, TERRAIN, DIFFICULTIES } from './data.js';
import { key, terrainAt, living } from './rules.js';

export const W = 1280;
export const H = 800;
export const PANEL_X = 840;
export const PANEL_W = 416;

const INK = '#eef1ff';
const MUTED = '#a7b0d0';
const GOLD = '#f2b134';
const TEAL = '#2ec4b6';
const RED = '#ef6461';
const PANEL = '#1d2338';
const PANEL_EDGE = '#3d4670';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = PANEL) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = '600', font = 'system-ui, sans-serif') {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px ' + font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxWidth, size, color, lineHeight = size + 5, weight = '500') {
  ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
  const words = String(str).split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, yy, size, color, 'left', weight);
      line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, 'left', weight);
  return yy + lineHeight;
}

// Deterministic per-tile speckle so the board texture never flickers between frames.
function hash(x, y, i) {
  let h = (x * 374761393 + y * 668265263 + i * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

const TILE_COLORS = {
  '.': ['#4a7c59', '#43704f'], '=': ['#b09a6a', '#a68e5f'], 'F': ['#2f5d3a', '#2a5434'],
  'H': ['#8a8f4d', '#7d8245'], 'R': ['#6b6f7a', '#61656f'], 'E': ['#5a2d2d', '#522828'],
  '~': ['#2b6cb0', '#27639f'], 'B': ['#8b6f47', '#7d6440'],
};

function drawTerrainTile(ctx, G, x, y) {
  const ch = G.map.rows[y][x];
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const colors = TILE_COLORS[ch];
  ctx.fillStyle = colors[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  // Speckle texture.
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(px + 6 + hash(x, y, i) * (TILE - 12), py + 6 + hash(y, x, i + 9) * (TILE - 12), 3, 3);
  }
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'F') {
    for (const [ox, oy, s] of [[-16, 8, 0.8], [14, 10, 0.95], [0, -10, 1.1]]) {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(cx + ox - 3, cy + oy + 8 * s, 6, 12 * s);
      ctx.fillStyle = '#1e4628';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 26 * s);
      ctx.lineTo(cx + ox - 16 * s, cy + oy + 12 * s);
      ctx.lineTo(cx + ox + 16 * s, cy + oy + 12 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2e6b3e';
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - 26 * s);
      ctx.lineTo(cx + ox - 10 * s, cy + oy + 2 * s);
      ctx.lineTo(cx + ox + 10 * s, cy + oy + 2 * s);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'H') {
    ctx.fillStyle = 'rgba(90,70,40,0.55)';
    ctx.beginPath();
    ctx.moveTo(px + 8, py + TILE - 12);
    ctx.lineTo(cx, py + 14);
    ctx.lineTo(px + TILE - 8, py + TILE - 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9d3a5';
    ctx.beginPath();
    ctx.moveTo(cx - 9, py + 26); ctx.lineTo(cx, py + 14); ctx.lineTo(cx + 9, py + 26);
    ctx.lineTo(cx + 3, py + 30); ctx.lineTo(cx - 3, py + 30);
    ctx.closePath(); ctx.fill();
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(190,227,248,0.65)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20;
      const off = Math.sin(G.time * 1.6 + x * 1.3 + i * 2) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 8 + off, wy);
      ctx.quadraticCurveTo(px + 24 + off, wy - 6, px + 40 + off, wy);
      ctx.quadraticCurveTo(px + 54 + off, wy + 6, px + 66 + off, wy);
      ctx.stroke();
    }
  } else if (ch === 'B') {
    ctx.fillStyle = '#a07d52';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 4, py + 6 + i * 17, TILE - 8, 12);
    ctx.fillStyle = '#6d5433';
    ctx.fillRect(px + 2, py + 2, TILE - 4, 5);
    ctx.fillRect(px + 2, py + TILE - 7, TILE - 4, 5);
  } else if (ch === 'R') {
    ctx.fillStyle = '#9aa0ad';
    ctx.fillRect(px + 10, py + 18, 12, 42);
    ctx.fillRect(px + TILE - 24, py + 26, 12, 34);
    ctx.fillStyle = '#7c828e';
    ctx.fillRect(px + 6, py + 12, 20, 9);
    ctx.fillRect(px + TILE - 28, py + 20, 20, 9);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(px + 28, py + TILE - 16, 18, 8);
  } else if (ch === 'E') {
    const pulse = 0.75 + Math.sin(G.time * 3 + x + y * 2) * 0.25;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
    grad.addColorStop(0, 'rgba(255,190,80,' + (0.95 * pulse) + ')');
    grad.addColorStop(0.45, 'rgba(239,100,60,' + (0.75 * pulse) + ')');
    grad.addColorStop(1, 'rgba(120,30,20,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166';
    for (let i = 0; i < 4; i++) {
      const a = hash(x, y, i + 20) * Math.PI * 2;
      const r = 8 + hash(y, x, i + 30) * 16;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === '=') {
    ctx.strokeStyle = 'rgba(90,70,40,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.moveTo(px, cy); ctx.lineTo(px + TILE, cy); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = 'rgba(10,14,24,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---- Unit figures: one distinct silhouette per class, drawn with plain paths. ----
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const c = unit.color, a = unit.accent;
  const hero = unit.team === 'hero';
  const skin = hero ? '#f2c99a' : '#c9cedb';
  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(0, 26, 20, 6.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hero ? TEAL : RED;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 26, 21, 7.5, 0, 0, Math.PI * 2); ctx.stroke();

  const body = (w, h, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 26);
    ctx.lineTo(-w / 2 + 4, 26 - h);
    ctx.quadraticCurveTo(0, 20 - h, w / 2 - 4, 26 - h);
    ctx.lineTo(w / 2, 26);
    ctx.closePath(); ctx.fill();
  };
  const head = (y = -16, r = 9, fill = skin) => {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(0, y, r, 0, Math.PI * 2); ctx.fill();
  };
  const eyes = (y = -16, color = '#1c2030') => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(-3.4, y, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(3.4, y, 1.5, 0, Math.PI * 2); ctx.fill();
  };

  switch (unit.shape) {
    case 'warden': {
      body(38, 40, c); head(-18, 9.5);
      ctx.fillStyle = '#b8c4d4'; // helm
      ctx.beginPath(); ctx.arc(0, -20, 10.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = RED; // plume
      ctx.beginPath(); ctx.ellipse(0, -32, 4, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dfe9f5'; // tower shield
      roundRect(ctx, -17, -8, 34, 36, 7); ctx.fill();
      ctx.strokeStyle = '#7d8aa0'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = c;
      ctx.fillRect(-3, -3, 6, 26); ctx.fillRect(-11, 5, 22, 6);
      eyes(-19);
      break;
    }
    case 'lancer': {
      ctx.fillStyle = '#9c6644'; // cape
      ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(-24, 26); ctx.lineTo(-4, 26); ctx.closePath(); ctx.fill();
      body(26, 42, c); head(-19, 9);
      ctx.fillStyle = a; // pointed helm
      ctx.beginPath(); ctx.moveTo(-9, -22); ctx.lineTo(0, -38); ctx.lineTo(9, -22); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8b6f47'; ctx.lineWidth = 4; // spear
      ctx.beginPath(); ctx.moveTo(12, 24); ctx.lineTo(24, -34); ctx.stroke();
      ctx.fillStyle = '#e8ecf4';
      ctx.beginPath(); ctx.moveTo(24, -44); ctx.lineTo(19, -30); ctx.lineTo(29, -30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = RED; // pennant
      ctx.beginPath(); ctx.moveTo(23, -30); ctx.lineTo(36, -25); ctx.lineTo(23, -19); ctx.closePath(); ctx.fill();
      eyes(-19);
      break;
    }
    case 'archer': {
      body(28, 40, c);
      ctx.fillStyle = '#386641'; // hood
      ctx.beginPath(); ctx.moveTo(-11, -8); ctx.quadraticCurveTo(0, -36, 12, -10); ctx.lineTo(7, -4); ctx.lineTo(-7, -4); ctx.closePath(); ctx.fill();
      head(-15, 8); eyes(-15);
      ctx.strokeStyle = '#7f5539'; ctx.lineWidth = 4; // bow
      ctx.beginPath(); ctx.arc(16, 2, 19, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 1.6;
      const bx = 16 + Math.cos(1.25) * 19, by = 2 + Math.sin(1.25) * 19;
      ctx.beginPath(); ctx.moveTo(bx, 2 - (by - 2)); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = '#d9c9a3'; ctx.lineWidth = 2.5; // arrow
      ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(30, 2); ctx.stroke();
      break;
    }
    case 'pyreling': {
      body(30, 38, c); head(-15, 8.5);
      ctx.fillStyle = '#7f1d1d'; // tall hat
      ctx.beginPath(); ctx.moveTo(-12, -19); ctx.lineTo(3, -46); ctx.lineTo(12, -19); ctx.closePath(); ctx.fill();
      ctx.fillStyle = GOLD; ctx.fillRect(-13, -21, 26, 5);
      ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 4; // staff
      ctx.beginPath(); ctx.moveTo(15, 26); ctx.lineTo(19, -22); ctx.stroke();
      const fl = ctx.createRadialGradient(19, -28, 1, 19, -28, 13);
      fl.addColorStop(0, '#fff3b0'); fl.addColorStop(0.5, '#fb8500'); fl.addColorStop(1, 'rgba(239,100,60,0)');
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.arc(19, -28, 13, 0, Math.PI * 2); ctx.fill();
      eyes(-15);
      break;
    }
    case 'mender': {
      body(30, 42, c); head(-17, 8.5);
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; // halo
      ctx.beginPath(); ctx.ellipse(0, -31, 10, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = a; // stole
      ctx.fillRect(-4, -8, 8, 30);
      ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 4; // lantern staff
      ctx.beginPath(); ctx.moveTo(16, 26); ctx.lineTo(16, -24); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      roundRect(ctx, 9, -34, 14, 16, 3); ctx.fill();
      ctx.strokeStyle = '#8b6f47'; ctx.lineWidth = 2; ctx.stroke();
      eyes(-17);
      break;
    }
    case 'husk': {
      body(30, 34, '#5c677d');
      ctx.fillStyle = '#454f63'; // tattered hood
      ctx.beginPath(); ctx.moveTo(-12, -4); ctx.quadraticCurveTo(-2, -34, 13, -8); ctx.lineTo(8, -2); ctx.lineTo(-8, -2); ctx.closePath(); ctx.fill();
      head(-13, 8, '#aab3c5');
      eyes(-13, '#ffb703');
      ctx.strokeStyle = '#aab3c5'; ctx.lineWidth = 3; // claws
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(s * 14, 12 + i * 4); ctx.lineTo(s * 23, 16 + i * 4); ctx.stroke();
      }
      break;
    }
    case 'stinger': {
      ctx.fillStyle = 'rgba(230,220,255,0.55)'; // wings
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(s * 17, -14, 15, 6, s * -0.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = c; // striped abdomen
      ctx.beginPath(); ctx.ellipse(0, 10, 14, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3c096c';
      ctx.fillRect(-13, 4, 26, 5); ctx.fillRect(-11, 15, 22, 5);
      ctx.fillStyle = '#e8ecf4'; // sting
      ctx.beginPath(); ctx.moveTo(-4, 26); ctx.lineTo(0, 38); ctx.lineTo(4, 26); ctx.closePath(); ctx.fill();
      head(-14, 9, '#e0aaff'); eyes(-14, '#240046');
      ctx.strokeStyle = '#3c096c'; ctx.lineWidth = 2.5; // antennae
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 4, -21); ctx.quadraticCurveTo(s * 12, -30, s * 16, -26); ctx.stroke(); }
      break;
    }
    case 'brute': {
      body(46, 46, c);
      ctx.fillStyle = '#8d3b3d'; // shoulder pads
      ctx.beginPath(); ctx.arc(-21, -12, 11, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(21, -12, 11, 0, Math.PI * 2); ctx.fill();
      head(-20, 10, '#d8b4a0');
      ctx.strokeStyle = '#e8dcc8'; ctx.lineWidth = 4.5; // horns
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 8, -27); ctx.quadraticCurveTo(s * 20, -34, s * 22, -22); ctx.stroke(); }
      eyes(-20, '#ffb703');
      ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 2.2; // ember cracks
      ctx.beginPath(); ctx.moveTo(-8, 2); ctx.lineTo(-2, 12); ctx.lineTo(-9, 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(4, 10); ctx.lineTo(11, 20); ctx.stroke();
      ctx.fillStyle = '#d8b4a0'; // fists
      ctx.beginPath(); ctx.arc(-25, 18, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(25, 18, 9, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'spitter': {
      body(32, 36, c);
      ctx.fillStyle = '#90b86a'; // acid sac
      ctx.beginPath(); ctx.ellipse(0, 8, 15, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(220,255,170,0.8)';
      for (const [ox, oy] of [[-6, 2], [5, 10], [-2, 17]]) { ctx.beginPath(); ctx.arc(ox, oy, 3.4, 0, Math.PI * 2); ctx.fill(); }
      head(-16, 9, '#b7d99a');
      ctx.fillStyle = '#386641'; // tube mouth
      ctx.beginPath(); ctx.ellipse(0, -10, 5, 7, 0, 0, Math.PI * 2); ctx.fill();
      eyes(-19, '#1b4332');
      break;
    }
    case 'wraith': {
      ctx.fillStyle = '#3c096c'; // jagged cloak
      ctx.beginPath();
      ctx.moveTo(-17, 28); ctx.lineTo(-13, -14); ctx.quadraticCurveTo(0, -26, 13, -14); ctx.lineTo(17, 28);
      ctx.lineTo(9, 20); ctx.lineTo(3, 28); ctx.lineTo(-3, 20); ctx.lineTo(-9, 28);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.stroke();
      head(-19, 9, '#e6e0f5');
      eyes(-19, '#c77dff');
      ctx.fillStyle = GOLD; // crown
      ctx.beginPath();
      ctx.moveTo(-10, -26); ctx.lineTo(-10, -36); ctx.lineTo(-4, -29); ctx.lineTo(0, -39);
      ctx.lineTo(4, -29); ctx.lineTo(10, -36); ctx.lineTo(10, -26);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 3.5; // soul blade
      ctx.beginPath(); ctx.moveTo(15, 22); ctx.lineTo(27, -18); ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(11, 16); ctx.lineTo(20, 20); ctx.stroke();
      break;
    }
    default: body(30, 40, c); head(); eyes();
  }
  ctx.restore();
}

// ---- Button geometry: one source of truth for drawing and mouse hit-tests. ----
export function layoutButtons(G) {
  const buttons = [];
  if (G.screen === 'title') {
    DIFFICULTIES.forEach((d, i) => buttons.push({
      id: 'diff:' + d.id, x: 290 + i * 240, y: 548, w: 220, h: 86,
      label: d.name, sub: d.blurb, active: G.difficulty.id === d.id,
    }));
    buttons.push({ id: 'start', x: 490, y: 664, w: 300, h: 64, label: 'Begin the Campaign', sub: '3 maps · 5 heroes · 1 Wraith King', primary: true });
    return buttons;
  }
  buttons.push({ id: 'sound', x: 1052, y: 12, w: 96, h: 40, label: G.muted ? 'Sound: Off' : 'Sound: On' });
  buttons.push({ id: 'help', x: 1158, y: 12, w: 98, h: 40, label: 'How to Play' });
  if (G.screen === 'battle') {
    const active = G.active;
    const playerTurn = active && active.team === 'hero' && G.phase !== 'anim' && G.phase !== 'over';
    const bw = (PANEL_W - 36) / 2;
    buttons.push({ id: 'attack', x: PANEL_X + 12, y: 392, w: bw, h: 52, label: 'Attack', sub: active ? 'Range ' + active.minRange + '-' + active.maxRange : '', disabled: !playerTurn, active: G.mode === 'attack' });
    buttons.push({
      id: 'ability', x: PANEL_X + 24 + bw, y: 392, w: bw, h: 52,
      label: active && active.ability ? active.ability.name : 'Ability',
      sub: active && active.cooldown > 0 ? 'Cooldown ' + active.cooldown : 'Ready',
      disabled: !playerTurn || !active.ability || active.cooldown > 0, active: G.mode === 'ability',
    });
    buttons.push({ id: 'wait', x: PANEL_X + 12, y: 452, w: bw, h: 44, label: 'Wait / Guard', sub: 'End turn, halve damage', disabled: !playerTurn });
    buttons.push({ id: 'undo', x: PANEL_X + 24 + bw, y: 452, w: bw, h: 44, label: 'Undo Move', sub: 'Before attacking', disabled: !playerTurn || !G.canUndo });
  }
  if (G.screen === 'victory' || G.screen === 'defeat' || G.screen === 'campaign') {
    buttons.push({ id: 'next', x: 500, y: 560, w: 280, h: 60, primary: true,
      label: G.screen === 'victory' ? 'March to the Next Map' : G.screen === 'campaign' ? 'Play Again' : 'Retry this Map',
      sub: G.screen === 'defeat' ? 'Heroes restored to full strength' : '' });
  }
  if (G.help) buttons.push({ id: 'closehelp', x: 540, y: 640, w: 200, h: 50, label: 'Back to Battle', primary: true });
  return buttons;
}

function drawButton(ctx, b, hoverId) {
  const hover = hoverId === b.id && !b.disabled;
  ctx.save();
  if (b.disabled) ctx.globalAlpha = 0.42;
  ctx.fillStyle = b.primary ? '#b7791f' : b.active ? '#14532d' : hover ? '#2b3352' : '#242c47';
  roundRect(ctx, b.x, b.y, b.w, b.h, 11);
  ctx.fill();
  ctx.strokeStyle = b.active ? TEAL : b.primary ? GOLD : PANEL_EDGE;
  ctx.lineWidth = b.active || b.primary ? 2.5 : 1.5;
  ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + (b.sub ? b.h / 2 - 11 : b.h / 2), b.h > 70 ? 21 : 17, INK, 'center', '800');
  if (b.sub) {
    ctx.font = '500 12.5px system-ui, sans-serif';
    const lines = [];
    let line = '';
    for (const word of b.sub.split(' ')) {
      if (ctx.measureText(line + ' ' + word).width > b.w - 18 && line) { lines.push(line); line = word; }
      else line = line ? line + ' ' + word : word;
    }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((l, i) => text(ctx, l, b.x + b.w / 2, b.y + b.h / 2 + 12 + i * 15, 12.5, b.primary ? '#ffe9bd' : MUTED, 'center', '500'));
  }
  ctx.restore();
}

function hpBar(ctx, x, y, w, unit, h = 9) {
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(8,10,18,0.75)';
  roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#57cc5e' : frac > 0.25 ? '#f2b134' : '#ef6461';
  if (frac > 0) { roundRect(ctx, x + 1, y + 1, Math.max(4, (w - 2) * frac), h - 2, (h - 2) / 2); ctx.fill(); }
}

function drawBoard(ctx, G) {
  // Board frame + coordinate-free clean grid.
  ctx.fillStyle = '#10142a';
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 14); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2; ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, G, x, y);

  const active = G.active;
  // Move-range overlay: translucent teal wash + centre dot, terrain stays readable.
  if (G.reach && active && active.team === 'hero' && G.phase === 'move') {
    for (const tile of G.reach.stops.values()) {
      const px = BOARD_X + tile.x * TILE, py = BOARD_Y + tile.y * TILE;
      ctx.fillStyle = 'rgba(46,196,182,0.40)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = 'rgba(220,255,250,0.85)';
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Weapon-range diamond: a faint red tint so range reads at a glance.
  if (G.mode === 'attack' && G.rangeTiles && G.rangeTiles.size) {
    for (const k of G.rangeTiles) {
      const [x, y] = k.split(',').map(Number);
      const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
      ctx.fillStyle = 'rgba(239,100,97,0.14)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.fillStyle = 'rgba(255,150,150,0.8)';
      ctx.beginPath(); ctx.arc(px + TILE - 11, py + 11, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Attack / ability range: red corner ticks only, never a wash that hides the board.
  if (G.targetTiles && G.targetTiles.size) {
    ctx.strokeStyle = G.mode === 'ability' ? GOLD : RED;
    ctx.lineWidth = 3.5;
    for (const k of G.targetTiles) {
      const [x, y] = k.split(',').map(Number);
      const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE, L = 15;
      for (const [cx, cy, sx, sy] of [[px + 3, py + 3, 1, 1], [px + TILE - 3, py + 3, -1, 1], [px + 3, py + TILE - 3, 1, -1], [px + TILE - 3, py + TILE - 3, -1, -1]]) {
        ctx.beginPath(); ctx.moveTo(cx + sx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * L); ctx.stroke();
      }
    }
  }
  // Area-of-effect preview (Ember Nova) and pierce line.
  if (G.aoeTiles) {
    for (const t of G.aoeTiles) {
      const px = BOARD_X + t.x * TILE, py = BOARD_Y + t.y * TILE;
      ctx.fillStyle = 'rgba(251,133,0,0.42)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 2.5;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }
  }
  // Hovered move path with step pips.
  if (G.hoverPath && G.hoverPath.length) {
    ctx.strokeStyle = '#eafffb'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(BOARD_X + active.x * TILE + TILE / 2, BOARD_Y + active.y * TILE + TILE / 2);
    for (const step of G.hoverPath) ctx.lineTo(BOARD_X + step.x * TILE + TILE / 2, BOARD_Y + step.y * TILE + TILE / 2);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    for (const step of G.hoverPath) {
      ctx.beginPath(); ctx.arc(BOARD_X + step.x * TILE + TILE / 2, BOARD_Y + step.y * TILE + TILE / 2, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Cursor / hover frame.
  const cursor = G.cursor || G.hover;
  if (cursor) {
    const px = BOARD_X + cursor.x * TILE, py = BOARD_Y + cursor.y * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    roundRect(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 8); ctx.stroke();
  }
  // Units, back row first so overlaps read correctly.
  const sorted = [...G.units].sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    if (unit.dead && unit.deathT <= 0) continue;
    const cx = BOARD_X + unit.px * TILE + TILE / 2 + (unit.shake ? (Math.random() - 0.5) * unit.shake : 0);
    const cy = BOARD_Y + unit.py * TILE + TILE / 2 + 4;
    const isActive = active && unit.id === active.id && G.screen === 'battle';
    if (isActive) {
      const bob = Math.sin(G.time * 5) * 4;
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy - 52 + bob); ctx.lineTo(cx + 11, cy - 52 + bob); ctx.lineTo(cx, cy - 38 + bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(242,177,52,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy + 26, 26, 9, 0, 0, Math.PI * 2); ctx.stroke();
    }
    const alpha = unit.dead ? Math.max(0, unit.deathT) : unit.acted && !isActive ? 0.55 : 1;
    drawUnitFigure(ctx, unit, cx, cy, unit.boss ? 1.18 : 1, alpha);
    if (unit.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.75, unit.flash) + ')';
      ctx.beginPath(); ctx.arc(cx, cy - 6, 27, 0, Math.PI * 2); ctx.fill();
    }
    if (!unit.dead) {
      hpBar(ctx, cx - 24, cy + 32, 48, unit, 8);
      text(ctx, String(Math.max(0, unit.hp)), cx + 30, cy + 36, 13, '#ffffff', 'left', '800');
      if (unit.stunned) text(ctx, 'Z z', cx + 18, cy - 34, 15, '#cdb4ff', 'left', '800');
      if (unit.burn > 0) text(ctx, '🔥', cx - 26, cy - 32, 15, '#ffb703', 'center');
      if (unit.guarding) text(ctx, '🛡', cx - 26, cy - 14, 14, '#a9d6ff', 'center');
      if (unit.boss) text(ctx, '♛ BOSS', cx, cy - 48, 13, GOLD, 'center', '800');
    }
  }
  // Projectiles, particles, floating combat text.
  for (const p of G.projectiles) {
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = '800 ' + f.size + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,12,22,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }
}

function drawTopBar(ctx, G) {
  ctx.fillStyle = '#171d33';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(38, 32, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath(); ctx.moveTo(38, 12); ctx.quadraticCurveTo(48, 28, 38, 40); ctx.quadraticCurveTo(28, 28, 38, 12); ctx.fill();
  text(ctx, 'EMBERFALL TACTICS', 62, 25, 24, INK, 'left', '800', 'Georgia, serif');
  text(ctx, G.map.name + '  ·  ' + G.difficulty.name, 62, 48, 14, MUTED, 'left', '600');
  const heroes = living(G.units).filter((u) => u.team === 'hero').length;
  const foes = living(G.units).filter((u) => u.team === 'enemy').length;
  text(ctx, 'ROUND ' + G.round, 560, 32, 22, GOLD, 'center', '800');
  text(ctx, 'Heroes ' + heroes + '  vs  Ashen Court ' + foes, 760, 32, 17, INK, 'center', '700');
}

function drawTurnOrder(ctx, G) {
  panel(ctx, BOARD_X - 8, 70, COLS * TILE + 16, 50, '#171d33');
  text(ctx, 'TURN ORDER →', BOARD_X + 4, 95, 14, GOLD, 'left', '800');
  let x = BOARD_X + 118;
  G.queue.forEach((unit, i) => {
    const isActive = G.active && unit.id === G.active.id;
    const done = i < G.queuePos || unit.hp <= 0;
    ctx.save();
    if (done && !isActive) ctx.globalAlpha = 0.35;
    ctx.fillStyle = isActive ? '#3a2f14' : '#242c47';
    roundRect(ctx, x, 76, 52, 38, 9); ctx.fill();
    ctx.strokeStyle = isActive ? GOLD : unit.team === 'hero' ? TEAL : RED;
    ctx.lineWidth = isActive ? 3 : 1.8; ctx.stroke();
    drawUnitFigure(ctx, unit, x + 15, 92, 0.5);
    text(ctx, unit.name.slice(0, 4), x + 39, 88, 10.5, INK, 'center', '700');
    hpBar(ctx, x + 29, 99, 19, unit, 5);
    ctx.restore();
    x += 57;
  });
}

function drawSidePanel(ctx, G) {
  panel(ctx, PANEL_X, BOARD_Y - 8, PANEL_W, ROWS * TILE + 16);
  const x = PANEL_X + 16, w = PANEL_W - 32;
  // Objective.
  ctx.fillStyle = '#2a2140';
  roundRect(ctx, PANEL_X + 10, BOARD_Y + 2, PANEL_W - 20, 54, 10); ctx.fill();
  ctx.strokeStyle = '#6d5ba8'; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, 'OBJECTIVE', x, BOARD_Y + 17, 12.5, '#cdb4ff', 'left', '800');
  wrap(ctx, G.map.objective, x, BOARD_Y + 37, w, 16.5, INK, 19, '700');

  // Active / inspected unit card.
  const unit = G.inspect || G.active;
  const cy = BOARD_Y + 66;
  if (unit) {
    ctx.fillStyle = unit.team === 'hero' ? '#17352f' : '#3a1f28';
    roundRect(ctx, PANEL_X + 10, cy, PANEL_W - 20, 132, 10); ctx.fill();
    ctx.strokeStyle = unit.team === 'hero' ? TEAL : RED; ctx.lineWidth = 1.8; ctx.stroke();
    drawUnitFigure(ctx, unit, PANEL_X + 52, cy + 58, 1.25);
    text(ctx, unit.name + (unit.team === 'hero' ? '  Lv ' + unit.level : ''), PANEL_X + 96, cy + 24, 23, INK, 'left', '800');
    text(ctx, (unit.boss ? '♛ ' : '') + unitClassName(unit) + (unit.team === 'hero' ? ' · Hero' : ' · Ashen Court'), PANEL_X + 96, cy + 48, 14.5, MUTED, 'left', '600');
    hpBar(ctx, PANEL_X + 96, cy + 60, 200, unit, 13);
    text(ctx, Math.max(0, unit.hp) + ' / ' + unit.maxHp + ' HP', PANEL_X + 306, cy + 67, 15, INK, 'left', '800');
    const stats = [
      ['MOV', unit.move], ['ATK', unit.atk], ['DEF', unit.def],
      ['RNG', unit.minRange + '-' + unit.maxRange], ['SPD', unit.speed],
    ];
    stats.forEach(([label, value], i) => {
      const sx = PANEL_X + 96 + i * 62;
      text(ctx, label, sx, cy + 90, 11.5, MUTED, 'left', '800');
      text(ctx, String(value), sx, cy + 108, 19, INK, 'left', '800');
    });
    const status = [
      unit.stunned ? 'STUNNED' : '', unit.burn ? 'BURNING ' + unit.burn : '',
      unit.guarding ? 'GUARDING' : '', unit.cooldown ? 'Ability in ' + unit.cooldown : '',
    ].filter(Boolean).join('  ·  ');
    text(ctx, status || unit.blurb, x, cy + 124, 12.5, status ? GOLD : MUTED, 'left', '600');
  }

  // Ability card for the active hero: name, effect and cooldown at a glance.
  if (G.active && G.active.team === 'hero' && G.active.ability) {
    ctx.fillStyle = '#241d3d';
    roundRect(ctx, PANEL_X + 10, 334, PANEL_W - 20, 50, 10); ctx.fill();
    ctx.strokeStyle = '#6d5ba8'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, '✦ ' + G.active.ability.name + (G.active.cooldown > 0 ? '  (cooldown ' + G.active.cooldown + ')' : '  (ready)'), x, 349, 15, '#cdb4ff', 'left', '800');
    text(ctx, G.active.ability.blurb, x, 370, 12.5, MUTED, 'left', '500');
  }

  for (const b of layoutButtons(G).filter((btn) => ['attack', 'ability', 'wait', 'undo'].includes(btn.id))) {
    drawButton(ctx, b, G.hoverButton);
  }

  // Damage preview, or terrain/unit inspection when no target is hovered.
  const py = 512;
  ctx.fillStyle = G.preview ? '#33270f' : '#1a2036';
  roundRect(ctx, PANEL_X + 10, py, PANEL_W - 20, 104, 10); ctx.fill();
  ctx.strokeStyle = G.preview ? GOLD : PANEL_EDGE; ctx.lineWidth = 1.8; ctx.stroke();
  if (G.preview) {
    text(ctx, G.preview.title, x, py + 18, 16, GOLD, 'left', '800');
    text(ctx, G.preview.big, PANEL_X + PANEL_W - 16, py + 18, 17, INK, 'right', '800');
    let ly = py + 40;
    for (const line of G.preview.lines.slice(0, 4)) {
      text(ctx, line, x, ly, 13.5, line.startsWith('Counter') ? RED : MUTED, 'left', '600');
      ly += 17;
    }
  } else if (G.hover) {
    const t = terrainAt(G.map, G.hover.x, G.hover.y);
    text(ctx, 'Terrain · ' + t.name, x, py + 20, 16, INK, 'left', '800');
    wrap(ctx, t.blurb, x, py + 44, w, 14, MUTED, 18);
    text(ctx, 'Hover a foe while attacking to preview hit, damage and counter.', x, py + 88, 12.5, MUTED, 'left', '500');
  } else {
    text(ctx, 'Campaign progress', x, py + 20, 16, INK, 'left', '800');
    wrap(ctx, 'Map ' + (G.mapIndex + 1) + ' of 3 · ' + G.difficulty.name + ' · Foes felled so far: ' + G.stats.kills + '. Heroes level up between maps.', x, py + 46, w, 14, MUTED, 19);
  }

  // Battle log.
  const ly0 = 626;
  text(ctx, 'BATTLE LOG', x, ly0, 12.5, GOLD, 'left', '800');
  G.log.slice(-4).forEach((entry, i) => {
    ctx.font = '500 13px system-ui, sans-serif';
    let line = entry.text;
    while (ctx.measureText(line).width > w && line.length > 8) line = line.slice(0, -2);
    if (line !== entry.text) line += '…';
    text(ctx, line, x, ly0 + 20 + i * 17, 13, entry.color || MUTED, 'left', '500');
  });
}

function unitClassName(unit) {
  return { warden: 'Warden', lancer: 'Lancer', archer: 'Archer', pyreling: 'Pyreling', mender: 'Mender',
    husk: 'Husk', stinger: 'Stinger', brute: 'Cinder Brute', spitter: 'Spitter', wraith: 'Wraith King' }[unit.cls] || unit.cls;
}

function drawPromptBar(ctx, G) {
  ctx.fillStyle = '#171d33';
  ctx.fillRect(0, 716, W, 84);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 716, W, 2);
  text(ctx, G.prompt || '', 28, 744, 20, INK, 'left', '700');
  text(ctx, 'Mouse: move / target  ·  Arrows/WASD + Enter  ·  Esc: cancel  ·  Space: wait  ·  U: undo  ·  Q: ability', 28, 774, 13.5, MUTED, 'left', '500');
  if (G.active && G.active.ability) {
    text(ctx, 'Terrain: forest/ruin = cover · hill = +range · ember = +dmg, burns', W - 28, 774, 13, '#cdb4ff', 'right', '600');
  }
}

function drawBanner(ctx, G) {
  if (!G.banner || G.time > G.banner.until) return;
  const remain = G.banner.until - G.time;
  ctx.save();
  ctx.globalAlpha = Math.min(1, remain * 2);
  ctx.fillStyle = 'rgba(12,14,26,0.82)';
  roundRect(ctx, 180, 330, 500, 104, 16); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, G.banner.title, 430, 368, 34, GOLD, 'center', '800', 'Georgia, serif');
  text(ctx, G.banner.sub || '', 430, 404, 16, INK, 'center', '600');
  ctx.restore();
}

function drawHelp(ctx, G) {
  ctx.fillStyle = 'rgba(8,10,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 90, 700, 620, '#1d2338');
  text(ctx, 'How to Play Emberfall Tactics', 640, 132, 30, GOLD, 'center', '800', 'Georgia, serif');
  const lines = [
    ['Turn order', 'Units act one at a time, fastest first (see the strip above the board). On a hero\'s turn: move (teal tiles), then attack or use an ability — or Wait to Guard and halve incoming damage.'],
    ['Terrain matters', 'Pinewood and ruins give cover and block arrows. Hills add hit, damage and bow range. Ember vents add +3 damage but burn you. Rivers are impassable except at bridges.'],
    ['Positioning', 'Flanking (an ally beside your target) grants +10% hit, +2 damage, +10% crit. Entering a tile next to an enemy costs +2 movement (zone of control). Defenders counterattack at half strength if they can reach you.'],
    ['Abilities', 'Aegis Slam stuns · Piercing Charge hits through · Sky Volley ignores cover · Ember Nova blasts 3x3 and burns (friendly fire!) · Lantern Mend heals and cleanses. Each has a cooldown.'],
    ['Preview everything', 'Hover a foe to see exact hit %, damage, crit, counterattack and every modifier before you commit. Undo Move is free until you attack.'],
    ['Campaign', 'Win 3 maps. Heroes level up between maps and recover half their HP. On the final map, only the Wraith King must fall.'],
  ];
  let y = 176;
  for (const [head, body] of lines) {
    text(ctx, head, 330, y, 17, TEAL, 'left', '800');
    y = wrap(ctx, body, 330, y + 22, 620, 14.5, INK, 19) + 12;
  }
  for (const b of layoutButtons(G).filter((btn) => btn.id === 'closehelp')) drawButton(ctx, b, G.hoverButton);
}

function drawTitle(ctx, G) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b1f3b'); sky.addColorStop(0.55, '#3b2a52'); sky.addColorStop(1, '#7a3b2e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // Stars, moon, distant pines and the lantern road.
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 90; i++) ctx.fillRect(hash(i, 3, 1) * W, hash(3, i, 2) * 300, 2, 2);
  ctx.fillStyle = '#f6e8c8';
  ctx.beginPath(); ctx.arc(1120, 110, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241a3d';
  ctx.beginPath(); ctx.arc(1098, 96, 40, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#191233';
  ctx.beginPath(); ctx.moveTo(0, 520);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 470 + Math.sin(x * 0.01) * 36);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#120e26';
  for (let i = 0; i < 26; i++) {
    const x = i * 52 + hash(i, 7, 1) * 20, hgt = 90 + hash(7, i, 2) * 90;
    ctx.beginPath(); ctx.moveTo(x, 560 - hgt); ctx.lineTo(x - 24, 560); ctx.lineTo(x + 24, 560); ctx.closePath(); ctx.fill();
  }
  // Lanterns along the road.
  for (let i = 0; i < 7; i++) {
    const x = 120 + i * 175, y = 600 + Math.sin(i * 1.4) * 14;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 44);
    glow.addColorStop(0, 'rgba(255,209,102,0.95)'); glow.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 44, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166'; roundRect(ctx, x - 6, y - 9, 12, 18, 3); ctx.fill();
  }
  text(ctx, 'EMBERFALL', 640, 118, 84, '#ffe9bd', 'center', '800', 'Georgia, serif');
  text(ctx, 'T A C T I C S', 640, 182, 44, GOLD, 'center', '800', 'Georgia, serif');
  text(ctx, 'Five heroes. Three maps. One Wraith King. Every tile is a decision.', 640, 228, 20, INK, 'center', '600');
  // Hero lineup.
  const heroes = G.titleHeroes || [];
  heroes.forEach((unit, i) => {
    const x = 340 + i * 150;
    drawUnitFigure(ctx, unit, x, 330, 1.9);
    text(ctx, unit.name, x, 402, 18, INK, 'center', '800');
    text(ctx, unitClassName(unit), x, 424, 13.5, MUTED, 'center', '600');
  });
  const features = ['Initiative turn order', 'Terrain · cover · hills', 'Flanking & counters', '5 abilities that combine', 'Damage preview, always'];
  features.forEach((f, i) => {
    const x = 150 + i * 205;
    ctx.fillStyle = 'rgba(20,24,44,0.85)';
    roundRect(ctx, x - 96, 456, 192, 40, 20); ctx.fill();
    ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, f, x, 477, 13.5, INK, 'center', '700');
  });
  text(ctx, 'Choose your difficulty', 640, 524, 17, GOLD, 'center', '800');
  for (const b of layoutButtons(G)) drawButton(ctx, b, G.hoverButton);
  text(ctx, 'Keyboard + mouse · plays offline · no downloads', 640, 762, 13.5, MUTED, 'center', '500');
}

function drawEndScreen(ctx, G) {
  drawTopBar(ctx, G);
  drawTurnOrder(ctx, G);
  drawBoard(ctx, G);
  drawSidePanel(ctx, G);
  drawPromptBar(ctx, G);
  ctx.fillStyle = 'rgba(8,10,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 330, 190, 620, 440, '#1d2338');
  const win = G.screen !== 'defeat';
  const title = G.screen === 'campaign' ? 'THE ROAD IS LIT AGAIN' : G.screen === 'victory' ? 'VICTORY!' : 'THE LANTERNS FALL';
  text(ctx, title, 640, 252, 42, win ? GOLD : RED, 'center', '800', 'Georgia, serif');
  if (win) {
    const stars = G.stars || 1;
    for (let i = 0; i < 3; i++) {
      text(ctx, '★', 580 + i * 60, 312, 46, i < stars ? GOLD : '#3d4670', 'center', '800');
    }
  }
  wrap(ctx, G.endText || '', 420, 356, 440, 17, INK, 23);
  const s = G.stats;
  text(ctx, 'Rounds: ' + G.round + '    Foes felled: ' + s.kills + '    Heroes standing: ' + living(G.units).filter((u) => u.team === 'hero').length + ' / 5', 640, 440, 17, MUTED, 'center', '700');
  if (G.screen === 'victory') text(ctx, 'Heroes level up and recover half their HP.', 640, 472, 15, TEAL, 'center', '700');
  if (G.screen === 'campaign') text(ctx, 'Campaign complete on ' + G.difficulty.name + '. The Ashen Court is ash once more.', 640, 472, 15, TEAL, 'center', '700');
  for (const b of layoutButtons(G).filter((btn) => btn.id === 'next')) drawButton(ctx, b, G.hoverButton);
}

// Master draw: title, battle, or an end screen over the final board.
export function drawGame(ctx, G) {
  ctx.fillStyle = '#14182b';
  ctx.fillRect(0, 0, W, H);
  if (G.screen === 'title') { drawTitle(ctx, G); return; }
  if (G.screen === 'battle') {
    drawTopBar(ctx, G);
    drawTurnOrder(ctx, G);
    drawBoard(ctx, G);
    drawSidePanel(ctx, G);
    drawPromptBar(ctx, G);
    for (const b of layoutButtons(G).filter((btn) => ['sound', 'help'].includes(btn.id))) drawButton(ctx, b, G.hoverButton);
    drawBanner(ctx, G);
  } else {
    drawEndScreen(ctx, G);
  }
  if (G.help) drawHelp(ctx, G);
}

export { TERRAIN, key };
