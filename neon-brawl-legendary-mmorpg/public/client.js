'use strict';

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const hypot = Math.hypot;
const now = () => performance.now();

const state = {
  token: localStorage.getItem('nb_token') || '',
  user: null,
  config: null,
  selected: { regionId: 'sa-east', mapId: 'eldergrove', classId: 'ronin', raceId: 'human', cosmetics: {} },
  socket: null,
  selfId: null,
  joined: false,
  snapshot: null,
  visual: { players: new Map(), enemies: new Map(), projectiles: new Map(), chests: new Map() },
  keys: {}, mouse: { x: 0, y: 0, worldX: 0, worldY: 0, down: false },
  camera: { x: 1000, y: 1000, shake: 0, zoom: 1 },
  particles: [], floating: [], decorCache: new Map(),
  lastInputAt: 0, pingSentAt: 0, latency: 0,
  graphics: JSON.parse(localStorage.getItem('nb_graphics') || 'null') || {
    quality: 'ultra', scale: 1, foliage: 1, particles: 1, shadows: true, weather: true, smooth: true, sound: true
  },
  audio: { ctx: null, master: null, music: null, unlocked: false },
  previewT: 0
};

const boot = $('#boot');
setTimeout(() => boot.classList.add('hidden'), 900);

function toast(msg, ms = 2800) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}
async function api(path, method = 'GET', body) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Error del servidor');
  return data;
}
function showScreen(id) {
  ['authScreen', 'lobbyScreen', 'gameScreen'].forEach(x => $('#' + x).classList.toggle('hidden', x !== id));
}
function classById(id) { return state.config.classes.find(c => c.id === id) || state.config.classes[0]; }
function raceById(id) { return state.config.races.find(r => r.id === id) || state.config.races[0]; }
function mapById(id) { return state.config.maps.find(m => m.id === id) || state.config.maps[0]; }
function regionById(id) { return state.config.regions.find(r => r.id === id) || state.config.regions[0]; }
function cssSafe(v) { return String(v).replace(/[^a-zA-Z0-9#(),.%\- ]/g, ''); }

async function bootApp() {
  state.config = (await api('/api/config')).ok ? (await fetch('/api/config').then(r => r.json())).regions ? null : null : null;
}
async function loadConfig() {
  const data = await fetch('/api/config').then(r => r.json());
  state.config = data;
  populateStaticUI();
  hydrateGraphicsUI();
  if (state.token) {
    try {
      const me = await api('/api/me');
      enterLobby(me.user);
    } catch (e) { localStorage.removeItem('nb_token'); showScreen('authScreen'); }
  } else showScreen('authScreen');
  requestAnimationFrame(previewLoop);
}

function setupAuth() {
  $$('[data-auth-tab]').forEach(btn => btn.addEventListener('click', () => {
    $$('[data-auth-tab]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    $('#loginForm').classList.toggle('active', btn.dataset.authTab === 'login');
    $('#registerForm').classList.toggle('active', btn.dataset.authTab === 'register');
  }));
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#authMsg').textContent = 'Entrando...';
    try {
      const data = await api('/api/login', 'POST', { username: $('#loginUser').value, password: $('#loginPass').value });
      state.token = data.token; localStorage.setItem('nb_token', state.token); enterLobby(data.user);
    } catch (err) { $('#authMsg').textContent = err.message; }
  });
  $('#registerForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#authMsg').textContent = 'Creando héroe...';
    try {
      const data = await api('/api/register', 'POST', { username: $('#regUser').value, password: $('#regPass').value });
      state.token = data.token; localStorage.setItem('nb_token', state.token); enterLobby(data.user);
      toast('Cuenta creada. Personalizá tu héroe antes de entrar.');
    } catch (err) { $('#authMsg').textContent = err.message; }
  });
}
function populateStaticUI() {
  const regionSelect = $('#regionSelect');
  regionSelect.innerHTML = state.config.regions.map(r => `<option value="${r.id}">${r.name} — ${r.city}</option>`).join('');
  regionSelect.addEventListener('change', () => { state.selected.regionId = regionSelect.value; renderMapCard(); });
  const mapSelect = $('#mapSelect');
  mapSelect.innerHTML = state.config.maps.map(m => `<option value="${m.id}">${m.name} · Dif. ${m.difficulty}</option>`).join('');
  mapSelect.addEventListener('change', () => { state.selected.mapId = mapSelect.value; renderMapCard(); });
  $('#quickQuality').addEventListener('change', e => { state.graphics.quality = e.target.value; applyQualityPreset(e.target.value); saveGraphics(); hydrateGraphicsUI(); });
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => {
    $$('.nav-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active');
    $$('.panel').forEach(p => p.classList.remove('active')); $('#' + btn.dataset.panel).classList.add('active');
  }));
  $('#refreshMe').addEventListener('click', refreshMe);
  $('#playBtn').addEventListener('click', joinWorld);
  $('#saveCharacter').addEventListener('click', saveCharacter);
  $('#addFriend').addEventListener('click', addFriend);
  $('#applyGraphics').addEventListener('click', () => { readGraphicsUI(); saveGraphics(); toast('Ajustes gráficos aplicados.'); resizeGame(); });
  $('#leaveWorld').addEventListener('click', leaveWorld);
  $('#chatInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const text = e.currentTarget.value.trim();
      if (text && state.socket) state.socket.emit('chat', { text });
      e.currentTarget.value = '';
      e.currentTarget.blur();
    }
  });
  renderCreatorChoices();
  renderCosmetics();
  renderMapCard();
}
function enterLobby(user) {
  state.user = user;
  state.selected.classId = user.classId;
  state.selected.raceId = user.raceId;
  state.selected.cosmetics = { ...user.cosmetics };
  $('#profileName').textContent = user.username;
  $('#profileLevel').textContent = `Nv. ${user.level}`;
  $('#profileLevel').title = `${user.xp} XP actual`;
  showScreen('lobbyScreen');
  renderCreatorChoices();
  renderCosmetics();
  renderUserPanels();
  loadLeaderboard();
  renderMapCard();
}
async function refreshMe() {
  try { enterLobby((await api('/api/me')).user); toast('Datos actualizados.'); } catch (e) { toast(e.message); }
}
function renderUserPanels() {
  const u = state.user;
  $('#profileName').textContent = u.username;
  $('#profileLevel').textContent = `Nv. ${u.level}`;
  $('#previewRace').textContent = raceById(state.selected.raceId).name;
  $('#previewClass').textContent = classById(state.selected.classId).name;
  $('#previewPower').textContent = `Poder ${u.stats.power}`;
  $('#walletGold').textContent = `${u.gold} oro`;
  $('#walletCrystals').textContent = `${u.crystals} cristales`;
  renderFriends(); renderQuests(); renderPass(); renderShop();
}
function renderCreatorChoices() {
  if (!state.config) return;
  $('#raceList').innerHTML = state.config.races.map(r => `<button class="choice ${state.selected.raceId === r.id ? 'active' : ''}" data-race="${r.id}"><b>${r.name}</b><span>${r.lore}</span></button>`).join('');
  $$('[data-race]').forEach(btn => btn.onclick = () => { state.selected.raceId = btn.dataset.race; renderCreatorChoices(); renderUserPanels(); });
  $('#classList').innerHTML = state.config.classes.map(c => `<button class="choice ${state.selected.classId === c.id ? 'active' : ''}" data-class="${c.id}"><b>${c.name} · ${c.weapon}</b><span>${c.role}. ${c.primary}. ${c.skills.map(s => s.key + ':' + s.name).join(' · ')}</span></button>`).join('');
  $$('[data-class]').forEach(btn => btn.onclick = () => { state.selected.classId = btn.dataset.class; renderCreatorChoices(); renderUserPanels(); });
}
function renderCosmetics() {
  const labels = { skin: 'Piel', hair: 'Pelo/casco', hairColor: 'Color pelo', armor: 'Armadura', armorColor: 'Color armadura', aura: 'Aura', weaponSkin: 'Arma', cape: 'Capa', voice: 'Voz', stance: 'Postura' };
  const html = Object.entries(state.config.cosmetics).map(([key, values]) => {
    const opts = values.map(v => `<option value="${cssSafe(v)}" ${state.selected.cosmetics[key] === v ? 'selected' : ''}>${v}</option>`).join('');
    return `<label>${labels[key] || key}<select data-cos="${key}">${opts}</select></label>`;
  }).join('');
  $('#cosmeticControls').innerHTML = html;
  $$('[data-cos]').forEach(sel => sel.onchange = () => { state.selected.cosmetics[sel.dataset.cos] = sel.value; renderUserPanels(); });
}
async function saveCharacter() {
  try {
    const data = await api('/api/customize', 'POST', { classId: state.selected.classId, raceId: state.selected.raceId, cosmetics: state.selected.cosmetics });
    state.user = data.user; renderUserPanels(); toast('Personaje guardado.');
  } catch (e) { toast(e.message); }
}
function renderMapCard() {
  if (!state.config) return;
  const m = mapById(state.selected.mapId);
  const r = regionById(state.selected.regionId);
  $('#regionHint').textContent = r.pingHint;
  $('#mapHint').textContent = `Jefe: ${m.boss}. Bioma: ${m.biome}.`;
  const card = $('#mapCard');
  card.style.setProperty('--mapGlow', m.palette[3] + '44');
  card.innerHTML = `<div><h3>${m.name}</h3><p><b>Región:</b> ${r.name} · ${r.city}</p><p><b>Jefe:</b> ${m.boss}</p><p><b>Enemigos:</b> ${m.enemies.join(', ')}</p><p><b>Detalle ambiental:</b> ${biomeText(m.biome)}</p></div><div class="biome-preview" style="--c1:${m.palette[0]};--c2:${m.palette[1]};--c3:${m.palette[3]}"></div>`;
}
function biomeText(b) {
  return {
    forest: 'pasto, hojas, árboles, raíces y luciérnagas', volcano: 'lava, ceniza, rocas calientes y humo', snow: 'nieve, cristales, pinos y ventisca', city: 'neones, edificios, cables y lluvia', desert: 'arena, ruinas, cactus y viento', swamp: 'agua oscura, juncos, niebla y hongos', temple: 'mármol, nubes, estatuas y luz sagrada', abyss: 'grietas, sombras, cristales oscuros y energía void', town: 'calles, puestos, faroles y cajas', reef: 'coral, burbujas, cristales y agua mágica'
  }[b] || 'ambiente dinámico';
}
async function loadLeaderboard() {
  try {
    const data = await api('/api/leaderboard');
    $('#leaderboard').innerHTML = data.power.slice(0, 10).map((p, i) => `<div class="leader-row"><b>#${i + 1} ${p.username}</b><span>Nv.${p.level} · Poder ${p.stats.power} · ${p.online ? '🟢 online' : '⚫ offline'}</span></div>`).join('') || '<p class="msg">Sin jugadores todavía.</p>';
  } catch (e) { $('#leaderboard').innerHTML = `<p class="msg">${e.message}</p>`; }
}
function renderFriends() {
  const u = state.user;
  $('#requestsList').innerHTML = u.friendRequestsIn.length ? u.friendRequestsIn.map(f => `<div class="friend-row"><div><b>${f.username}</b><span>Nv.${f.level}</span></div><button class="primary-btn small" data-accept="${f.id}">Aceptar</button></div>`).join('') : '<p class="msg">No hay solicitudes.</p>';
  $$('[data-accept]').forEach(btn => btn.onclick = async () => { try { const d = await api('/api/friends/accept', 'POST', { id: btn.dataset.accept }); enterLobby(d.user); } catch (e) { toast(e.message); } });
  $('#friendsList').innerHTML = u.friends.length ? u.friends.map(f => `<div class="friend-row"><div><b>${f.online ? '🟢' : '⚫'} ${f.username}</b><span>Nv.${f.level} · ${f.raceId}/${f.classId}</span></div><button class="ghost-btn" data-remove="${f.id}">Quitar</button></div>`).join('') : '<p class="msg">Agregá amigos por nombre.</p>';
  $$('[data-remove]').forEach(btn => btn.onclick = async () => { try { const d = await api('/api/friends/remove', 'POST', { id: btn.dataset.remove }); enterLobby(d.user); } catch (e) { toast(e.message); } });
}
async function addFriend() {
  const username = $('#friendName').value.trim();
  if (!username) return;
  try { const d = await api('/api/friends/request', 'POST', { username }); enterLobby(d.user); $('#friendName').value = ''; toast('Solicitud enviada.'); } catch (e) { toast(e.message); }
}
function renderQuests() {
  const q = state.user.quests;
  const rows = [...q.daily.map(x => ({ ...x, type: 'Diaria' })), ...q.weekly.map(x => ({ ...x, type: 'Semanal' }))];
  $('#questList').innerHTML = rows.map(x => `<div class="quest-row"><div><b>${x.type}: ${x.title}</b><span>${x.progress}/${x.target} · +${x.rewardGold} oro · +${x.rewardPass} pase</span><div class="progress"><i style="width:${Math.round((x.progress / x.target) * 100)}%"></i></div></div><button class="primary-btn small" data-claimq="${x.id}" ${x.progress < x.target || x.claimed ? 'disabled' : ''}>${x.claimed ? 'OK' : 'Reclamar'}</button></div>`).join('');
  $$('[data-claimq]').forEach(btn => btn.onclick = async () => { try { const d = await api('/api/quest/claim', 'POST', { id: btn.dataset.claimq }); enterLobby(d.user); toast('Misión reclamada.'); } catch (e) { toast(e.message); } });
}
function renderPass() {
  $('#passList').innerHTML = state.config.battlePass.slice(0, 60).map(x => {
    const ready = state.user.battlePassXp >= x.xpRequired;
    const claimed = state.user.passClaimed.includes(x.level);
    return `<div class="pass-row"><div><b>Nivel ${x.level}</b><span>${x.reward.label} · ${state.user.battlePassXp}/${x.xpRequired} XP</span><div class="progress"><i style="width:${Math.min(100, Math.round((state.user.battlePassXp / x.xpRequired) * 100))}%"></i></div></div><button class="primary-btn small" data-pass="${x.level}" ${!ready || claimed ? 'disabled' : ''}>${claimed ? 'OK' : 'Claim'}</button></div>`;
  }).join('');
  $$('[data-pass]').forEach(btn => btn.onclick = async () => { try { const d = await api('/api/pass/claim', 'POST', { level: Number(btn.dataset.pass) }); enterLobby(d.user); toast('Recompensa reclamada.'); } catch (e) { toast(e.message); } });
}
function renderShop() {
  $('#shopList').innerHTML = state.config.shop.map(item => `<div class="shop-item"><strong>${item.icon || '🎁'}</strong><div><h3>${item.name}</h3><p class="msg">${item.desc || item.type}</p></div><b>${item.price} ${item.currency}</b><button class="primary-btn small" data-buy="${item.id}">Comprar</button></div>`).join('');
  $$('[data-buy]').forEach(btn => btn.onclick = async () => { try { const d = await api('/api/shop/buy', 'POST', { itemId: btn.dataset.buy }); enterLobby(d.user); toast('Compra realizada.'); } catch (e) { toast(e.message); } });
}
function hydrateGraphicsUI() {
  $('#gQuality').value = state.graphics.quality;
  $('#gScale').value = state.graphics.scale;
  $('#gFoliage').value = state.graphics.foliage;
  $('#gParticles').value = state.graphics.particles;
  $('#gShadows').value = state.graphics.shadows ? 'on' : 'off';
  $('#gWeather').value = state.graphics.weather ? 'on' : 'off';
  $('#gSmooth').value = state.graphics.smooth ? 'on' : 'off';
  $('#gSound').value = state.graphics.sound ? 'on' : 'off';
  $('#quickQuality').value = state.graphics.quality;
}
function readGraphicsUI() {
  state.graphics.quality = $('#gQuality').value;
  state.graphics.scale = Number($('#gScale').value);
  state.graphics.foliage = Number($('#gFoliage').value);
  state.graphics.particles = Number($('#gParticles').value);
  state.graphics.shadows = $('#gShadows').value === 'on';
  state.graphics.weather = $('#gWeather').value === 'on';
  state.graphics.smooth = $('#gSmooth').value === 'on';
  state.graphics.sound = $('#gSound').value === 'on';
}
function applyQualityPreset(q) {
  const presets = { ultra: [1, 1, 1, true, true], high: [.9, .75, .85, true, true], medium: [.82, .45, .55, true, false], low: [.72, .18, .2, false, false] };
  const p = presets[q] || presets.high;
  Object.assign(state.graphics, { quality: q, scale: p[0], foliage: p[1], particles: p[2], shadows: p[3], weather: p[4] });
}
function saveGraphics() { localStorage.setItem('nb_graphics', JSON.stringify(state.graphics)); }

