'use strict';

// ---------- Hilfsfunktionen ----------
const $ = (s) => document.querySelector(s);
const WORKFLOW = 'build.yml';
const DEFAULTS = { owner: 'ken181282-crypto', repo: 'meine-ios-app', branch: 'main' };

const store = {
  get(k) { return localStorage.getItem('se.' + k) || DEFAULTS[k] || ''; },
  set(k, v) { localStorage.setItem('se.' + k, v); },
  del(k) { localStorage.removeItem('se.' + k); },
};
const cfg = () => ({ owner: store.get('owner'), repo: store.get('repo'), branch: store.get('branch'), token: store.get('token') });

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }
function b64dec(s) { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0))); }
function b64enc(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return new Date(iso).toLocaleDateString('de-DE');
}
let toastTimer;
function toast(msg, ms = 3000) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- GitHub-Schnittstelle ----------
async function gh(path, opts = {}) {
  const { owner, repo, token } = cfg();
  if (!token) { show('settings'); throw new Error('Bitte zuerst den Zugangs-Schlüssel eintragen.'); }
  const url = 'https://api.github.com' + path.replace('{repo}', `repos/${owner}/${repo}`);
  const res = await fetch(url, {
    method: opts.method || 'GET',
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 204) return null;
  let data = null;
  try { data = await res.json(); } catch { /* leer */ }
  if (!res.ok) {
    const m = (data && data.message) || '';
    if (res.status === 401) throw new Error('Der Zugangs-Schlüssel stimmt nicht oder ist abgelaufen.');
    if (res.status === 403) throw new Error('Keine Erlaubnis. Hat der Schlüssel alle nötigen Rechte? (' + m + ')');
    if (res.status === 404) throw new Error('Nicht gefunden. Stimmen Benutzername und Speicherplatz, und darf der Schlüssel darauf zugreifen?');
    if (res.status === 409) throw new Error('Die Datei wurde zwischendurch geändert. Bitte neu öffnen.');
    throw new Error(`Fehler ${res.status}: ${m}`);
  }
  return data;
}

// ---------- Navigation ----------
let current = 'files';
function show(view) {
  current = view;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  if (view === 'build') loadRuns();
  if (view === 'files' && !allFiles.length && cfg().token) loadFiles();
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => show(t.dataset.view)));

function updateRepoLabel() { const c = cfg(); $('#repoLabel').textContent = c.token ? `${c.owner}/${c.repo}` : 'nicht verbunden'; }

