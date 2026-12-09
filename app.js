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

// Server-Funktion aufrufen, Fehler anzeigen
async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) { toast(error.message); return { ok: false }; }
  scheduleAll();
  return { ok: true, data };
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
    return $('a-msg').textContent = /already/i.test(m) ? 'Diesen Namen gibt es schon.' : /invalid login/i.test(m) ? 'Name oder Passwort falsch.' : m;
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
        avatar({ display_name: a.name, avatar_url: a.avatar }), h('span', { class: 'grow' }, a.name || 'Account'), id === S.uid ? '✓' : ''));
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
    h('button', { class: 'srv' + (!S.server ? ' on' : ''), title: 'Privatnachrichten', 'aria-label': 'Privatnachrichten', onclick: () => go(null) }, dmUnread ? '🔴' : '💬'),
    ...S.servers.map(s => h('button', { class: 'srv' + (s.id === S.server ? ' on' : ''), title: s.name, 'aria-label': s.name, onclick: () => go(s.id) },
      s.icon_url ? h('img', { src: s.icon_url, alt: '' }) : s.name.slice(0, 2))),
    h('button', { class: 'srv', title: 'Server erstellen oder beitreten', 'aria-label': 'Server erstellen oder beitreten', onclick: addServerModal }, '＋'));
}

function renderSide() {
  const s = server(), list = [];
  $('sidehead').replaceChildren(h('span', { class: 'grow' }, s ? s.name : 'Privatnachrichten'),
    s ? h('button', { class: 'ghost', 'aria-label': 'Servermenü', onclick: serverModal }, '⚙️') : null);
  const chanBtn = (c, icon, onclick) => h('div', { class: 'row', style: 'flex-wrap:nowrap' },
    h('button', { class: 'item' + (c.id === S.channel ? ' on' : '') + (S.unread.has(c.id) ? ' unread' : ''), onclick },
      icon, h('span', { class: 'grow' }, chanTitle(c))),
    c.type !== 'dm' && can('channels') ? h('button', { class: 'ghost', 'aria-label': 'Kanal bearbeiten', onclick: () => channelModal(c) }, '✎') : null);
  if (s) {
    for (const [type, label, icon] of [['text', 'Textkanäle', '#'], ['voice', 'Sprachkanäle', '🔊']]) {
      list.push(h('div', { class: 'cat' }, label, can('channels') ? h('button', { class: 'ghost', 'aria-label': 'Kanal erstellen', onclick: () => channelModal(null, type) }, '＋') : null));
      for (const c of S.channels.filter(c => c.server_id === s.id && c.type === type)) {
        list.push(chanBtn(c, icon, type === 'text' ? () => go(s.id, c.id) : () => { document.body.classList.remove('nav'); joinCall(c.id); }));
        if (type === 'voice') list.push(h('div', { 'data-voice': c.id }));
      }
    }
  } else {
    const pending = S.friends.filter(f => !f.accepted && f.to_id === S.uid).length;
    list.push(h('button', { class: 'item' + (!S.channel ? ' on' : ''), onclick: () => go(null, null) }, '👥', 'Freunde', pending ? h('span', { class: 'badge' }, String(pending)) : null));
    list.push(h('div', { class: 'cat' }, 'Nachrichten'));
    for (const c of S.channels.filter(c => c.type === 'dm')) list.push(chanBtn(c, avatar(dmPartner(c.id), 's'), () => go(null, c.id)));
  }
  $('list').replaceChildren(...list);
  const u = me();
  $('userbar').replaceChildren(
    h('button', { class: 'who', onclick: accountModal, title: 'Account wechseln' }, avatar(u),
      h('span', { class: 'grow' }, nameEl(u), h('div', { class: 'mu' }, '@' + u.username + ' ⇅'))),
    u.is_owner || u.is_admin ? h('button', { class: 'ghost', 'aria-label': 'Admin-Panel', title: 'Admin-Panel', onclick: () => adminPanel() }, '🛡️') : null,
    h('button', { class: 'ghost', 'aria-label': 'Profil bearbeiten', onclick: profileModal }, '⚙️'));
}

function renderVoiceNames() {
  const fresh = Date.now() - 60000;
  document.querySelectorAll('[data-voice]').forEach(el => el.replaceChildren(
    ...S.voice.filter(v => v.channel_id === el.dataset.voice && new Date(v.seen) > fresh)
      .map(v => h('div', { class: 'vuser' }, avatar(prof(v.user_id), 's'), nameEl(prof(v.user_id))))));
}

