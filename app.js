'use strict';
const CFG = window.SYFX_CONFIG || {};
const $ = id => document.getElementById(id);

// Kleiner DOM-Helfer (Text wird nie als HTML eingefügt)
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
let toastEl;
function toast(text) {
  toastEl?.remove();
  toastEl = h('div', { id: 'toast', role: 'status' }, text);
  document.body.append(toastEl);
  setTimeout(() => toastEl.remove(), 4000);
}

if (!window.supabase || !/^https:\/\//.test(CFG.url || '')) {
  $('auth').classList.remove('hide');
  $('a-msg').textContent = window.supabase ? 'Noch nicht eingerichtet: In config.js fehlen URL und Key (siehe Anleitung).' : 'Keine Internetverbindung.';
  $('authform').onsubmit = e => e.preventDefault();
  throw new Error('config');
}
const sb = window.supabase.createClient(CFG.url, CFG.key);

const S = { uid: null, server: null, channel: null, unread: new Set(),
  profiles: [], servers: [], roles: [], members: [], memberRoles: [], channels: [], dmMembers: [],
  friends: [], voice: [], messages: [], reactions: [], votes: [] };

const prof = id => S.profiles.find(p => p.id === id) || { id, display_name: 'Unbekannt', username: '?' };
const me = () => prof(S.uid);
const server = () => S.servers.find(s => s.id === S.server);
const channel = () => S.channels.find(c => c.id === S.channel);
const dmPartner = cid => prof(S.dmMembers.find(d => d.channel_id === cid && d.user_id !== S.uid)?.user_id);
const chanTitle = c => !c ? '' : c.type === 'dm' ? dmPartner(c.id).display_name : c.name;

function rolesOf(sid, uid) {
  const ids = S.memberRoles.filter(m => m.server_id === sid && m.user_id === uid).map(m => m.role_id);
  return S.roles.filter(r => ids.includes(r.id)).sort((a, b) => b.position - a.position);
}
function isBoss(sid, uid) {
  return S.servers.find(s => s.id === sid)?.owner_id === uid || !!prof(uid).is_owner;
}
function can(perm, sid = S.server) {
  return !!sid && (isBoss(sid, S.uid) || rolesOf(sid, S.uid).some(r => r.perms[perm]));
}
function rank(sid, uid) {
  if (prof(uid).is_owner) return 1000001;
  if (S.servers.find(s => s.id === sid)?.owner_id === uid) return 1000000;
  return rolesOf(sid, uid)[0]?.position || 0;
}

function canSee(c, uid = S.uid) {
  if (!c) return false;
  if (!c.server_id) return S.dmMembers.some(d => d.channel_id === c.id && d.user_id === uid);
  if (!S.members.some(m => m.server_id === c.server_id && m.user_id === uid)) return false;
  return !c.private || isBoss(c.server_id, uid) || rolesOf(c.server_id, uid).some(r => r.perms.channels || (c.view_roles || []).includes(r.id));
}
function canWrite(c) {
  return !!c && (!c.server_id || !c.readonly || can('channels', c.server_id) || rolesOf(c.server_id, S.uid).some(r => (c.write_roles || []).includes(r.id)));
}

// Server-Funktion aufrufen, Fehler anzeigen
async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) { toast(error.message); return { ok: false }; }
  scheduleAll();
  return { ok: true, data };
}

// Schlichte Linien-Icons für die Oberfläche
const ICONS = {
  menu: 'M4 6h16M4 12h16M4 18h16', hash: 'M5 9h15M4 15h15M10 3 8 21M16 3l-2 18', volume: 'M11 5 6 9H2v6h4l5 4zM15.5 8.500a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6', plus: 'M12 5v14M5 12h14', x: 'M18 6 6 18M6 6l12 12',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.700c.1 1 .4 1.900.7 2.800a2 2 0 0 1-.5 2.1L8.1 9.900a16 16 0 0 0 6 6l1.300-1.3a2 2 0 0 1 2.100-.4c.9.3 1.800.6 2.800.7a2 2 0 0 1 1.700 2z',
  video: 'M23 7l-7 5 7 5zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  clip: 'M21.400 11 12.200 20.200a6 6 0 0 1-8.500-8.500l9.200-9.200a4 4 0 0 1 5.700 5.700l-9.200 9.200a2 2 0 0 1-2.800-2.800l8.500-8.500',
  smile: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M8 14s1.500 2 4 2 4-2 4-2M9 9h.01M15 9h.01', dots: 'M5 12h.01M12 12h.01M19 12h.01',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8', micOff: 'M2 2l20 20M9 9v3a3 3 0 0 0 5.1 2.1M15 9.300V4a3 3 0 0 0-5.900-.7M5 10v2a7 7 0 0 0 12 5M19 10v2M12 19v4M8 23h8',
  head: 'M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1v-7h3zM3 19a2 2 0 0 0 2 2h1v-7H3z', headOff: 'M2 2l20 20M3 18v-6c0-1.900.6-3.700 1.600-5.200M8 4a9 9 0 0 1 13 8v3M18 21h1a2 2 0 0 0 2-2M3 19a2 2 0 0 0 2 2h1v-7H3z',
  screen: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 21h8M12 17v4', end: 'M2 15c6-8 14-8 20 0l-3 3-4-2v-3c-2-.7-4-.7-6 0v3l-4 2z',
  pin: 'M12 17v5M9 3h6l-1 7 4 3v2H6v-2l4-3z', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.300-4.3', reply: 'M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2',
  lock: 'M5 11h14a1 1 0 0 1 1 1v9H4v-9a1 1 0 0 1 1-1zM8 11V7a4 4 0 0 1 8 0v4', down: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6', edit: 'M12 20h9M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4z',
  swap: 'M7 15l5 5 5-5M7 9l5-5 5 5', bot: 'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM12 8V4M9 13v2M15 13v2'
};
function ic(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}
const iconBtn = (name, label, onclick, cls = 'ghost') => h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onclick }, ic(name));

const EMOJIS = '😀 😂 🤣 😊 😍 😎 🤔 😴 😭 😡 🥳 😅 🙃 😈 💀 👻 🤖 👑 👍 👎 👏 🙏 💪 👀 ❤️ 💜 💙 💚 🔥 ✨ ⭐ ⚡ 💯 ✅ ❌ ⚠️ ❓ ❗ 🔒 🔊 🎤 🎧 🎮 🎲 🎯 🏆 ⚽ 🏀 🎵 🎬 📷 📢 📌 📝 📚 💬 📁 🔧 🛠️ 🛡️ 🚀 🚒 🚓 🚑 🚗 ✈️ 🏠 🍕 🍔 🍟 ☕ 🎉 🎁 🌙 ☀️ 🌍 🐶 🐱 🦊 🐺 🦁 🐉'.split(' ');
function insertAt(input, text) {
  const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? a;
  if (input.maxLength > 0 && input.value.length + text.length > input.maxLength) return;
  input.setRangeText(text, a, b, 'end');
}
const emojiGrid = pick => h('div', { class: 'emojis' }, EMOJIS.map(e => h('button', { type: 'button', onclick: () => pick(e) }, e)));
let picker;
function toggleEmojiPicker() {
  if (picker) { picker.remove(); picker = null; return; }
  picker = h('div', { id: 'picker' }, emojiGrid(e => insertAt($('input'), e)));
  $('composer').before(picker);
}

