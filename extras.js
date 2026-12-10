'use strict';
/* SYFX – Einstellungen, Profilkarten, Events, Status, Geräte (lädt nach app.js) */

Object.assign(ICONS, {
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.700 21a2 2 0 0 1-3.400 0',
  invite: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', crown: 'M3 7l4.500 4L12 4l4.500 7L21 7l-2 12H5z', out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.500-2 3-4 3h-2a2 2 0 0 0-1 3.700c.6.8.2 3.300-3 3.300zM7.500 11h.01M11 7h.01M16 8h.01'
});

/* ---------- Eigene Einstellungen auf diesem Gerät ---------- */
const PREF_KEY = 'syfx_prefs';
const pref = Object.assign({ accent: '#2563eb', size: 15, compact: false, sound: true, notify: false, mic: '', cam: '', speaker: '', muted: false, deaf: false, quiet: [] },
  (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } })());
function savePref() { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch {} applyPref(); }
function applyPref() {
  const r = document.documentElement.style;
  r.setProperty('--ac', pref.accent);
  r.setProperty('--fs', pref.size + 'px');
  document.body.classList.toggle('compact', pref.compact);
}
applyPref();

const STATUS = { online: 'Online', idle: 'Abwesend', dnd: 'Bitte nicht stören', invisible: 'Unsichtbar' };
const nickOf = (sid, p) => {
  const nick = S.members.find(m => m.server_id === sid && m.user_id === p.id)?.nick;
  return nick ? { ...p, display_name: nick } : p;
};
const copy = (text, done = 'Kopiert') => navigator.clipboard?.writeText(text).then(() => toast(done), () => toast(text));