function renderHead() {
  const c = channel();
  $('mainhead').replaceChildren(
    h('button', { class: 'ghost menu-btn', 'aria-label': 'Menü', onclick: () => document.body.classList.add('nav') }, S.unread.size ? '☰•' : '☰'),
    h('span', { class: 'grow' }, c ? (c.type === 'dm' ? '@ ' : '# ') + chanTitle(c) : S.server ? '' : 'Freunde'),
    ...(c?.type === 'dm' ? [h('button', { class: 'ghost', 'aria-label': 'Anrufen', onclick: () => joinCall(c.id, true) }, '📞'),
      h('button', { class: 'ghost', 'aria-label': 'Videoanruf', onclick: async () => { await joinCall(c.id, true); toggleCam(); } }, '🎥')] : []),
    S.server ? h('button', { class: 'ghost', 'aria-label': 'Mitglieder', onclick: () => document.body.classList.toggle('mem') }, '👥') : '');
  $('composer').classList.toggle('hide', !c);
  $('input').placeholder = 'Nachricht …';
}

function renderMembers() {
  const el = $('members');
  el.classList.toggle('hide', !S.server);
  if (!S.server) return el.replaceChildren();
  const groups = new Map();
  const mem = S.members.filter(m => m.server_id === S.server).sort((a, b) => rank(S.server, b.user_id) - rank(S.server, a.user_id));
  for (const m of mem) {
    const label = server().owner_id === m.user_id ? '👑 Besitzer' : rolesOf(S.server, m.user_id)[0]?.name || 'Mitglieder';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(m);
  }
  el.replaceChildren(...[...groups].flatMap(([label, ms]) => [h('div', { class: 'cat' }, `${label} (${ms.length})`),
    ...ms.map(m => {
      const p = prof(m.user_id);
      return h('button', { class: 'item', onclick: () => userModal(p.id) }, avatar(p),
        h('span', { class: 'grow' }, nameEl(p, rolesOf(S.server, p.id)[0]?.color), new Date(m.timeout_until) > Date.now() ? ' ⏳' : ''));
    })]));
}

function renderMessages() {
  const box = $('msgs');
  const switched = shownChannel !== S.channel;
  const atBottom = switched || box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  shownChannel = S.channel;
  if (!S.channel) return S.server ? box.replaceChildren(h('p', { class: 'mu' }, 'Wähle links einen Kanal.')) : renderFriends(box);
  const sid = channel()?.server_id;
  box.replaceChildren(...(S.messages.length ? S.messages.map(m => messageEl(m, sid)) : [h('p', { class: 'mu' }, 'Noch keine Nachrichten. Schreib die erste.')]));
  if (atBottom) {
    box.scrollTop = box.scrollHeight;
    box.querySelectorAll('img.att').forEach(i => i.onload = () => box.scrollTop = box.scrollHeight);
  }
}

