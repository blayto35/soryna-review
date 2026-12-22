/* global fmtTime, parseTime, esc */
const api = window.soryna;
const $ = (sel, root = document) => root.querySelector(sel);

const state = {
  cfg: null,
  mode: 'solo',
  fiches: [],
  selectedId: null,
  filter: 'mode',
  search: '',
  justEnded: null,
  activeSessionId: null,
};

let tagById = {};
let gravityByLevel = {};
let roleById = {};

// ───────────────────────────── Démarrage ─────────────────────────────
init();

async function init() {
  state.cfg = await api.getConfig();
  document.getElementById('app-version').textContent = `v${state.cfg.version}`;
  tagById = Object.fromEntries(state.cfg.tags.map((t) => [t.id, t]));
  gravityByLevel = Object.fromEntries(state.cfg.gravities.map((g) => [g.level, g]));
  roleById = Object.fromEntries(state.cfg.roles.map((r) => [r.id, r]));

  document.querySelectorAll('.mode-card').forEach((b) => b.addEventListener('click', () => chooseMode(b.dataset.mode)));
  document.addEventListener('keydown', (e) => {
    if ($('#screen-mode').classList.contains('hidden')) return;
    if (e.key.toLowerCase() === 's') chooseMode('solo');
    if (e.key.toLowerCase() === 'e') chooseMode('team');
  });

  $('#mode-pill').addEventListener('click', () => {
    if (state.activeSessionId) return toast('Termine la review en cours avant de changer de mode.');
    show('mode');
  });
  $('#btn-launch').addEventListener('click', openLaunch);
  $('#launch-cancel').addEventListener('click', closeLaunch);
  $('#modal').addEventListener('mousedown', (e) => e.target.id === 'modal' && closeLaunch());
  $('#launch-form').addEventListener('submit', submitLaunch);
  $('#search').addEventListener('input', (e) => {
    state.search = e.target.value.trim().toLowerCase();
    renderHistory();
  });
  document.querySelectorAll('#filter button').forEach((b) =>
    b.addEventListener('click', () => {
      state.filter = b.dataset.f;
      document.querySelectorAll('#filter button').forEach((x) => x.classList.toggle('active', x === b));
      renderHistory();
    })
  );

  api.onSessionEnded(async ({ id }) => {
    state.activeSessionId = null;
    state.justEnded = id;
    state.selectedId = id;
    await reload();
    toast('Partie terminée — ton résumé est prêt ✅');
  });

  show('mode');
}

async function chooseMode(mode) {
  state.mode = await api.setMode(mode);
  const pill = $('#mode-pill');
  pill.innerHTML = state.mode === 'team' ? '👥 Mode Équipe <small>changer</small>' : '👤 Mode Solo <small>changer</small>';
  pill.className = `mode-pill ${state.mode}`;
  state.selectedId = null;
  await reload();
  show('dash');
}

function show(which) {
  $('#screen-mode').classList.toggle('hidden', which !== 'mode');
  $('#screen-dash').classList.toggle('hidden', which !== 'dash');
}

async function reload() {
  state.fiches = await api.listFiches();
  const s = await api.getSession();
  state.activeSessionId = s ? s.id : null;
  renderHistory();
  renderDetail();
}

// ───────────────────────────── Historique ─────────────────────────────
function titleOf(f) {
  if (f.mode === 'team') return (f.team && f.team.name) || 'Équipe sans nom';
  return f.student || 'Joueur sans nom';
}