function tick() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'tick'); s.setAttribute('aria-label', 'Verifiziert');
  s.innerHTML = '<path fill="#1d9bf0" d="M12 1l2.6 2.2 3.4-.2.9 3.300 2.900 1.9-1.200 3.200 1.200 3.200-2.900 1.900-.9 3.300-3.400-.2L12 23l-2.600-2.200-3.400.2-.9-3.300-2.900-1.900 1.200-3.200-1.2-3.200 2.900-1.9.9-3.300 3.400.2z"/><path fill="none" stroke="#fff" stroke-width="2.4" d="M7.500 12.300l3 3 6-6.300"/>';
  return s;
}
const nameEl = (p, color) => h('span', { style: color ? 'color:' + color : '' }, p.display_name, p.verified ? tick() : null);
function avatar(p, cls = '', onclick) {
  return h('span', { class: 'av ' + cls, onclick }, p.avatar_url ? h('img', { src: p.avatar_url, alt: '' }) : [...(p.display_name || '?')][0].toUpperCase());
}

/* ---------- Accounts und Accountwechsel ---------- */
const STORE = 'syfx_accounts';
function accounts() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }
function saveAccounts(a) { try { localStorage.setItem(STORE, JSON.stringify(a)); } catch {} }
function remember(session, extra) {
  const a = accounts(), id = session.user.id;
  a[id] = { ...a[id], ...extra, access_token: session.access_token, refresh_token: session.refresh_token };
  saveAccounts(a);
}
sb.auth.onAuthStateChange((event, session) => {
  if (session) remember(session);
  if (event === 'TOKEN_REFRESHED') sb.realtime.setAuth(session.access_token);
});

function showAuth(canCancel) {
  $('auth').classList.remove('hide');
  $('a-cancel').classList.toggle('hide', !canCancel);
  $('a-msg').textContent = ''; $('authform').reset();
}
async function doAuth(register) {
  const raw = $('a-name').value.trim(), password = $('a-pass').value;
  const name = raw.toLowerCase();
  if (!/^[a-z0-9_]{2,20}$/.test(name)) return $('a-msg').textContent = 'Name: 2 bis 20 Zeichen, nur Buchstaben (ohne ä ö ü), Zahlen und _.';
  if (password.length < 6) return $('a-msg').textContent = 'Das Passwort braucht mindestens 6 Zeichen.';
  $('a-msg').textContent = 'Einen Moment …';
  // Supabase verlangt eine E-Mail. Adressen mit Bindestrich kann es bei Gmail nicht geben, es wird nichts verschickt.
  const email = `syfx-${name}@gmail.com`;
  const { data, error } = register
    ? await sb.auth.signUp({ email, password, options: { data: { name: raw } } })
    : await sb.auth.signInWithPassword({ email, password });
  if (error) {
    const m = error.message;
    return $('a-msg').textContent = /database error/i.test(m) ? 'Zurzeit sind keine neuen Accounts erlaubt.' : /already/i.test(m) ? 'Diesen Namen gibt es schon.' : /invalid login/i.test(m) ? 'Name oder Passwort falsch.' : m;
  }
  if (!data.session) return $('a-msg').textContent = 'In Supabase muss „Confirm email“ ausgeschaltet werden (siehe Anleitung).';
  remember(data.session);
  location.reload();
}
$('authform').onsubmit = e => { e.preventDefault(); doAuth(false); };
$('a-register').onclick = () => doAuth(true);
$('a-cancel').onclick = () => $('auth').classList.add('hide');

async function switchAccount(id) {
  const a = accounts()[id];
  await leaveCall();
  const { data, error } = await sb.auth.setSession({ access_token: a.access_token, refresh_token: a.refresh_token });
  if (error) {
    const all = accounts(); delete all[id]; saveAccounts(all);
    closeModal(); showAuth(true); $('a-msg').textContent = 'Bitte bei diesem Account neu anmelden.';
    return;
  }
  remember(data.session);
  location.reload();
}
async function logout() {
  await leaveCall();
  const all = accounts(); delete all[S.uid];
  await sb.auth.signOut({ scope: 'local' });
  saveAccounts(all);
  const next = Object.keys(all)[0];
  if (next) switchAccount(next); else location.reload();
}
function accountModal() {
  modal('Account wechseln', box => {
    for (const [id, a] of Object.entries(accounts())) {
      box.append(h('button', { class: 'item' + (id === S.uid ? ' on' : ''), onclick: () => id !== S.uid && switchAccount(id) },
        avatar({ display_name: a.name, avatar_url: a.avatar }), h('span', { class: 'grow' }, a.name || 'Account'), id === S.uid ? h('span', { class: 'badge' }, 'Aktiv') : ''));
    }
    box.append(h('button', { class: 'pri', onclick: () => { closeModal(); showAuth(true); } }, 'Anderen Account hinzufügen'),
      h('button', { class: 'red', onclick: logout }, 'Diesen Account abmelden'));
  });
}