function messageEl(m, sid) {
  const p = m.bot ? { display_name: m.bot, verified: true } : prof(m.author_id);
  const color = !m.bot && sid ? rolesOf(sid, p.id)[0]?.color : null;
  const body = h('div', { class: 'body' },
    h('div', null, h('b', null, nameEl(p, color)), m.bot ? h('span', { class: 'badge' }, 'BOT') : null,
      h('span', { class: 'meta' }, new Date(m.created_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + (m.edited ? ' (bearbeitet)' : ''))),
    m.content ? h('div', { class: 'txt' }, ...m.content.split(/(https?:\/\/\S+)/).map((t, i) => i % 2 ? h('a', { href: t, target: '_blank', rel: 'noopener noreferrer' }, t) : t)) : null);
  if (m.file_url) {
    const type = m.file_type || '';
    body.append(type.startsWith('image/') ? h('a', { href: m.file_url, target: '_blank', rel: 'noopener' }, h('img', { class: 'att', src: m.file_url, alt: m.file_name }))
      : type.startsWith('video/') ? h('video', { class: 'att', src: m.file_url, controls: true, playsInline: true })
      : h('div', null, h('a', { href: m.file_url, target: '_blank', rel: 'noopener' }, '📎 ' + m.file_name)));
  }
  if (m.is_call) body.append(h('button', { class: 'pri', onclick: () => joinCall(m.channel_id) }, 'Anruf beitreten'));
  if (m.poll) {
    const votes = S.votes.filter(v => v.message_id === m.id);
    body.append(h('div', { class: 'poll' }, h('b', null, m.poll.q), m.poll.options.map((o, i) => {
      const n = votes.filter(v => v.choice === i).length;
      const mine = votes.some(v => v.choice === i && v.user_id === S.uid);
      return h('button', { onclick: () => rpc('vote', { m: m.id, p_choice: i }) },
        h('i', { style: `width:${votes.length ? n / votes.length * 100 : 0}%` }), h('span', null, `${mine ? '✓ ' : ''}${o} · ${n}`));
    })));
  }
  const counts = {};
  for (const r of S.reactions.filter(r => r.message_id === m.id)) (counts[r.emoji] ||= []).push(r.user_id);
  body.append(h('div', null, Object.entries(counts).map(([e, u]) => h('button', { class: 'chip' + (u.includes(S.uid) ? ' on' : ''), onclick: () => rpc('toggle_reaction', { m: m.id, e }) }, `${e} ${u.length}`))));
  return h('div', { class: 'msg' }, avatar(m.bot ? { display_name: '🤖' } : p, '', m.bot ? null : () => userModal(p.id)), body,
    h('button', { class: 'more', 'aria-label': 'Optionen', onclick: () => messageModal(m) }, '⋯'));
}

function messageModal(m) {
  const sid = S.channels.find(c => c.id === m.channel_id)?.server_id;
  modal('Nachricht', box => {
    box.append(h('div', { class: 'row' }, ['👍', '❤️', '😂', '😮', '😢', '🔥'].map(e => h('button', { onclick: () => { closeModal(); rpc('toggle_reaction', { m: m.id, e }); } }, e))));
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
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), h('button', { class: 'ghost', 'aria-label': 'Schließen', onclick: closeModal }, '✕')));
  build(box);
  // Wichtig: Der Handler darf nie false zurückgeben, sonst sind Schalter, Farb- und Dateiauswahl im Fenster blockiert
  overlay = h('div', { class: 'overlay', onclick: e => { if (e.target === overlay) closeModal(); } }, box);
  document.body.append(overlay);
}
const field = (label, input) => h('label', { class: 'f' }, label, input);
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

function profileModal() {
  const u = me();
  modal('Dein Profil', box => {
    const pic = h('input', { type: 'file', accept: 'image/*' }), name = h('input', { value: u.display_name, maxLength: 32 }), bio = h('textarea', { value: u.bio, maxLength: 200, rows: 3 });
    box.append(h('div', { class: 'row' }, avatar(u, 'l'), h('span', null, nameEl(u))), field('Profilbild', pic), field('Anzeigename', name), field('Über mich', bio),
      h('button', { class: 'pri', onclick: async () => {
        try {
          if ((await rpc('update_profile', { p_name: name.value, p_bio: bio.value, p_avatar: await pickedImage(pic, u.avatar_url) })).ok) closeModal();
        } catch (e) { toast(e.message); }
      } }, 'Speichern'));
  });
}