function visibleFiches() {
  return state.fiches.filter((f) => {
    if (state.filter === 'mode' && f.mode !== state.mode) return false;
    if (!state.search) return true;
    const hay = [
      titleOf(f),
      f.context,
      f.gameInfo && f.gameInfo.champion,
      ...(f.team ? Object.values(f.team.roster || {}) : []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(state.search);
  });
}

function renderHistory() {
  const list = visibleFiches();
  const el = $('#history');
  if (!list.length) {
    el.innerHTML = `<div class="history-empty">${
      state.fiches.length ? 'Aucune fiche ne correspond.' : 'Aucune fiche pour l’instant.<br/>Clique sur <b>Lancer</b> pour ta première review.'
    }</div>`;
    return;
  }
  el.innerHTML = list
    .map((f) => {
      const d = new Date(f.createdAt);
      const date = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
      const hour = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const live = f.id === state.activeSessionId;
      const status = live
        ? '<span class="badge live">● en cours</span>'
        : f.status === 'en_cours'
        ? '<span class="badge warn">interrompue</span>'
        : '';
      const champ = f.mode !== 'team' && f.gameInfo && f.gameInfo.champion ? ` · ${esc(f.gameInfo.champion)}` : '';
      return `
      <button class="hist-item ${f.id === state.selectedId ? 'active' : ''}" data-id="${f.id}">
        <div class="hist-top">
          <span class="hist-title">${f.mode === 'team' ? '👥' : '👤'} ${esc(titleOf(f))}</span>
          ${status}
        </div>
        <div class="hist-meta">${date} · ${hour}${champ}${f.duration ? ' · ' + fmtTime(f.duration) : ''}</div>
        <div class="hist-bottom">
          ${tagStrip(f.notes)}
          <span class="hist-count">${f.notes.length} note${f.notes.length > 1 ? 's' : ''}</span>
        </div>
      </button>`;
    })
    .join('');
  el.querySelectorAll('.hist-item').forEach((b) =>
    b.addEventListener('click', () => {
      state.selectedId = b.dataset.id;
      state.justEnded = null;
      renderHistory();
      renderDetail();
    })
  );
}

function tagStrip(notes) {
  if (!notes.length) return '<span class="strip empty"></span>';
  const counts = {};
  for (const n of notes) counts[n.tag] = (counts[n.tag] || 0) + 1;
  return `<span class="strip">${Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, c]) => `<i style="flex:${c};background:${tagById[t] ? tagById[t].color : '#555'}"></i>`)
    .join('')}</span>`;
}

// ───────────────────────────── Détail d'une fiche ─────────────────────────────
function renderDetail() {
  const el = $('#detail');
  const f = state.fiches.find((x) => x.id === state.selectedId);
  if (!f) return renderWelcome(el);

  const live = f.id === state.activeSessionId;
  const d = new Date(f.createdAt);
  const gi = f.gameInfo || {};
  const meta = [
    d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) +
      ' à ' +
      d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    f.duration ? `⏱ ${fmtTime(f.duration)}` : '',
    gi.champion && f.mode !== 'team' ? `🛡 ${esc(gi.champion)}` : '',
    gi.result === 'Win' ? '<span class="res win">Victoire</span>' : gi.result === 'Lose' ? '<span class="res lose">Défaite</span>' : '',
    f.clockSource === 'manual' ? 'chrono manuel' : '',
    f.context ? esc(f.context) : '',
  ].filter(Boolean);

  const roster =
    f.mode === 'team' && f.team
      ? `<div class="roster">${state.cfg.roles
          .filter((r) => r.id !== 'team')
          .map((r) => `<span><b>${r.label}</b> ${esc((f.team.roster || {})[r.id] || '—')}</span>`)
          .join('')}</div>`
      : '';

  el.innerHTML = `
    <div class="detail-head">
      <div>
        <div class="detail-kicker">${f.mode === 'team' ? 'Fiche équipe' : 'Fiche joueur'}</div>
        <h1>${esc(titleOf(f))}</h1>
        <div class="detail-meta">${meta.join('<span class="dot">•</span>')}</div>
        ${roster}
      </div>
      <div class="detail-actions">
        ${live ? '' : '<button class="btn btn-ghost danger" id="btn-delete">Supprimer</button>'}
      </div>
    </div>

    ${state.justEnded === f.id ? '<div class="banner">🏁 Partie terminée ! Relis les 3 points clés, ajuste-les si besoin, puis copie le message pour tes élèves.</div>' : ''}
    ${live ? '<div class="banner live">● Review en cours dans l’overlay. La fiche se complètera automatiquement à la fin de la partie.</div>' : ''}
    ${!live && f.status === 'en_cours' ? '<div class="banner warn">Cette review a été interrompue avant la fin. <button class="btn btn-sm" id="btn-finish">Générer le résumé</button></div>' : ''}

    ${live || f.status === 'en_cours' ? '' : summaryCard(f)}

    <div class="grid2">
      <div class="card">
        <div class="card-head"><h3>Répartition des erreurs</h3></div>
        ${statsBlock(f)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Gravité</h3></div>
        ${gravityBlock(f)}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Notes de la partie <span class="muted">(${f.notes.length})</span></h3>
        ${live ? '' : '<span class="muted small">Modifie directement le timing, le tag, la gravité ou le commentaire.</span>'}
      </div>
      ${notesTable(f, live)}
    </div>`;

  wireDetail(f, live);
}

function summaryCard(f) {
  const pts = f.summary && f.summary.length ? f.summary : ['', '', ''];
  return `
    <div class="card summary">
      <div class="card-head">
        <h3>🎯 Les 3 points clés</h3>
        <div class="row">
          <button class="btn btn-ghost btn-sm" id="btn-regen" title="Recalculer à partir des notes">↻ Régénérer</button>
          <button class="btn btn-ghost btn-sm" id="btn-copy-detail">Copier + détail</button>
          <button class="btn btn-primary btn-sm" id="btn-copy">📋 Copier pour les élèves</button>
        </div>
      </div>
      <div class="points">
        ${pts
          .map(
            (p, i) => `
          <div class="point">
            <div class="point-num">${i + 1}</div>
            <textarea class="point-text" data-i="${i}" rows="3">${esc(p)}</textarea>
          </div>`
          )
          .join('')}
      </div>
      <div class="muted small">Les points sont modifiables : tes changements sont enregistrés automatiquement.</div>
    </div>`;
}

function statsBlock(f) {
  if (!f.notes.length) return '<div class="muted">Aucune note.</div>';
  const counts = {};
  for (const n of f.notes) counts[n.tag] = (counts[n.tag] || 0) + 1;
  const max = Math.max(...Object.values(counts));
  return `<div class="bars">${state.cfg.tags
    .filter((t) => counts[t.id])
    .sort((a, b) => counts[b.id] - counts[a.id])
    .map(
      (t) => `
      <div class="bar-row">
        <span class="bar-label">${t.emoji} ${t.label}</span>
        <span class="bar"><i style="width:${(counts[t.id] / max) * 100}%;background:${t.color}"></i></span>
        <span class="bar-val">${counts[t.id]}</span>
      </div>`
    )
    .join('')}</div>`;
}

function gravityBlock(f) {
  if (!f.notes.length) return '<div class="muted">Aucune note.</div>';
  const total = f.notes.length;
  let html = '<div class="bars">';
  for (const g of [...state.cfg.gravities].reverse()) {
    const c = f.notes.filter((n) => n.gravity === g.level).length;
    html += `
      <div class="bar-row">
        <span class="bar-label"><span class="gdot" style="background:${g.color}"></span>${g.label}</span>
        <span class="bar"><i style="width:${(c / total) * 100}%;background:${g.color}"></i></span>
        <span class="bar-val">${c}</span>
      </div>`;
  }
  if (f.mode === 'team') {
    const byRole = {};
    for (const n of f.notes) byRole[n.player || 'team'] = (byRole[n.player || 'team'] || 0) + 1;
    html += `<div class="role-chips">${state.cfg.roles
      .map((r) => `<span class="chip">${r.label} <b>${byRole[r.id] || 0}</b></span>`)
      .join('')}</div>`;
  }
  return html + '</div>';
}

function notesTable(f, live) {
  if (!f.notes.length)
    return '<div class="muted empty-notes">Aucune note sur cette partie.</div>';
  const notes = [...f.notes].sort((a, b) => a.gameTime - b.gameTime);
  const team = f.mode === 'team';
  const dis = live ? 'disabled' : '';
  return `<div class="notes">${notes
    .map((n) => {
      const t = tagById[n.tag] || { color: '#555', label: n.tag };
      return `
      <div class="note-row" data-id="${n.id}" style="--tag:${t.color}">
        <input class="n-time mono" value="${fmtTime(n.gameTime)}" ${dis} title="Timing (mm:ss)" />
        <select class="n-tag" ${dis}>${state.cfg.tags
          .map((x) => `<option value="${x.id}" ${x.id === n.tag ? 'selected' : ''}>${x.emoji} ${x.label}</option>`)
          .join('')}</select>
        <select class="n-grav" ${dis} style="color:${(gravityByLevel[n.gravity] || {}).color}">${state.cfg.gravities
          .map((g) => `<option value="${g.level}" ${g.level === n.gravity ? 'selected' : ''}>${'●'.repeat(g.level)} ${g.label}</option>`)
          .join('')}</select>
        ${
          team
            ? `<select class="n-player" ${dis}>${state.cfg.roles
                .map((r) => `<option value="${r.id}" ${(n.player || 'team') === r.id ? 'selected' : ''}>${r.label}</option>`)
                .join('')}</select>`
            : ''
        }
        <input class="n-comment" value="${esc(n.comment)}" placeholder="Commentaire…" ${dis} />
        ${live ? '' : '<button class="n-del" title="Supprimer la note">✕</button>'}
      </div>`;
    })
    .join('')}</div>`;
}

function wireDetail(f, live) {
  const el = $('#detail');

  const del = $('#btn-delete', el);
  if (del)
    del.addEventListener('click', async () => {
      if (!confirm(`Supprimer définitivement la fiche « ${titleOf(f)} » ?`)) return;
      await api.deleteFiche(f.id);
      state.selectedId = null;
      await reload();
      toast('Fiche supprimée');
    });

  const finish = $('#btn-finish', el);
  if (finish)
    finish.addEventListener('click', async () => {
      await api.regenerateSummary(f.id);
      await reload();
    });

  // Résumé éditable
  let saveTimer = null;
  el.querySelectorAll('.point-text').forEach((ta) => {
    autosize(ta);
    ta.addEventListener('input', () => {
      autosize(ta);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveSummary, 400);
    });
  });
  async function saveSummary() {
    const summary = [...el.querySelectorAll('.point-text')].map((t) => t.value);
    const updated = await api.updateFiche(f.id, { summary });
    if (updated) replaceFiche(updated);
  }

  const regen = $('#btn-regen', el);
  if (regen)
    regen.addEventListener('click', async () => {
      if (!confirm('Recalculer les 3 points à partir des notes ? Tes modifications du résumé seront remplacées.')) return;
      const updated = await api.regenerateSummary(f.id);
      replaceFiche(updated);
      renderDetail();
      toast('Résumé régénéré');
    });

  const copy = async (detailed) => {
    clearTimeout(saveTimer);
    if ($('.point-text', el)) await saveSummary();
    const text = await api.shareText(f.id, detailed);
    await api.copy(text);
    toast(detailed ? 'Résumé + détail copiés 📋' : 'Résumé copié — colle-le dans Discord 📋');
  };
  const c1 = $('#btn-copy', el);
  if (c1) c1.addEventListener('click', () => copy(false));
  const c2 = $('#btn-copy-detail', el);
  if (c2) c2.addEventListener('click', () => copy(true));

  if (live) return;

  // Édition des notes
  el.querySelectorAll('.note-row').forEach((row) => {
    const id = row.dataset.id;
    const update = async (patch) => {
      const fiche = state.fiches.find((x) => x.id === f.id);
      const notes = fiche.notes.map((n) => (n.id === id ? { ...n, ...patch } : n));
      const updated = await api.updateFiche(f.id, { notes });
      if (updated) replaceFiche(updated);
      renderHistory();
    };
    $('.n-time', row).addEventListener('change', (e) => {
      const t = parseTime(e.target.value);
      if (t == null) {
        e.target.classList.add('invalid');
        return;
      }
      e.target.classList.remove('invalid');
      e.target.value = fmtTime(t);
      update({ gameTime: t });
    });
    $('.n-tag', row).addEventListener('change', (e) => {
      row.style.setProperty('--tag', tagById[e.target.value].color);
      update({ tag: e.target.value });
    });
    $('.n-grav', row).addEventListener('change', (e) => {
      const g = Number(e.target.value);
      e.target.style.color = gravityByLevel[g].color;
      update({ gravity: g });
    });
    const p = $('.n-player', row);
    if (p) p.addEventListener('change', (e) => update({ player: e.target.value === 'team' ? null : e.target.value }));
    $('.n-comment', row).addEventListener('change', (e) => update({ comment: e.target.value }));
    $('.n-del', row).addEventListener('click', async () => {
      const fiche = state.fiches.find((x) => x.id === f.id);
      const updated = await api.updateFiche(f.id, { notes: fiche.notes.filter((n) => n.id !== id) });
      if (updated) replaceFiche(updated);
      renderHistory();
      renderDetail();
    });
  });
}