function setupSocket() {
  if (state.socket) return;
  state.socket = io({ transports: ['websocket', 'polling'] });
  state.socket.on('snapshot', snap => {
    state.snapshot = snap;
    state.latency = Math.round(now() - state.pingSentAt);
    ingestSnapshot(snap);
  });
  state.socket.on('chat', msg => addChat(msg.username, msg.text));
  state.socket.on('connect_error', () => toast('No se pudo conectar al servidor online.'));
}
function joinWorld() {
  unlockAudio();
  setupSocket();
  readGraphicsUI(); saveGraphics();
  state.selected.regionId = $('#regionSelect').value;
  state.selected.mapId = $('#mapSelect').value;
  state.socket.emit('joinWorld', { token: state.token, regionId: state.selected.regionId, mapId: state.selected.mapId }, res => {
    if (!res || !res.ok) return toast(res?.error || 'No se pudo entrar.');
    state.selfId = res.selfId; state.joined = true; state.snapshot = null;
    state.visual.players.clear(); state.visual.enemies.clear(); state.visual.projectiles.clear(); state.visual.chests.clear();
    state.camera.x = res.player.x; state.camera.y = res.player.y;
    showScreen('gameScreen'); resizeGame(); setupSkillbar();
    $('#worldName').textContent = res.map.name;
    $('#worldInfo').textContent = `${res.region.name} · ${$('#modeSelect').value}`;
    addChat('Sistema', `Entraste a ${res.map.name}. WASD moverse, click atacar, Q/E/R habilidades, 1 poción.`);
    requestAnimationFrame(gameLoop);
  });
}
function leaveWorld() {
  state.joined = false;
  showScreen('lobbyScreen');
  refreshMe(); loadLeaderboard();
}
function setupSkillbar() {
  const c = classById(state.user.classId);
  $('#skillQ').textContent = c.skills[0]?.name || 'Q'; $('#skillE').textContent = c.skills[1]?.name || 'E'; $('#skillR').textContent = c.skills[2]?.name || 'R';
  $('#hudName').textContent = state.user.username; $('#hudClass').textContent = `${raceById(state.user.raceId).name} · ${c.name}`;
}
function addChat(user, text) {
  const log = $('#chatLog');
  const div = document.createElement('div'); div.innerHTML = `<b>${escapeHtml(user)}:</b> ${escapeHtml(text)}`;
  log.appendChild(div); log.scrollTop = log.scrollHeight;
  while (log.children.length > 80) log.firstChild.remove();
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function ingestSnapshot(snap) {
  const updateMap = (map, list) => {
    const ids = new Set();
    for (const obj of list) {
      ids.add(obj.id);
      const v = map.get(obj.id);
      if (!v) map.set(obj.id, { ...obj, sx: obj.x, sy: obj.y, tx: obj.x, ty: obj.y, last: now() });
      else { Object.assign(v, obj, { sx: state.graphics.smooth ? v.x : obj.x, sy: state.graphics.smooth ? v.y : obj.y, tx: obj.x, ty: obj.y, last: now() }); }
    }
    for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
  };
  updateMap(state.visual.players, snap.players || []);
  updateMap(state.visual.enemies, snap.enemies || []);
  updateMap(state.visual.projectiles, snap.projectiles || []);
  updateMap(state.visual.chests, snap.chests || []);
  for (const fx of snap.effects || []) spawnClientFx(fx);
}
function spawnClientFx(fx) {
  if (fx.dmg || fx.text) state.floating.push({ x: fx.x, y: fx.y, vy: -38, life: 1.1, text: fx.text || String(fx.dmg), color: fx.color || '#fff', size: fx.size || 1 });
  const mult = state.graphics.particles;
  const count = Math.floor(({ slash: 12, crit: 18, magic: 18, meteor: 34, bossNova: 52, heal: 16, loot: 12, spawn: 24, death: 32, dash: 20, aoe: 30 }[fx.kind] || 8) * mult);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU, sp = 35 + Math.random() * 260;
    state.particles.push({ x: fx.x, y: fx.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: .35 + Math.random() * .75, max: 1, size: 2 + Math.random() * 8 * (fx.size || 1), color: fx.color || colorForFx(fx.kind), kind: fx.kind });
  }
  if (['slash', 'crit', 'magic', 'meteor', 'bossNova', 'playerhit', 'heal', 'loot', 'dash', 'shoot'].includes(fx.kind)) playSound(fx.kind);
  if (['meteor', 'bossNova', 'bossSwipe', 'death', 'crit'].includes(fx.kind)) state.camera.shake = Math.max(state.camera.shake, fx.kind === 'bossNova' ? 18 : 8);
}
function colorForFx(k) { return ({ heal: '#3cff9b', magic: '#c77dff', meteor: '#ff7b00', bossNova: '#ff006e', crit: '#ffd166', loot: '#ffd166', dash: '#90e0ef' }[k] || '#ffffff'); }