/* ---------- Daten laden ---------- */
async function q(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
let allTimer, msgTimer;
const scheduleAll = () => { clearTimeout(allTimer); allTimer = setTimeout(loadAll, 200); };
const scheduleMsgs = () => { clearTimeout(msgTimer); msgTimer = setTimeout(loadMessages, 150); };

async function loadAll() {
  try {
    const t = n => q(sb.from(n).select('*'));
    [S.profiles, S.servers, S.roles, S.members, S.memberRoles, S.channels, S.dmMembers, S.friends, S.voice] = await Promise.all([
      t('profiles'), q(sb.from('servers').select('*').order('created_at')), q(sb.from('roles').select('*').order('position', { ascending: false })),
      t('members'), t('member_roles'), q(sb.from('channels').select('*').order('created_at')), t('dm_members'), t('friends'), t('voice')]);
  } catch (e) { return toast('Laden fehlgeschlagen: ' + e.message); }
  if (me().banned) { await leaveCall(); document.body.textContent = 'Dein SYFX-Account wurde gesperrt.'; return; }
  remember((await sb.auth.getSession()).data.session, { name: me().display_name, avatar: me().avatar_url });
  if (S.server && !server()) { S.server = null; S.channel = null; }
  if (S.channel && !channel()) S.channel = null;
  if (S.server && !S.channel) S.channel = S.channels.find(c => c.server_id === S.server && c.type === 'text')?.id || null;
  if (call && !S.channels.some(c => c.id === call.cid)) leaveCall();
  if (call) syncPeers();
  render();
  await loadMessages();
}

let shownChannel = null;
async function loadMessages() {
  const cid = S.channel;
  if (!cid) { S.messages = []; shownChannel = null; return renderMessages(); }
  try {
    const msgs = (await q(sb.from('messages').select('*').eq('channel_id', cid).order('id', { ascending: false }).limit(100))).reverse();
    const ids = msgs.map(m => m.id);
    const [re, vo] = ids.length ? await Promise.all([q(sb.from('reactions').select('*').in('message_id', ids)), q(sb.from('votes').select('*').in('message_id', ids))]) : [[], []];
    if (cid !== S.channel) return;
    S.messages = msgs; S.reactions = re; S.votes = vo;
  } catch (e) { return toast(e.message); }
  renderMessages();
}

/* ---------- Anzeige ---------- */
function render() { renderRail(); renderSide(); renderHead(); renderMembers(); renderCallbar(); renderVoiceNames(); }

function go(sid, cid) {
  S.server = sid;
  S.channel = cid !== undefined ? cid : (sid ? S.channels.find(c => c.server_id === sid && c.type === 'text')?.id || null : null);
  S.unread.delete(S.channel);
  if (cid !== undefined) document.body.classList.remove('nav');
  document.body.classList.remove('mem');
  render(); loadMessages();
}

function renderRail() {
  const dmUnread = S.channels.some(c => c.type === 'dm' && S.unread.has(c.id));
  $('rail').replaceChildren(
    h('button', { class: 'srv' + (!S.server ? ' on' : '') + (dmUnread ? ' dot' : ''), title: 'Privatnachrichten', 'aria-label': 'Privatnachrichten', onclick: () => go(null) }, h('img', { src: 'icon.png', alt: '' })),
    h('hr'),
    ...S.servers.map(s => h('button', { class: 'srv' + (s.id === S.server ? ' on' : '') + (S.channels.some(c => c.server_id === s.id && S.unread.has(c.id)) ? ' dot' : ''), title: s.name, 'aria-label': s.name, onclick: () => go(s.id) },
      s.icon_url ? h('img', { src: s.icon_url, alt: '' }) : [...s.name].slice(0, 2).join(''))),
    h('button', { class: 'srv add', title: 'Server erstellen oder beitreten', 'aria-label': 'Server erstellen oder beitreten', onclick: addServerModal }, ic('plus')),
    me().is_owner || me().is_admin ? h('button', { class: 'srv', title: 'Admin-Panel', 'aria-label': 'Admin-Panel', onclick: () => adminPanel() }, ic('shield')) : '');
}

const folded = new Set();
function renderSide() {
  const s = server(), list = [];
  $('sidehead').replaceChildren(h('span', { class: 'grow' }, s ? s.name : 'Privatnachrichten'),
    s ? iconBtn('down', 'Servermenü', serverMenu) : '');
  $('sidehead').onclick = s ? e => { if (!e.target.closest('button')) serverMenu(); } : null;
  const chanBtn = (c, icon, onclick) => h('div', { class: 'chan' },
    h('button', { class: 'item' + (c.id === S.channel ? ' on' : '') + (S.unread.has(c.id) ? ' unread' : ''), onclick },
      icon, h('span', { class: 'grow' }, chanTitle(c))),
    c.type !== 'dm' && can('channels') ? iconBtn('edit', 'Kanal bearbeiten', () => channelModal(c), 'ghost edit') : null);
  if (s) {
    list.push(h('button', { class: 'item', onclick: eventsModal }, ic('calendar'), 'Events'));
    const all = S.channels.filter(c => c.server_id === s.id);
    const groups = new Map();
    for (const c of all) {
      const key = c.category || (c.type === 'voice' ? 'Sprachkanäle' : 'Textkanäle');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    for (const [name, chans] of groups) {
      const key = s.id + name, closed = folded.has(key);
      list.push(h('div', { class: 'cat' },
        h('button', { class: 'fold', onclick: () => { closed ? folded.delete(key) : folded.add(key); renderSide(); renderVoiceNames(); } }, ic(closed ? 'right' : 'down'), name),
        can('channels') ? iconBtn('plus', 'Kanal erstellen in ' + name, () => channelModal(null, chans[0].type, chans[0].category)) : null));
      for (const c of chans) {
        if (closed && c.id !== S.channel && !S.unread.has(c.id)) continue;
        const icon = ic(c.private ? 'lock' : c.type === 'voice' ? 'volume' : 'hash');
        list.push(chanBtn(c, icon, c.type === 'text' ? () => go(s.id, c.id) : () => { document.body.classList.remove('nav'); joinCall(c.id); }));
        if (c.type === 'voice') list.push(h('div', { 'data-voice': c.id }));
      }
    }
    if (can('channels')) list.push(h('button', { class: 'item', onclick: () => channelModal(null, 'text', '') }, ic('plus'), 'Kanal erstellen'));
  } else {
    const pending = S.friends.filter(f => !f.accepted && f.to_id === S.uid).length;
    list.push(h('button', { class: 'item' + (!S.channel ? ' on' : ''), onclick: () => go(null, null) }, ic('users'), 'Freunde', pending ? h('span', { class: 'badge' }, String(pending)) : null));
    list.push(h('div', { class: 'cat' }, 'Nachrichten'));
    for (const c of S.channels.filter(c => c.type === 'dm')) list.push(chanBtn(c, face(dmPartner(c.id), 's'), () => go(null, c.id)));
  }
  $('list').replaceChildren(...list);
  renderUserbar();
}

// Profilbild mit Online-Punkt
const face = (p, cls = '', onclick) => h('span', { class: 'face' + (online.has(p.id) ? ' on ' + online.get(p.id) : '') }, avatar(p, cls, onclick));

function renderVoiceNames() {
  const fresh = Date.now() - 60000;
  document.querySelectorAll('[data-voice]').forEach(el => el.replaceChildren(
    ...S.voice.filter(v => v.channel_id === el.dataset.voice && new Date(v.seen) > fresh)
      .map(v => h('div', { class: 'vuser' }, avatar(prof(v.user_id), 's'), nameEl(prof(v.user_id))))));
}

function renderHead() {
  const c = channel();
  $('mainhead').replaceChildren(
    h('button', { class: 'ghost menu-btn' + (S.unread.size ? ' dot' : ''), 'aria-label': 'Menü', onclick: () => document.body.classList.add('nav') }, ic('menu')),
    c ? ic(c.type === 'dm' ? 'user' : c.private ? 'lock' : 'hash') : '',
    h('span', { class: 'grow' }, c ? chanTitle(c) : S.server ? '' : 'Freunde'),
    ...(c?.type === 'dm' ? [iconBtn('phone', 'Anrufen', () => joinCall(c.id, true)),
      iconBtn('video', 'Videoanruf', async () => { await joinCall(c.id, true); toggleCam(); })] : []),
    ...(c ? [iconBtn('search', 'Suchen', searchModal), iconBtn('pin', 'Angepinnte Nachrichten', pinsModal)] : []),
    S.server ? iconBtn('users', 'Mitglieder', () => document.body.classList.toggle('mem')) : '');
  const write = canWrite(c);
  $('composer').classList.toggle('hide', !c);
  $('input').disabled = !write;
  $('attach').disabled = !write;
  $('input').placeholder = write ? 'Nachricht …' : 'Hier darfst du nur lesen';
  if (!c || replyTo?.channel_id !== c.id) setReply(null);
}

function renderMembers() {
  const el = $('members');
  el.classList.toggle('hide', !S.server);
  if (!S.server) return el.replaceChildren();
  const c = channel(), groups = new Map(), offline = [];
  const mem = S.members.filter(m => m.server_id === S.server && (!c || canSee(c, m.user_id)))
    .sort((a, b) => rank(S.server, b.user_id) - rank(S.server, a.user_id));
  for (const m of mem) {
    if (!online.has(m.user_id)) { offline.push(m); continue; }
    const label = server().owner_id === m.user_id ? 'Besitzer' : rolesOf(S.server, m.user_id)[0]?.name || 'Online';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(m);
  }
  if (offline.length) groups.set('Offline', offline);
  el.replaceChildren(...[...groups].flatMap(([label, ms]) => [h('div', { class: 'cat' }, `${label} — ${ms.length}`),
    ...ms.map(m => {
      const p = nickOf(S.server, prof(m.user_id));
      return h('button', { class: 'item' + (label === 'Offline' ? ' off' : ''), onclick: () => userModal(p.id) }, face(p),
        h('span', { class: 'grow' }, h('div', { class: 'grow' }, nameEl(p, rolesOf(S.server, p.id)[0]?.color), server().owner_id === p.id ? ic('crown') : null),
          p.status_text || new Date(m.timeout_until) > Date.now() ? h('div', { class: 'mu grow' }, new Date(m.timeout_until) > Date.now() ? 'Timeout' : p.status_text) : null));
    })]));
}

function renderMessages() {
  const box = $('msgs');
  const switched = shownChannel !== S.channel;
  const atBottom = switched || box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  shownChannel = S.channel;
  if (switched) watchTyping(S.channel);
  if (!S.channel) return S.server ? box.replaceChildren(h('p', { class: 'mu' }, 'Wähle links einen Kanal.')) : renderFriends(box);
  const sid = channel()?.server_id;
  box.replaceChildren(...(S.messages.length ? S.messages.map(m => messageEl(m, sid)) : [h('p', { class: 'mu' }, 'Noch keine Nachrichten. Schreib die erste.')]));
  if (atBottom) {
    box.scrollTop = box.scrollHeight;
    box.querySelectorAll('img.att').forEach(i => i.onload = () => box.scrollTop = box.scrollHeight);
  }
}

const whoWrote = m => m.bot ? { display_name: m.bot, verified: true } : prof(m.author_id);
const msgTime = m => new Date(m.created_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function jumpTo(id) {
  const el = document.querySelector(`[data-msg="${id}"]`);
  if (!el) return toast('Die Nachricht ist zu alt und gerade nicht geladen.');
  closeModal(); el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1500);
}

function messageEl(m, sid) {
  const p = !m.bot && sid ? nickOf(sid, whoWrote(m)) : whoWrote(m);
  const color = !m.bot && sid ? rolesOf(sid, p.id)[0]?.color : null;
  const orig = m.reply_to && S.messages.find(x => x.id === m.reply_to);
  const body = h('div', { class: 'body' },
    m.reply_to ? h('button', { class: 'quote', onclick: () => jumpTo(m.reply_to) }, ic('reply'),
      h('span', { class: 'grow' }, orig ? whoWrote(orig).display_name + ': ' + (orig.content || orig.file_name || '') : 'Antwort auf eine ältere Nachricht')) : null,
    h('div', null, h('b', null, nameEl(p, color)), m.bot ? h('span', { class: 'badge' }, 'BOT') : null,
      h('span', { class: 'meta' }, msgTime(m) + (m.edited ? ' (bearbeitet)' : ''))),
    m.content ? h('div', { class: 'txt' }, ...m.content.split(/(https?:\/\/\S+)/).map((t, i) => i % 2 ? h('a', { href: t, target: '_blank', rel: 'noopener noreferrer' }, t) : t)) : null);
  if (m.file_url) {
    const type = m.file_type || '';
    body.append(type.startsWith('audio/') ? h('audio', { src: m.file_url, controls: true, preload: 'metadata' })
      : type.startsWith('image/') ? h('a', { href: m.file_url, target: '_blank', rel: 'noopener' }, h('img', { class: 'att', src: m.file_url, alt: m.file_name }))
      : type.startsWith('video/') ? h('video', { class: 'att', src: m.file_url, controls: true, playsInline: true })
      : h('div', null, h('a', { href: m.file_url, target: '_blank', rel: 'noopener' }, m.file_name)));
  }
  if (m.is_call) body.append(h('button', { class: 'pri', onclick: () => joinCall(m.channel_id) }, 'Anruf beitreten'));
  if (m.poll) {
    const votes = S.votes.filter(v => v.message_id === m.id);
    body.append(h('div', { class: 'poll' }, h('b', null, m.poll.q), m.poll.options.map((o, i) => {
      const n = votes.filter(v => v.choice === i).length;
      const mine = votes.some(v => v.choice === i && v.user_id === S.uid);
      return h('button', { class: mine ? 'mine' : '', onclick: () => rpc('vote', { m: m.id, p_choice: i }) },
        h('i', { style: `width:${votes.length ? n / votes.length * 100 : 0}%` }), h('span', null, `${o} · ${n}`));
    })));
  }
  const counts = {};
  for (const r of S.reactions.filter(r => r.message_id === m.id)) (counts[r.emoji] ||= []).push(r.user_id);
  body.append(h('div', null, Object.entries(counts).map(([e, u]) => h('button', { class: 'chip' + (u.includes(S.uid) ? ' on' : ''), onclick: () => rpc('toggle_reaction', { m: m.id, e }) }, `${e} ${u.length}`))));
  const mentioned = m.author_id !== S.uid && new RegExp('@' + me().username + '(?![a-z0-9_])', 'i').test(m.content);
  return h('div', { class: 'msg' + (mentioned ? ' mention' : ''), 'data-msg': m.id },
    avatar(m.bot ? { display_name: m.bot } : p, m.bot ? 'bot' : '', m.bot ? null : () => userModal(p.id)), body,
    h('div', { class: 'tools' }, m.pinned ? h('span', { class: 'mu', title: 'Angepinnt' }, ic('pin')) : null,
      iconBtn('reply', 'Antworten', () => setReply(m)), iconBtn('dots', 'Optionen', () => messageModal(m))));
}

let replyTo = null;
function setReply(m) {
  replyTo = m;
  const bar = $('replybar');
  bar.classList.toggle('hide', !m);
  if (!m) return bar.replaceChildren();
  bar.replaceChildren(h('span', { class: 'grow' }, 'Antwort an ' + whoWrote(m).display_name), iconBtn('x', 'Antwort abbrechen', () => setReply(null)));
  $('input').focus();
}

const resultRow = (m, after) => h('div', { class: 'result' }, h('div', null, h('b', null, nameEl(whoWrote(m))), h('span', { class: 'mu' }, ' ' + msgTime(m))),
  h('div', { class: 'txt' }, m.content || m.file_name || ''), h('div', { class: 'row' }, h('button', { onclick: () => jumpTo(m.id) }, 'Hinspringen'), after || null));
function searchModal() {
  const cid = S.channel;
  modal('Suchen', box => {
    const term = h('input', { placeholder: 'Wort in diesem Kanal', 'aria-label': 'Suchbegriff' }), out = h('div');
    const run = async () => {
      if (term.value.trim().length < 2) return out.replaceChildren(h('p', { class: 'mu' }, 'Mindestens 2 Zeichen.'));
      try {
        const found = await q(sb.from('messages').select('*').eq('channel_id', cid).ilike('content', '%' + term.value.trim().replace(/[\\%_]/g, '\\$&') + '%').order('id', { ascending: false }).limit(30));
        out.replaceChildren(...(found.length ? found.map(m => resultRow(m)) : [h('p', { class: 'mu' }, 'Nichts gefunden.')]));
      } catch (e) { toast(e.message); }
    };
    term.onkeydown = e => e.key === 'Enter' && run();
    box.append(h('div', { class: 'row' }, term, h('button', { class: 'pri', onclick: run }, 'Suchen')), out);
    setTimeout(() => term.focus());
  });
}
function pinsModal() {
  const c = channel(), may = !c.server_id || can('messages', c.server_id);
  modal('Angepinnt', box => {
    const out = h('div');
    box.append(out);
    q(sb.from('messages').select('*').eq('channel_id', c.id).eq('pinned', true).order('id', { ascending: false })).then(list =>
      out.replaceChildren(...(list.length ? list.map(m => resultRow(m, may ? h('button', { onclick: async () => { if ((await rpc('pin_message', { m: m.id, v: false })).ok) pinsModal(); } }, 'Lösen') : null)) : [h('p', { class: 'mu' }, 'Noch nichts angepinnt.')]))).catch(e => toast(e.message));
  });
}

function messageModal(m) {
  const sid = S.channels.find(c => c.id === m.channel_id)?.server_id;
  modal('Nachricht', box => {
    const react = e => { closeModal(); rpc('toggle_reaction', { m: m.id, e }); };
    const more = h('div', { class: 'hide' }, emojiGrid(react));
    box.append(h('div', { class: 'row' }, ['👍', '❤️', '😂', '😮', '😢', '🔥'].map(e => h('button', { onclick: () => react(e) }, e)),
      iconBtn('plus', 'Mehr Emojis', () => more.classList.toggle('hide'), '')), more,
      h('button', { onclick: () => { closeModal(); setReply(m); } }, 'Antworten'));
    if (!sid || can('messages', sid)) box.append(h('button', { onclick: async () => { closeModal(); await rpc('pin_message', { m: m.id, v: !m.pinned }); scheduleMsgs(); } }, m.pinned ? 'Nicht mehr anpinnen' : 'Anpinnen'));
    if (m.content) box.append(h('button', { onclick: () => { navigator.clipboard?.writeText(m.content); closeModal(); } }, 'Text kopieren'));
    if (m.author_id === S.uid) {
      const t = h('textarea', { value: m.content, rows: 3 });
      box.append(t, h('button', { onclick: async () => { if ((await rpc('edit_message', { m: m.id, p_content: t.value })).ok) { closeModal(); scheduleMsgs(); } } }, 'Änderung speichern'));
    }
    if (m.author_id === S.uid || (sid && can('messages', sid)))
      box.append(h('button', { class: 'red', onclick: async () => { closeModal(); await rpc('delete_message', { m: m.id }); scheduleMsgs(); } }, 'Löschen'));
  });
}

function renderFriends(box) {
  const input = h('input', { placeholder: 'Name deines Freundes', 'aria-label': 'Name deines Freundes' });
  const row = (id, ...buttons) => h('div', { class: 'row' }, avatar(prof(id), '', () => userModal(id)),
    h('span', { class: 'grow' }, nameEl(prof(id)), h('span', { class: 'mu' }, ' @' + prof(id).username)), ...buttons);
  const other = f => f.from_id === S.uid ? f.to_id : f.from_id;
  const remove = id => h('button', { onclick: () => rpc('friend_remove', { t: id }) }, 'Entfernen');
  const section = (title, items) => items.length ? [h('div', { class: 'cat' }, title), ...items] : [];
  box.replaceChildren(h('div', { class: 'modal', style: 'border:0;background:none;padding:0;max-height:none' },
    h('div', { class: 'row' }, input, h('button', { class: 'pri', onclick: async () => { if ((await rpc('friend_add', { p_name: input.value })).ok) { input.value = ''; toast('Anfrage gesendet'); } } }, 'Freund hinzufügen')),
    section('Anfragen an dich', S.friends.filter(f => !f.accepted && f.to_id === S.uid).map(f => row(f.from_id,
      h('button', { class: 'pri', onclick: () => rpc('friend_add', { p_name: prof(f.from_id).username }) }, 'Annehmen'), remove(f.from_id)))),
    section('Freunde', S.friends.filter(f => f.accepted).map(f => row(other(f), h('button', { onclick: () => openDm(other(f)) }, 'Schreiben'), remove(other(f))))),
    section('Gesendet', S.friends.filter(f => !f.accepted && f.from_id === S.uid).map(f => row(f.to_id, remove(f.to_id))))));
}

async function openDm(uid) {
  const r = await rpc('open_dm', { t: uid });
  if (!r.ok) return;
  closeModal(); await loadAll(); go(null, r.data);
}

/* ---------- Fenster ---------- */
let overlay;
function closeModal() { overlay?.remove(); overlay = null; }
function modal(title, build) {
  closeModal();
  document.body.classList.remove('nav', 'mem');
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), iconBtn('x', 'Schließen', closeModal)));
  build(box);
  // Wichtig: Der Handler darf nie false zurückgeben, sonst sind Schalter, Farb- und Dateiauswahl im Fenster blockiert
  overlay = h('div', { class: 'overlay', onclick: e => { if (e.target === overlay) closeModal(); } }, box);
  document.body.append(overlay);
}
const field = (label, input) => h(input.tagName === 'DIV' ? 'div' : 'label', { class: 'f' }, label, input);
const check = (label, on) => { const i = h('input', { type: 'checkbox', checked: !!on }); return [i, h('label', { class: 'c' }, i, label, h('em'))]; };