function replaceFiche(updated) {
  if (!updated) return;
  const i = state.fiches.findIndex((x) => x.id === updated.id);
  if (i >= 0) state.fiches[i] = updated;
}

function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 2 + 'px';
}

function renderWelcome(el) {
  const hk = state.cfg.hotkeys;
  const isTeam = state.mode === 'team';
  el.innerHTML = `
    <div class="welcome">
      <div class="welcome-hero">
        <h1>Prêt pour la review ${isTeam ? 'd’équipe' : ''} ?</h1>
        <p>Lance l'overlay, ouvre ta game (partie, spectate ou replay) et note chaque erreur en deux secondes.</p>
        <button class="btn btn-launch btn-xl" id="welcome-launch">▶ Lancer une review</button>
      </div>
      <div class="steps">
        <div class="step"><kbd>${hk.note}</kbd><div><b>Noter une erreur</b><span>Le timing de la game est capturé à l'instant où tu appuies.</span></div></div>
        <div class="step"><kbd>1</kbd>–<kbd>8</kbd><div><b>Choisir le tag</b><span>${state.cfg.tags.map((t) => t.label).join(' · ')}</span></div></div>
        <div class="step"><kbd>1</kbd>–<kbd>3</kbd><div><b>Choisir la gravité</b><span>Mineure · Moyenne · Grave</span></div></div>
        ${
          isTeam
            ? '<div class="step"><kbd>0</kbd>–<kbd>5</kbd><div><b>Choisir le joueur</b><span>0 Équipe · 1 Top · 2 Jungle · 3 Mid · 4 ADC · 5 Support</span></div></div>'
            : ''
        }
        <div class="step"><kbd>Entrée</kbd><div><b>Commentaire (optionnel) puis valider</b><span>Le focus revient automatiquement au jeu.</span></div></div>
        <div class="step"><kbd>${hk.toggle}</kbd><div><b>Masquer / afficher l'overlay</b><span>Pratique pendant les moments clés.</span></div></div>
      </div>
    </div>`;
  $('#welcome-launch', el).addEventListener('click', openLaunch);
}