const gameCanvas = $('#gameCanvas');
const g = gameCanvas.getContext('2d');
const minimap = $('#minimap');
const mg = minimap.getContext('2d');
const previewCanvas = $('#previewCanvas');
const pg = previewCanvas.getContext('2d');
let vw = 1280, vh = 720, dpr = 1, lastFrame = now();
function resizeGame() {
  dpr = Math.min(2, window.devicePixelRatio || 1) * (state.graphics.scale || 1);
  vw = Math.floor(innerWidth); vh = Math.floor(innerHeight);
  gameCanvas.width = Math.floor(vw * dpr); gameCanvas.height = Math.floor(vh * dpr);
  gameCanvas.style.width = vw + 'px'; gameCanvas.style.height = vh + 'px';
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeGame);
window.addEventListener('keydown', e => {
  if (['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','Space','KeyQ','KeyE','KeyR','Digit1','Escape','Enter'].includes(e.code)) {
    if (e.code !== 'Enter' || document.activeElement !== $('#chatInput')) e.preventDefault();
  }
  if (e.code === 'Enter' && state.joined) { $('#chatInput').focus(); return; }
  if (document.activeElement === $('#chatInput')) return;
  state.keys[e.code] = true;
  if (state.joined && ['KeyQ','KeyE','KeyR'].includes(e.code)) castKey(e.code.replace('Key',''));
  if (state.joined && e.code === 'Digit1') useItem('potion_small');
  if (state.joined && e.code === 'Escape') leaveWorld();
});
window.addEventListener('keyup', e => { state.keys[e.code] = false; });
gameCanvas.addEventListener('mousemove', e => { const r = gameCanvas.getBoundingClientRect(); state.mouse.x = e.clientX - r.left; state.mouse.y = e.clientY - r.top; });
gameCanvas.addEventListener('mousedown', e => { if (e.button === 0) { state.mouse.down = true; unlockAudio(); } });
window.addEventListener('mouseup', e => { if (e.button === 0) state.mouse.down = false; });
function castKey(k) {
  const c = classById(state.user.classId); const skill = c.skills.find(s => s.key === k);
  if (skill && state.socket) state.socket.emit('cast', { skillId: skill.id, target: { x: state.mouse.worldX, y: state.mouse.worldY } });
}
function useItem(itemId) { if (state.socket) state.socket.emit('useItem', { itemId }, res => { if (res?.ok && state.user) state.user.inventory = res.inventory; else if (res?.error) toast(res.error); }); }
function sendInput() {
  if (!state.joined || !state.socket || !state.selfId) return;
  const me = state.visual.players.get(state.selfId);
  if (me) {
    const angle = Math.atan2(state.mouse.worldY - me.y, state.mouse.worldX - me.x);
    state.socket.emit('input', {
      up: state.keys.KeyW || state.keys.ArrowUp,
      down: state.keys.KeyS || state.keys.ArrowDown,
      left: state.keys.KeyA || state.keys.ArrowLeft,
      right: state.keys.KeyD || state.keys.ArrowRight,
      walk: state.keys.ShiftLeft || state.keys.ShiftRight,
      dash: state.keys.Space,
      attack: state.mouse.down,
      angle
    });
    state.pingSentAt = now();
  }
}
setInterval(sendInput, 1000 / 30);