function userModal(uid) {
  const p = prof(uid), sid = S.server, mem = S.members.find(m => m.server_id === sid && m.user_id === uid);
  modal('Profil', box => {
    box.append(h('div', { class: 'row' }, avatar(p, 'l'), h('div', null, h('b', null, nameEl(p)), h('div', { class: 'mu' }, '@' + p.username))));
    if (p.bio) box.append(h('p', null, p.bio));
    if (uid !== S.uid) box.append(h('div', { class: 'row' },
      h('button', { class: 'pri', onclick: () => openDm(uid) }, 'Nachricht'),
      h('button', { onclick: async () => { if ((await rpc('friend_add', { p_name: p.username })).ok) toast('Anfrage gesendet'); } }, 'Als Freund hinzufügen')));
    if (mem) {
      const mine = rolesOf(sid, uid);
      box.append(h('div', { class: 'cat' }, 'Rollen'));
      for (const r of S.roles.filter(r => r.server_id === sid)) {
        const [i, l] = check(r.name, mine.some(x => x.id === r.id));
        i.disabled = !can('roles');
        i.onchange = async () => { if (!(await rpc('set_member_role', { s: sid, u: uid, r: r.id, on_: i.checked })).ok) i.checked = !i.checked; };
        box.append(l);
      }
      if (uid !== S.uid && rank(sid, S.uid) > rank(sid, uid)) {
        const act = (fn, args, done) => async () => { if ((await rpc(fn, args)).ok) { closeModal(); toast(done); } };
        if (can('timeout')) {
          const sel = h('select', { 'aria-label': 'Dauer' }, [['5 Minuten', 5], ['1 Stunde', 60], ['1 Tag', 1440], ['1 Woche', 10080], ['Timeout aufheben', 0]].map(([t, v]) => h('option', { value: v }, t)));
          box.append(h('div', { class: 'row' }, sel, h('button', { onclick: () => act('mod_timeout', { s: sid, u: uid, minutes: +sel.value }, 'Erledigt')() }, 'Timeout')));
        }
        box.append(h('div', { class: 'row' },
          can('kick') ? h('button', { class: 'red', onclick: () => confirm(p.display_name + ' kicken?') && act('mod_kick', { s: sid, u: uid }, 'Gekickt')() }, 'Kicken') : null,
          can('ban') ? h('button', { class: 'red', onclick: () => confirm(p.display_name + ' permanent bannen?') && act('mod_ban', { s: sid, u: uid, p_reason: '' }, 'Gebannt')() }, 'Permaban') : null));
      }
    }
    if (me().is_owner || me().is_admin) box.append(h('div', { class: 'cat' }, 'SYFX-Verwaltung'), adminButtons(p, () => userModal(uid)));
  });
}

function addServerModal() {
  modal('Server', box => {
    const name = h('input', { placeholder: 'Name des neuen Servers', maxLength: 60 }), code = h('input', { placeholder: 'Einladungscode' });
    const done = async r => { if (r.ok) { closeModal(); await loadAll(); go(r.data); document.body.classList.add('nav'); } };
    box.append(field('Neuen Server erstellen', name), h('button', { class: 'pri', onclick: async () => done(await rpc('create_server', { p_name: name.value })) }, 'Erstellen'),
      field('Server beitreten', code), h('button', { onclick: async () => done(await rpc('join_server', { code: code.value })) }, 'Beitreten'));
  });
}

function channelModal(c, type) {
  modal(c ? 'Kanal bearbeiten' : type === 'voice' ? 'Neuer Sprachkanal' : 'Neuer Textkanal', box => {
    const name = h('input', { value: c?.name || '', maxLength: 60, placeholder: 'z. B. Mein Chat Raum' });
    box.append(field('Name', name), h('button', { class: 'pri', onclick: async () => {
      const r = c ? await rpc('rename_channel', { c: c.id, p_name: name.value }) : await rpc('create_channel', { s: S.server, p_name: name.value, p_type: type });
      if (r.ok) closeModal();
    } }, c ? 'Speichern' : 'Erstellen'));
    if (c) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Kanal samt Nachrichten löschen?') && (await rpc('delete_channel', { c: c.id })).ok) closeModal(); } }, 'Kanal löschen'));
  });
}

