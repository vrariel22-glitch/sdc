'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'db');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SAVE_INTERVAL_MS = Number(process.env.SAVE_INTERVAL_MS || 12000);
const TICK_RATE = Number(process.env.TICK_RATE || 30);
const SNAPSHOT_RATE = Number(process.env.SNAPSHOT_RATE || 20);
const DT = 1 / TICK_RATE;

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '{}');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 1e6,
  pingInterval: 15000,
  pingTimeout: 25000
});

app.use(express.json({ limit: '256kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const REGIONS = [
  { id: 'sa-east', name: 'LATAM Sur', city: 'Buenos Aires / São Paulo', pingHint: 'Mejor para Argentina, Uruguay, Chile y Brasil' },
  { id: 'us-east', name: 'Norteamérica Este', city: 'Virginia', pingHint: 'Bueno para amigos de USA/Caribe' },
  { id: 'eu-west', name: 'Europa Oeste', city: 'Frankfurt / París', pingHint: 'Bueno para amigos de Europa' },
  { id: 'global', name: 'Global Casual', city: 'Auto', pingHint: 'Sala social global, prioridad baja de ping' }
];

const RACES = [
  { id: 'human', name: 'Humano', lore: 'Equilibrado, armaduras realistas y estilo caballero urbano.', hp: 1.0, speed: 1.0, body: 'balanced' },
  { id: 'elf', name: 'Elfo del Alba', lore: 'Orejas largas, silueta fina, aura natural y movimientos veloces.', hp: 0.92, speed: 1.08, body: 'slender' },
  { id: 'orc', name: 'Orco Carmesí', lore: 'Cuerpo grande, colmillos, hombros anchos y golpes pesados.', hp: 1.18, speed: 0.92, body: 'heavy' },
  { id: 'dwarf', name: 'Enano Forjador', lore: 'Bajo, robusto, barba, casco y resistencia alta.', hp: 1.12, speed: 0.94, body: 'stocky' },
  { id: 'kitsune', name: 'Kitsune Astral', lore: 'Colas luminosas, orejas de zorro, magia veloz y estilo místico.', hp: 0.95, speed: 1.06, body: 'agile' },
  { id: 'automaton', name: 'Autómata Arcano', lore: 'Piezas metálicas, núcleo brillante, defensa y precisión.', hp: 1.08, speed: 0.97, body: 'mechanic' }
];

const CLASSES = [
  {
    id: 'ronin', name: 'Ronin', role: 'DPS melee', weapon: 'Katana',
    hp: 120, energy: 110, speed: 260, range: 72, attackMs: 330,
    primary: 'Corte lateral',
    skills: [
      { id: 'dashcut', key: 'Q', name: 'Corte Relámpago', cd: 5.5, cost: 22, dmg: 32, kind: 'dash', desc: 'Avance rápido con corte en línea.' },
      { id: 'whirl', key: 'E', name: 'Torbellino', cd: 8, cost: 30, dmg: 42, kind: 'aoe', desc: 'Golpea a todos alrededor.' },
      { id: 'moonfall', key: 'R', name: 'Luna Partida', cd: 18, cost: 60, dmg: 86, kind: 'cone', desc: 'Tajo enorme en cono frontal.' }
    ]
  },
  {
    id: 'guardian', name: 'Guardián', role: 'Tanque', weapon: 'Martillo y escudo',
    hp: 175, energy: 95, speed: 220, range: 66, attackMs: 420,
    primary: 'Golpe pesado',
    skills: [
      { id: 'bulwark', key: 'Q', name: 'Baluarte', cd: 9, cost: 20, dmg: 10, kind: 'shield', desc: 'Escudo temporal y empuje.' },
      { id: 'quake', key: 'E', name: 'Terremoto', cd: 11, cost: 35, dmg: 55, kind: 'aoe', desc: 'Rompe el suelo alrededor.' },
      { id: 'judgement', key: 'R', name: 'Juicio del Coloso', cd: 22, cost: 62, dmg: 95, kind: 'slam', desc: 'Golpe frontal con aturdimiento.' }
    ]
  },
  {
    id: 'mystic', name: 'Místico', role: 'Mago / soporte', weapon: 'Báculo',
    hp: 105, energy: 155, speed: 238, range: 210, attackMs: 440,
    primary: 'Proyectil arcano',
    skills: [
      { id: 'nova', key: 'Q', name: 'Nova Arcana', cd: 7, cost: 28, dmg: 45, kind: 'aoe', desc: 'Explosión mágica alrededor.' },
      { id: 'heal', key: 'E', name: 'Sello Vital', cd: 12, cost: 38, dmg: -58, kind: 'heal', desc: 'Cura al jugador.' },
      { id: 'meteor', key: 'R', name: 'Meteoro Ficticio', cd: 24, cost: 70, dmg: 110, kind: 'meteor', desc: 'Impacto grande en el cursor.' }
    ]
  },
  {
    id: 'ranger', name: 'Ranger', role: 'DPS a distancia', weapon: 'Arco de plasma',
    hp: 112, energy: 128, speed: 270, range: 260, attackMs: 380,
    primary: 'Flecha precisa',
    skills: [
      { id: 'trap', key: 'Q', name: 'Trampa de Raíz', cd: 8, cost: 25, dmg: 28, kind: 'trap', desc: 'Trampa que daña y frena.' },
      { id: 'barrage', key: 'E', name: 'Lluvia de Flechas', cd: 10, cost: 34, dmg: 52, kind: 'cone', desc: 'Dispara varias flechas.' },
      { id: 'falcon', key: 'R', name: 'Halcón Espectral', cd: 20, cost: 58, dmg: 90, kind: 'line', desc: 'Ataque largo atravesando enemigos.' }
    ]
  },
  {
    id: 'shadow', name: 'Sombra', role: 'Asesino', weapon: 'Dagas gemelas',
    hp: 98, energy: 140, speed: 292, range: 58, attackMs: 260,
    primary: 'Doble puñal',
    skills: [
      { id: 'blink', key: 'Q', name: 'Paso Sombrío', cd: 6, cost: 26, dmg: 26, kind: 'dash', desc: 'Parpadeo con daño al llegar.' },
      { id: 'bleed', key: 'E', name: 'Sangrado Neon', cd: 8, cost: 32, dmg: 46, kind: 'cone', desc: 'Aplica corte frontal fuerte.' },
      { id: 'execute', key: 'R', name: 'Ejecución Fantasma', cd: 18, cost: 56, dmg: 120, kind: 'execute', desc: 'Más daño contra objetivos bajos de vida.' }
    ]
  },
  {
    id: 'engineer', name: 'Ingeniero', role: 'Invocador / control', weapon: 'Cañón modular',
    hp: 126, energy: 118, speed: 235, range: 230, attackMs: 430,
    primary: 'Disparo mecánico',
    skills: [
      { id: 'turret', key: 'Q', name: 'Torreta Chispa', cd: 12, cost: 35, dmg: 18, kind: 'turret', desc: 'Invoca torreta temporal.' },
      { id: 'grenade', key: 'E', name: 'Granada Ion', cd: 9, cost: 30, dmg: 58, kind: 'meteor', desc: 'Explosión en el cursor.' },
      { id: 'overdrive', key: 'R', name: 'Sobrecarga', cd: 24, cost: 62, dmg: 88, kind: 'aoe', desc: 'Campo eléctrico alrededor.' }
    ]
  }
];

const MAPS = [
  { id: 'eldergrove', name: 'Bosque Eldergrove', biome: 'forest', size: 2400, fog: '#1d5d3f', difficulty: 1, boss: 'Anciano Raíz', enemies: ['goblin', 'wolf', 'treant'], palette: ['#0f2a1e', '#173d28', '#24533a', '#56ad68'] },
  { id: 'emberfall', name: 'Volcanes de Emberfall', biome: 'volcano', size: 2600, fog: '#7a2418', difficulty: 2, boss: 'Dragón de Ceniza', enemies: ['imp', 'brute', 'lavaGolem'], palette: ['#231316', '#3a1616', '#6b2415', '#ff6b2b'] },
  { id: 'frostspire', name: 'Cumbres Frostspire', biome: 'snow', size: 2500, fog: '#8cc7dd', difficulty: 2, boss: 'Yeti Imperial', enemies: ['iceWolf', 'frostMage', 'golem'], palette: ['#102032', '#1e3a58', '#c9edf5', '#ffffff'] },
  { id: 'neonharbor', name: 'Ciudad Neon Harbor', biome: 'city', size: 2300, fog: '#2e1c6f', difficulty: 3, boss: 'Dron Monarca', enemies: ['drone', 'bladebot', 'mercenary'], palette: ['#0d1028', '#18205a', '#6237ff', '#00e5ff'] },
  { id: 'dunes', name: 'Dunas del Sol Roto', biome: 'desert', size: 2600, fog: '#9b6f2a', difficulty: 2, boss: 'Escorpión Faraón', enemies: ['scarab', 'bandit', 'sandWraith'], palette: ['#3a2611', '#7d5428', '#cf9a42', '#ffe0a3'] },
  { id: 'swamp', name: 'Pantano de Murmullos', biome: 'swamp', size: 2400, fog: '#234232', difficulty: 3, boss: 'Bruja del Lodo', enemies: ['slime', 'bogBeast', 'witchling'], palette: ['#111b16', '#223c2f', '#4f6c38', '#a8ca72'] },
  { id: 'skytemple', name: 'Templo Celeste', biome: 'temple', size: 2200, fog: '#6e74ce', difficulty: 4, boss: 'Serafín Roto', enemies: ['sentinel', 'monk', 'mirror'], palette: ['#171533', '#2a2b68', '#bcb7ff', '#ffd67a'] },
  { id: 'abyss', name: 'Abismo Obsidiana', biome: 'abyss', size: 2700, fog: '#310939', difficulty: 5, boss: 'Rey Vacío', enemies: ['shade', 'voidling', 'nightmare'], palette: ['#06050a', '#1a0730', '#5d0d77', '#f72585'] },
  { id: 'royalmarket', name: 'Mercado Real', biome: 'town', size: 2100, fog: '#5b426e', difficulty: 2, boss: 'Barón Cobrador', enemies: ['thief', 'guardRogue', 'mimic'], palette: ['#211832', '#49395e', '#b5794e', '#ffd28f'] },
  { id: 'crystalreef', name: 'Arrecife Cristalino', biome: 'reef', size: 2500, fog: '#0e8091', difficulty: 4, boss: 'Leviatán Prisma', enemies: ['crab', 'siren', 'coralGolem'], palette: ['#062b37', '#0b6070', '#27d7c8', '#f0ffff'] }
];

const ENEMY_LIBRARY = {
  goblin: { name: 'Goblin saqueador', hp: 52, speed: 120, dmg: 8, xp: 18, gold: 10, radius: 20 },
  wolf: { name: 'Lobo espectral', hp: 45, speed: 168, dmg: 7, xp: 16, gold: 8, radius: 18 },
  treant: { name: 'Ent joven', hp: 118, speed: 74, dmg: 14, xp: 32, gold: 18, radius: 30 },
  imp: { name: 'Diablillo de magma', hp: 62, speed: 140, dmg: 10, xp: 22, gold: 12, radius: 20 },
  brute: { name: 'Bruto de ceniza', hp: 130, speed: 86, dmg: 18, xp: 40, gold: 21, radius: 32 },
  lavaGolem: { name: 'Gólem de lava', hp: 165, speed: 64, dmg: 22, xp: 48, gold: 26, radius: 36 },
  iceWolf: { name: 'Lobo de hielo', hp: 58, speed: 160, dmg: 9, xp: 21, gold: 12, radius: 20 },
  frostMage: { name: 'Mago glaciar', hp: 80, speed: 92, dmg: 16, xp: 30, gold: 18, radius: 23 },
  golem: { name: 'Gólem ancestral', hp: 155, speed: 66, dmg: 21, xp: 45, gold: 25, radius: 35 },
  drone: { name: 'Dron patrulla', hp: 64, speed: 150, dmg: 11, xp: 24, gold: 14, radius: 19 },
  bladebot: { name: 'Bladebot', hp: 95, speed: 128, dmg: 15, xp: 32, gold: 20, radius: 25 },
  mercenary: { name: 'Mercenario neon', hp: 120, speed: 110, dmg: 18, xp: 38, gold: 24, radius: 28 },
  scarab: { name: 'Escarabajo blindado', hp: 70, speed: 130, dmg: 10, xp: 23, gold: 15, radius: 22 },
  bandit: { name: 'Bandido del sol', hp: 82, speed: 132, dmg: 13, xp: 28, gold: 18, radius: 23 },
  sandWraith: { name: 'Espectro de arena', hp: 96, speed: 118, dmg: 17, xp: 34, gold: 22, radius: 25 },
  slime: { name: 'Limo ácido', hp: 72, speed: 78, dmg: 12, xp: 24, gold: 13, radius: 24 },
  bogBeast: { name: 'Bestia del pantano', hp: 148, speed: 82, dmg: 21, xp: 43, gold: 25, radius: 34 },
  witchling: { name: 'Aprendiz bruja', hp: 92, speed: 104, dmg: 16, xp: 33, gold: 21, radius: 23 },
  sentinel: { name: 'Centinela celeste', hp: 120, speed: 112, dmg: 18, xp: 40, gold: 26, radius: 27 },
  monk: { name: 'Monje espejo', hp: 92, speed: 150, dmg: 15, xp: 34, gold: 22, radius: 22 },
  mirror: { name: 'Reflejo armado', hp: 112, speed: 125, dmg: 17, xp: 38, gold: 24, radius: 25 },
  shade: { name: 'Sombra famélica', hp: 88, speed: 154, dmg: 19, xp: 42, gold: 26, radius: 23 },
  voidling: { name: 'Engendro vacío', hp: 138, speed: 106, dmg: 23, xp: 52, gold: 32, radius: 30 },
  nightmare: { name: 'Pesadilla real', hp: 176, speed: 98, dmg: 28, xp: 60, gold: 38, radius: 36 },
  thief: { name: 'Ladrón veloz', hp: 76, speed: 168, dmg: 12, xp: 27, gold: 20, radius: 21 },
  guardRogue: { name: 'Guardia corrupto', hp: 118, speed: 108, dmg: 18, xp: 38, gold: 27, radius: 28 },
  mimic: { name: 'Cofre mimic', hp: 135, speed: 70, dmg: 24, xp: 45, gold: 40, radius: 30 },
  crab: { name: 'Cangrejo coral', hp: 82, speed: 110, dmg: 14, xp: 30, gold: 20, radius: 25 },
  siren: { name: 'Sirena prisma', hp: 102, speed: 126, dmg: 19, xp: 42, gold: 28, radius: 24 },
  coralGolem: { name: 'Gólem coral', hp: 170, speed: 60, dmg: 27, xp: 58, gold: 38, radius: 38 }
};

const COSMETICS = {
  skin: ['#f2c7a0', '#c58a58', '#8e583a', '#6c9962', '#a76ed1', '#b6ccd8', '#c0a46d'],
  hair: ['short', 'long', 'mohawk', 'braids', 'hood', 'helmet', 'horns', 'cyber'],
  hairColor: ['#151111', '#6b3f22', '#e5c36a', '#c93232', '#35d0ff', '#7e45ff', '#ffffff'],
  armor: ['wanderer', 'royal', 'shadow', 'crystal', 'samurai', 'iron', 'neon', 'nature'],
  armorColor: ['#2c3e50', '#8e44ad', '#c0392b', '#16a085', '#d4af37', '#34495e', '#00e5ff', '#ff4fd8'],
  aura: ['none', 'flame', 'frost', 'void', 'nature', 'holy', 'storm', 'toxic'],
  weaponSkin: ['default', 'obsidian', 'gold', 'crystal', 'neon', 'bone', 'ancient'],
  cape: ['none', 'short', 'long', 'torn', 'royal', 'banner'],
  voice: ['silent', 'heroic', 'dark', 'robot', 'beast', 'arcane'],
  stance: ['balanced', 'aggressive', 'calm', 'ninja', 'guarded']
};

const SHOP = [
  { id: 'potion_small', name: 'Poción pequeña', type: 'consumable', price: 40, currency: 'gold', desc: '+45 vida', icon: '🧪' },
  { id: 'potion_large', name: 'Poción mayor', type: 'consumable', price: 130, currency: 'gold', desc: '+110 vida', icon: '🍷' },
  { id: 'aura_flame', name: 'Aura Llama', type: 'aura', price: 320, currency: 'gold', unlock: { aura: 'flame' }, icon: '🔥' },
  { id: 'aura_void', name: 'Aura Vacío', type: 'aura', price: 520, currency: 'gold', unlock: { aura: 'void' }, icon: '🌌' },
  { id: 'armor_royal', name: 'Armadura Real', type: 'armor', price: 620, currency: 'gold', unlock: { armor: 'royal' }, icon: '🛡️' },
  { id: 'weapon_crystal', name: 'Arma Cristal', type: 'weaponSkin', price: 480, currency: 'gold', unlock: { weaponSkin: 'crystal' }, icon: '💎' },
  { id: 'cape_royal', name: 'Capa Real', type: 'cape', price: 420, currency: 'gold', unlock: { cape: 'royal' }, icon: '🎖️' },
  { id: 'pass_boost', name: 'XP de pase x250', type: 'boost', price: 12, currency: 'crystals', battlePassXp: 250, icon: '⚡' }
];

const BATTLEPASS = Array.from({ length: 60 }, (_, i) => {
  const level = i + 1;
  const rewardCycle = level % 6;
  return {
    level,
    xpRequired: level * 160,
    reward: rewardCycle === 0 ? { crystals: 8, label: '+8 cristales' }
      : rewardCycle === 1 ? { gold: 110 + level * 7, label: `+${110 + level * 7} oro` }
      : rewardCycle === 2 ? { cosmetic: 'aura_storm', label: 'Aura/fragmentos storm' }
      : rewardCycle === 3 ? { potion_small: 2, label: 'x2 poción pequeña' }
      : rewardCycle === 4 ? { gold: 160 + level * 8, label: `+${160 + level * 8} oro` }
      : { title: `Temporada ${level}`, label: `Título T${level}` }
  };
});

function now() { return Date.now(); }
function id(prefix = '') { return prefix + crypto.randomBytes(8).toString('hex'); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function dist(a, b) { const dx = a.x - b.x; const dy = a.y - b.y; return Math.hypot(dx, dy); }
function norm(dx, dy) { const m = Math.hypot(dx, dy) || 1; return { x: dx / m, y: dy / m }; }
function angleDiff(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function mapById(id) { return MAPS.find(m => m.id === id) || MAPS[0]; }
function classById(id) { return CLASSES.find(c => c.id === id) || CLASSES[0]; }
function raceById(id) { return RACES.find(r => r.id === id) || RACES[0]; }

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 32, 'sha256').toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  return hashPassword(password, salt).split(':')[1] === hash;
}

let users = {};
try { users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8') || '{}'); } catch { users = {}; }
let dirty = false;
function markDirty() { dirty = true; }
function saveUsers(force = false) {
  if (!dirty && !force) return;
  const tmp = USERS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(users, null, 2));
  fs.renameSync(tmp, USERS_FILE);
  dirty = false;
}
setInterval(() => saveUsers(false), SAVE_INTERVAL_MS).unref();
process.on('SIGINT', () => { saveUsers(true); process.exit(0); });
process.on('SIGTERM', () => { saveUsers(true); process.exit(0); });

const onlineByUser = new Map();
const tokenToUser = new Map();
for (const u of Object.values(users)) if (u.token) tokenToUser.set(u.token, u.id);

function cleanUsername(username) {
  return String(username || '').trim().replace(/[^a-zA-Z0-9_\-ñÑáéíóúÁÉÍÓÚ ]/g, '').slice(0, 18);
}
function usernameExists(username) {
  const low = username.toLowerCase();
  return Object.values(users).some(u => u.username.toLowerCase() === low);
}
function defaultUser(username, password) {
  const userId = id('u_');
  const token = id('tok_');
  const u = {
    id: userId,
    username,
    pass: hashPassword(password),
    token,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    level: 1,
    xp: 0,
    gold: 260,
    crystals: 25,
    classId: 'ronin',
    raceId: 'human',
    cosmetics: {
      skin: '#f2c7a0', hair: 'short', hairColor: '#151111', armor: 'wanderer', armorColor: '#00e5ff', aura: 'none', weaponSkin: 'default', cape: 'none', voice: 'heroic', stance: 'balanced'
    },
    unlocked: {
      skin: ['#f2c7a0', '#c58a58', '#8e583a'],
      hair: ['short', 'long', 'hood'],
      hairColor: ['#151111', '#6b3f22', '#e5c36a'],
      armor: ['wanderer', 'shadow', 'iron'],
      armorColor: ['#2c3e50', '#8e44ad', '#00e5ff'],
      aura: ['none'],
      weaponSkin: ['default'],
      cape: ['none'],
      voice: ['silent', 'heroic'],
      stance: ['balanced', 'aggressive', 'calm']
    },
    inventory: { potion_small: 3, potion_large: 1 },
    stats: { kills: 0, deaths: 0, bosses: 0, pvp: 0, wins: 0, power: 100, minutes: 0 },
    battlePassXp: 0,
    passClaimed: [],
    friends: [],
    friendRequestsIn: [],
    friendRequestsOut: [],
    quests: makeQuestState()
  };
  return u;
}
function makeQuestState() {
  const today = new Date().toISOString().slice(0, 10);
  return {
    date: today,
    daily: [
      { id: 'kill10', title: 'Derrota 10 monstruos', target: 10, progress: 0, rewardGold: 120, rewardPass: 160, claimed: false },
      { id: 'open3', title: 'Abre 3 cofres', target: 3, progress: 0, rewardGold: 80, rewardPass: 120, claimed: false },
      { id: 'boss1', title: 'Daño a 1 jefe', target: 1, progress: 0, rewardGold: 160, rewardPass: 220, claimed: false }
    ],
    weekly: [
      { id: 'kill80', title: 'Derrota 80 enemigos', target: 80, progress: 0, rewardGold: 650, rewardPass: 900, claimed: false },
      { id: 'boss5', title: 'Vence 5 jefes', target: 5, progress: 0, rewardGold: 900, rewardPass: 1200, claimed: false }
    ]
  };
}
function ensureQuestFresh(u) {
  const today = new Date().toISOString().slice(0, 10);
  if (!u.quests || u.quests.date !== today) {
    const oldWeekly = u.quests && u.quests.weekly ? u.quests.weekly : null;
    u.quests = makeQuestState();
    const day = new Date().getUTCDay();
    if (day !== 1 && oldWeekly) u.quests.weekly = oldWeekly;
    markDirty();
  }
}
function publicUser(u) {
  ensureQuestFresh(u);
  return {
    id: u.id, username: u.username, createdAt: u.createdAt, lastLogin: u.lastLogin,
    level: u.level, xp: u.xp, gold: u.gold, crystals: u.crystals,
    classId: u.classId, raceId: u.raceId, cosmetics: u.cosmetics, unlocked: u.unlocked,
    inventory: u.inventory, stats: u.stats, battlePassXp: u.battlePassXp, passClaimed: u.passClaimed,
    friends: u.friends.map(fid => {
      const f = users[fid];
      return f ? { id: f.id, username: f.username, level: f.level, online: onlineByUser.has(f.id), classId: f.classId, raceId: f.raceId } : null;
    }).filter(Boolean),
    friendRequestsIn: u.friendRequestsIn.map(fid => users[fid]).filter(Boolean).map(f => ({ id: f.id, username: f.username, level: f.level })),
    friendRequestsOut: u.friendRequestsOut.map(fid => users[fid]).filter(Boolean).map(f => ({ id: f.id, username: f.username, level: f.level })),
    quests: u.quests
  };
}
function requireUser(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') || req.query.token || req.body.token;
  const uid = tokenToUser.get(token);
  if (!uid || !users[uid]) return res.status(401).json({ ok: false, error: 'Sesión inválida. Iniciá sesión de nuevo.' });
  req.user = users[uid];
  next();
}
function addXp(u, xp, passXp = Math.floor(xp * 0.6)) {
  u.xp += xp;
  u.battlePassXp += passXp;
  let needed = u.level * 140;
  let leveled = 0;
  while (u.xp >= needed) {
    u.xp -= needed;
    u.level += 1;
    leveled++;
    u.gold += 60 + u.level * 6;
    u.crystals += u.level % 5 === 0 ? 3 : 0;
    needed = u.level * 140;
  }
  u.stats.power = Math.floor(100 + u.level * 18 + u.stats.kills * 0.75 + u.stats.bosses * 22 + u.stats.pvp * 16);
  markDirty();
  return leveled;
}
function incQuest(u, key, amount = 1) {
  ensureQuestFresh(u);
  for (const group of ['daily', 'weekly']) {
    for (const q of u.quests[group]) {
      if ((key === 'kill' && q.id.includes('kill')) || (key === 'boss' && q.id.includes('boss')) || (key === 'chest' && q.id.includes('open'))) {
        q.progress = clamp((q.progress || 0) + amount, 0, q.target);
      }
    }
  }
  markDirty();
}

app.get('/api/config', (req, res) => res.json({ ok: true, regions: REGIONS, races: RACES, classes: CLASSES, maps: MAPS, cosmetics: COSMETICS, shop: SHOP, battlePass: BATTLEPASS }));
app.post('/api/register', (req, res) => {
  const username = cleanUsername(req.body.username);
  const password = String(req.body.password || '');
  if (username.length < 3) return res.status(400).json({ ok: false, error: 'El usuario debe tener mínimo 3 caracteres.' });
  if (password.length < 4) return res.status(400).json({ ok: false, error: 'La contraseña debe tener mínimo 4 caracteres.' });
  if (usernameExists(username)) return res.status(409).json({ ok: false, error: 'Ese nombre ya existe.' });
  const u = defaultUser(username, password);
  users[u.id] = u;
  tokenToUser.set(u.token, u.id);
  markDirty(); saveUsers(true);
  res.json({ ok: true, token: u.token, user: publicUser(u) });
});
app.post('/api/login', (req, res) => {
  const username = cleanUsername(req.body.username);
  const password = String(req.body.password || '');
  const u = Object.values(users).find(x => x.username.toLowerCase() === username.toLowerCase());
  if (!u || !verifyPassword(password, u.pass)) return res.status(401).json({ ok: false, error: 'Usuario o contraseña incorrectos.' });
  u.token = id('tok_');
  u.lastLogin = new Date().toISOString();
  tokenToUser.set(u.token, u.id);
  markDirty(); saveUsers(true);
  res.json({ ok: true, token: u.token, user: publicUser(u) });
});
app.get('/api/me', requireUser, (req, res) => res.json({ ok: true, user: publicUser(req.user) }));
app.post('/api/customize', requireUser, (req, res) => {
  const u = req.user;
  const classId = String(req.body.classId || u.classId);
  const raceId = String(req.body.raceId || u.raceId);
  if (CLASSES.some(c => c.id === classId)) u.classId = classId;
  if (RACES.some(r => r.id === raceId)) u.raceId = raceId;
  const cosmetics = req.body.cosmetics || {};
  for (const key of Object.keys(COSMETICS)) {
    if (cosmetics[key] && COSMETICS[key].includes(cosmetics[key])) {
      if ((u.unlocked[key] || []).includes(cosmetics[key]) || key === 'skin' || key === 'hairColor' || key === 'armorColor') u.cosmetics[key] = cosmetics[key];
    }
  }
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.post('/api/friends/request', requireUser, (req, res) => {
  const u = req.user;
  const name = cleanUsername(req.body.username);
  const target = Object.values(users).find(x => x.username.toLowerCase() === name.toLowerCase());
  if (!target) return res.status(404).json({ ok: false, error: 'No encontré ese jugador.' });
  if (target.id === u.id) return res.status(400).json({ ok: false, error: 'No podés agregarte a vos mismo.' });
  if (u.friends.includes(target.id)) return res.status(400).json({ ok: false, error: 'Ya son amigos.' });
  if (!u.friendRequestsOut.includes(target.id)) u.friendRequestsOut.push(target.id);
  if (!target.friendRequestsIn.includes(u.id)) target.friendRequestsIn.push(u.id);
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.post('/api/friends/accept', requireUser, (req, res) => {
  const u = req.user;
  const fid = String(req.body.id || '');
  const f = users[fid];
  if (!f || !u.friendRequestsIn.includes(fid)) return res.status(404).json({ ok: false, error: 'Solicitud no encontrada.' });
  u.friendRequestsIn = u.friendRequestsIn.filter(x => x !== fid);
  f.friendRequestsOut = f.friendRequestsOut.filter(x => x !== u.id);
  if (!u.friends.includes(fid)) u.friends.push(fid);
  if (!f.friends.includes(u.id)) f.friends.push(u.id);
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.post('/api/friends/remove', requireUser, (req, res) => {
  const u = req.user;
  const fid = String(req.body.id || '');
  const f = users[fid];
  u.friends = u.friends.filter(x => x !== fid);
  u.friendRequestsIn = u.friendRequestsIn.filter(x => x !== fid);
  u.friendRequestsOut = u.friendRequestsOut.filter(x => x !== fid);
  if (f) {
    f.friends = f.friends.filter(x => x !== u.id);
    f.friendRequestsIn = f.friendRequestsIn.filter(x => x !== u.id);
    f.friendRequestsOut = f.friendRequestsOut.filter(x => x !== u.id);
  }
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.get('/api/leaderboard', (req, res) => {
  const arr = Object.values(users).map(u => ({ id: u.id, username: u.username, level: u.level, xp: u.xp, classId: u.classId, raceId: u.raceId, stats: u.stats, battlePassXp: u.battlePassXp, online: onlineByUser.has(u.id) }));
  res.json({
    ok: true,
    power: [...arr].sort((a, b) => b.stats.power - a.stats.power).slice(0, 50),
    level: [...arr].sort((a, b) => b.level - a.level || b.xp - a.xp).slice(0, 50),
    bosses: [...arr].sort((a, b) => b.stats.bosses - a.stats.bosses).slice(0, 50),
    pvp: [...arr].sort((a, b) => b.stats.pvp - a.stats.pvp).slice(0, 50),
    pass: [...arr].sort((a, b) => b.battlePassXp - a.battlePassXp).slice(0, 50)
  });
});
app.post('/api/shop/buy', requireUser, (req, res) => {
  const u = req.user;
  const item = SHOP.find(s => s.id === req.body.itemId);
  if (!item) return res.status(404).json({ ok: false, error: 'Item no encontrado.' });
  if ((u[item.currency] || 0) < item.price) return res.status(400).json({ ok: false, error: `No te alcanza ${item.currency}.` });
  u[item.currency] -= item.price;
  if (item.type === 'consumable') u.inventory[item.id] = (u.inventory[item.id] || 0) + 1;
  if (item.unlock) {
    for (const [k, v] of Object.entries(item.unlock)) {
      if (!u.unlocked[k]) u.unlocked[k] = [];
      if (!u.unlocked[k].includes(v)) u.unlocked[k].push(v);
    }
  }
  if (item.battlePassXp) u.battlePassXp += item.battlePassXp;
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.post('/api/quest/claim', requireUser, (req, res) => {
  const u = req.user;
  ensureQuestFresh(u);
  const qid = String(req.body.id || '');
  const q = [...u.quests.daily, ...u.quests.weekly].find(x => x.id === qid);
  if (!q) return res.status(404).json({ ok: false, error: 'Misión no encontrada.' });
  if (q.claimed) return res.status(400).json({ ok: false, error: 'Ya fue reclamada.' });
  if (q.progress < q.target) return res.status(400).json({ ok: false, error: 'Todavía no está completa.' });
  q.claimed = true;
  u.gold += q.rewardGold || 0;
  u.battlePassXp += q.rewardPass || 0;
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});
app.post('/api/pass/claim', requireUser, (req, res) => {
  const u = req.user;
  const level = Number(req.body.level);
  const reward = BATTLEPASS.find(x => x.level === level);
  if (!reward) return res.status(404).json({ ok: false, error: 'Nivel de pase inexistente.' });
  if (u.battlePassXp < reward.xpRequired) return res.status(400).json({ ok: false, error: 'Te falta XP de pase.' });
  if (u.passClaimed.includes(level)) return res.status(400).json({ ok: false, error: 'Ya reclamado.' });
  u.passClaimed.push(level);
  const r = reward.reward;
  if (r.gold) u.gold += r.gold;
  if (r.crystals) u.crystals += r.crystals;
  if (r.potion_small) u.inventory.potion_small = (u.inventory.potion_small || 0) + r.potion_small;
  markDirty(); saveUsers(true);
  res.json({ ok: true, user: publicUser(u) });
});

const worlds = new Map();
function worldKey(regionId, mapId) { return `${regionId}:${mapId}`; }
function getWorld(regionId = 'sa-east', mapId = 'eldergrove') {
  if (!REGIONS.some(r => r.id === regionId)) regionId = 'sa-east';
  if (!MAPS.some(m => m.id === mapId)) mapId = 'eldergrove';
  const key = worldKey(regionId, mapId);
  if (!worlds.has(key)) worlds.set(key, makeWorld(regionId, mapId));
  return worlds.get(key);
}
function makeWorld(regionId, mapId) {
  const map = mapById(mapId);
  const world = {
    key: worldKey(regionId, mapId), regionId, mapId, map,
    players: new Map(), enemies: new Map(), projectiles: new Map(), traps: new Map(), turrets: new Map(), chests: new Map(), effects: [],
    time: 0, weatherSeed: Math.random() * 9999, phase: 'day', killCounter: 0
  };
  for (let i = 0; i < 22 + map.difficulty * 5; i++) spawnEnemy(world);
  for (let i = 0; i < 10; i++) spawnChest(world);
  spawnBoss(world);
  return world;
}
function spawnPoint(world, margin = 160) {
  const s = world.map.size;
  return { x: margin + Math.random() * (s - margin * 2), y: margin + Math.random() * (s - margin * 2) };
}
function spawnEnemy(world, forcedKind) {
  const kind = forcedKind || pick(world.map.enemies);
  const base = ENEMY_LIBRARY[kind] || ENEMY_LIBRARY.goblin;
  const level = Math.max(1, world.map.difficulty + Math.floor(Math.random() * 4));
  const elite = Math.random() < 0.08 + world.map.difficulty * 0.01;
  const p = spawnPoint(world);
  const e = {
    id: id('e_'), kind, type: 'enemy', name: elite ? `Élite ${base.name}` : base.name,
    x: p.x, y: p.y, vx: 0, vy: 0, hp: Math.round(base.hp * (1 + level * 0.16) * (elite ? 1.9 : 1)),
    maxHp: Math.round(base.hp * (1 + level * 0.16) * (elite ? 1.9 : 1)), speed: base.speed * (elite ? 1.06 : 1), dmg: Math.round(base.dmg * (1 + level * 0.12) * (elite ? 1.35 : 1)), radius: base.radius * (elite ? 1.22 : 1), xp: Math.round(base.xp * (1 + level * 0.18) * (elite ? 2.1 : 1)), gold: Math.round(base.gold * (1 + level * 0.14) * (elite ? 2.0 : 1)),
    level, elite, aggro: null, lastHitBy: null, attackCd: 0, stun: 0, slow: 0, anim: Math.random() * 10
  };
  world.enemies.set(e.id, e);
  return e;
}
function spawnBoss(world) {
  const map = world.map;
  const p = { x: map.size / 2 + (Math.random() - 0.5) * 480, y: map.size / 2 + (Math.random() - 0.5) * 480 };
  const b = {
    id: id('b_'), type: 'boss', kind: 'boss', name: map.boss,
    x: p.x, y: p.y, vx: 0, vy: 0,
    hp: 1150 + map.difficulty * 520, maxHp: 1150 + map.difficulty * 520,
    speed: 70 + map.difficulty * 5, dmg: 24 + map.difficulty * 7, radius: 78 + map.difficulty * 3,
    level: map.difficulty + 5, elite: true, aggro: null, lastHitBy: null, attackCd: 0, specialCd: 5, phase: 1, anim: 0
  };
  world.enemies.set(b.id, b);
}
function spawnChest(world) {
  const p = spawnPoint(world);
  const c = { id: id('c_'), x: p.x, y: p.y, opened: false, respawn: 0, rarity: pick(['common', 'common', 'rare', 'epic']) };
  world.chests.set(c.id, c);
}
function makePlayer(socket, u, world) {
  const c = classById(u.classId);
  const r = raceById(u.raceId);
  const spawn = spawnPoint(world, 260);
  return {
    id: socket.id, userId: u.id, username: u.username, level: u.level,
    classId: u.classId, raceId: u.raceId, cosmetics: u.cosmetics,
    x: spawn.x, y: spawn.y, vx: 0, vy: 0, angle: 0, targetX: spawn.x, targetY: spawn.y,
    hp: Math.round((c.hp + u.level * 10) * r.hp), maxHp: Math.round((c.hp + u.level * 10) * r.hp),
    energy: c.energy, maxEnergy: c.energy,
    shield: 0, invuln: 0, input: {}, attackCd: 0, dashCd: 0, castCd: {}, deadTimer: 0,
    gold: u.gold, statsPower: u.stats.power, lastActive: now(), combo: 0, hitAnim: 0
  };
}
function serializePlayer(p) {
  return {
    id: p.id, userId: p.userId, username: p.username, level: p.level, classId: p.classId, raceId: p.raceId, cosmetics: p.cosmetics,
    x: Math.round(p.x), y: Math.round(p.y), vx: Math.round(p.vx), vy: Math.round(p.vy), angle: Number(p.angle.toFixed(3)),
    hp: Math.round(p.hp), maxHp: p.maxHp, energy: Math.round(p.energy), maxEnergy: p.maxEnergy,
    shield: Math.round(p.shield), dead: p.deadTimer > 0, combo: p.combo, hitAnim: Number(p.hitAnim.toFixed(2))
  };
}
function serializeEnemy(e) {
  return {
    id: e.id, type: e.type, kind: e.kind, name: e.name, x: Math.round(e.x), y: Math.round(e.y), vx: Math.round(e.vx || 0), vy: Math.round(e.vy || 0),
    hp: Math.round(e.hp), maxHp: e.maxHp, level: e.level, elite: e.elite, radius: e.radius, phase: e.phase || 1, anim: Number((e.anim || 0).toFixed(2))
  };
}
function visibleSnapshot(world) {
  return {
    t: now(), serverTime: world.time, regionId: world.regionId, mapId: world.mapId, phase: world.phase,
    players: [...world.players.values()].map(serializePlayer),
    enemies: [...world.enemies.values()].map(serializeEnemy),
    chests: [...world.chests.values()].map(c => ({ id: c.id, x: c.x, y: c.y, opened: c.opened, rarity: c.rarity })),
    projectiles: [...world.projectiles.values()].map(p => ({ id: p.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, kind: p.kind, owner: p.owner, radius: p.radius })),
    traps: [...world.traps.values()].map(t => ({ id: t.id, x: t.x, y: t.y, radius: t.radius, ttl: t.ttl })),
    turrets: [...world.turrets.values()].map(t => ({ id: t.id, x: t.x, y: t.y, ttl: t.ttl, owner: t.owner })),
    effects: world.effects.splice(0, 80)
  };
}
function emitEffect(world, effect) {
  world.effects.push({ id: id('fx_'), t: now(), ...effect });
}
function damageEnemy(world, enemy, amount, player, kind = 'hit') {
  if (!enemy || enemy.hp <= 0) return;
  const dmg = Math.max(1, Math.round(amount));
  enemy.hp -= dmg;
  enemy.lastHitBy = player.userId;
  enemy.aggro = player.id;
  enemy.stun = Math.max(enemy.stun || 0, kind === 'slam' ? 0.5 : 0);
  emitEffect(world, { kind, x: enemy.x, y: enemy.y, dmg, color: kind === 'crit' ? '#ffd166' : '#ffffff', size: enemy.type === 'boss' ? 1.8 : 1 });
  if (enemy.hp <= 0) killEnemy(world, enemy, player);
}
function healPlayer(world, p, amount) {
  const before = p.hp;
  p.hp = clamp(p.hp + Math.abs(amount), 0, p.maxHp);
  emitEffect(world, { kind: 'heal', x: p.x, y: p.y - 40, dmg: Math.round(p.hp - before), color: '#3cff9b', size: 1.2 });
}
function killEnemy(world, enemy, player) {
  world.enemies.delete(enemy.id);
  const u = users[player.userId];
  if (u) {
    u.gold += enemy.gold;
    u.stats.kills += enemy.type === 'boss' ? 0 : 1;
    if (enemy.type === 'boss') u.stats.bosses += 1;
    addXp(u, enemy.xp, Math.floor(enemy.xp * 0.8));
    incQuest(u, enemy.type === 'boss' ? 'boss' : 'kill', 1);
    player.level = u.level; player.gold = u.gold;
    emitEffect(world, { kind: enemy.type === 'boss' ? 'bosskill' : 'loot', x: enemy.x, y: enemy.y, text: `+${enemy.xp}XP +${enemy.gold} oro`, color: '#ffd166', size: enemy.type === 'boss' ? 2 : 1 });
  }
  if (enemy.type === 'boss') {
    setTimeout(() => { if (worlds.get(world.key) === world) spawnBoss(world); }, 18000).unref();
    for (let i = 0; i < 5; i++) spawnChest(world);
  } else {
    setTimeout(() => { if (worlds.get(world.key) === world) spawnEnemy(world); }, 5000 + Math.random() * 6000).unref();
    if (Math.random() < 0.08) spawnChest(world);
  }
}
function damagePlayer(world, p, amount, source) {
  if (p.invuln > 0 || p.deadTimer > 0) return;
  let dmg = Math.round(amount);
  if (p.shield > 0) {
    const blocked = Math.min(p.shield, dmg);
    p.shield -= blocked;
    dmg -= blocked;
  }
  if (dmg <= 0) {
    emitEffect(world, { kind: 'block', x: p.x, y: p.y - 20, text: 'BLOCK', color: '#4cc9f0', size: 1 });
    return;
  }
  p.hp -= dmg;
  p.hitAnim = 1;
  emitEffect(world, { kind: 'playerhit', x: p.x, y: p.y - 40, dmg, color: '#ff4d6d', size: 1 });
  if (p.hp <= 0) {
    p.hp = 0;
    p.deadTimer = 4;
    const u = users[p.userId];
    if (u) { u.stats.deaths += 1; markDirty(); }
    emitEffect(world, { kind: 'death', x: p.x, y: p.y, text: `${p.username} cayó`, color: '#ff4d6d', size: 1.4 });
  }
}
function primaryAttack(world, p) {
  const c = classById(p.classId);
  const u = users[p.userId];
  const power = 18 + p.level * 2.2 + (u?.stats.power || 100) * 0.035;
  p.attackCd = c.attackMs / 1000;
  p.hitAnim = 0.85;
  p.combo = (p.combo + 1) % 4;
  if (c.range > 120) {
    const sp = 620;
    const proj = { id: id('p_'), owner: p.id, kind: c.id, x: p.x + Math.cos(p.angle) * 35, y: p.y + Math.sin(p.angle) * 35, vx: Math.cos(p.angle) * sp, vy: Math.sin(p.angle) * sp, ttl: 0.75, dmg: power * (c.id === 'mystic' ? 1.05 : 0.95), radius: c.id === 'mystic' ? 13 : 9 };
    world.projectiles.set(proj.id, proj);
    emitEffect(world, { kind: 'shoot', x: proj.x, y: proj.y, angle: p.angle, color: c.id === 'mystic' ? '#b167ff' : '#90e0ef' });
  } else {
    for (const e of world.enemies.values()) {
      const d = dist(p, e);
      const da = Math.abs(angleDiff(Math.atan2(e.y - p.y, e.x - p.x), p.angle));
      if (d < c.range + e.radius && da < 1.35) damageEnemy(world, e, power * (p.combo === 3 ? 1.45 : 1), p, p.combo === 3 ? 'crit' : 'slash');
    }
    emitEffect(world, { kind: 'slashArc', x: p.x, y: p.y, angle: p.angle, radius: c.range, color: '#f7f7ff' });
  }
}
function useSkill(world, p, skillId, target = {}) {
  const c = classById(p.classId);
  const skill = c.skills.find(s => s.id === skillId || s.key.toLowerCase() === String(skillId).toLowerCase());
  if (!skill) return;
  if ((p.castCd[skill.id] || 0) > 0 || p.energy < skill.cost || p.deadTimer > 0) return;
  p.energy -= skill.cost;
  p.castCd[skill.id] = skill.cd;
  const base = skill.dmg + p.level * 3.5 + (users[p.userId]?.stats.power || 100) * 0.08;
  p.hitAnim = 1.0;
  const tx = clamp(Number(target.x || p.x + Math.cos(p.angle) * 160), 0, world.map.size);
  const ty = clamp(Number(target.y || p.y + Math.sin(p.angle) * 160), 0, world.map.size);
  if (skill.kind === 'heal') {
    healPlayer(world, p, Math.abs(skill.dmg) + p.level * 5);
  } else if (skill.kind === 'shield') {
    p.shield = Math.max(p.shield, 80 + p.level * 8);
    p.invuln = 0.3;
    emitEffect(world, { kind: 'shield', x: p.x, y: p.y, color: '#4cc9f0', radius: 95 });
    for (const e of world.enemies.values()) if (dist(p, e) < 115 + e.radius) damageEnemy(world, e, base, p, 'block');
  } else if (skill.kind === 'dash') {
    p.x = clamp(p.x + Math.cos(p.angle) * 210, 40, world.map.size - 40);
    p.y = clamp(p.y + Math.sin(p.angle) * 210, 40, world.map.size - 40);
    p.invuln = 0.18;
    emitEffect(world, { kind: 'dash', x: p.x, y: p.y, angle: p.angle, color: '#90e0ef' });
    for (const e of world.enemies.values()) if (dist(p, e) < 110 + e.radius) damageEnemy(world, e, base, p, 'slash');
  } else if (skill.kind === 'aoe') {
    const radius = skill.id === 'overdrive' ? 170 : 135;
    emitEffect(world, { kind: 'aoe', x: p.x, y: p.y, radius, color: c.id === 'engineer' ? '#00e5ff' : '#c77dff' });
    for (const e of world.enemies.values()) if (dist(p, e) < radius + e.radius) damageEnemy(world, e, base, p, 'magic');
  } else if (skill.kind === 'cone') {
    emitEffect(world, { kind: 'cone', x: p.x, y: p.y, angle: p.angle, radius: 235, color: '#ffbe0b' });
    for (const e of world.enemies.values()) {
      const d = dist(p, e); const da = Math.abs(angleDiff(Math.atan2(e.y - p.y, e.x - p.x), p.angle));
      if (d < 245 + e.radius && da < 0.65) damageEnemy(world, e, base, p, skill.id === 'execute' && e.hp < e.maxHp * 0.4 ? 'crit' : 'slash');
    }
  } else if (skill.kind === 'line') {
    const sp = 840;
    const proj = { id: id('p_'), owner: p.id, kind: 'falcon', x: p.x, y: p.y, vx: Math.cos(p.angle) * sp, vy: Math.sin(p.angle) * sp, ttl: 0.9, dmg: base, radius: 22, pierce: 4 };
    world.projectiles.set(proj.id, proj);
    emitEffect(world, { kind: 'falcon', x: p.x, y: p.y, angle: p.angle, color: '#ffffff' });
  } else if (skill.kind === 'meteor' || skill.kind === 'slam') {
    const radius = skill.kind === 'slam' ? 160 : 145;
    emitEffect(world, { kind: 'meteor', x: tx, y: ty, radius, color: skill.id === 'grenade' ? '#00e5ff' : '#ff6b35' });
    for (const e of world.enemies.values()) if (Math.hypot(e.x - tx, e.y - ty) < radius + e.radius) damageEnemy(world, e, base, p, skill.kind);
  } else if (skill.kind === 'trap') {
    const trap = { id: id('t_'), owner: p.id, x: tx, y: ty, radius: 75, ttl: 10, dmg: base * 0.65, tick: 0 };
    world.traps.set(trap.id, trap);
    emitEffect(world, { kind: 'trap', x: tx, y: ty, radius: 75, color: '#57cc99' });
  } else if (skill.kind === 'turret') {
    const turret = { id: id('tu_'), owner: p.id, x: tx, y: ty, ttl: 14, fire: 0, dmg: base * 0.45 };
    world.turrets.set(turret.id, turret);
    emitEffect(world, { kind: 'turret', x: tx, y: ty, color: '#00e5ff' });
  } else if (skill.kind === 'execute') {
    for (const e of world.enemies.values()) {
      const d = dist(p, e); const da = Math.abs(angleDiff(Math.atan2(e.y - p.y, e.x - p.x), p.angle));
      if (d < 130 + e.radius && da < 0.7) damageEnemy(world, e, base * (e.hp < e.maxHp * 0.35 ? 1.9 : 1), p, 'crit');
    }
  }
}
function updateWorld(world, dt) {
  world.time += dt;
  world.phase = Math.floor(world.time / 120) % 2 === 0 ? 'day' : 'night';
  const mapSize = world.map.size;
  for (const p of world.players.values()) {
    const u = users[p.userId];
    if (!u) continue;
    const c = classById(p.classId); const r = raceById(p.raceId);
    if (p.deadTimer > 0) {
      p.deadTimer -= dt;
      if (p.deadTimer <= 0) {
        const sp = spawnPoint(world, 280); p.x = sp.x; p.y = sp.y; p.hp = p.maxHp; p.energy = p.maxEnergy; p.invuln = 2;
      }
      continue;
    }
    const input = p.input || {};
    let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const n = norm(dx, dy); if (dx || dy) { dx = n.x; dy = n.y; }
    const speed = (c.speed + Math.min(70, p.level * 1.1)) * r.speed * (input.walk ? 0.55 : 1);
    p.vx += (dx * speed - p.vx) * 0.42;
    p.vy += (dy * speed - p.vy) * 0.42;
    if (!dx) p.vx *= 0.82; if (!dy) p.vy *= 0.82;
    p.x = clamp(p.x + p.vx * dt, 42, mapSize - 42);
    p.y = clamp(p.y + p.vy * dt, 42, mapSize - 42);
    p.angle = Number.isFinite(input.angle) ? input.angle : p.angle;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.hitAnim = Math.max(0, p.hitAnim - dt * 3.2);
    for (const k of Object.keys(p.castCd)) p.castCd[k] = Math.max(0, p.castCd[k] - dt);
    p.energy = clamp(p.energy + (13 + p.level * 0.12) * dt, 0, p.maxEnergy);
    if (input.attack && p.attackCd <= 0) primaryAttack(world, p);
    if (input.dash && p.dashCd <= 0 && p.energy >= 18) {
      p.energy -= 18; p.dashCd = 2.7; p.invuln = 0.22;
      p.x = clamp(p.x + Math.cos(p.angle) * 125, 42, mapSize - 42);
      p.y = clamp(p.y + Math.sin(p.angle) * 125, 42, mapSize - 42);
      emitEffect(world, { kind: 'dash', x: p.x, y: p.y, angle: p.angle, color: '#a0c4ff' });
    }
    for (const chest of world.chests.values()) {
      if (!chest.opened && Math.hypot(chest.x - p.x, chest.y - p.y) < 65) {
        chest.opened = true; chest.respawn = 25 + Math.random() * 30;
        const gold = chest.rarity === 'epic' ? 115 : chest.rarity === 'rare' ? 65 : 35;
        u.gold += gold; p.gold = u.gold;
        u.inventory.potion_small = (u.inventory.potion_small || 0) + (Math.random() < 0.35 ? 1 : 0);
        incQuest(u, 'chest', 1);
        addXp(u, chest.rarity === 'epic' ? 45 : 22, 30);
        emitEffect(world, { kind: 'loot', x: chest.x, y: chest.y - 20, text: `Cofre +${gold} oro`, color: '#ffd166', size: 1 });
      }
    }
  }
  for (const chest of world.chests.values()) {
    if (chest.opened) { chest.respawn -= dt; if (chest.respawn <= 0) { const p = spawnPoint(world); chest.x = p.x; chest.y = p.y; chest.opened = false; chest.rarity = pick(['common', 'common', 'rare', 'epic']); } }
  }
  for (const e of [...world.enemies.values()]) {
    if (e.hp <= 0) continue;
    e.anim = (e.anim || 0) + dt;
    e.attackCd = Math.max(0, (e.attackCd || 0) - dt);
    e.specialCd = Math.max(0, (e.specialCd || 0) - dt);
    e.stun = Math.max(0, (e.stun || 0) - dt);
    e.slow = Math.max(0, (e.slow || 0) - dt);
    let target = e.aggro ? world.players.get(e.aggro) : null;
    if (!target || target.deadTimer > 0 || dist(e, target) > 620) {
      let best = null, bestD = Infinity;
      for (const p of world.players.values()) {
        if (p.deadTimer > 0) continue;
        const d = dist(e, p);
        if (d < bestD) { best = p; bestD = d; }
      }
      if (bestD < (e.type === 'boss' ? 1100 : 560)) target = best;
    }
    if (target && e.stun <= 0) {
      const n = norm(target.x - e.x, target.y - e.y);
      const desired = e.speed * (e.slow > 0 ? 0.45 : 1) * (e.type === 'boss' && e.phase === 2 ? 1.2 : 1);
      e.vx += (n.x * desired - (e.vx || 0)) * 0.2;
      e.vy += (n.y * desired - (e.vy || 0)) * 0.2;
      e.x = clamp(e.x + e.vx * dt, 50, mapSize - 50);
      e.y = clamp(e.y + e.vy * dt, 50, mapSize - 50);
      const d = dist(e, target);
      if (d < e.radius + 42 && e.attackCd <= 0) {
        e.attackCd = e.type === 'boss' ? 1.15 : 1.45;
        damagePlayer(world, target, e.dmg, e);
        emitEffect(world, { kind: e.type === 'boss' ? 'bossSwipe' : 'enemySlash', x: e.x, y: e.y, angle: Math.atan2(target.y - e.y, target.x - e.x), radius: e.radius + 55, color: '#ff4d6d' });
      }
      if (e.type === 'boss') {
        e.phase = e.hp < e.maxHp * 0.45 ? 2 : 1;
        if (e.specialCd <= 0) {
          e.specialCd = e.phase === 2 ? 4.2 : 6.5;
          const radius = e.phase === 2 ? 240 : 185;
          emitEffect(world, { kind: 'bossNova', x: e.x, y: e.y, radius, color: world.map.palette[3] || '#ff006e' });
          for (const p of world.players.values()) if (p.deadTimer <= 0 && dist(e, p) < radius + 30) damagePlayer(world, p, e.dmg * (e.phase === 2 ? 1.65 : 1.25), e);
          if (world.enemies.size < 34 && Math.random() < 0.58) for (let i = 0; i < world.map.difficulty; i++) spawnEnemy(world);
        }
      }
    } else {
      e.vx = (e.vx || 0) * 0.9; e.vy = (e.vy || 0) * 0.9;
      e.x = clamp(e.x + Math.sin(world.time * 0.7 + e.anim) * 6 * dt, 50, mapSize - 50);
      e.y = clamp(e.y + Math.cos(world.time * 0.6 + e.anim) * 6 * dt, 50, mapSize - 50);
    }
  }
  for (const proj of [...world.projectiles.values()]) {
    proj.ttl -= dt; proj.x += proj.vx * dt; proj.y += proj.vy * dt;
    if (proj.ttl <= 0 || proj.x < 0 || proj.y < 0 || proj.x > mapSize || proj.y > mapSize) { world.projectiles.delete(proj.id); continue; }
    const owner = world.players.get(proj.owner); if (!owner) { world.projectiles.delete(proj.id); continue; }
    for (const e of world.enemies.values()) {
      if (Math.hypot(e.x - proj.x, e.y - proj.y) < e.radius + proj.radius) {
        damageEnemy(world, e, proj.dmg, owner, proj.kind === 'falcon' ? 'crit' : 'magic');
        proj.pierce = (proj.pierce || 0) - 1;
        if (proj.pierce < 0) { world.projectiles.delete(proj.id); break; }
      }
    }
  }
  for (const tr of [...world.traps.values()]) {
    tr.ttl -= dt; tr.tick -= dt;
    if (tr.ttl <= 0) { world.traps.delete(tr.id); continue; }
    const owner = world.players.get(tr.owner); if (!owner) continue;
    if (tr.tick <= 0) {
      tr.tick = 0.65;
      for (const e of world.enemies.values()) if (Math.hypot(e.x - tr.x, e.y - tr.y) < tr.radius + e.radius) { e.slow = 1.2; damageEnemy(world, e, tr.dmg, owner, 'trap'); }
    }
  }
  for (const tu of [...world.turrets.values()]) {
    tu.ttl -= dt; tu.fire -= dt;
    if (tu.ttl <= 0) { world.turrets.delete(tu.id); continue; }
    const owner = world.players.get(tu.owner); if (!owner) continue;
    if (tu.fire <= 0) {
      tu.fire = 0.85;
      let target = null, bestD = 420;
      for (const e of world.enemies.values()) { const d = Math.hypot(e.x - tu.x, e.y - tu.y); if (d < bestD) { bestD = d; target = e; } }
      if (target) {
        const n = norm(target.x - tu.x, target.y - tu.y);
        const proj = { id: id('p_'), owner: owner.id, kind: 'turret', x: tu.x, y: tu.y, vx: n.x * 700, vy: n.y * 700, ttl: 0.7, dmg: tu.dmg, radius: 8 };
        world.projectiles.set(proj.id, proj);
        emitEffect(world, { kind: 'shoot', x: tu.x, y: tu.y, angle: Math.atan2(n.y, n.x), color: '#00e5ff' });
      }
    }
  }
}

function playerWorld(socket) {
  const key = socket.data.worldKey;
  return key ? worlds.get(key) : null;
}
function getSocketUser(socket) {
  const token = socket.data.token;
  const uid = tokenToUser.get(token);
  return uid ? users[uid] : null;
}

io.on('connection', socket => {
  socket.on('joinWorld', ({ token, regionId, mapId } = {}, cb) => {
    const uid = tokenToUser.get(String(token || ''));
    const u = uid ? users[uid] : null;
    if (!u) { cb?.({ ok: false, error: 'Sesión inválida.' }); return; }
    const world = getWorld(regionId, mapId);
    const oldWorld = playerWorld(socket);
    if (oldWorld) oldWorld.players.delete(socket.id);
    socket.data.token = token; socket.data.userId = u.id; socket.data.worldKey = world.key;
    onlineByUser.set(u.id, socket.id);
    socket.join(world.key);
    const p = makePlayer(socket, u, world);
    world.players.set(socket.id, p);
    emitEffect(world, { kind: 'spawn', x: p.x, y: p.y, text: `${u.username} entró`, color: '#90e0ef', size: 1 });
    cb?.({ ok: true, selfId: socket.id, map: world.map, region: REGIONS.find(r => r.id === world.regionId), player: serializePlayer(p) });
  });
  socket.on('input', data => {
    const world = playerWorld(socket); if (!world) return;
    const p = world.players.get(socket.id); if (!p) return;
    p.input = {
      up: !!data?.up, down: !!data?.down, left: !!data?.left, right: !!data?.right,
      attack: !!data?.attack, dash: !!data?.dash, walk: !!data?.walk,
      angle: Number.isFinite(data?.angle) ? data.angle : p.angle
    };
    p.lastActive = now();
  });
  socket.on('cast', data => {
    const world = playerWorld(socket); if (!world) return;
    const p = world.players.get(socket.id); if (!p) return;
    useSkill(world, p, data?.skillId, data?.target || {});
  });
  socket.on('useItem', (data, cb) => {
    const world = playerWorld(socket); const p = world?.players.get(socket.id); const u = getSocketUser(socket);
    const item = String(data?.itemId || '');
    if (!world || !p || !u || p.deadTimer > 0) return cb?.({ ok: false });
    if ((u.inventory[item] || 0) <= 0) return cb?.({ ok: false, error: 'No tenés ese item.' });
    if (item === 'potion_small') healPlayer(world, p, 45);
    else if (item === 'potion_large') healPlayer(world, p, 110);
    else return cb?.({ ok: false, error: 'Item no usable.' });
    u.inventory[item] -= 1; markDirty();
    cb?.({ ok: true, inventory: u.inventory });
  });
  socket.on('chat', msg => {
    const world = playerWorld(socket); const u = getSocketUser(socket);
    const text = String(msg?.text || '').trim().slice(0, 160);
    if (!u || !text) return;
    const payload = { username: u.username, text, t: now() };
    if (world) io.to(world.key).emit('chat', payload); else socket.emit('chat', payload);
  });
  socket.on('disconnect', () => {
    const world = playerWorld(socket);
    if (world) {
      const p = world.players.get(socket.id);
      if (p) emitEffect(world, { kind: 'leave', x: p.x, y: p.y, text: `${p.username} salió`, color: '#ffb703', size: 1 });
      world.players.delete(socket.id);
    }
    if (socket.data.userId && onlineByUser.get(socket.data.userId) === socket.id) onlineByUser.delete(socket.data.userId);
  });
});

setInterval(() => {
  for (const world of worlds.values()) updateWorld(world, DT);
}, 1000 / TICK_RATE).unref();
setInterval(() => {
  for (const world of worlds.values()) {
    if (world.players.size === 0) continue;
    io.to(world.key).emit('snapshot', visibleSnapshot(world));
  }
}, 1000 / SNAPSHOT_RATE).unref();

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
server.listen(PORT, () => console.log(`Neon Brawl Legendary MMORPG listo en http://localhost:${PORT}`));