function gameLoop(t) {
  if (!state.joined) return;
  const dt = Math.min(.05, (t - lastFrame) / 1000 || .016); lastFrame = t;
  updateVisual(dt);
  drawGame(dt, t / 1000);
  requestAnimationFrame(gameLoop);
}
function updateVisual(dt) {
  const smoothT = state.graphics.smooth ? clamp(dt * 12, 0, 1) : 1;
  for (const map of [state.visual.players, state.visual.enemies, state.visual.projectiles, state.visual.chests]) {
    for (const o of map.values()) { o.x = lerp(o.x, o.tx ?? o.x, smoothT); o.y = lerp(o.y, o.ty ?? o.y, smoothT); }
  }
  const me = state.visual.players.get(state.selfId);
  if (me) {
    const targetZoom = state.graphics.quality === 'low' ? 0.92 : 1;
    state.camera.zoom = lerp(state.camera.zoom, targetZoom, .04);
    state.camera.x = lerp(state.camera.x, me.x, .10);
    state.camera.y = lerp(state.camera.y, me.y, .10);
    state.mouse.worldX = state.camera.x + (state.mouse.x - vw / 2) / state.camera.zoom;
    state.mouse.worldY = state.camera.y + (state.mouse.y - vh / 2) / state.camera.zoom;
  }
  state.camera.shake = Math.max(0, state.camera.shake - dt * 34);
  for (const p of state.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .94; p.vy = p.vy * .94 + 18 * dt; }
  state.particles = state.particles.filter(p => p.life > 0).slice(-900);
  for (const f of state.floating) { f.life -= dt; f.y += f.vy * dt; f.vy += 24 * dt; }
  state.floating = state.floating.filter(f => f.life > 0).slice(-180);
}
function screenTransform(ctx) {
  const shakeX = (Math.random() - .5) * state.camera.shake;
  const shakeY = (Math.random() - .5) * state.camera.shake;
  ctx.translate(vw / 2 + shakeX, vh / 2 + shakeY);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);
}
function drawGame(dt, time) {
  g.clearRect(0, 0, vw, vh);
  const map = mapById(state.selected.mapId);
  g.save(); screenTransform(g);
  drawEnvironment(g, map, time);
  const objects = [];
  for (const c of state.visual.chests.values()) if (!c.opened) objects.push({ y: c.y, type: 'chest', obj: c });
  for (const tr of state.snapshot?.traps || []) objects.push({ y: tr.y, type: 'trap', obj: tr });
  for (const tu of state.snapshot?.turrets || []) objects.push({ y: tu.y, type: 'turret', obj: tu });
  for (const e of state.visual.enemies.values()) objects.push({ y: e.y, type: 'enemy', obj: e });
  for (const p of state.visual.players.values()) objects.push({ y: p.y, type: 'player', obj: p });
  objects.sort((a, b) => a.y - b.y);
  for (const item of objects) {
    if (!inView(item.obj.x, item.obj.y, 220)) continue;
    if (item.type === 'chest') drawChest(g, item.obj, time);
    if (item.type === 'trap') drawTrap(g, item.obj, time);
    if (item.type === 'turret') drawTurret(g, item.obj, time);
    if (item.type === 'enemy') drawEnemy(g, item.obj, time, map);
    if (item.type === 'player') drawPlayer(g, item.obj, time, item.obj.id === state.selfId);
  }
  for (const p of state.visual.projectiles.values()) if (inView(p.x, p.y, 80)) drawProjectile(g, p, time);
  drawParticles(g);
  drawFloating(g);
  g.restore();
  drawVignette(g, map);
  drawHUD(); drawMinimap(map);
}
function inView(x, y, pad = 0) { return Math.abs(x - state.camera.x) < vw / state.camera.zoom / 2 + pad && Math.abs(y - state.camera.y) < vh / state.camera.zoom / 2 + pad; }
function seedRand(seed) { let x = Math.sin(seed) * 10000; return x - Math.floor(x); }
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24); } return Math.abs(h); }
function getDecor(map) {
  const key = map.id + ':' + state.graphics.foliage + ':' + state.graphics.quality;
  if (state.decorCache.has(key)) return state.decorCache.get(key);
  const density = { ultra: 420, high: 300, medium: 170, low: 80 }[state.graphics.quality] || 240;
  const count = Math.floor(density * (0.35 + state.graphics.foliage * .9));
  const list = [];
  const seed = hashStr(map.id);
  for (let i = 0; i < count; i++) {
    const r1 = seedRand(seed + i * 11.13), r2 = seedRand(seed + i * 17.71), r3 = seedRand(seed + i * 4.31), r4 = seedRand(seed + i * 8.98);
    list.push({ x: 80 + r1 * (map.size - 160), y: 80 + r2 * (map.size - 160), s: .5 + r3 * 1.9, rot: r4 * TAU, variant: Math.floor(seedRand(seed + i * 2.5) * 6) });
  }
  state.decorCache.set(key, list); return list;
}
function drawEnvironment(ctx, map, time) {
  const s = map.size;
  const grd = ctx.createLinearGradient(0, 0, s, s);
  grd.addColorStop(0, map.palette[0]); grd.addColorStop(.55, map.palette[1]); grd.addColorStop(1, map.palette[2] || map.palette[1]);
  ctx.fillStyle = grd; ctx.fillRect(0, 0, s, s);
  ctx.save(); ctx.globalAlpha = .22;
  const tile = map.biome === 'city' ? 120 : 180;
  ctx.strokeStyle = map.palette[3] || 'rgba(255,255,255,.15)'; ctx.lineWidth = 1;
  for (let x = 0; x < s; x += tile) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke(); }
  for (let y = 0; y < s; y += tile) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
  ctx.restore();
  drawBiomeTexture(ctx, map, time);
  const decor = getDecor(map);
  for (const d of decor) if (inView(d.x, d.y, 180)) drawDecor(ctx, map, d, time);
  drawMapBorders(ctx, map);
  if (state.graphics.weather) drawWeather(ctx, map, time);
}
function drawBiomeTexture(ctx, map, time) {
  const step = state.graphics.quality === 'low' ? 240 : 130;
  ctx.save();
  for (let x = -step; x < map.size + step; x += step) for (let y = -step; y < map.size + step; y += step) {
    const r = seedRand(hashStr(map.id) + x * .13 + y * .27);
    if (r < .45) continue;
    const xx = x + r * step, yy = y + seedRand(r * 999) * step;
    ctx.globalAlpha = .08 + r * .05;
    ctx.fillStyle = map.palette[3] || '#fff';
    if (map.biome === 'volcano') drawCrack(ctx, xx, yy, 60 + r * 90, '#ff6b2b');
    else if (map.biome === 'snow') { ctx.beginPath(); ctx.arc(xx, yy, 18 + r * 32, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    else if (map.biome === 'city') { ctx.fillRect(xx - 42, yy - 4, 84, 8); ctx.fillRect(xx - 4, yy - 42, 8, 84); }
    else if (map.biome === 'desert') { ctx.beginPath(); ctx.ellipse(xx, yy, 62, 14, r * TAU, 0, TAU); ctx.fill(); }
    else if (map.biome === 'reef') { ctx.beginPath(); ctx.arc(xx, yy, 35, 0, TAU); ctx.strokeStyle = '#a0ffff'; ctx.lineWidth = 3; ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(xx, yy, 20 + r * 50, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}
function drawCrack(ctx, x, y, len, color) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < 5; i++) ctx.lineTo(x + (Math.random() - .5) * len, y + i * len / 5); ctx.stroke(); ctx.restore(); }
function drawDecor(ctx, map, d, time) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.scale(d.s, d.s);
  const b = map.biome;
  if (b === 'forest') drawTree(ctx, d.variant, time);
  else if (b === 'volcano') drawLavaRock(ctx, d.variant);
  else if (b === 'snow') drawPine(ctx, d.variant);
  else if (b === 'city') drawNeonProp(ctx, d.variant, time);
  else if (b === 'desert') drawDesertProp(ctx, d.variant);
  else if (b === 'swamp') drawSwampProp(ctx, d.variant, time);
  else if (b === 'temple') drawTempleProp(ctx, d.variant);
  else if (b === 'abyss') drawAbyssProp(ctx, d.variant, time);
  else if (b === 'town') drawTownProp(ctx, d.variant);
  else if (b === 'reef') drawReefProp(ctx, d.variant, time);
  ctx.restore();
}
function drawTree(ctx, v, t) { drawShadow(ctx, 0, 8, 32, 14); ctx.fillStyle = '#3b2415'; roundRect(ctx, -7, -45, 14, 55, 6, true); for (let i = 0; i < 5; i++) { ctx.fillStyle = ['#195c35','#247d43','#3aa85d','#68c46f'][i%4]; ctx.beginPath(); ctx.ellipse(Math.sin(t+i)*4 + (i-2)*8, -48 - i*8, 25 - i*2, 18, i*.4, 0, TAU); ctx.fill(); } }
function drawPine(ctx) { drawShadow(ctx, 0, 8, 28, 12); ctx.fillStyle = '#4d3422'; roundRect(ctx, -5, -36, 10, 46, 4, true); for (let i = 0; i < 4; i++) { ctx.fillStyle = i%2 ? '#dff8ff' : '#1f6b5b'; ctx.beginPath(); ctx.moveTo(0, -90 + i*18); ctx.lineTo(-34 + i*5, -38 + i*12); ctx.lineTo(34 - i*5, -38 + i*12); ctx.closePath(); ctx.fill(); } }
function drawLavaRock(ctx) { drawShadow(ctx, 0, 8, 30, 12); ctx.fillStyle = '#231316'; poly(ctx, [[-26,8],[-16,-18],[8,-28],[30,-4],[18,14]], true); ctx.strokeStyle = '#ff6b2b'; ctx.lineWidth = 2; ctx.shadowColor = '#ff6b2b'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.moveTo(-10,-12); ctx.lineTo(0,4); ctx.lineTo(14,-8); ctx.stroke(); }
function drawNeonProp(ctx, v, t) { drawShadow(ctx, 0, 10, 34, 12); ctx.fillStyle = '#111832'; roundRect(ctx, -18, -66, 36, 76, 5, true); ctx.fillStyle = v%2?'#00e5ff':'#ff4fd8'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; for(let y=-54;y<0;y+=16) ctx.fillRect(-10,y,20,5); ctx.shadowBlur = 0; }
function drawDesertProp(ctx, v) { drawShadow(ctx, 0, 8, 28, 10); if(v%2){ctx.strokeStyle='#2e7d45';ctx.lineWidth=8;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,8);ctx.lineTo(0,-48);ctx.moveTo(0,-20);ctx.lineTo(-18,-32);ctx.moveTo(0,-30);ctx.lineTo(18,-42);ctx.stroke();}else{ctx.fillStyle='#c9974a';ctx.beginPath();ctx.ellipse(0,0,36,12,.2,0,TAU);ctx.fill();}}
function drawSwampProp(ctx, v, t) { drawShadow(ctx,0,8,30,10); ctx.fillStyle = v%2 ? '#7d4f22' : '#3b5f3c'; for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(-20+i*10, -8-Math.sin(t+i)*4, 6, 32, .2, 0, TAU);ctx.fill();} ctx.fillStyle='#b6e36b'; ctx.globalAlpha=.7; ctx.beginPath(); ctx.arc(0,-38,13,0,TAU);ctx.fill(); ctx.globalAlpha=1; }
function drawTempleProp(ctx) { drawShadow(ctx,0,8,35,12); ctx.fillStyle='#d7d1ff'; roundRect(ctx,-18,-58,36,68,6,true); ctx.fillStyle='#ffd67a'; ctx.fillRect(-26,-58,52,8); ctx.fillRect(-24,0,48,10); }
function drawAbyssProp(ctx,v,t) { drawShadow(ctx,0,8,28,10); ctx.fillStyle='#180728'; poly(ctx,[[-12,8],[-24,-10],[0,-72],[22,-8],[10,8]],true); ctx.strokeStyle=v%2?'#f72585':'#7209b7';ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=18;ctx.beginPath();ctx.moveTo(0,-62);ctx.lineTo(0,4);ctx.stroke(); }
function drawTownProp(ctx,v) { drawShadow(ctx,0,8,34,12); ctx.fillStyle=v%2?'#7d4e2a':'#3b2b4f'; roundRect(ctx,-24,-28,48,38,7,true); ctx.fillStyle='#ffd28f'; ctx.fillRect(-16,-22,12,10); ctx.fillRect(4,-18,12,10); }
function drawReefProp(ctx,v,t) { drawShadow(ctx,0,8,30,10); ctx.strokeStyle=v%2?'#27d7c8':'#f72585';ctx.lineWidth=6;ctx.lineCap='round'; for(let i=0;i<5;i++){ctx.beginPath();ctx.moveTo(0,6);ctx.quadraticCurveTo(Math.sin(t+i)*16,-22,-24+i*12,-48-Math.cos(t+i)*8);ctx.stroke();} ctx.fillStyle='#f0ffff';ctx.globalAlpha=.45;ctx.beginPath();ctx.arc(18,-30,10,0,TAU);ctx.fill();ctx.globalAlpha=1; }
function drawMapBorders(ctx, map) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 18; ctx.shadowColor = map.palette[3] || '#fff'; ctx.shadowBlur = 20; ctx.strokeRect(0,0,map.size,map.size); ctx.restore(); }
function drawWeather(ctx, map, time) {
  ctx.save();
  const areaX = state.camera.x - vw/2 - 120, areaY = state.camera.y - vh/2 - 120;
  const n = state.graphics.quality === 'ultra' ? 90 : state.graphics.quality === 'high' ? 55 : 25;
  for(let i=0;i<n;i++){
    const r = seedRand(hashStr(map.id)+i*123.4);
    const x = areaX + ((r*9999 + time*40*(i%3+1)) % (vw+240));
    const y = areaY + ((seedRand(i*9.3)*9999 + time*70) % (vh+240));
    if(map.biome === 'snow'){ctx.fillStyle='rgba(255,255,255,.65)';ctx.beginPath();ctx.arc(x,y,1.5+r*2,0,TAU);ctx.fill();}
    else if(map.biome === 'city' || map.biome === 'swamp' || map.biome === 'reef'){ctx.strokeStyle='rgba(150,220,255,.35)';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-8,y+22);ctx.stroke();}
    else if(map.biome === 'volcano' || map.biome === 'abyss'){ctx.fillStyle=map.biome==='volcano'?'rgba(255,110,35,.45)':'rgba(247,37,133,.35)';ctx.beginPath();ctx.arc(x,y,1.2+r*2,0,TAU);ctx.fill();}
    else {ctx.fillStyle='rgba(255,255,255,.18)';ctx.beginPath();ctx.arc(x,y,1,0,TAU);ctx.fill();}
  }
  ctx.restore();
}
function drawShadow(ctx, x, y, w, h) { if (!state.graphics.shadows) return; ctx.save(); ctx.globalAlpha=.32; ctx.fillStyle='#000'; ctx.beginPath(); ctx.ellipse(x,y,w,h,0,0,TAU); ctx.fill(); ctx.restore(); }
function roundRect(ctx,x,y,w,h,r,fill=true,stroke=false){ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y); if(fill)ctx.fill(); if(stroke)ctx.stroke();}
function poly(ctx, pts, fill=true){ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i][0],pts[i][1]);ctx.closePath();if(fill)ctx.fill();else ctx.stroke();}

