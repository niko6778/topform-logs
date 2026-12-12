// ---------- Notes: bugs, idéer og ting der skal laves – alle kan læse, skrive bugs/idéer og kommentere (også uden login); kun ejeren skriver To do ----------
// Gemmes i samme Firebase som roster-siden under /labNotes. Bruger rl.js' login (rlInit / rlSignIn).
const NOTE_KINDS = { bug: ['🐞', 'Bug'], idea: ['💡', 'Idea'], todo: ['🛠', 'To do'] };
const NOTES = { list: null, err: '', open: null, filter: 'open', live: false, from: '', owner: null };
// Kun ejeren må skrive "To do": Firebase lader kun ejeren læse /labOwner, så et forsøg på at læse den fortæller om man er ejeren
async function notesOwner() {
  const uid = RL.user && RL.user.uid;
  if (!uid) { NOTES.owner = null; return; }
  if (NOTES.owner && NOTES.owner.uid === uid) return;
  NOTES.owner = { uid, yes: false };
  try { await firebase.database().ref('labOwner').once('value'); NOTES.owner.yes = true; } catch { /* ikke ejeren */ }
  if (onNotes()) route();
}
const isOwner = () => !!(NOTES.owner && RL.user && NOTES.owner.uid === RL.user.uid && NOTES.owner.yes);

function notesListen() {
  if (NOTES.live || typeof firebase === 'undefined' || !firebase.apps.length) return;
  NOTES.live = true;
  firebase.database().ref('labNotes').on('value', s => {
    const v = s.val() || {};
    NOTES.list = Object.entries(v).map(([id, n]) => ({ id, ...n, comments: Object.entries(n.comments || {}).map(([cid, c]) => ({ cid, ...c })).sort((a, b) => a.at - b.at) })).sort((a, b) => b.at - a.at);
    NOTES.err = ''; if (onNotes()) route();
  }, e => { NOTES.err = /permission/i.test(e.message) ? 'perm' : e.message; NOTES.live = false; if (onNotes()) route(); });
}
const onNotes = () => !!new URLSearchParams(location.hash.slice(1)).get('notes');
const isOfficer = () => RL.state === 'ok';
const canEdit = n => RL.user && (n.uid === RL.user.uid || isOfficer());
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : when(t); };
const byName = () => (RL.user && (RL.user.displayName || RL.user.email.split('@')[0])) || '';

async function viewNotes(h) {
  rlInit(); notesListen(); if (RL.user) notesOwner();
  const signedIn = RL.user && RL.user.emailVerified;
  const head = `<a class="btn small ghost" href="#">← Home</a><h1 style="margin:10px 0 2px">📝 Notes</h1>
    <p class="muted" style="margin:0 0 12px">Found a bug, something that looks wrong, or an idea for the site? Write it here – everyone can read and comment. Link the page it is about, so others can find it.</p>`;
  if (NOTES.err === 'perm') return head + `<div class="card"><p class="bad-txt" style="margin:0">Notes are not switched on in the database yet.</p><p class="small muted">The site owner needs to add the <code>labNotes</code> rule in Firebase.</p></div>`;
  if (NOTES.err) return head + `<div class="card"><p class="bad-txt">${esc(NOTES.err)}</p></div>`;
  const who = RL.state === 'loading' || RL.state === 'idle' || RL.state === 'checking' ? '<span class="small muted">Loading sign-in…</span>'
    : signedIn ? `<span class="small muted">${esc(byName())} · <a href="#" data-act="rlSignOut">sign out</a></span>`
    : `<span class="small muted">Writing as a guest · <a href="#" data-act="rlSignIn">sign in with Google</a></span>`;
  const page = NOTES.from && !/notes=/.test(NOTES.from) ? NOTES.from : '';
  const kinds = Object.entries(NOTE_KINDS).filter(([k]) => k !== 'todo' || isOwner());
  const form = `<form class="card note-new" data-form="newNote">
      <div class="row wrap" style="gap:8px">${kinds.map(([k, [ic, t]], i) => `<label class="chip"><input type="radio" name="kind" value="${k}"${i === 0 ? ' checked' : ''}> ${ic} ${t}</label>`).join('')}</div>
      <input name="title" required maxlength="120" placeholder="Short title – e.g. “Curse suggestion wrong on Bandalar”">
      <textarea name="text" rows="3" maxlength="2000" placeholder="What happened, or what should be made? (optional)"></textarea>
      <input name="page" maxlength="300" placeholder="Link to the page it is about (optional)" value="${esc(page ? location.origin + location.pathname + page : '')}">
      <div class="row" style="gap:8px">${signedIn ? '' : '<input name="name" maxlength="40" placeholder="Your name (optional)" style="max-width:220px">'}<span class="spacer"></span><button class="btn" type="submit">Add note</button></div></form>`;
  if (!NOTES.list) return head + `<div class="row wrap" style="margin-bottom:12px"><span class="spacer"></span>${who}</div>${form}<p class="empty">Loading notes…</p>`;
  const counts = { open: NOTES.list.filter(n => n.status !== 'done').length, done: NOTES.list.filter(n => n.status === 'done').length };
  const shown = NOTES.list.filter(n => NOTES.filter === 'all' || (NOTES.filter === 'done' ? n.status === 'done' : n.status !== 'done'));
  const filters = ['open', 'done', 'all'].map(f => `<a href="#" class="chip${NOTES.filter === f ? ' on' : ''}" data-notefilter="${f}">${f[0].toUpperCase() + f.slice(1)}${f === 'all' ? '' : ` <span class="muted small">${counts[f]}</span>`}</a>`).join('');
  return head + `<div class="row wrap" style="gap:6px;margin-bottom:12px">${filters}<span class="spacer"></span>${who}</div>${form}
    ${shown.length ? shown.map(noteCard).join('') : `<p class="empty">${NOTES.filter === 'done' ? 'Nothing marked done yet.' : 'No open notes – nice.'}</p>`}`;
}