// ───────────────────────────── Lancement ─────────────────────────────
async function openLaunch() {
  if (state.activeSessionId) return toast('Une review est déjà en cours dans l’overlay.');
  const settings = await api.getSettings();
  const fields = $('#launch-fields');
  if (state.mode === 'team') {
    $('#launch-title').textContent = 'Nouvelle review — Équipe';
    const roster = settings.lastRoster || {};
    fields.innerHTML = `
      <label class="field"><span>Nom de l'équipe</span>
        <input class="input" name="teamName" value="${esc(settings.lastTeamName || '')}" placeholder="Ex. Soryna Academy" required /></label>
      <div class="roster-grid">
        ${state.cfg.roles
          .filter((r) => r.id !== 'team')
          .map(
            (r) => `<label class="field"><span>${r.label}</span>
              <input class="input" name="role-${r.id}" value="${esc(roster[r.id] || '')}" placeholder="Pseudo" /></label>`
          )
          .join('')}
      </div>`;
  } else {
    $('#launch-title').textContent = 'Nouvelle review — Solo';
    const students = [...new Set(state.fiches.filter((f) => f.mode === 'solo' && f.student).map((f) => f.student))];
    fields.innerHTML = `
      <label class="field"><span>Élève</span>
        <input class="input" name="student" list="students" value="${esc(settings.lastStudent || '')}" placeholder="Pseudo de l'élève" required /></label>
      <datalist id="students">${students.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
  }
  $('#launch-hotkeys').innerHTML = `⌨️ <b>${state.cfg.hotkeys.note}</b> pour noter, <b>${state.cfg.hotkeys.toggle}</b> pour masquer l'overlay.`;
  $('#launch-form').context.value = '';
  $('#modal').classList.remove('hidden');
  setTimeout(() => $('#launch-fields input').select(), 30);
}

function closeLaunch() {
  $('#modal').classList.add('hidden');
}

async function submitLaunch(e) {
  e.preventDefault();
  const form = e.target;
  const payload = { context: form.context.value };
  if (state.mode === 'team') {
    payload.teamName = form.teamName.value;
    payload.roster = {};
    for (const r of state.cfg.roles) {
      if (r.id === 'team') continue;
      const v = form[`role-${r.id}`].value.trim();
      if (v) payload.roster[r.id] = v;
    }
  } else {
    payload.student = form.student.value;
  }
  const res = await api.startSession(payload);
  if (!res.ok) return toast(res.error);
  closeLaunch();
  state.selectedId = res.id;
  state.justEnded = null;
  await reload();
  if (!res.hotkeysOk) toast('⚠️ Raccourcis globaux indisponibles (déjà utilisés par une autre appli). Utilise le bouton « + Noter » de l’overlay.', 7000);
}

// ───────────────────────────── Divers ─────────────────────────────
let toastTimer = null;
function toast(msg, ms = 3000) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