// Bild verkleinern und hochladen, spart Speicherplatz
async function upload(file, max) {
  let blob = file, name = file.name || 'datei';
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    blob = await new Promise(r => cv.toBlob(r, 'image/webp', 0.85));
    name = name.replace(/\.\w+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.png');
  }
  if (blob.size > 10 * 1048576) throw new Error('Maximal 10 MB pro Datei');
  const path = `${S.uid}/${crypto.randomUUID()}/${name.replace(/[^\w.-]/g, '_').slice(-80)}`;
  const { error } = await sb.storage.from('files').upload(path, blob, { contentType: blob.type || 'application/octet-stream' });
  if (error) throw error;
  return { url: sb.storage.from('files').getPublicUrl(path).data.publicUrl, name, type: blob.type };
}
async function pickedImage(input, fallback) {
  return input.files[0] ? (await upload(input.files[0], 256)).url : fallback;
}

function addServerModal() {
  modal('Server', box => {
    const name = h('input', { placeholder: 'Name des neuen Servers', maxLength: 60 }), code = h('input', { placeholder: 'Einladungscode' });
    const done = async r => { if (r.ok) { closeModal(); await loadAll(); go(r.data); document.body.classList.add('nav'); } };
    box.append(field('Neuen Server erstellen', name), h('button', { class: 'pri', onclick: async () => done(await rpc('create_server', { p_name: name.value })) }, 'Erstellen'),
      field('Server beitreten', code), h('button', { onclick: async () => done(await rpc('join_server', { code: code.value })) }, 'Beitreten'));
  });
}