function serverModal() {
  const s = server();
  modal(s.name, box => {
    box.append(h('div', { class: 'cat' }, 'Einladungscode für Freunde'), h('div', { class: 'row' }, h('input', { value: s.invite_code, readOnly: true }),
      h('button', { onclick: () => navigator.clipboard?.writeText(s.invite_code).then(() => toast('Kopiert')) }, 'Kopieren'),
      can('server') ? h('button', { onclick: async () => { if ((await rpc('new_invite', { s: s.id })).ok) { await loadAll(); serverModal(); } } }, 'Neu') : null));
    if (can('server')) {
      const name = h('input', { value: s.name }), icon = h('input', { type: 'file', accept: 'image/*' });
      const [w, wl] = check('WillkommensBot begrüßt neue Mitglieder', s.welcome), [sp, spl] = check('SchutzBot stoppt Spam', s.spam_filter);
      const auto = h('select', null, h('option', { value: '' }, 'Keine'), S.roles.filter(r => r.server_id === s.id).map(r => h('option', { value: r.id, selected: r.id === s.auto_role }, r.name)));
      box.append(field('Servername', name), field('Serverbild', icon), wl, spl, field('Rolle automatisch für Neue', auto),
        h('button', { class: 'pri', onclick: async () => {
          try {
            if ((await rpc('update_server', { s: s.id, p_name: name.value, p_icon: await pickedImage(icon, s.icon_url), p_welcome: w.checked, p_spam: sp.checked, p_auto: auto.value || null })).ok) closeModal();
          } catch (e) { toast(e.message); }
        } }, 'Server speichern'));
    }
    if (can('roles')) {
      box.append(h('div', { class: 'cat' }, 'Rollen (oben = höher)'));
      for (const r of S.roles.filter(r => r.server_id === s.id)) box.append(h('div', { class: 'row' },
        h('span', { class: 'grow', style: 'color:' + r.color }, '● ' + r.name),
        isBoss(s.id, S.uid) ? h('button', { 'aria-label': 'Rolle höher', onclick: async () => { await rpc('role_up', { r: r.id }); await loadAll(); serverModal(); } }, '↑') : null,
        h('button', { onclick: () => roleModal(r) }, 'Bearbeiten')));
      box.append(h('button', { onclick: () => roleModal() }, 'Neue Rolle'));
    }
    if (can('ban')) {
      const bans = h('div');
      box.append(h('div', { class: 'cat' }, 'Gebannte'), bans);
      q(sb.from('bans').select('*').eq('server_id', s.id)).then(list => bans.replaceChildren(...(list.length ? list.map(b => h('div', { class: 'row' },
        h('span', { class: 'grow' }, prof(b.user_id).display_name), h('button', { onclick: async () => { if ((await rpc('mod_unban', { s: s.id, u: b.user_id })).ok) serverModal(); } }, 'Entbannen'))) : [h('p', { class: 'mu' }, 'Niemand')])));
    }
    if (s.owner_id !== S.uid) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Server verlassen?') && (await rpc('leave_server', { s: s.id })).ok) closeModal(); } }, 'Server verlassen'));
    if (isBoss(s.id, S.uid)) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Server wirklich für alle löschen?') && (await rpc('delete_server', { s: s.id })).ok) closeModal(); } }, 'Server löschen'));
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
  modal('🛡️ Admin-Panel', box => {
    const list = h('div'), search = h('input', { placeholder: 'Account suchen', value: term, 'aria-label': 'Account suchen' });
    const fill = () => list.replaceChildren(...S.profiles.filter(p => (p.username + ' ' + p.display_name).toLowerCase().includes(search.value.toLowerCase())).map(p =>
      h('div', { style: 'border-top:1px solid var(--p3);padding:10px 0;display:flex;flex-direction:column;gap:8px' },
        h('div', { class: 'row' }, avatar(p), h('span', { class: 'grow' }, nameEl(p), h('div', { class: 'mu' }, '@' + p.username + (p.is_owner ? ' · Besitzer' : p.is_admin ? ' · Admin' : '') + (p.banned ? ' · gesperrt' : '')))),
        adminButtons(p, () => adminPanel(search.value)))));
    search.oninput = fill;
    fill();
    box.append(h('p', { class: 'mu' }, S.profiles.length + ' Accounts'), search, list);
  });
}

function roleModal(r) {
  const sid = S.server;
  modal(r ? 'Rolle bearbeiten' : 'Neue Rolle', box => {
    const name = h('input', { value: r?.name || '', maxLength: 32 }), color = h('input', { type: 'color', value: r?.color || '#a67bff' });
    const perms = Object.entries({ server: 'Server verwalten', channels: 'Kanäle verwalten', roles: 'Rollen verwalten', kick: 'Kicken', timeout: 'Timeout geben', ban: 'Bannen', messages: 'Nachrichten löschen' })
      .map(([k, label]) => [k, ...check(label, r?.perms[k])]);
    box.append(field('Name', name), h('div', { class: 'f' }, h('span', { class: 'mu' }, 'Farbe'), colorPicker(color)), h('div', { class: 'cat' }, 'Berechtigungen'), ...perms.map(p => p[2]), h('button', { class: 'pri', onclick: async () => {
      const p = Object.fromEntries(perms.map(([k, i]) => [k, i.checked]));
      if ((await rpc('save_role', { s: sid, r: r?.id || null, p_name: name.value, p_color: color.value, p_perms: p })).ok) { await loadAll(); serverModal(); }
    } }, 'Speichern'));
    if (r) box.append(h('button', { class: 'red', onclick: async () => { if (confirm('Rolle löschen?') && (await rpc('delete_role', { r: r.id })).ok) { await loadAll(); serverModal(); } } }, 'Rolle löschen'));
  });
}

/* ---------- Schreiben ---------- */
async function send(content, file) {
  const cid = S.channel;
  const r = await sb.rpc('send_message', { c: cid, p_content: content, p_url: file?.url || null, p_name: file?.name || null, p_type: file?.type || null });
  if (r.error) { toast(r.error.message); return false; }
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
$('input').oninput = e => { e.target.style.height = ''; e.target.style.height = e.target.scrollHeight + 2 + 'px'; };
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
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { await sb.rpc('voice_leave'); return toast('Bitte erlaube den Zugriff aufs Mikrofon.'); }
    const c = call = { cid, id: crypto.randomUUID(), stream, mic: stream.getAudioTracks()[0], video: null, mode: '', deaf: false, peers: new Map() };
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
    if (ring) await sb.rpc('send_message', { c: cid, p_content: '📞 Anruf gestartet', p_call: true });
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
  if (!c) return false;
  if (!c.server_id) return S.dmMembers.some(d => d.channel_id === c.id && d.user_id === uid);
  return S.members.some(m => m.server_id === c.server_id && m.user_id === uid && !(new Date(m.timeout_until) > Date.now()));
}

function syncPeers() {
  const state = call.ch.presenceState();
  for (const [key, [info]] of Object.entries(state)) {
    if (key === call.id || !allowed(info.uid)) continue;
    const peer = call.peers.get(key) || createPeer(key, info.uid);
    peer.tile.classList.toggle('vid', !!info.video);
    peer.label.replaceChildren(nameEl(prof(info.uid)), info.muted ? ' 🔇' : '');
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
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, facingMode: 'user' } });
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
  const btn = (label, off, onclick) => h('button', { class: off ? 'off' : '', onclick }, label);
  $('callbar').replaceChildren(
    h('span', { class: 'mu', style: 'width:100%;text-align:center' }, 'Verbunden: ' + chanTitle(c)),
    btn(call.mic.enabled ? '🎤 An' : '🎤 Stumm', !call.mic.enabled, () => { call.mic.enabled = !call.mic.enabled; announce(); renderCallbar(); }),
    btn(call.deaf ? '🔇 Taub' : '🎧 Ton', call.deaf, () => { call.deaf = !call.deaf; call.peers.forEach(p => p.videoEl.muted = call.deaf); renderCallbar(); }),
    btn(call.mode === 'cam' ? '🎥 Aus' : '🎥 Kamera', false, toggleCam),
    btn(call.mode === 'screen' ? '🖥️ Stopp' : '🖥️ Teilen', false, toggleScreen),
    btn('📵 Auflegen', true, leaveCall));
}