function drawPlayer(ctx, p, time, self=false) {
  const race = raceById(p.raceId); const cls = classById(p.classId); const cos = p.cosmetics || {};
  const moving = hypot(p.vx||0, p.vy||0) > 20;
  const walk = moving ? Math.sin(time*10 + p.x*.01) : 0;
  const scale = race.id === 'orc' ? 1.15 : race.id === 'dwarf' ? .92 : race.id === 'elf' ? 1.04 : 1;
  ctx.save(); ctx.translate(p.x, p.y); drawAura(ctx, cos.aura, time, scale, self); drawShadow(ctx, 0, 18, 32*scale, 13*scale); ctx.rotate(p.angle + Math.PI/2);
  if (cos.cape && cos.cape !== 'none') drawCape(ctx, cos.cape, cos.armorColor || '#7c4dff', walk, scale);
  const hit = p.hitAnim || 0;
  const skin = cos.skin || '#f2c7a0'; const armor = armorColor(cos);
  const body = bodyProfile(race.id);
  ctx.lineCap='round'; ctx.lineJoin='round';
  // legs
  ctx.strokeStyle = darken(armor, .65); ctx.lineWidth = 9*scale;
  ctx.beginPath(); ctx.moveTo(-8*body.w, 10*scale); ctx.lineTo(-13*body.w, 34*scale + walk*4); ctx.moveTo(8*body.w, 10*scale); ctx.lineTo(13*body.w, 34*scale - walk*4); ctx.stroke();
  ctx.strokeStyle = skin; ctx.lineWidth = 10*scale;
  const armSwing = walk*5 + hit*10;
  drawArms(ctx, cls, skin, armor, armSwing, scale, body, p.angle, time, cos.weaponSkin);
  // torso armor layered
  ctx.fillStyle = armor; roundRect(ctx, -17*body.w, -26*scale, 34*body.w, 45*scale, 10*scale, true);
  ctx.fillStyle = lighten(armor, .28); roundRect(ctx, -13*body.w, -23*scale, 26*body.w, 14*scale, 7*scale, true);
  ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 1.5; ctx.strokeRect(-10*body.w,-17*scale,20*body.w,25*scale);
  if (race.id === 'automaton') { ctx.fillStyle='#00e5ff'; ctx.shadowColor='#00e5ff'; ctx.shadowBlur=12; ctx.beginPath(); ctx.arc(0,-6*scale,5*scale,0,TAU); ctx.fill(); ctx.shadowBlur=0; }
  // neck/head
  ctx.fillStyle = skin; roundRect(ctx, -7*scale, -35*scale, 14*scale, 12*scale, 5, true);
  drawHead(ctx, race.id, cos, skin, scale, body, time);
  // nameplate
  ctx.rotate(-(p.angle + Math.PI/2));
  ctx.fillStyle='rgba(0,0,0,.45)'; roundRect(ctx,-54,-78,108,18,9,true); ctx.fillStyle=self?'#90e0ef':'#ffffff'; ctx.font='700 11px Inter,Arial'; ctx.textAlign='center'; ctx.fillText(`${p.username} · ${p.level}`,0,-65);
  if (p.shield>0){ctx.strokeStyle='#4cc9f0';ctx.globalAlpha=.7;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,-14,48+Math.sin(time*8)*3,0,TAU);ctx.stroke();ctx.globalAlpha=1;}
  ctx.restore();
}
function bodyProfile(raceId){return raceId==='orc'?{w:1.25,h:1.08}:raceId==='dwarf'?{w:1.18,h:.82}:raceId==='elf'?{w:.88,h:1.08}:raceId==='kitsune'?{w:.92,h:1.02}:raceId==='automaton'?{w:1.05,h:1.0}:{w:1,h:1};}
function armorColor(cos){return cos.armorColor || ({royal:'#d4af37',shadow:'#151827',crystal:'#8be9fd',samurai:'#b33a3a',iron:'#6c7888',neon:'#00e5ff',nature:'#3aa85d'}[cos.armor] || '#2c3e50');}
function drawArms(ctx, cls, skin, armor, swing, scale, body, angle, time, weaponSkin) {
  ctx.strokeStyle = skin; ctx.lineWidth = 9*scale;
  ctx.beginPath(); ctx.moveTo(-16*body.w,-18*scale); ctx.lineTo(-30*body.w,-2*scale + swing*.15); ctx.moveTo(16*body.w,-18*scale); ctx.lineTo(30*body.w,-2*scale - swing*.15); ctx.stroke();
  ctx.strokeStyle = armor; ctx.lineWidth = 11*scale; ctx.beginPath(); ctx.moveTo(-15*body.w,-18*scale); ctx.lineTo(-23*body.w,-8*scale); ctx.moveTo(15*body.w,-18*scale); ctx.lineTo(23*body.w,-8*scale); ctx.stroke();
  drawWeapon(ctx, cls, weaponSkin, swing, scale);
}
function weaponColor(skin){return {obsidian:'#111',gold:'#ffd166',crystal:'#8be9fd',neon:'#00e5ff',bone:'#e7dcc8',ancient:'#7f5539'}[skin] || '#dce6ff';}
function drawWeapon(ctx, cls, skin, swing, scale) {
  const col = weaponColor(skin); ctx.save(); ctx.strokeStyle=col; ctx.fillStyle=col; ctx.shadowColor=col; ctx.shadowBlur=skin==='neon'||skin==='crystal'?14:4;
  if(cls.id==='ronin'||cls.id==='shadow'){ctx.lineWidth=4*scale;ctx.beginPath();ctx.moveTo(31*scale,-5*scale);ctx.lineTo(52*scale,-42*scale-swing*.4);ctx.stroke();ctx.fillStyle='#222';roundRect(ctx,25*scale,-6*scale,9*scale,18*scale,3,true); if(cls.id==='shadow'){ctx.beginPath();ctx.moveTo(-31*scale,-5*scale);ctx.lineTo(-52*scale,-30*scale+swing*.3);ctx.stroke();}}
  else if(cls.id==='guardian'){ctx.lineWidth=8*scale;ctx.beginPath();ctx.moveTo(31*scale,-2*scale);ctx.lineTo(50*scale,-30*scale);ctx.stroke();ctx.beginPath();ctx.arc(54*scale,-35*scale,12*scale,0,TAU);ctx.fill();ctx.fillStyle='rgba(255,255,255,.25)';ctx.beginPath();ctx.arc(-28*scale,-4*scale,16*scale,0,TAU);ctx.fill();}
  else if(cls.id==='mystic'){ctx.lineWidth=5*scale;ctx.beginPath();ctx.moveTo(30*scale,4*scale);ctx.lineTo(48*scale,-55*scale);ctx.stroke();ctx.beginPath();ctx.arc(50*scale,-60*scale,9*scale+Math.sin(performance.now()/150)*2,0,TAU);ctx.fill();}
  else if(cls.id==='ranger'){ctx.lineWidth=4*scale;ctx.beginPath();ctx.arc(36*scale,-18*scale,24*scale,-1.2,1.2);ctx.stroke();ctx.strokeStyle='rgba(255,255,255,.65)';ctx.beginPath();ctx.moveTo(45*scale,-40*scale);ctx.lineTo(45*scale,4*scale);ctx.stroke();}
  else {ctx.lineWidth=7*scale;ctx.beginPath();ctx.moveTo(30*scale,-1*scale);ctx.lineTo(56*scale,-22*scale);ctx.stroke();ctx.fillRect(51*scale,-29*scale,18*scale,13*scale);} ctx.restore();
}
function drawHead(ctx, raceId, cos, skin, scale, body, time) {
  ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(0, -50*scale, 16*body.w, 18*scale, 0, 0, TAU); ctx.fill();
  if(raceId==='elf'){ctx.fillStyle=skin;poly(ctx,[[-14*scale,-52*scale],[-33*scale,-58*scale],[-16*scale,-45*scale]],true);poly(ctx,[[14*scale,-52*scale],[33*scale,-58*scale],[16*scale,-45*scale]],true);}
  if(raceId==='orc'){ctx.fillStyle='#eee';poly(ctx,[[-8*scale,-37*scale],[-4*scale,-27*scale],[0,-38*scale]],true);poly(ctx,[[8*scale,-37*scale],[4*scale,-27*scale],[0,-38*scale]],true);}
  if(raceId==='kitsune'){ctx.fillStyle=cos.hairColor||'#fff';poly(ctx,[[-10*scale,-66*scale],[-22*scale,-86*scale],[-3*scale,-72*scale]],true);poly(ctx,[[10*scale,-66*scale],[22*scale,-86*scale],[3*scale,-72*scale]],true); drawKitsuneTails(ctx, cos.hairColor||'#fff', time, scale);}
  if(raceId==='automaton'){ctx.strokeStyle='#00e5ff';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#00e5ff';ctx.shadowColor='#00e5ff';ctx.shadowBlur=10;ctx.fillRect(-8*scale,-54*scale,5*scale,4*scale);ctx.fillRect(3*scale,-54*scale,5*scale,4*scale);ctx.shadowBlur=0;}
  drawHair(ctx, cos, scale, raceId);
  ctx.fillStyle = raceId==='automaton'?'#00e5ff':'#111'; ctx.beginPath(); ctx.arc(-6*scale,-52*scale,2*scale,0,TAU);ctx.arc(6*scale,-52*scale,2*scale,0,TAU);ctx.fill();
}
function drawHair(ctx, cos, scale, raceId) {
  const hc = cos.hairColor || '#151111'; ctx.fillStyle = hc;
  if(cos.hair==='helmet'){ctx.fillStyle=darken(armorColor(cos),.8);ctx.beginPath();ctx.ellipse(0,-55*scale,18*scale,16*scale,0,Math.PI,TAU);ctx.fill();return;}
  if(cos.hair==='hood'){ctx.fillStyle='rgba(20,20,35,.95)';ctx.beginPath();ctx.ellipse(0,-53*scale,20*scale,22*scale,0,Math.PI,TAU);ctx.fill();return;}
  if(cos.hair==='horns'||raceId==='orc'){ctx.fillStyle='#ddd';poly(ctx,[[-9*scale,-66*scale],[-25*scale,-82*scale],[-14*scale,-62*scale]],true);poly(ctx,[[9*scale,-66*scale],[25*scale,-82*scale],[14*scale,-62*scale]],true);ctx.fillStyle=hc;}
  if(cos.hair==='long'||cos.hair==='braids'){roundRect(ctx,-16*scale,-64*scale,32*scale,32*scale,14*scale,true);ctx.fillRect(-13*scale,-44*scale,8*scale,22*scale);ctx.fillRect(5*scale,-44*scale,8*scale,22*scale);}
  else if(cos.hair==='mohawk'){roundRect(ctx,-5*scale,-78*scale,10*scale,31*scale,4,true);}
  else if(cos.hair==='cyber'){ctx.fillStyle='#00e5ff';ctx.shadowColor='#00e5ff';ctx.shadowBlur=10;ctx.fillRect(-14*scale,-65*scale,28*scale,4*scale);ctx.shadowBlur=0;}
  else {ctx.beginPath();ctx.ellipse(0,-62*scale,17*scale,10*scale,0,Math.PI,TAU);ctx.fill();}
}
function drawKitsuneTails(ctx, color, time, scale){ctx.save();ctx.rotate(0);ctx.strokeStyle=color;ctx.lineWidth=10*scale;ctx.lineCap='round';ctx.globalAlpha=.88;for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(i*7*scale,8*scale);ctx.quadraticCurveTo(i*34*scale+Math.sin(time*2+i)*6,28*scale,i*38*scale,56*scale);ctx.stroke();}ctx.globalAlpha=1;ctx.restore();}
function drawCape(ctx, cape, color, walk, scale){ctx.save();ctx.fillStyle=darken(color,.6);ctx.globalAlpha=.85;const len=cape==='long'||cape==='royal'?58:34;poly(ctx,[[-18*scale,-20*scale],[18*scale,-20*scale],[26*scale,len*scale+walk],[-26*scale,len*scale-walk]],true);ctx.globalAlpha=1;ctx.restore();}
function drawAura(ctx, aura, time, scale, self){ if(!aura||aura==='none') return; const c={flame:'#ff6b2b',frost:'#8be9fd',void:'#7209b7',nature:'#57cc99',holy:'#ffd166',storm:'#00e5ff',toxic:'#a7c957'}[aura]||'#fff'; ctx.save();ctx.globalAlpha=self?.42:.28;ctx.strokeStyle=c;ctx.shadowColor=c;ctx.shadowBlur=22;ctx.lineWidth=3;for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(0,0,42*scale+i*7+Math.sin(time*3+i)*3,26*scale+i*5, time*.5+i,0,TAU);ctx.stroke();}ctx.restore();}
function drawEnemy(ctx, e, time, map) {
  if (e.type === 'boss') return drawBoss(ctx, e, time, map);
  const scale = (e.radius || 24) / 24;
  ctx.save(); ctx.translate(e.x, e.y); drawShadow(ctx,0,16,28*scale,12*scale);
  const ang = Math.atan2(e.vy||0, e.vx||1) + Math.PI/2; ctx.rotate(ang);
  const elite = e.elite; const col = enemyColor(e.kind, map, elite); const walk = Math.sin(time*8 + e.anim)*5;
  ctx.strokeStyle = darken(col,.7); ctx.lineWidth = 8*scale; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(-10*scale,8*scale);ctx.lineTo(-15*scale,30*scale+walk);ctx.moveTo(10*scale,8*scale);ctx.lineTo(15*scale,30*scale-walk);ctx.stroke();
  ctx.fillStyle = col; roundRect(ctx,-18*scale,-24*scale,36*scale,42*scale,12*scale,true);
  ctx.fillStyle = lighten(col,.3); ctx.beginPath(); ctx.ellipse(0,-43*scale,17*scale,16*scale,0,0,TAU);ctx.fill();
  ctx.strokeStyle=darken(col,.3);ctx.lineWidth=7*scale;ctx.beginPath();ctx.moveTo(-17*scale,-15*scale);ctx.lineTo(-33*scale,3*scale+walk*.3);ctx.moveTo(17*scale,-15*scale);ctx.lineTo(33*scale,3*scale-walk*.3);ctx.stroke();
  if(['wolf','iceWolf'].includes(e.kind)){ctx.fillStyle=col;poly(ctx,[[-11*scale,-54*scale],[-20*scale,-70*scale],[-4*scale,-58*scale]],true);poly(ctx,[[11*scale,-54*scale],[20*scale,-70*scale],[4*scale,-58*scale]],true);}
  if(e.kind.includes('Golem')||e.kind==='golem'||e.kind==='treant'){ctx.fillStyle=darken(col,.55);ctx.fillRect(-22*scale,-18*scale,44*scale,7*scale);}
  if(e.kind==='drone'){ctx.fillStyle='#00e5ff';ctx.shadowColor='#00e5ff';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(0,-43*scale,7*scale,0,TAU);ctx.fill();ctx.shadowBlur=0;}
  ctx.rotate(-ang); drawEnemyHp(ctx, e, scale); ctx.restore();
}
function enemyColor(kind,map,elite){let c = {goblin:'#62b15e',wolf:'#8a99a8',treant:'#5b7d36',imp:'#d85a2a',brute:'#88402f',lavaGolem:'#ff6b2b',iceWolf:'#bdefff',frostMage:'#8ecae6',golem:'#9ca3af',drone:'#00e5ff',bladebot:'#8d99ae',mercenary:'#ff4fd8',scarab:'#c9974a',bandit:'#b5794e',sandWraith:'#e9c46a',slime:'#a7c957',bogBeast:'#4f6c38',witchling:'#8e44ad',sentinel:'#bcb7ff',monk:'#ffd67a',mirror:'#9bf6ff',shade:'#33104f',voidling:'#7209b7',nightmare:'#f72585',thief:'#c77dff',guardRogue:'#73628a',mimic:'#8b4513',crab:'#ff8fab',siren:'#27d7c8',coralGolem:'#ffafcc'}[kind] || map.palette[3] || '#fff'; return elite ? lighten(c,.35) : c;}
function drawEnemyHp(ctx,e,scale){ctx.fillStyle='rgba(0,0,0,.55)';roundRect(ctx,-34*scale,-72*scale,68*scale,7*scale,4,true);ctx.fillStyle=e.elite?'#ffd166':'#ff4d6d';roundRect(ctx,-34*scale,-72*scale,68*scale*Math.max(0,e.hp/e.maxHp),7*scale,4,true);}
function drawBoss(ctx, b, time, map) {
  const scale = (b.radius || 85) / 70;
  ctx.save(); ctx.translate(b.x,b.y); drawShadow(ctx,0,32,88*scale,32*scale);
  const ang = Math.atan2(b.vy||0,b.vx||1)+Math.PI/2; ctx.rotate(ang);
  const col = map.palette[3] || '#ff006e'; ctx.shadowColor=col; ctx.shadowBlur=18;
  ctx.fillStyle=darken(col,.72); roundRect(ctx,-55*scale,-72*scale,110*scale,125*scale,34*scale,true);
  ctx.fillStyle=col; ctx.globalAlpha=.88; roundRect(ctx,-42*scale,-58*scale,84*scale,72*scale,24*scale,true); ctx.globalAlpha=1;
  ctx.strokeStyle=darken(col,.45);ctx.lineWidth=18*scale;ctx.lineCap='round';const swing=Math.sin(time*5)*10;
  ctx.beginPath();ctx.moveTo(-44*scale,-35*scale);ctx.lineTo(-94*scale,-2*scale+swing);ctx.moveTo(44*scale,-35*scale);ctx.lineTo(94*scale,-2*scale-swing);ctx.stroke();
  ctx.fillStyle=lighten(col,.45);ctx.beginPath();ctx.ellipse(0,-98*scale,42*scale,38*scale,0,0,TAU);ctx.fill();
  ctx.fillStyle='#fff';ctx.globalAlpha=.85;poly(ctx,[[-20*scale,-130*scale],[-45*scale,-170*scale],[-8*scale,-138*scale]],true);poly(ctx,[[20*scale,-130*scale],[45*scale,-170*scale],[8*scale,-138*scale]],true);ctx.globalAlpha=1;
  ctx.fillStyle='#fff';ctx.shadowColor='#fff';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(-14*scale,-102*scale,5*scale,0,TAU);ctx.arc(14*scale,-102*scale,5*scale,0,TAU);ctx.fill();
  ctx.rotate(-ang); ctx.shadowBlur=0; drawEnemyHp(ctx,b,1.8); ctx.restore();
}
function drawChest(ctx,c,time){ctx.save();ctx.translate(c.x,c.y);drawShadow(ctx,0,14,24,10);ctx.fillStyle=c.rarity==='epic'?'#7c4dff':c.rarity==='rare'?'#00e5ff':'#8b5e34';roundRect(ctx,-22,-22,44,34,7,true);ctx.fillStyle='#ffd166';ctx.fillRect(-22,-8,44,6);ctx.fillRect(-4,-22,8,34);ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=10;ctx.fillRect(-6,-6,12,10);ctx.restore();}
function drawTrap(ctx,t,time){ctx.save();ctx.translate(t.x,t.y);ctx.strokeStyle='#57cc99';ctx.globalAlpha=.6;ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,t.radius*(.8+Math.sin(time*4)*.04),0,TAU);ctx.stroke();ctx.restore();}
function drawTurret(ctx,t,time){ctx.save();ctx.translate(t.x,t.y);drawShadow(ctx,0,14,22,10);ctx.fillStyle='#18205a';roundRect(ctx,-16,-20,32,34,8,true);ctx.fillStyle='#00e5ff';ctx.shadowColor='#00e5ff';ctx.shadowBlur=12;ctx.beginPath();ctx.arc(0,-24,10+Math.sin(time*8)*2,0,TAU);ctx.fill();ctx.restore();}
function drawProjectile(ctx,p,time){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));const col=p.kind==='falcon'?'#fff':p.kind==='turret'?'#00e5ff':p.kind==='mystic'?'#c77dff':'#90e0ef';ctx.fillStyle=col;ctx.shadowColor=col;ctx.shadowBlur=18;ctx.beginPath();ctx.ellipse(0,0,18,5,0,0,TAU);ctx.fill();ctx.restore();}
function drawParticles(ctx){ctx.save();for(const p of state.particles){ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=10;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,TAU);ctx.fill();}ctx.restore();}
function drawFloating(ctx){ctx.save();ctx.textAlign='center';ctx.font='900 18px Inter,Arial';for(const f of state.floating){ctx.globalAlpha=clamp(f.life,0,1);ctx.fillStyle=f.color;ctx.strokeStyle='rgba(0,0,0,.85)';ctx.lineWidth=4*f.size;ctx.strokeText(f.text,f.x,f.y);ctx.fillText(f.text,f.x,f.y);}ctx.restore();}
function drawVignette(ctx,map){const grd=ctx.createRadialGradient(vw/2,vh/2,Math.min(vw,vh)*.25,vw/2,vh/2,Math.max(vw,vh)*.75);grd.addColorStop(0,'rgba(0,0,0,0)');grd.addColorStop(1,map.fog+'66');ctx.fillStyle=grd;ctx.fillRect(0,0,vw,vh);}
function drawHUD() {
  const me = state.visual.players.get(state.selfId); if (!me) return;
  $('#hpBar').style.width = `${clamp(me.hp / me.maxHp * 100, 0, 100)}%`; $('#hpText').textContent = `${Math.round(me.hp)}/${me.maxHp}`;
  $('#energyBar').style.width = `${clamp(me.energy / me.maxEnergy * 100, 0, 100)}%`; $('#energyText').textContent = `${Math.round(me.energy)}/${me.maxEnergy}`;
  $('#hudLevel').textContent = `Nv. ${me.level}`; $('#hudGold').textContent = `${state.user?.gold ?? me.gold ?? 0} oro`; $('#pingText').textContent = `${state.latency || '--'} ms`;
  let boss = [...state.visual.enemies.values()].find(e => e.type === 'boss');
  $('#bossHud').classList.toggle('hidden', !boss);
  if (boss) { $('#bossName').textContent = `${boss.name} · Nv.${boss.level}`; $('#bossBar').style.width = `${clamp(boss.hp / boss.maxHp * 100, 0, 100)}%`; }
}
function drawMinimap(map){mg.clearRect(0,0,180,180);mg.fillStyle=map.palette[0];mg.fillRect(0,0,180,180);mg.strokeStyle='rgba(255,255,255,.25)';mg.strokeRect(1,1,178,178);const sc=180/map.size;for(const e of state.visual.enemies.values()){mg.fillStyle=e.type==='boss'?'#ff004c':'#ffb703';mg.beginPath();mg.arc(e.x*sc,e.y*sc,e.type==='boss'?4:2,0,TAU);mg.fill();}for(const p of state.visual.players.values()){mg.fillStyle=p.id===state.selfId?'#00e5ff':'#fff';mg.beginPath();mg.arc(p.x*sc,p.y*sc,3,0,TAU);mg.fill();}mg.strokeStyle='#00e5ff';mg.strokeRect((state.camera.x-vw/2)*sc,(state.camera.y-vh/2)*sc,vw*sc,vh*sc);}
function lighten(hex, amt){return shade(hex,amt)} function darken(hex,amt){return shade(hex,-amt)}
function shade(color, amount){let c=color.replace('#',''); if(c.length===3)c=c.split('').map(x=>x+x).join(''); let n=parseInt(c,16);let r=(n>>16)&255,g=(n>>8)&255,b=n&255; if(amount>=0){r=Math.round(r+(255-r)*amount);g=Math.round(g+(255-g)*amount);b=Math.round(b+(255-b)*amount);}else{amount=Math.abs(amount);r=Math.round(r*(1-amount));g=Math.round(g*(1-amount));b=Math.round(b*(1-amount));}return `rgb(${clamp(r,0,255)},${clamp(g,0,255)},${clamp(b,0,255)})`;}