function channelModal(c, type, category) {
  const sid = S.server;
  modal(c ? 'Kanal bearbeiten' : 'Neuer Kanal', box => {
    const name = h('input', { value: c?.name || '', maxLength: 60, placeholder: 'z. B. Mein Chat Raum' });
    const emojis = h('div', { class: 'hide' }, emojiGrid(e => insertAt(name, e)));
    const kind = h('select', null, h('option', { value: 'text' }, 'Textkanal'), h('option', { value: 'voice', selected: type === 'voice' }, 'Sprachkanal'));
    const cats = h('datalist', { id: 'cats' }, [...new Set(S.channels.filter(x => x.server_id === sid && x.category).map(x => x.category))].map(v => h('option', { value: v })));
    const cat = h('input', { value: c?.category ?? category ?? '', maxLength: 40, placeholder: 'z. B. Wichtig (leer lassen ist okay)' });
    cat.setAttribute('list', 'cats');
    const roles = S.roles.filter(r => r.server_id === sid);
    const rolePicker = (title, chosen) => {
      const items = roles.map(r => [r.id, ...check(r.name, (chosen || []).includes(r.id))]);
      const el = h('div', { class: 'roles' }, h('div', { class: 'mu' }, title),
        items.length ? items.map(i => i[2]) : h('p', { class: 'mu' }, 'Noch keine Rollen. Erstelle sie im Servermenü.'));
      return { el, ids: () => items.filter(i => i[1].checked).map(i => i[0]) };
    };
    const [priv, privL] = check('Privater Kanal', c?.private);
    const [ro, roL] = check('Nur lesen (Ankündigungen)', c?.readonly);
    const viewers = rolePicker('Diese Rollen dürfen rein:', c?.view_roles), writers = rolePicker('Diese Rollen dürfen schreiben:', c?.write_roles);
    const isVoice = () => (c ? c.type : kind.value) === 'voice';
    const sync = () => {
      viewers.el.classList.toggle('hide', !priv.checked);
      roL.classList.toggle('hide', isVoice());
      writers.el.classList.toggle('hide', !ro.checked || isVoice());
    };
    priv.onchange = ro.onchange = kind.onchange = sync;
    sync();
    box.append(field('Name', h('div', { class: 'row' }, name, iconBtn('smile', 'Emoji einfügen', () => emojis.classList.toggle('hide'), ''))), emojis,
      c ? '' : field('Art', kind), field('Kategorie', cat), cats,
      h('div', { class: 'cat' }, 'Berechtigungen'), privL, viewers.el, roL, writers.el,
      h('p', { class: 'mu' }, 'Besitzer und Rollen mit „Kanäle verwalten“ kommen überall rein.'),
      h('button', { class: 'pri', onclick: async () => {
        const r = await rpc('save_channel', { s: sid, c: c?.id || null, p_name: name.value, p_type: c ? c.type : kind.value, p_category: cat.value,
          p_private: priv.checked, p_view: viewers.ids(), p_readonly: !isVoice() && ro.checked, p_write: writers.ids() });
        if (r.ok) closeModal();
      } }, c ? 'Speichern' : 'Erstellen'));
    if (c) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Kanal samt Nachrichten löschen?') && (await rpc('delete_channel', { c: c.id })).ok) closeModal(); } }, 'Kanal löschen'));
  });
}