/* ---------- Leiste unten links ---------- */
function renderUserbar() {
  const u = me(), st = u.status || 'online';
  const split = (icon, label, off, onclick, devices) => h('div', { class: 'split-btn' + (off ? ' off' : '') },
    iconBtn(icon, label, onclick), iconBtn('down', devices[1] + ' wählen', () => deviceMenu(...devices), 'ghost chev'));
  $('userbar').replaceChildren(
    h('button', { class: 'who', onclick: selfCard, title: 'Status und Profil' }, face(u),
      h('span', { class: 'grow' }, h('div', { class: 'grow' }, nameEl(u)), h('div', { class: 'mu grow' }, u.status_text || STATUS[st]))),
    split(pref.muted ? 'micOff' : 'mic', pref.muted ? 'Stummschaltung aufheben' : 'Stummschalten', pref.muted, toggleMute, ['mic', 'Mikrofon', 'audioinput']),
    split(pref.deaf ? 'headOff' : 'head', pref.deaf ? 'Ton einschalten' : 'Ton ausschalten', pref.deaf, toggleDeaf, ['speaker', 'Lautsprecher', 'audiooutput']),
    iconBtn('gear', 'Einstellungen', () => settingsPage()));
}
// Kleines Fenster direkt über der Leiste (am Handy von unten)
function popover(title, build) {
  modal(title, build);
  overlay.classList.add('pop');
}
async function deviceMenu(key, label, kind) {
  const list = await navigator.mediaDevices?.enumerateDevices().catch(() => []) || [];
  popover(label, box => {
    const choose = id => { pref[key] = id; savePref(); if (key === 'speaker') call?.peers.forEach(p => p.videoEl.setSinkId?.(id).catch(() => {})); closeModal(); toast(label + ' gewählt'); };
    for (const [id, name] of [['', 'Standard'], ...list.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default').map((d, i) => [d.deviceId, d.label || `${label} ${i + 1}`])])
      box.append(h('button', { class: 'line', onclick: () => choose(id) }, h('span', { class: 'grow' }, name), pref[key] === id ? h('span', { class: 'badge' }, 'Aktiv') : null));
    box.append(section(null, line('gear', 'Alle Sprach-Einstellungen', () => settingsPage('voice'))));
  });
}
function toggleMute() {
  pref.muted = !pref.muted;
  if (!pref.muted) pref.deaf = false;
  savePref(); applyAudio();
}
function toggleDeaf() {
  pref.deaf = !pref.deaf; pref.muted = pref.deaf;
  savePref(); applyAudio();
}
function applyAudio() {
  if (call) {
    call.mic.enabled = !pref.muted; call.deaf = pref.deaf;
    call.peers.forEach(p => p.videoEl.muted = pref.deaf);
    announce(); renderCallbar();
  }
  renderUserbar();
}

/* ---------- Profilkarten ---------- */
function profileHead(p, sid) {
  const shown = sid ? nickOf(sid, p) : p;
  return [h('div', { class: 'banner', style: 'background:' + (p.banner || 'var(--ac)') }),
    h('div', { class: 'cardav' }, face(p, 'l')),
    h('div', null, h('h2', null, nameEl(shown)),
      h('div', { class: 'mu' }, '@' + p.username + (p.is_owner ? ' · SYFX-Besitzer' : p.is_admin ? ' · SYFX-Admin' : '')),
      p.status_text ? h('div', { class: 'statustext' }, p.status_text) : null)];
}
const section = (title, ...kids) => h('div', { class: 'box' }, title ? h('div', { class: 'boxtitle' }, title) : null, ...kids);
const line = (icon, label, onclick, cls = '') => h('button', { type: 'button', class: 'line ' + cls, onclick }, ic(icon), h('span', { class: 'grow' }, label));
const since = d => d ? new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

const STATUS_HINT = { online: 'Alle sehen, dass du da bist', idle: 'Gerade nicht am Gerät', dnd: 'Keine Töne und Hinweise', invisible: 'Du wirkst offline, kannst aber alles nutzen' };
const statusDot = st => h('span', { class: 'sdot ' + st });

function selfCard() {
  const u = me(), st = u.status || 'online';
  popover('', box => {
    box.classList.add('card', 'self');
    const setStatus = async (status, text) => {
      if ((await rpc('set_status', { p_status: status, p_text: text })).ok) { await loadAll(); trackOnline(); selfCard(); }
    };
    const text = h('input', { value: u.status_text || '', maxLength: 80, placeholder: 'Was machst du gerade?', 'aria-label': 'Eigener Status' });
    text.onkeydown = ev => ev.key === 'Enter' && setStatus(st, text.value);
    const textRow = h('div', { class: 'row hide' }, text, h('button', { class: 'pri', onclick: () => setStatus(st, text.value) }, 'OK'));
    const options = h('div', { class: 'col hide' }, Object.entries(STATUS).map(([v, label]) =>
      h('button', { class: 'line' + (v === st ? ' on' : ''), onclick: () => setStatus(v, u.status_text || '') }, statusDot(v),
        h('span', { class: 'grow' }, label, h('div', { class: 'mu' }, STATUS_HINT[v])))));
    box.append(
      h('div', { class: 'banner', style: 'background:' + (u.banner || 'var(--ac)') }),
      h('div', { class: 'avrow' }, h('div', { class: 'cardav' }, face(u, 'l')),
        h('button', { class: 'bubble', onclick: () => { textRow.classList.toggle('hide'); text.focus(); } }, u.status_text || '+ Status setzen')),
      textRow,
      h('div', null, h('h2', null, nameEl(u)), h('div', { class: 'mu' }, '@' + u.username + (u.is_owner ? ' · SYFX-Besitzer' : u.is_admin ? ' · SYFX-Admin' : ''))),
      section(null, line('edit', 'Profil bearbeiten', () => settingsPage('profile')),
        h('button', { class: 'line', 'aria-expanded': 'false', onclick: ev => { const open = !options.classList.toggle('hide'); ev.currentTarget.setAttribute('aria-expanded', open); } },
          statusDot(st), h('span', { class: 'grow' }, STATUS[st]), ic('right')),
        options),
      section(null, line('swap', 'Account wechseln', accountModal), line('copy', 'Nutzer-ID kopieren', () => copy(u.id))));
  });
}

/* ---------- Freunde, Privatchat-Profil, Begrüßung ---------- */
let friendTab = 'online', friendDraft = '';
const presenceText = p => !online.has(p.id) ? 'Offline' : p.status_text || STATUS[p.status] || 'Online';

function renderFriends(box) {
  const other = f => prof(f.from_id === S.uid ? f.to_id : f.from_id);
  const accepted = S.friends.filter(f => f.accepted).map(other);
  const incomingReq = S.friends.filter(f => !f.accepted && f.to_id === S.uid), sent = S.friends.filter(f => !f.accepted && f.from_id === S.uid);
  const tab = (id, label, count) => h('button', { class: 'tab' + (friendTab === id ? ' on' : ''), onclick: () => { friendTab = id; renderFriends(box); } },
    label, count ? h('span', { class: 'badge' }, String(count)) : null);
  const row = (p, ...buttons) => h('div', { class: 'friend' }, face(p, '', () => userModal(p.id)),
    h('div', { class: 'grow' }, h('div', { class: 'grow' }, nameEl(p), h('span', { class: 'mu' }, ' @' + p.username)), h('div', { class: 'mu grow' }, presenceText(p))), ...buttons);
  const remove = (id, label) => iconBtn('x', label, () => confirm(label + '?') && rpc('friend_remove', { t: id }), 'round');
  const friendRow = p => row(p, iconBtn('chat', 'Schreiben', () => openDm(p.id), 'round'),
    iconBtn('phone', 'Anrufen', async () => { await openDm(p.id); if (S.channel) joinCall(S.channel, true); }, 'round'), remove(p.id, 'Freund entfernen'));
  const empty = (text) => h('div', { class: 'empty' }, ic('users'), h('p', null, text), h('button', { class: 'pri', onclick: () => { friendTab = 'add'; renderFriends(box); } }, 'Freund hinzufügen'));

  const body = [];
  if (friendTab === 'online' || friendTab === 'all') {
    const list = friendTab === 'online' ? accepted.filter(p => online.has(p.id)) : accepted;
    body.push(h('div', { class: 'cat' }, `${friendTab === 'online' ? 'Online' : 'Alle Freunde'} — ${list.length}`), ...(list.length ? list.map(friendRow) : [empty(friendTab === 'online' ? 'Gerade ist niemand online.' : 'Noch keine Freunde.')]));
  } else if (friendTab === 'pending') {
    body.push(h('div', { class: 'cat' }, `An dich — ${incomingReq.length}`), ...incomingReq.map(f => row(prof(f.from_id),
      h('button', { class: 'pri', onclick: () => rpc('friend_add', { p_name: prof(f.from_id).username }) }, 'Annehmen'), remove(f.from_id, 'Anfrage ablehnen'))),
      h('div', { class: 'cat' }, `Gesendet — ${sent.length}`), ...sent.map(f => row(prof(f.to_id), remove(f.to_id, 'Anfrage zurückziehen'))));
  } else {
    const input = h('input', { value: friendDraft, placeholder: 'Anmeldename deines Freundes', 'aria-label': 'Anmeldename deines Freundes' });
    input.oninput = () => friendDraft = input.value;
    const add = async name => { if ((await rpc('friend_add', { p_name: name })).ok) { friendDraft = ''; await loadAll(); toast('Anfrage gesendet'); } };
    input.onkeydown = ev => ev.key === 'Enter' && add(input.value);
    const known = new Set([S.uid, ...S.friends.flatMap(f => [f.from_id, f.to_id])]);
    const suggest = S.profiles.filter(p => !known.has(p.id) && !p.banned && S.members.some(m => m.user_id === p.id)).slice(0, 8);
    body.push(h('p', { class: 'mu' }, 'Gib den Namen ein, mit dem sich dein Freund anmeldet.'), h('div', { class: 'row' }, input, h('button', { class: 'pri', onclick: () => add(input.value) }, 'Anfrage senden')),
      suggest.length ? h('div', { class: 'cat' }, 'Von deinen Servern') : null, ...suggest.map(p => row(p, h('button', { onclick: () => add(p.username) }, 'Hinzufügen'))));
  }
  const typing = document.activeElement?.closest?.('#msgs') && document.activeElement.tagName === 'INPUT';
  box.replaceChildren(h('div', { class: 'tabs' }, tab('online', 'Online'), tab('all', 'Alle'), tab('pending', 'Ausstehend', incomingReq.length), tab('add', 'Freund hinzufügen')), ...body.filter(Boolean));
  if (typing) box.querySelector('input')?.focus();
}

// Rechte Spalte außerhalb von Servern
function renderAside(el) {
  const c = channel();
  if (c?.type === 'dm') {
    const p = dmPartner(c.id);
    const shared = S.servers.filter(s => S.members.some(m => m.server_id === s.id && m.user_id === p.id));
    return el.replaceChildren(h('div', { class: 'col' }, ...profileHead(p),
      section('Über mich', h('div', null, p.bio || 'Noch nichts eingetragen.')),
      section('Mitglied seit', h('div', null, since(p.created_at))),
      section(`Gemeinsame Server — ${shared.length}`, ...shared.map(s => h('button', { class: 'line', onclick: () => go(s.id) }, h('span', { class: 'grow' }, s.name)))),
      h('button', { onclick: () => userModal(p.id) }, 'Ganzes Profil')));
  }
  const active = S.friends.filter(f => f.accepted).map(f => prof(f.from_id === S.uid ? f.to_id : f.from_id)).filter(p => online.has(p.id));
  el.replaceChildren(h('h3', null, 'Jetzt aktiv'), ...(active.length ? active.map(p => {
    const v = S.voice.find(v => v.user_id === p.id && new Date(v.seen) > Date.now() - 60000);
    const vc = v && S.channels.find(x => x.id === v.channel_id);
    return section(null, h('button', { class: 'line', onclick: () => userModal(p.id) }, face(p), h('span', { class: 'grow' }, nameEl(p), h('div', { class: 'mu grow' }, presenceText(p)))),
      vc ? h('button', { class: 'line', onclick: () => joinCall(vc.id) }, ic('volume'), h('span', { class: 'grow' }, 'In ' + chanTitle(vc)), h('span', { class: 'badge' }, 'Beitreten')) : null);
  }) : [h('div', { class: 'empty small' }, h('p', null, 'Noch ist es ruhig.'), h('p', { class: 'mu' }, 'Hier siehst du, welche Freunde online sind und in welchem Sprachkanal sie sitzen.'))]));
}

function welcome(c) {
  const dm = c.type === 'dm', p = dm && dmPartner(c.id);
  return h('div', { class: 'welcome' }, dm ? avatar(p, 'l') : h('div', { class: 'bigicon' }, ic(c.private ? 'lock' : 'hash')),
    h('h1', null, dm ? p.display_name : 'Willkommen in ' + c.name),
    h('p', { class: 'mu' }, dm ? `Das ist der Anfang eures Privatchats mit @${p.username}.` : 'Hier fängt der Kanal an.'),
    h('div', { class: 'row' }, ...(dm ? [h('button', { onclick: () => joinCall(c.id, true) }, 'Anrufen')]
      : [h('button', { onclick: () => serverModal('invite') }, 'Freunde einladen'), can('channels') ? h('button', { onclick: () => channelModal(c) }, 'Kanal bearbeiten') : null,
        canWrite(c) ? h('button', { onclick: () => send('Hallo zusammen!') }, 'Hallo sagen') : null])));
}

function userModal(uid) {
  const p = prof(uid), sid = S.server, mem = S.members.find(m => m.server_id === sid && m.user_id === uid);
  modal('Profil', box => {
    box.classList.add('card');
    box.append(...profileHead(p, sid));
    if (uid !== S.uid) box.append(h('div', { class: 'row' },
      h('button', { class: 'pri', onclick: () => openDm(uid) }, 'Nachricht'),
      h('button', { onclick: async () => { if ((await rpc('friend_add', { p_name: p.username })).ok) toast('Anfrage gesendet'); } }, 'Als Freund hinzufügen')));
    box.append(section('Über mich', h('div', null, p.bio || 'Noch nichts eingetragen.')),
      section('Mitglied seit', h('div', null, since(p.created_at) + (mem?.joined_at ? ' · Server: ' + since(mem.joined_at) : ''))));
    if (uid !== S.uid) {
      const note = h('textarea', { rows: 2, maxLength: 500, placeholder: 'Nur für dich sichtbar' });
      q(sb.from('notes').select('*').eq('target_id', uid)).then(n => note.value = n[0]?.note || '').catch(() => {});
      note.onchange = async () => { if ((await rpc('save_note', { t: uid, p: note.value })).ok) toast('Notiz gespeichert'); };
      box.append(section('Notiz', note));
    }
    if (!mem) { if (me().is_owner || me().is_admin) box.append(section('SYFX-Verwaltung', adminButtons(p, () => userModal(uid)))); return; }
    const mine = rolesOf(sid, uid);
    box.append(section('Rollen', ...(S.roles.some(r => r.server_id === sid) ? S.roles.filter(r => r.server_id === sid).map(r => {
      const [i, l] = check(r.name, mine.some(x => x.id === r.id));
      i.disabled = !can('roles');
      i.onchange = async () => { if (!(await rpc('set_member_role', { s: sid, u: uid, r: r.id, on_: i.checked })).ok) i.checked = !i.checked; };
      return l;
    }) : [h('div', { class: 'mu' }, 'Noch keine Rollen.')])));
    const below = uid !== S.uid && rank(sid, S.uid) > rank(sid, uid);
    if (below && can('roles')) box.append(section('Spitzname auf diesem Server', nickRow(sid, uid, () => userModal(uid))));
    if (below) {
      const act = async (fn, args, done) => { if ((await rpc(fn, args)).ok) { closeModal(); toast(done); } };
      const parts = [];
      if (can('timeout')) {
        const sel = h('select', { 'aria-label': 'Dauer' }, [['5 Minuten', 5], ['1 Stunde', 60], ['1 Tag', 1440], ['1 Woche', 10080], ['Timeout aufheben', 0]].map(([t, v]) => h('option', { value: v }, t)));
        parts.push(h('div', { class: 'row' }, sel, h('button', { onclick: () => act('mod_timeout', { s: sid, u: uid, minutes: +sel.value }, 'Erledigt') }, 'Timeout')));
      }
      if (can('kick') || can('ban')) parts.push(h('div', { class: 'row' },
        can('kick') ? h('button', { class: 'red', onclick: () => confirm(p.display_name + ' kicken?') && act('mod_kick', { s: sid, u: uid }, 'Gekickt') }, 'Kicken') : null,
        can('ban') ? h('button', { class: 'red', onclick: () => confirm(p.display_name + ' permanent bannen?') && act('mod_ban', { s: sid, u: uid, p_reason: '' }, 'Gebannt') }, 'Permaban') : null));
      if (parts.length) box.append(section('Moderation', ...parts));
    }
    if (me().is_owner || me().is_admin) box.append(section('SYFX-Verwaltung', adminButtons(p, () => userModal(uid))));
  });
}
function nickRow(sid, uid, after) {
  const input = h('input', { value: S.members.find(m => m.server_id === sid && m.user_id === uid)?.nick || '', maxLength: 32, placeholder: 'Spitzname (leer = normaler Name)' });
  return h('div', { class: 'row' }, input, h('button', { onclick: async () => { if ((await rpc('set_nick', { s: sid, u: uid, p: input.value })).ok) { await loadAll(); toast('Gespeichert'); after?.(); } } }, 'Speichern'));
}

/* ---------- Große Einstellungsseite ---------- */
function openPage(title, tabs, active) {
  closeModal();
  document.body.classList.remove('nav', 'mem');
  const body = h('div', { class: 'pagebody' }), nav = h('div', { class: 'pagenav' }, h('div', { class: 'cat' }, title));
  const show = tab => {
    stopMicTest();
    nav.querySelectorAll('.item').forEach(b => b.classList.toggle('on', b.dataset.id === tab.id));
    body.replaceChildren(h('h2', null, tab.label));
    tab.build(body);
  };
  for (const t of tabs) nav.append(h('button', { class: 'item', 'data-id': t.id, onclick: () => show(t) }, ic(t.icon), t.label));
  overlay = h('div', { class: 'page', role: 'dialog', 'aria-modal': 'true' }, nav, h('div', { class: 'pagemain' }, iconBtn('x', 'Schließen', closeModal, 'pageclose'), body));
  document.body.append(overlay);
  show(tabs.find(t => t.id === active) || tabs[0]);
}

function settingsPage(active) {
  openPage('Einstellungen', [
    { id: 'account', label: 'Mein Account', icon: 'user', build: accountTab },
    { id: 'profile', label: 'Profil', icon: 'edit', build: profileTab },
    { id: 'voice', label: 'Sprache & Video', icon: 'mic', build: voiceTab },
    { id: 'notify', label: 'Benachrichtigungen', icon: 'bell', build: notifyTab },
    { id: 'look', label: 'Erscheinungsbild', icon: 'palette', build: lookTab }
  ], active);
}
const profileModal = () => settingsPage('profile');

function accountTab(box) {
  const u = me();
  const p1 = h('input', { type: 'password', placeholder: 'Neues Passwort (mind. 6 Zeichen)', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', placeholder: 'Neues Passwort wiederholen', autocomplete: 'new-password' });
  box.append(section('Account-Info',
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Benutzername'), h('b', null, u.username)),
    h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Mitglied seit'), h('b', null, since(u.created_at)))),
  section('Passwort ändern', p1, p2, h('button', { class: 'pri', onclick: async () => {
    if (p1.value.length < 6 || p1.value !== p2.value) return toast('Passwörter ungleich oder zu kurz.');
    const { error } = await sb.auth.updateUser({ password: p1.value });
    if (error) return toast(error.message);
    p1.value = p2.value = ''; toast('Passwort geändert');
  } }, 'Passwort speichern')),
  section(null, line('swap', 'Account wechseln', accountModal), line('out', 'Abmelden', logout, 'danger')));
}

function profileTab(box) {
  const u = me();
  const pic = h('input', { type: 'file', accept: 'image/*' }), name = h('input', { value: u.display_name, maxLength: 32 });
  const bio = h('textarea', { value: u.bio, maxLength: 200, rows: 3 }), banner = h('input', { type: 'color', value: u.banner || '#2563eb' });
  const preview = h('div', { class: 'modal card preview' });
  const draw = () => preview.replaceChildren(...profileHead({ ...me(), display_name: name.value || u.username, banner: banner.value }), section('Über mich', h('div', null, bio.value || '—')));
  name.oninput = bio.oninput = draw;
  const colors = colorPicker(banner);
  colors.addEventListener('click', draw); colors.addEventListener('input', draw);
  draw();
  box.append(h('div', { class: 'split' }, h('div', { class: 'col' },
    field('Anzeigename', name), field('Profilbild', pic), h('div', { class: 'f' }, h('span', { class: 'mu' }, 'Bannerfarbe'), colors), field('Über mich', bio),
    h('button', { class: 'pri', onclick: async () => {
      try {
        const a = await rpc('update_profile', { p_name: name.value, p_bio: bio.value, p_avatar: await pickedImage(pic, me().avatar_url) });
        const b = await rpc('set_banner', { p: banner.value });
        if (a.ok && b.ok) { await loadAll(); draw(); toast('Profil gespeichert'); }
      } catch (e) { toast(e.message); }
    } }, 'Änderungen speichern')), preview));
}

let micTest;
function stopMicTest() {
  if (!micTest) return;
  micTest.stream.getTracks().forEach(t => t.stop()); micTest.ctx.close(); micTest = null;
}
function voiceTab(box) {
  const pick = (key, label) => {
    const sel = h('select', { 'aria-label': label }, h('option', { value: '' }, 'Standard'));
    sel.onchange = () => { pref[key] = sel.value; savePref(); if (key === 'speaker') call?.peers.forEach(p => p.videoEl.setSinkId?.(sel.value).catch(() => {})); };
    return [sel, field(label, sel)];
  };
  const [mic, micF] = pick('mic', 'Mikrofon'), [spk, spkF] = pick('speaker', 'Lautsprecher'), [cam, camF] = pick('cam', 'Kamera');
  const fill = async () => {
    const list = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    for (const [sel, kind, key] of [[mic, 'audioinput', 'mic'], [spk, 'audiooutput', 'speaker'], [cam, 'videoinput', 'cam']]) {
      sel.replaceChildren(h('option', { value: '' }, 'Standard'), ...list.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default')
        .map((d, i) => h('option', { value: d.deviceId, selected: pref[key] === d.deviceId }, d.label || `Gerät ${i + 1}`)));
    }
  };
  fill();
  const bar = h('i'), meter = h('div', { class: 'meter' }, bar);
  const test = h('button', { onclick: async () => {
    if (micTest) { stopMicTest(); bar.style.width = '0'; test.textContent = 'Mikrofon testen'; return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: pref.mic ? { deviceId: pref.mic } : true });
      const ctx = new AudioContext(), an = ctx.createAnalyser(), data = new Uint8Array(an.fftSize);
      ctx.createMediaStreamSource(stream).connect(an);
      micTest = { stream, ctx };
      test.textContent = 'Test beenden'; fill();
      const loop = () => {
        if (micTest?.stream !== stream) return;
        an.getByteTimeDomainData(data);
        bar.style.width = Math.min(100, Math.max(...data.map(v => Math.abs(v - 128))) * 1.6) + '%';
        requestAnimationFrame(loop);
      };
      loop();
    } catch { toast('Kein Zugriff aufs Mikrofon.'); }
  } }, 'Mikrofon testen');
  box.append(section('Geräte', micF, spkF, camF, h('div', { class: 'mu' }, 'Gilt ab dem nächsten Anruf.')), section('Mikrofontest', meter, test));
}

function notifyTab(box) {
  const [s, sl] = check('Ton bei neuen Nachrichten', pref.sound), [n, nl] = check('Hinweis vom Browser, wenn SYFX im Hintergrund ist', pref.notify);
  s.onchange = () => { pref.sound = s.checked; savePref(); if (s.checked) beep(); };
  n.onchange = async () => {
    if (n.checked && (!window.Notification || await Notification.requestPermission() !== 'granted')) { n.checked = false; toast('Dein Browser erlaubt das nicht.'); }
    pref.notify = n.checked; savePref();
  };
  box.append(section(null, sl, nl, h('div', { class: 'mu' }, 'Nur solange SYFX geöffnet ist. Bei „Bitte nicht stören“ bleibt alles still.')));
}

function lookTab(box) {
  const color = h('input', { type: 'color', value: pref.accent });
  const colors = colorPicker(color);
  const save = () => { pref.accent = color.value; savePref(); };
  colors.addEventListener('click', save); colors.addEventListener('input', save);
  const size = h('select', { 'aria-label': 'Schriftgröße' }, [[13, 'Klein'], [15, 'Normal'], [17, 'Groß']].map(([v, l]) => h('option', { value: v, selected: pref.size === v }, l)));
  size.onchange = () => { pref.size = +size.value; savePref(); };
  const [c, cl] = check('Kompakte Nachrichten', pref.compact);
  c.onchange = () => { pref.compact = c.checked; savePref(); };
  box.append(section('Akzentfarbe', colors), section('Chat', field('Schriftgröße', size), cl));
}

/* ---------- Servermenü ---------- */
function serverMenu() {
  const s = server();
  if (!s) return;
  const quiet = pref.quiet.includes(s.id);
  modal(s.name, box => {
    box.classList.add('card');
    box.append(section(null,
      line('invite', 'Freunde einladen', () => serverModal('invite')),
      line('gear', 'Servereinstellungen', () => serverModal()),
      can('channels') ? line('plus', 'Kanal erstellen', () => channelModal(null, 'text', '')) : null,
      line('calendar', 'Events', eventsModal)),
    section(null,
      line('bell', quiet ? 'Server wieder laut stellen' : 'Server stummschalten', () => { pref.quiet = quiet ? pref.quiet.filter(x => x !== s.id) : [...pref.quiet, s.id]; savePref(); closeModal(); toast(quiet ? 'Benachrichtigungen an' : 'Server stummgeschaltet'); }),
      line('edit', 'Mein Spitzname auf diesem Server', () => modal('Spitzname', b => b.append(nickRow(s.id, S.uid, closeModal)))),
      line('copy', 'Server-ID kopieren', () => copy(s.id)),
      s.owner_id !== S.uid ? line('out', 'Server verlassen', async () => { if (confirm('Server verlassen?') && (await rpc('leave_server', { s: s.id })).ok) closeModal(); }, 'danger') : null));
  });
}

function serverModal(active) {
  const s = server();
  const tabs = [{ id: 'overview', label: 'Übersicht', icon: 'sliders', build: overviewTab }, { id: 'invite', label: 'Einladen', icon: 'invite', build: inviteTab }];
  if (can('roles')) tabs.push({ id: 'roles', label: 'Rollen', icon: 'shield', build: rolesTab });
  tabs.push({ id: 'members', label: 'Mitglieder', icon: 'users', build: membersTab });
  if (can('ban')) tabs.push({ id: 'bans', label: 'Bans', icon: 'lock', build: bansTab });
  tabs.push({ id: 'bots', label: 'Bots', icon: 'bot', build: botsTab });
  if (can('server')) tabs.push({ id: 'audit', label: 'Prüfprotokoll', icon: 'search', build: auditTab });
  openPage(s.name, tabs, active);
}

function overviewTab(box) {
  const s = server(), edit = can('server');
  const name = h('input', { value: s.name, disabled: !edit }), icon = h('input', { type: 'file', accept: 'image/*', disabled: !edit });
  const [w, wl] = check('WillkommensBot begrüßt neue Mitglieder', s.welcome), [sp, spl] = check('SchutzBot stoppt Spam', s.spam_filter);
  const auto = h('select', { disabled: !edit }, h('option', { value: '' }, 'Keine'), S.roles.filter(r => r.server_id === s.id).map(r => h('option', { value: r.id, selected: r.id === s.auto_role }, r.name)));
  w.disabled = sp.disabled = !edit;
  box.append(section(null, field('Servername', name), field('Serverbild', icon), wl, spl, field('Rolle automatisch für Neue', auto),
    edit ? h('button', { class: 'pri', onclick: async () => {
      try {
        if ((await rpc('update_server', { s: s.id, p_name: name.value, p_icon: await pickedImage(icon, s.icon_url), p_welcome: w.checked, p_spam: sp.checked, p_auto: auto.value || null })).ok) { await loadAll(); toast('Gespeichert'); }
      } catch (e) { toast(e.message); }
    } }, 'Server speichern') : null));
  if (isBoss(s.id, S.uid)) box.append(section('Gefahrenzone', h('button', { class: 'red', onclick: async () => { if (confirm('Server wirklich für alle löschen?') && (await rpc('delete_server', { s: s.id })).ok) closeModal(); } }, 'Server löschen')));
}
function inviteTab(box) {
  const s = server();
  const text = `Komm auf meinen SYFX-Server „${s.name}“: ${location.origin}${location.pathname} · Einladungscode: ${s.invite_code}`;
  box.append(section('Einladungscode', h('div', { class: 'row' }, h('input', { value: s.invite_code, readOnly: true }),
    h('button', { onclick: () => copy(s.invite_code) }, 'Code kopieren')),
  h('button', { class: 'pri', onclick: () => copy(text, 'Einladung kopiert') }, 'Einladung mit Link kopieren'),
  can('server') ? h('button', { onclick: async () => { if ((await rpc('new_invite', { s: s.id })).ok) { await loadAll(); serverModal('invite'); } } }, 'Neuen Code erzeugen') : null));
}
function rolesTab(box) {
  const s = server(), roles = S.roles.filter(r => r.server_id === s.id);
  box.append(section('Oben steht höher', ...roles.map(r => h('div', { class: 'row' },
    h('span', { class: 'grow' }, h('span', { class: 'roledot', style: 'background:' + r.color }), r.name),
    h('span', { class: 'mu' }, S.memberRoles.filter(m => m.role_id === r.id).length + ' Mitglieder'),
    isBoss(s.id, S.uid) ? h('button', { onclick: async () => { await rpc('role_up', { r: r.id }); await loadAll(); serverModal('roles'); } }, 'Höher') : null,
    h('button', { onclick: () => roleModal(r) }, 'Bearbeiten'))),
  h('button', { class: 'pri', onclick: () => roleModal() }, 'Neue Rolle')));
}
function membersTab(box) {
  const sid = S.server, list = h('div'), term = h('input', { placeholder: 'Mitglied suchen', 'aria-label': 'Mitglied suchen' });
  const fill = () => list.replaceChildren(...S.members.filter(m => m.server_id === sid && (prof(m.user_id).username + ' ' + nickOf(sid, prof(m.user_id)).display_name).toLowerCase().includes(term.value.toLowerCase()))
    .map(m => h('button', { class: 'item', onclick: () => userModal(m.user_id) }, face(prof(m.user_id)),
      h('span', { class: 'grow' }, nameEl(nickOf(sid, prof(m.user_id))), h('span', { class: 'mu' }, ' @' + prof(m.user_id).username)),
      ...rolesOf(sid, m.user_id).map(r => h('span', { class: 'roledot', title: r.name, style: 'background:' + r.color })))));
  term.oninput = fill; fill();
  box.append(section(null, term, list));
}
function bansTab(box) {
  const s = server(), out = h('div');
  box.append(section(null, out));
  q(sb.from('bans').select('*').eq('server_id', s.id)).then(list => out.replaceChildren(...(list.length ? list.map(b => h('div', { class: 'row' },
    h('span', { class: 'grow' }, prof(b.user_id).display_name), h('button', { onclick: async () => { if ((await rpc('mod_unban', { s: s.id, u: b.user_id })).ok) serverModal('bans'); } }, 'Entbannen'))) : [h('p', { class: 'mu' }, 'Niemand ist gebannt.')])));
}
function botsTab(box) {
  const bots = [['ModBot', 'Moderation per Befehl', '/hilfe · /kick @name · /ban @name · /timeout @name 10'], ['SchutzBot', 'Stoppt Spam automatisch', 'Ein- und ausschalten in der Übersicht'],
    ['WillkommensBot', 'Begrüßt neue Mitglieder', 'Ein- und ausschalten in der Übersicht'], ['UmfrageBot', 'Abstimmungen', '/umfrage Frage | Antwort 1 | Antwort 2'], ['SpielBot', 'Kleine Spiele', '/würfel 6 · /münze · /ssp stein · /raten 50']];
  box.append(...bots.map(([n, d, c]) => section(null, h('div', { class: 'row' }, avatar({ display_name: n }, 'bot'), h('span', { class: 'grow' }, h('b', null, n), h('div', { class: 'mu' }, d))), h('code', null, c))));
}
function auditTab(box) {
  const out = h('div');
  box.append(section('Letzte 50 Aktionen', out));
  q(sb.from('audit').select('*').eq('server_id', S.server).order('id', { ascending: false }).limit(50)).then(list =>
    out.replaceChildren(...(list.length ? list.map(a => h('div', { class: 'result' }, h('div', null, h('b', null, a.actor_id ? prof(a.actor_id).display_name : 'System'), ` · ${a.action}: ${a.target}`), h('div', { class: 'mu' }, msgTime(a)))) : [h('p', { class: 'mu' }, 'Noch nichts passiert.')]))).catch(e => toast(e.message));
}

/* ---------- Events ---------- */
function eventsModal() {
  const sid = S.server;
  modal('Events', box => {
    const list = h('div', { class: 'col' });
    box.append(list);
    if (can('events')) box.append(h('button', { class: 'pri', onclick: newEventModal }, 'Event erstellen'));
    Promise.all([q(sb.from('events').select('*').eq('server_id', sid).order('starts_at')), q(sb.from('event_rsvp').select('*'))]).then(([events, rsvp]) => {
      const next = events.filter(e => new Date(e.starts_at) > Date.now() - 3 * 3600e3);
      list.replaceChildren(...(next.length ? next.map(e => {
        const who = rsvp.filter(r => r.event_id === e.id), mine = who.some(r => r.user_id === S.uid);
        return section(new Date(e.starts_at).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
          h('b', null, e.title), e.description ? h('div', null, e.description) : null, e.place ? h('div', { class: 'mu' }, 'Ort: ' + e.place) : null,
          h('div', { class: 'row' }, h('button', { class: mine ? 'pri' : '', onclick: async () => { if ((await rpc('toggle_rsvp', { e: e.id })).ok) eventsModal(); } }, mine ? 'Dabei' : 'Interessiert'),
            h('span', { class: 'mu grow' }, who.length + ' dabei'),
            can('events') ? h('button', { class: 'red', onclick: async () => { if (confirm('Event löschen?') && (await rpc('delete_event', { e: e.id })).ok) eventsModal(); } }, 'Löschen') : null));
      }) : [h('p', { class: 'mu' }, 'Es stehen keine Events an.')]));
    }).catch(e => toast(e.message));
  });
}
function newEventModal() {
  const sid = S.server;
  modal('Event erstellen', box => {
    const title = h('input', { maxLength: 100, placeholder: 'z. B. Einsatzübung' }), when = h('input', { type: 'datetime-local' });
    const place = h('input', { maxLength: 100, placeholder: 'z. B. Sprach Lounge' }), desc = h('textarea', { rows: 3, maxLength: 500 });
    box.append(field('Titel', title), field('Wann', when), field('Ort', place), field('Beschreibung', desc), h('button', { class: 'pri', onclick: async () => {
      if (!when.value) return toast('Bitte Datum und Uhrzeit wählen.');
      if ((await rpc('create_event', { s: sid, p_title: title.value, p_desc: desc.value, p_place: place.value, p_start: new Date(when.value).toISOString() })).ok) eventsModal();
    } }, 'Erstellen'));
  });
}

/* ---------- Töne, Hinweise, Sprachnachrichten ---------- */
let audioCtx;
function beep() {
  try {
    audioCtx ||= new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime;
    o.frequency.value = 660; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.2);
  } catch {}
}
function alertFor(m) {
  const c = S.channels.find(x => x.id === m.channel_id);
  if (!c || me().status === 'dnd' || pref.quiet.includes(c.server_id)) return;
  if (!document.hidden && m.channel_id === S.channel) return;
  if (pref.sound) beep();
  if (pref.notify && document.hidden && window.Notification?.permission === 'granted') {
    try { new Notification(prof(m.author_id).display_name + ' · ' + chanTitle(c), { body: (m.content || 'Datei').slice(0, 100), icon: 'icon.png' }); } catch {}
  }
}

let recorder;
async function toggleRecording() {
  if (recorder) return recorder.stop();
  if ($('input').disabled) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: pref.mic ? { deviceId: pref.mic } : true }); }
  catch { return toast('Kein Zugriff aufs Mikrofon.'); }
  const chunks = [], cid = S.channel, rec = recorder = new MediaRecorder(stream);
  const stopLater = setTimeout(() => rec.state === 'recording' && rec.stop(), 120000);
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = async () => {
    clearTimeout(stopLater); stream.getTracks().forEach(t => t.stop()); recorder = null; $('voicemsg').classList.remove('danger');
    if (S.channel !== cid) return toast('Aufnahme verworfen (Kanal gewechselt).');
    const type = (rec.mimeType || 'audio/webm').split(';')[0];
    try { await send('', await upload(new File(chunks, 'sprachnachricht.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type }), 0)); } catch (e) { toast(e.message); }
  };
  rec.start();
  $('voicemsg').classList.add('danger');
  toast('Aufnahme läuft. Zum Senden nochmal auf das Mikrofon tippen.');
}

$('voicemsg').replaceChildren(ic('mic'));
$('voicemsg').onclick = toggleRecording;
start();