function previewLoop(t) {
  state.previewT = t/1000;
  drawPreview(state.previewT);
  requestAnimationFrame(previewLoop);
}
function drawPreview(time) {
  const w = previewCanvas.width, h = previewCanvas.height;
  pg.clearRect(0,0,w,h);
  const grd=pg.createLinearGradient(0,0,w,h);grd.addColorStop(0,'rgba(0,229,255,.12)');grd.addColorStop(.55,'rgba(255,79,216,.08)');grd.addColorStop(1,'rgba(255,209,102,.08)');pg.fillStyle=grd;pg.fillRect(0,0,w,h);
  pg.save();pg.translate(w/2,h*0.72);pg.scale(2.75,2.75);
  const fake={x:0,y:0,vx:Math.sin(time*1.7)*30,vy:20,angle:Math.sin(time*.7)*.35,hitAnim:(Math.sin(time*2.2)+1)*.12,shield:0,username:state.user?.username||'Héroe',level:state.user?.level||1,classId:state.selected.classId,raceId:state.selected.raceId,cosmetics:state.selected.cosmetics};
  drawPlayer(pg,fake,time,true);pg.restore();
  pg.fillStyle='rgba(255,255,255,.07)';for(let i=0;i<8;i++){pg.beginPath();pg.arc((i*79+time*25)%w,80+Math.sin(time+i)*40,2+i%3,0,TAU);pg.fill();}
}