function noteCard(n) {
  const [ic, kind] = NOTE_KINDS[n.kind] || NOTE_KINDS.todo, open = NOTES.open === n.id, done = n.status === 'done';
  const link = n.page && /^https?:\/\//.test(n.page) ? `<a class="small" href="${esc(n.page)}">→ ${esc(n.page.replace(/^https?:\/\/[^#]*/, '') || 'page')}</a>` : '';
  return `<div class="card note${done ? ' done' : ''}"><div class="row" style="gap:10px;align-items:flex-start">
      <span class="note-ic" title="${kind}">${ic}</span>
      <div style="flex:1;min-width:0"><div><b>${esc(n.title)}</b> ${done ? '<span class="pill ok">done</span>' : ''}</div>
        <div class="small muted">${esc(n.by || '?')} · ${ago(n.at)} ${link ? ' · ' + link : ''}</div>
        ${n.text ? `<p class="note-text">${esc(n.text)}</p>` : ''}
        <div class="row small" style="gap:12px;margin-top:4px"><a href="#" data-noteopen="${n.id}">💬 ${n.comments.length ? `${n.comments.length} comment${n.comments.length > 1 ? 's' : ''}` : 'Comment'}</a>
          ${canEdit(n) ? `<a href="#" data-notedone="${n.id}">${done ? 'Reopen' : '✓ Mark done'}</a><a href="#" class="muted" data-notedel="${n.id}">Delete</a>` : ''}</div>
        ${open ? `<div class="note-comments">${n.comments.map(c => `<div class="note-c"><b class="small">${esc(c.by || '?')}</b> <span class="small muted">${ago(c.at)}</span>${RL.user && c.uid === RL.user.uid ? ` <a href="#" class="small muted" data-cdel="${n.id}/${c.cid}">delete</a>` : ''}<div>${esc(c.text)}</div></div>`).join('')}
          <form class="row" style="gap:6px" data-form="comment" data-note="${n.id}">${RL.user && RL.user.emailVerified ? '' : '<input name="name" maxlength="40" placeholder="Your name" style="flex:0 0 130px">'}<input name="text" required maxlength="1000" placeholder="Write a comment…" style="flex:1"><button class="btn small" type="submit">Send</button></form></div>` : ''}
      </div></div></div>`;
}

const notesDb = p => firebase.database().ref('labNotes' + (p ? '/' + p : ''));
async function notesTry(fn) { try { await fn(); } catch (e) { toast(/permission/i.test(e.message) ? 'Not allowed – are you signed in?' : e.message); } }
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f)), me = RL.user && RL.user.emailVerified;
  const base = me ? { by: byName(), uid: RL.user.uid, at: Date.now() } : { by: ((d.name || '').trim() || 'Guest').slice(0, 40), at: Date.now() };
  if (f.dataset.form === 'newNote' && d.kind === 'todo' && !isOwner()) d.kind = 'idea';
  if (f.dataset.form === 'newNote') notesTry(async () => { const r = notesDb().push(); await r.set({ ...base, kind: d.kind || 'idea', title: d.title.trim(), text: (d.text || '').trim(), page: (d.page || '').trim(), status: 'open' }); NOTES.open = r.key; });
  if (f.dataset.form === 'comment') notesTry(() => notesDb(`${f.dataset.note}/comments`).push({ ...base, text: d.text.trim() }));
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-notefilter],[data-noteopen],[data-notedone],[data-notedel],[data-cdel]'); if (!t) return;
  e.preventDefault();
  const ds = t.dataset;
  if (ds.notefilter) { NOTES.filter = ds.notefilter; route(); }
  else if (ds.noteopen) { NOTES.open = NOTES.open === ds.noteopen ? null : ds.noteopen; route(); }
  else if (ds.notedone) { const n = NOTES.list.find(x => x.id === ds.notedone); notesTry(() => notesDb(`${n.id}/status`).set(n.status === 'done' ? 'open' : 'done')); }
  else if (ds.notedel) { if (confirm('Delete this note and its comments?')) notesTry(() => notesDb(ds.notedel).remove()); }
  else if (ds.cdel) { if (confirm('Delete your comment?')) notesTry(() => notesDb(`${ds.cdel.split('/')[0]}/comments/${ds.cdel.split('/')[1]}`).remove()); }
});
// Husk siden man kom fra, så en ny note kan linke til den
window.addEventListener('hashchange', e => { const old = new URL(e.oldURL).hash; if (!/notes=/.test(old)) NOTES.from = old || '#'; });