// Fertige Farben zum Antippen, rechts daneben eine eigene
function colorPicker(input) {
  const row = h('div', { class: 'row' });
  const mark = () => row.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b.dataset.c === input.value));
  row.append(...['#a67bff', '#e5484d', '#ff8a3d', '#ffd23f', '#30c56c', '#2dd4bf', '#1d9bf0', '#ff6bcb', '#ffffff'].map(c =>
    h('button', { type: 'button', class: 'swatch', style: 'background:' + c, 'data-c': c, 'aria-label': 'Farbe ' + c, onclick: e => { e.preventDefault(); input.value = c; mark(); } })), input);
  input.oninput = mark;
  mark();
  return row;
}

/* ---------- Admin-Panel (Besitzer und SYFX-Admins) ---------- */
const mayLock = p => p.id !== S.uid && !p.is_owner && (me().is_owner || (me().is_admin && !p.is_admin));
function adminButtons(p, after) {
  const run = (fn, args) => async () => { if ((await rpc(fn, args)).ok) { await loadAll(); after(); } };
  return h('div', { class: 'row' },
    me().is_owner ? h('button', { class: p.verified ? '' : 'pri', onclick: run('set_verified', { u: p.id, v: !p.verified }) }, p.verified ? 'Haken entfernen' : 'Blauen Haken geben') : null,
    me().is_owner && p.id !== S.uid ? h('button', { onclick: run('set_admin', { u: p.id, v: !p.is_admin }) }, p.is_admin ? 'Admin entfernen' : 'Zum Admin machen') : null,
    mayLock(p) ? h('button', { class: 'red', onclick: () => confirm(p.banned ? 'Account entsperren?' : 'Account für ganz SYFX sperren?') && run('set_account_ban', { u: p.id, v: !p.banned })() }, p.banned ? 'Entsperren' : 'Sperren') : null);
}
function adminPanel(term = '') {
  modal('Admin-Panel', box => {
    const list = h('div'), search = h('input', { placeholder: 'Account suchen', value: term, 'aria-label': 'Account suchen' });
    const fill = () => list.replaceChildren(...S.profiles.filter(p => (p.username + ' ' + p.display_name).toLowerCase().includes(search.value.toLowerCase())).map(p =>
      h('div', { style: 'border-top:1px solid var(--p3);padding:10px 0;display:flex;flex-direction:column;gap:8px' },
        h('div', { class: 'row' }, avatar(p), h('span', { class: 'grow' }, nameEl(p), h('div', { class: 'mu' }, '@' + p.username + (p.is_owner ? ' · Besitzer' : p.is_admin ? ' · Admin' : '') + (p.banned ? ' · gesperrt' : '')))),
        adminButtons(p, () => adminPanel(search.value)))));
    search.oninput = fill;
    fill();
    if (me().is_owner) {
      const [i, l] = check('Neue Accounts erlauben', true);
      q(sb.from('app_settings').select('*')).then(r => i.checked = r[0]?.registration_open !== false).catch(() => {});
      i.onchange = async () => { if (!(await rpc('set_registration', { v: i.checked })).ok) i.checked = !i.checked; };
      box.append(l, h('p', { class: 'mu' }, 'Tipp: Ausschalten, wenn alle Freunde da sind. Dann kommt kein Fremder mehr rein.'));
    }
    box.append(h('p', { class: 'mu' }, S.profiles.length + ' Accounts'), search, list);
  });
}

function roleModal(r) {
  const sid = S.server;
  modal(r ? 'Rolle bearbeiten' : 'Neue Rolle', box => {
    const name = h('input', { value: r?.name || '', maxLength: 32 }), color = h('input', { type: 'color', value: r?.color || '#a67bff' });
    const perms = Object.entries({ server: 'Server verwalten', channels: 'Kanäle verwalten', roles: 'Rollen verwalten', kick: 'Kicken', timeout: 'Timeout geben', ban: 'Bannen', messages: 'Nachrichten löschen', events: 'Events verwalten' })
      .map(([k, label]) => [k, ...check(label, r?.perms[k])]);
    box.append(field('Name', name), h('div', { class: 'f' }, h('span', { class: 'mu' }, 'Farbe'), colorPicker(color)), h('div', { class: 'cat' }, 'Berechtigungen'), ...perms.map(p => p[2]), h('button', { class: 'pri', onclick: async () => {
      const p = Object.fromEntries(perms.map(([k, i]) => [k, i.checked]));
      if ((await rpc('save_role', { s: sid, r: r?.id || null, p_name: name.value, p_color: color.value, p_perms: p })).ok) { await loadAll(); serverModal('roles'); }
    } }, 'Speichern'));
    if (r) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Rolle löschen?') && (await rpc('delete_role', { r: r.id })).ok) { await loadAll(); serverModal('roles'); } } }, 'Rolle löschen'));
  });
}