function unlockAudio(){ if(state.audio.unlocked || !state.graphics.sound) return; const C=window.AudioContext||window.webkitAudioContext; if(!C) return; const ctx=new C(); const master=ctx.createGain(); master.gain.value=.16; master.connect(ctx.destination); state.audio={ctx,master,unlocked:true}; startMusic(); }
function playSound(kind){ if(!state.audio.unlocked || !state.graphics.sound) return; const ctx=state.audio.ctx, master=state.audio.master; const osc=ctx.createOscillator(), gain=ctx.createGain(), filter=ctx.createBiquadFilter(); const table={slash:[220,.05,'sawtooth'],crit:[520,.09,'triangle'],magic:[390,.12,'sine'],meteor:[90,.25,'sawtooth'],bossNova:[70,.38,'square'],playerhit:[150,.08,'square'],heal:[660,.18,'sine'],loot:[740,.16,'triangle'],dash:[330,.06,'sine'],shoot:[440,.05,'triangle']}; const [freq,dur,type]=table[kind]||[260,.08,'sine']; osc.type=type; osc.frequency.setValueAtTime(freq,ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(Math.max(40,freq*.55),ctx.currentTime+dur); filter.type='lowpass'; filter.frequency.value=kind==='bossNova'?700:2200; gain.gain.setValueAtTime(.001,ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.65,ctx.currentTime+.01); gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+dur); osc.connect(filter); filter.connect(gain); gain.connect(master); osc.start(); osc.stop(ctx.currentTime+dur+.02); }
function startMusic(){ const ctx=state.audio.ctx, master=state.audio.master; if(!ctx||state.audio.music) return; const gain=ctx.createGain(); gain.gain.value=.035; gain.connect(master); const notes=[110,146.8,164.8,196,220,196,164.8,146.8]; let i=0; const tick=()=>{ if(!state.audio.unlocked) return; const osc=ctx.createOscillator(); const g=ctx.createGain(); osc.type='sine'; osc.frequency.value=notes[i++%notes.length]; g.gain.setValueAtTime(.001,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.8,ctx.currentTime+.03);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.6);osc.connect(g);g.connect(gain);osc.start();osc.stop(ctx.currentTime+.65);}; tick(); state.audio.music=setInterval(tick,620); }

setupAuth();
loadConfig().catch(err => { console.error(err); $('#authMsg').textContent = 'No pude cargar el juego: ' + err.message; });