// ---------- Dateien ----------
let allFiles = [];
const HIDDEN = [/^docs\//, /^\.github\//, /^\.gitignore$/];
const EDITABLE = /\.(swift|yml|yaml|md|txt|json|plist|strings|html|css|js)$/i;

async function loadFiles() {
  const list = $('#fileList');
  list.innerHTML = '<li class="muted">Lade Dateien …</li>';
  try {
    const { branch } = cfg();
    const tree = await gh(`/{repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
    allFiles = tree.tree.filter((e) => e.type === 'blob').map((e) => e.path).sort();
    renderFiles();
  } catch (e) { list.innerHTML = `<li class="muted">${esc(e.message)}</li>`; }
}
function renderFiles() {
  const showAll = $('#showAll').checked;
  const files = allFiles.filter((p) => showAll || !HIDDEN.some((r) => r.test(p)));
  let html = '', lastDir = null;
  for (const p of files) {
    const i = p.lastIndexOf('/');
    const dir = i < 0 ? '' : p.slice(0, i);
    if (dir !== lastDir) { html += `<li class="folder">📂 ${esc(dir || 'Hauptordner')}</li>`; lastDir = dir; }
    const icon = p.endsWith('.swift') ? '🟧' : '📄';
    html += `<li class="click" data-path="${esc(p)}">${icon}<span class="grow">${esc(p.slice(i + 1))}</span><span class="muted">›</span></li>`;
  }
  $('#fileList').innerHTML = html || '<li class="muted">Keine Dateien gefunden.</li>';
}
$('#fileList').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-path]');
  if (li) openFile(li.dataset.path);
});
$('#showAll').addEventListener('change', renderFiles);
$('#btnReloadFiles').addEventListener('click', loadFiles);

$('#btnNewFile').addEventListener('click', async () => {
  const name = prompt('Name der neuen Datei (mit Ordner):', 'MeineApp/NeueAnsicht.swift');
  if (!name) return;
  const path = name.trim().replace(/^\/+/, '');
  if (allFiles.includes(path)) return toast('Diese Datei gibt es schon.');
  let content = '';
  if (path.endsWith('.swift')) {
    const type = path.split('/').pop().replace(/\.swift$/, '').replace(/[^A-Za-z0-9_]/g, '');
    content = `import SwiftUI\n\nstruct ${type}: View {\n    var body: some View {\n        Text("Hallo von ${type}")\n    }\n}\n`;
  }
  try {
    await gh(`/{repo}/contents/${encPath(path)}`, { method: 'PUT', body: { message: `Neue Datei ${path}`, content: b64enc(content), branch: cfg().branch } });
    toast('Datei angelegt.');
    await loadFiles();
    openFile(path);
  } catch (e) { toast(e.message, 5000); }
});

// ---------- Editor ----------
const code = $('#code');
let openPath = null, openSha = null, savedText = '';

function setDirty() {
  const dirty = openPath && code.value !== savedText;
  $('#dirty').hidden = !dirty;
  $('#btnSave').disabled = !dirty;
  if (openPath) {
    if (dirty) localStorage.setItem('se.draft.' + openPath, JSON.stringify({ sha: openSha, text: code.value }));
    else localStorage.removeItem('se.draft.' + openPath);
  }
}

async function openFile(path, line) {
  if (openPath && openPath !== path && code.value !== savedText &&
      !confirm('Die aktuelle Datei hat ungespeicherte Änderungen. Trotzdem wechseln? (Die Änderungen bleiben als Entwurf erhalten.)')) return;
  if (!EDITABLE.test(path) && !confirm('Diese Datei ist vielleicht keine Textdatei. Trotzdem öffnen?')) return;
  show('editor');
  if (path !== openPath) {
    code.value = ''; code.placeholder = 'Lade …';
    try {
      const f = await gh(`/{repo}/contents/${encPath(path)}?ref=${encodeURIComponent(cfg().branch)}`);
      openPath = path; openSha = f.sha; savedText = b64dec(f.content || '');
      code.value = savedText;
      const draft = JSON.parse(localStorage.getItem('se.draft.' + path) || 'null');
      if (draft && draft.text !== savedText) {
        if (draft.sha === f.sha && confirm('Es gibt ungespeicherte Änderungen von vorhin. Wiederherstellen?')) code.value = draft.text;
        else localStorage.removeItem('se.draft.' + path);
      }
    } catch (e) { code.placeholder = e.message; toast(e.message, 5000); return; }
    $('#fileName').textContent = path;
    $('#btnDelete').disabled = false;
    setDirty();
  }
  if (line) gotoLine(line);
}

async function saveFile() {
  if (!openPath) return;
  $('#btnSave').disabled = true;
  try {
    const r = await gh(`/{repo}/contents/${encPath(openPath)}`, {
      method: 'PUT',
      body: { message: `Änderung an ${openPath}`, content: b64enc(code.value), sha: openSha, branch: cfg().branch },
    });
    openSha = r.content.sha; savedText = code.value; setDirty();
    const autoBuild = /^(MeineApp\/|project\.yml$)/.test(openPath);
    toast(autoBuild ? 'Gespeichert ✅ Die App wird jetzt automatisch neu gebaut.' : 'Gespeichert ✅', 4000);
  } catch (e) { toast(e.message, 6000); setDirty(); }
}
$('#btnSave').addEventListener('click', saveFile);

$('#btnDelete').addEventListener('click', async () => {
  if (!openPath || !confirm(`„${openPath}“ wirklich löschen?`)) return;
  try {
    await gh(`/{repo}/contents/${encPath(openPath)}`, { method: 'DELETE', body: { message: `Lösche ${openPath}`, sha: openSha, branch: cfg().branch } });
    localStorage.removeItem('se.draft.' + openPath);
    openPath = openSha = null; savedText = code.value = '';
    $('#fileName').textContent = 'Keine Datei geöffnet'; $('#btnDelete').disabled = true; setDirty();
    toast('Gelöscht.'); loadFiles(); show('files');
  } catch (e) { toast(e.message, 5000); }
});

code.addEventListener('input', setDirty);
function updateCursor() {
  const line = code.value.slice(0, code.selectionStart).split('\n').length;
  $('#cursorPos').textContent = 'Zeile ' + line;
}
['keyup', 'click', 'input', 'select'].forEach((ev) => code.addEventListener(ev, updateCursor));
document.addEventListener('selectionchange', () => { if (document.activeElement === code) updateCursor(); });

function gotoLine(n) {
  const lines = code.value.split('\n');
  n = Math.max(1, Math.min(n, lines.length));
  const start = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0);
  code.focus();
  code.setSelectionRange(start, start + lines[n - 1].length);
  const lh = parseFloat(getComputedStyle(code).lineHeight) || 23;
  code.scrollTop = Math.max(0, (n - 4) * lh);
  updateCursor();
}
$('#btnGoto').addEventListener('click', () => { const n = parseInt(prompt('Zu welcher Zeile?'), 10); if (n) gotoLine(n); });

// Sonderzeichen-Leiste (auf der iPhone-Tastatur schwer zu finden)
const KEYS = ['⇥', '{', '}', '(', ')', '[', ']', '"', '=', '.', ',', ':', ';', '\\', '/', '<', '>', '!', '?', '+', '-', '*', '&', '|', '_', '$', '@', '#', '↩︎'];
$('#keys').innerHTML = KEYS.map((k) => `<button type="button" data-k="${esc(k)}">${esc(k)}</button>`).join('');
$('#keys').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  e.preventDefault(); // Tastatur offen lassen
  let k = b.dataset.k;
  if (k === '⇥') k = '    ';
  if (k === '↩︎') {
    // Neue Zeile mit gleicher Einrückung
    const before = code.value.slice(0, code.selectionStart);
    const indent = (before.split('\n').pop().match(/^\s*/) || [''])[0];
    k = '\n' + indent;
  }
  code.setRangeText(k, code.selectionStart, code.selectionEnd, 'end');
  code.dispatchEvent(new Event('input'));
});

window.addEventListener('beforeunload', (e) => { if (openPath && code.value !== savedText) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Bauen ----------
let pollTimer = null, openRunId = null;
const STATUS = {
  queued: ['⏳', 'Wartet auf einen Mac …'], waiting: ['⏳', 'Wartet …'], pending: ['⏳', 'Wartet …'], requested: ['⏳', 'Wartet …'],
  in_progress: ['🔨', 'Wird gebaut …'],
  success: ['✅', 'Fertig – App ist bereit'], failure: ['❌', 'Fehler beim Bauen'], cancelled: ['⛔', 'Abgebrochen'],
  skipped: ['⏭️', 'Übersprungen'], timed_out: ['⌛', 'Zeit abgelaufen'],
};
const stat = (r) => STATUS[r.status === 'completed' ? r.conclusion : r.status] || ['❔', r.conclusion || r.status];

$('#btnBuild').addEventListener('click', async () => {
  const b = $('#btnBuild'); b.disabled = true;
  try {
    await gh(`/{repo}/actions/workflows/${WORKFLOW}/dispatches`, { method: 'POST', body: { ref: cfg().branch } });
    toast('Bau gestartet 🚀');
    setTimeout(loadRuns, 3000);
  } catch (e) { toast(e.message, 6000); }
  setTimeout(() => (b.disabled = false), 4000);
});

async function loadRuns() {
  clearTimeout(pollTimer);
  if (!cfg().token) return;
  try {
    const d = await gh(`/{repo}/actions/workflows/${WORKFLOW}/runs?per_page=10&branch=${encodeURIComponent(cfg().branch)}`);
    const runs = d.workflow_runs || [];
    $('#runList').innerHTML = runs.map((r) => {
      const [icon, text] = stat(r);
      const msg = (r.head_commit && r.head_commit.message.split('\n')[0]) || r.display_title;
      return `<li class="click" data-run="${r.id}"><span class="badge">${icon}</span><span class="grow">${esc(text)}<span class="sub">${esc(msg)} · ${ago(r.created_at)}</span></span><span class="muted">›</span></li>`;
    }).join('') || '<li class="muted">Noch keine Builds.</li>';
    const running = runs.some((r) => r.status !== 'completed');
    if (openRunId) loadRunDetail(openRunId, true);
    if (running && current === 'build') pollTimer = setTimeout(loadRuns, 10000);
  } catch (e) { $('#runList').innerHTML = `<li class="muted">${esc(e.message)}</li>`; }
}
$('#runList').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-run]');
  if (li) loadRunDetail(li.dataset.run);
});

function findRepoPath(p) {
  // Fehlerpfade vom Mac (z. B. /Users/runner/work/…/MeineApp/ContentView.swift) einer Datei zuordnen
  if (!p) return null;
  return allFiles.find((f) => p === f || p.endsWith('/' + f)) || null;
}

async function loadRunDetail(id, silent) {
  openRunId = id;
  const box = $('#runDetail');
  box.hidden = false;
  if (!silent) { box.innerHTML = '<p class="muted">Lade Details …</p>'; box.scrollIntoView({ behavior: 'smooth' }); }
  try {
    if (!allFiles.length) await loadFiles();
    const [run, jobs, arts] = await Promise.all([
      gh(`/{repo}/actions/runs/${id}`),
      gh(`/{repo}/actions/runs/${id}/jobs`),
      gh(`/{repo}/actions/runs/${id}/artifacts`),
    ]);
    const [icon, text] = stat(run);
    let html = `<h2>${icon} ${esc(text)}</h2>`;

    if (run.conclusion === 'success') {
      for (const a of arts.artifacts || []) {
        const url = `https://github.com/${cfg().owner}/${cfg().repo}/actions/runs/${id}/artifacts/${a.id}`;
        html += `<p><a class="btn primary" href="${url}" target="_blank" rel="noopener">⬇︎ ${esc(a.name)} herunterladen (${Math.round(a.size_in_bytes / 1024)} KB)</a></p>
                 <p class="muted small">Du lädst eine ZIP-Datei herunter. Darin steckt die Datei MeineApp.ipa. Dafür musst du in Safari bei github.com angemeldet sein.</p>`;
      }
    }

    // Fehlermeldungen des Swift-Compilers
    let errs = '';
    for (const j of jobs.jobs || []) {
      if (j.conclusion !== 'failure') continue;
      try {
        const anns = await gh(`/{repo}/check-runs/${j.id}/annotations`);
        for (const a of anns) {
          if (a.annotation_level !== 'failure' && a.annotation_level !== 'warning') continue;
          if (/Process completed with exit code/.test(a.message)) continue;
          const rp = findRepoPath(a.path);
          if (!rp && a.annotation_level === 'warning') continue; // technische Hinweise von GitHub ausblenden
          const where = rp ? `${rp}, Zeile ${a.start_line}` : '';
          errs += `<div class="err ${rp ? 'click' : ''}" ${rp ? `data-goto="${esc(rp)}" data-line="${a.start_line}"` : ''}>` +
                  `${where ? `<code>${esc(where)} ${rp ? '→ antippen zum Öffnen' : ''}</code>` : ''}${a.annotation_level === 'warning' ? '⚠️ ' : ''}${esc(a.message)}</div>`;
        }
      } catch { /* keine Fehlerdetails verfügbar */ }
    }
    if (errs) html += `<h3>Fehlermeldungen</h3>${errs}`;

    for (const j of jobs.jobs || []) {
      html += '<h3>Schritte</h3><ul class="steps">' + (j.steps || []).map((s) => {
        const [si] = stat(s);
        return `<li>${si} ${esc(s.name)}</li>`;
      }).join('') + '</ul>';
    }
    html += `<p><a class="link" href="${run.html_url}" target="_blank" rel="noopener">Ganzes Protokoll auf GitHub ansehen ›</a></p>`;
    box.innerHTML = html;
  } catch (e) { box.innerHTML = `<p>${esc(e.message)}</p>`; }
}
$('#runDetail').addEventListener('click', (e) => {
  const el = e.target.closest('[data-goto]');
  if (el) openFile(el.dataset.goto, parseInt(el.dataset.line, 10));
});