/* ---------- Schreiben ---------- */
async function send(content, file) {
  const cid = S.channel;
  const r = await sb.rpc('send_message', { c: cid, p_content: content, p_url: file?.url || null, p_name: file?.name || null, p_type: file?.type || null, p_reply: replyTo?.id || null });
  if (r.error) { toast(r.error.message); return false; }
  setReply(null);
  if (picker) toggleEmojiPicker();
  scheduleMsgs();
  return true;
}
$('composer').onsubmit = async e => {
  e.preventDefault();
  const i = $('input'), text = i.value;
  if (!text.trim()) return;
  i.value = ''; i.style.height = '';
  if (!(await send(text))) i.value = text;
};
$('emoji').onclick = () => $('input').disabled || toggleEmojiPicker();
$('input').oninput = e => { sendTyping(); e.target.style.height = ''; e.target.style.height = e.target.scrollHeight + 2 + 'px'; };
$('input').onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('composer').requestSubmit(); }
};
$('attach').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  toast('Lädt hoch …');
  try { await send('', await upload(f, 1600)); } catch (e) { toast(e.message); }
};
document.querySelector('.shade').onclick = () => document.body.classList.remove('nav', 'mem');

/* ---------- Anrufe (WebRTC, direkt zwischen den Geräten) ---------- */
let call = null, joining = false;
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }, ...(CFG.turn || [])];

async function joinCall(cid, ring) {
  if (call?.cid === cid || joining) return;
  joining = true;
  try {
    await leaveCall();
    if (!(await rpc('voice_ping', { c: cid })).ok) return;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(pref.mic ? { deviceId: pref.mic } : {}) } }); }
    catch { await sb.rpc('voice_leave'); return toast('Bitte erlaube den Zugriff aufs Mikrofon.'); }
    const c = call = { cid, id: crypto.randomUUID(), stream, mic: stream.getAudioTracks()[0], video: null, mode: '', deaf: pref.deaf, peers: new Map() };
    c.mic.enabled = !pref.muted;
    c.ch = sb.channel('call:' + cid, { config: { private: true, presence: { key: c.id }, broadcast: { self: false } } });
    c.ch.on('presence', { event: 'sync' }, () => call === c && syncPeers())
      .on('broadcast', { event: 'signal' }, ({ payload }) => call === c && payload.to === c.id && onSignal(payload))
      .subscribe(status => {
        if (status === 'SUBSCRIBED') announce();
        if (status === 'CHANNEL_ERROR') toast('Anruf konnte nicht verbunden werden.');
      });
    c.timer = setInterval(async () => { const r = await sb.rpc('voice_ping', { c: cid }); if (r.error && call === c) { leaveCall(); toast(r.error.message); } }, 20000);
    addTile(c.id, S.uid, true).srcObject = stream;
    $('call').classList.remove('hide');
    renderCallbar();
    if (ring) await sb.rpc('send_message', { c: cid, p_content: 'Anruf gestartet', p_call: true });
    scheduleAll();
  } finally { joining = false; }
}

async function leaveCall() {
  const c = call;
  if (!c) return;
  call = null;
  clearInterval(c.timer);
  c.peers.forEach(p => p.pc.close());
  c.stream.getTracks().forEach(t => t.stop());
  c.video?.stop();
  $('tiles').replaceChildren();
  $('call').classList.add('hide');
  await sb.removeChannel(c.ch);
  await sb.rpc('voice_leave');
  scheduleAll();
}

const announce = () => call?.ch.track({ uid: S.uid, muted: !call.mic.enabled, video: !!call.video });
const signal = (to, data) => call?.ch.send({ type: 'broadcast', event: 'signal', payload: { to, from: call.id, uid: S.uid, ...data } });

// Wer nicht (mehr) in diesem Kanal sein darf, wird nicht verbunden
function allowed(uid) {
  const c = S.channels.find(x => x.id === call.cid);
  return canSee(c, uid) && !S.members.some(m => m.server_id === c.server_id && m.user_id === uid && new Date(m.timeout_until) > Date.now());
}

function syncPeers() {
  const state = call.ch.presenceState();
  for (const [key, [info]] of Object.entries(state)) {
    if (key === call.id || !allowed(info.uid)) continue;
    const peer = call.peers.get(key) || createPeer(key, info.uid);
    peer.tile.classList.toggle('vid', !!info.video);
    peer.label.replaceChildren(nameEl(prof(info.uid)), info.muted ? ic('micOff') : '');
  }
  for (const [key, peer] of call.peers) {
    if (!state[key] || !allowed(peer.uid)) { peer.pc.close(); peer.tile.remove(); call.peers.delete(key); }
  }
}

function addTile(key, uid, own) {
  const video = h('video', { autoplay: true, playsInline: true, muted: own });
  const label = h('b', null, nameEl(prof(uid)));
  const tile = h('div', { class: 'tile', 'data-key': key }, avatar(prof(uid), 'l'), video, label);
  tile.onclick = () => video.requestFullscreen ? video.requestFullscreen() : video.webkitEnterFullscreen?.();
  $('tiles').append(tile);
  return video;
}

function createPeer(key, uid) {
  const c = call;
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const videoEl = addTile(key, uid, false);
  videoEl.muted = c.deaf;
  if (pref.speaker) videoEl.setSinkId?.(pref.speaker).catch(() => {});
  const remote = new MediaStream();
  const peer = { pc, uid, videoEl, tile: videoEl.parentElement, label: videoEl.nextSibling, polite: c.id < key, making: false, ignore: false, sender: null };
  c.peers.set(key, peer);
  pc.onnegotiationneeded = async () => {
    try { peer.making = true; await pc.setLocalDescription(); signal(key, { desc: pc.localDescription }); }
    catch (e) { console.error(e); }
    finally { peer.making = false; }
  };
  pc.onicecandidate = e => e.candidate && signal(key, { cand: e.candidate });
  pc.ontrack = e => {
    remote.addTrack(e.track);
    videoEl.srcObject = remote;
    videoEl.play().catch(() => { toast('Tippe auf den Bildschirm, um den Ton zu aktivieren.'); addEventListener('click', () => videoEl.play(), { once: true }); });
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') { pc.restartIce(); toast('Verbindung schwierig. Notfalls WLAN nutzen (siehe Anleitung: TURN).'); }
  };
  // Nur eine Seite macht das erste Angebot. Die andere hängt ihre Spuren erst beim Antworten an,
  // sonst bleibt die Verbindung gelegentlich hängen, wenn beide gleichzeitig anbieten.
  peer.attach = () => {
    if (peer.ready) return;
    peer.ready = true;
    pc.addTrack(c.mic, c.stream);
    if (c.video) peer.sender = pc.addTrack(c.video, c.stream);
  };
  if (!peer.polite) peer.attach();
  return peer;
}