/* ---------- Live-Updates und Start ---------- */
function incoming(m) {
  if (!m || m.author_id === S.uid) return;
  if (m.channel_id !== S.channel) { S.unread.add(m.channel_id); renderRail(); renderSide(); renderHead(); }
  if (m.is_call && call?.cid !== m.channel_id && Date.now() - new Date(m.created_at) < 60000) {
    $('ring')?.remove();
    const ring = h('div', { id: 'ring', role: 'alert' }, h('span', { class: 'grow' }, '📞 ' + prof(m.author_id).display_name + ' ruft an'),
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
  await loadAll();
  await sb.realtime.setAuth(session.access_token);
  sb.channel('db:' + S.uid, { config: { private: true } })
    .on('postgres_changes', { event: '*', schema: 'public' }, p => {
      if (p.table === 'messages') {
        if (p.eventType === 'INSERT') incoming(p.new);
        if (p.eventType === 'DELETE' || p.new.channel_id === S.channel) scheduleMsgs();
      } else if (p.table === 'reactions' || p.table === 'votes') scheduleMsgs();
      else if (p.table === 'voice') q(sb.from('voice').select('*')).then(v => { S.voice = v; renderVoiceNames(); }).catch(() => {});
      else scheduleAll();
    })
    .subscribe(status => status === 'SUBSCRIBED' && scheduleAll());
  setInterval(renderVoiceNames, 20000);
  // Nach Standby auf dem Handy alles neu laden
  document.addEventListener('visibilitychange', () => !document.hidden && scheduleAll());
}
addEventListener('offline', () => toast('Keine Internetverbindung.'));
start();