// ---------- Einstellungen ----------
function fillSettings() {
  const c = cfg();
  $('#setOwner').value = c.owner; $('#setRepo').value = c.repo; $('#setBranch').value = c.branch; $('#setToken').value = c.token;
}
$('#btnConnect').addEventListener('click', async () => {
  store.set('owner', $('#setOwner').value.trim());
  store.set('repo', $('#setRepo').value.trim());
  store.set('branch', $('#setBranch').value.trim() || 'main');
  store.set('token', $('#setToken').value.trim());
  updateRepoLabel();
  const out = $('#connectResult');
  out.textContent = 'Teste Verbindung …';
  try {
    const r = await gh('/{repo}');
    out.textContent = `✅ Verbunden mit ${r.full_name}`;
    allFiles = [];
    toast('Verbunden ✅');
    setTimeout(() => show('files'), 800);
  } catch (e) { out.textContent = '❌ ' + e.message; }
});
$('#btnLogout').addEventListener('click', () => {
  if (!confirm('Schlüssel von diesem iPhone löschen?')) return;
  store.del('token'); fillSettings(); updateRepoLabel(); $('#connectResult').textContent = 'Schlüssel gelöscht.';
});

// ---------- Start ----------
fillSettings();
updateRepoLabel();
show(cfg().token ? 'files' : 'settings');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