async function onSignal({ from, uid, desc, cand }) {
  if (!allowed(uid)) return;
  const peer = call.peers.get(from) || createPeer(from, uid);
  const pc = peer.pc;
  try {
    if (desc) {
      const collision = desc.type === 'offer' && (peer.making || pc.signalingState !== 'stable');
      peer.ignore = !peer.polite && collision;
      if (peer.ignore) return;
      await pc.setRemoteDescription(desc);
      if (desc.type === 'offer') { peer.attach(); await pc.setLocalDescription(); signal(from, { desc: pc.localDescription }); }
    } else if (cand) {
      try { await pc.addIceCandidate(cand); } catch (e) { if (!peer.ignore) throw e; }
    }
  } catch (e) { console.error(e); }
}

function setVideo(track, mode) {
  const c = call;
  c.video?.stop();
  c.video = track; c.mode = mode;
  for (const p of c.peers.values()) {
    if (!p.ready) continue;
    if (p.sender) p.sender.replaceTrack(track);
    else if (track) p.sender = p.pc.addTrack(track, c.stream);
  }
  const own = document.querySelector(`[data-key="${c.id}"]`);
  own.querySelector('video').srcObject = new MediaStream(track ? [track] : []);
  own.classList.toggle('vid', !!track);
  announce(); renderCallbar();
}
async function toggleCam() {
  if (!call) return;
  if (call.mode === 'cam') return setVideo(null, '');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, ...(pref.cam ? { deviceId: pref.cam } : { facingMode: 'user' }) } });
    if (call) setVideo(s.getVideoTracks()[0], 'cam'); else s.getTracks().forEach(t => t.stop());
  } catch { toast('Bitte erlaube den Zugriff auf die Kamera.'); }
}
async function toggleScreen() {
  if (call.mode === 'screen') return setVideo(null, '');
  if (!navigator.mediaDevices.getDisplayMedia) return toast('Dein Browser kann den Bildschirm nicht teilen. Am PC geht es.');
  try {
    const track = (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks()[0];
    if (!call) return track.stop();
    setVideo(track, 'screen');
    track.onended = () => call?.video === track && setVideo(null, '');
  } catch {}
}
function renderCallbar() {
  if (!call) return;
  const c = S.channels.find(x => x.id === call.cid);
  const btn = (icon, label, off, onclick) => iconBtn(icon, label, onclick, 'round' + (off ? ' off' : ''));
  $('callbar').replaceChildren(
    h('span', { class: 'mu', style: 'width:100%;text-align:center' }, 'Verbunden: ' + chanTitle(c)),
    btn(call.mic.enabled ? 'mic' : 'micOff', 'Mikrofon', !call.mic.enabled, toggleMute),
    btn(call.deaf ? 'headOff' : 'head', 'Ton', call.deaf, toggleDeaf),
    btn('video', 'Kamera', false, toggleCam), btn('screen', 'Bildschirm teilen', false, toggleScreen),
    btn('end', 'Auflegen', true, leaveCall));
  const [, , , cam, screen] = $('callbar').children;
  cam.classList.toggle('act', call.mode === 'cam');
  screen.classList.toggle('act', call.mode === 'screen');
}

/* ---------- Online-Status und „schreibt gerade“ ---------- */
const online = new Map();
let onlineCh;
function trackOnline() {
  if (!onlineCh) return;
  if (me().status === 'invisible') onlineCh.untrack();
  else onlineCh.track({ status: me().status || 'online' });
}
async function watchOnline() {
  const ch = onlineCh = sb.channel('online', { config: { private: true, presence: { key: S.uid } } });
  ch.on('presence', { event: 'sync' }, () => {
    online.clear(); Object.entries(ch.presenceState()).forEach(([id, [info]]) => online.set(id, info.status || 'online'));
    renderSide(); renderMembers(); renderVoiceNames();
  }).subscribe(status => status === 'SUBSCRIBED' && trackOnline());
}
let typingCh = null, typingSent = 0;
const typers = new Map();
function showTyping() {
  const names = [...typers].filter(([, t]) => t > Date.now()).map(([id]) => prof(id).display_name);
  $('typing').textContent = !names.length ? '' : names.length > 2 ? 'Mehrere Leute schreiben …' : names.join(' und ') + (names.length > 1 ? ' schreiben …' : ' schreibt …');
}
function watchTyping(cid) {
  if (typingCh) sb.removeChannel(typingCh);
  typingCh = null; typers.clear(); showTyping();
  if (!cid) return;
  typingCh = sb.channel('chan:' + cid, { config: { private: true, broadcast: { self: false } } });
  typingCh.on('broadcast', { event: 'typing' }, ({ payload }) => { typers.set(payload.uid, Date.now() + 4000); showTyping(); setTimeout(showTyping, 4100); }).subscribe();
}
function sendTyping() {
  if (!typingCh || Date.now() - typingSent < 2500) return;
  typingSent = Date.now();
  typingCh.send({ type: 'broadcast', event: 'typing', payload: { uid: S.uid } });
}

/* ---------- Live-Updates und Start ---------- */
function incoming(m) {
  if (!m || m.author_id === S.uid) return;
  alertFor(m);
  if (m.channel_id !== S.channel) { S.unread.add(m.channel_id); renderRail(); renderSide(); renderHead(); }
  if (m.is_call && call?.cid !== m.channel_id && Date.now() - new Date(m.created_at) < 60000) {
    $('ring')?.remove();
    const ring = h('div', { id: 'ring', role: 'alert' }, h('span', { class: 'grow' }, prof(m.author_id).display_name + ' ruft an'),
      h('button', { class: 'pri', onclick: () => { ring.remove(); go(null, m.channel_id); joinCall(m.channel_id); } }, 'Annehmen'),
      h('button', { class: 'red', onclick: () => ring.remove() }, 'Ablehnen'));
    document.body.append(ring);
    setTimeout(() => ring.remove(), 30000);
  }
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const first = Object.keys(accounts())[0];
    showAuth(false);
    if (first) $('a-msg').textContent = 'Bitte neu anmelden.';
    return;
  }
  S.uid = session.user.id;
  $('app').classList.remove('hide');
  $('attach').replaceChildren(ic('clip')); $('emoji').replaceChildren(ic('smile')); $('sendbtn').replaceChildren(ic('send'));
  await loadAll();
  await sb.realtime.setAuth(session.access_token);
  watchOnline();
  sb.channel('db:' + S.uid, { config: { private: true } })
    .on('postgres_changes', { event: '*', schema: 'public' }, p => {
      if (p.table === 'messages') {
        if (p.eventType === 'INSERT') incoming(p.new);
        if (p.eventType === 'DELETE' || p.new.channel_id === S.channel) scheduleMsgs();
      } else if (p.table === 'reactions' || p.table === 'votes') scheduleMsgs();
      else if (p.table === 'voice') q(sb.from('voice').select('*')).then(v => { S.voice = v; renderVoiceNames(); }).catch(() => {});
      else if (p.table !== 'events' && p.table !== 'event_rsvp') scheduleAll();
    })
    .subscribe(status => status === 'SUBSCRIBED' && scheduleAll());
  setInterval(renderVoiceNames, 20000);
  // Nach Standby auf dem Handy alles neu laden
  document.addEventListener('visibilitychange', () => !document.hidden && scheduleAll());
}
addEventListener('offline', () => toast('Keine Internetverbindung.'));
