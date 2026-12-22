/* global fmtTime, parseTime, esc, digitOf */
const api = window.soryna;
const $ = (sel) => document.querySelector(sel);

let cfg = null;
let session = null;
let tick = { source: 'waiting', time: 0, running: false };
let draft = null; // note en cours de saisie
let tagById = {};
let gravityByLevel = {};

init();

async function init() {
  cfg = await api.getConfig();
  tagById = Object.fromEntries(cfg.tags.map((t) => [t.id, t]));
  gravityByLevel = Object.fromEntries(cfg.gravities.map((g) => [g.level, g]));

  $('#hint').innerHTML = `<kbd>${cfg.hotkeys.note}</kbd> noter · <kbd>${cfg.hotkeys.toggle}</kbd> masquer`;

  $('#tags').innerHTML = cfg.tags
    .map(
      (t, i) =>
        `<button class="opt-btn" data-tag="${t.id}" style="--c:${t.color}"><kbd>${i + 1}</kbd><span>${t.emoji} ${esc(t.label)}</span></button>`
    )
    .join('');
  $('#gravities').innerHTML = cfg.gravities
    .map(
      (g) =>
        `<button class="opt-btn" data-grav="${g.level}" style="--c:${g.color}"><kbd>${g.level}</kbd><span>${'●'.repeat(g.level)} ${g.label}</span></button>`
    )
    .join('');

  document.querySelectorAll('[data-tag]').forEach((b) => b.addEventListener('click', () => pick('tag', b.dataset.tag)));
  document.querySelectorAll('[data-grav]').forEach((b) => b.addEventListener('click', () => pick('gravity', Number(b.dataset.grav))));
  document.querySelectorAll('[data-adj]').forEach((b) => b.addEventListener('click', () => adjust(Number(b.dataset.adj))));
  $('#n-comment').addEventListener('focus', () => draft && draft.tag && setStep('comment'));

  $('#btn-note').addEventListener('click', () => api.beginNote());
  $('#btn-end').addEventListener('click', () => toggleConfirm(true));
  $('#c-no').addEventListener('click', () => toggleConfirm(false));
  $('#c-yes').addEventListener('click', () => api.endSession());

  $('#m-play').addEventListener('click', () => api.manualClock(tick.running ? 'pause' : 'start'));
  const applySet = () => {
    const t = parseTime($('#m-set').value);
    if (t == null) return $('#m-set').classList.add('invalid');
    $('#m-set').classList.remove('invalid');
    $('#m-set').value = '';
    api.manualClock('set', t);
    $('#m-set').blur();
    api.releaseFocus();
  };
  $('#m-apply').addEventListener('click', applySet);
  $('#m-set').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applySet();
    e.stopPropagation();
  });

  document.addEventListener('keydown', onKey);

  api.onTick(renderTick);
  api.onSessionUpdate((s) => {
    session = s;
    renderSession();
  });
  api.onNewNote(({ gameTime }) => openDraft(gameTime));

  session = await api.getSession();
  renderSession();

  new ResizeObserver(() => api.resizeOverlay($('#root').offsetHeight + 2)).observe($('#root'));
}

// ───────────────────────────── Barre compacte ─────────────────────────────
function renderTick(t) {
  tick = t;
  $('#clock').textContent = fmtTime(t.time);
  const dot = $('#dot');
  dot.className = `dot s-${t.source}${t.running ? ' running' : ''}`;
  const src = $('#src');
  if (t.source === 'live') src.textContent = t.running ? `LoL connecté${t.champion && session && session.mode === 'solo' ? ' · ' + t.champion : ''}` : 'LoL · en pause';
  else if (t.source === 'manual') src.textContent = t.running ? 'Chrono manuel' : 'Chrono manuel · pause';
  else src.textContent = 'Partie non détectée';
  $('#manual').classList.toggle('hidden', t.source === 'live');
  $('#m-play').textContent = t.running ? '⏸ Pause' : '▶ Chrono';
}

function renderSession() {
  if (!session) return;
  $('#count').textContent = session.notes.length;
  const who =
    session.mode === 'team' ? `👥 ${(session.team && session.team.name) || 'Équipe'}` : `👤 ${session.student || 'Solo'}`;
  $('#who').textContent = who;

  // Section joueur (mode équipe uniquement)
  const team = session.mode === 'team';
  document.querySelector('[data-step="player"]').classList.toggle('hidden', !team);
  $('#comment-num').textContent = team ? '4' : '3';
  if (team && !$('#players').childElementCount) {
    const roster = (session.team && session.team.roster) || {};
    $('#players').innerHTML = cfg.roles
      .map(
        (r, i) =>
          `<button class="opt-btn" data-player="${r.id}"><kbd>${i}</kbd><span>${r.label}${
            roster[r.id] ? `<small>${esc(roster[r.id])}</small>` : ''
          }</span></button>`
      )
      .join('');
    document.querySelectorAll('[data-player]').forEach((b) => b.addEventListener('click', () => pick('player', b.dataset.player)));
  }

  const last = [...session.notes].sort((a, b) => b.createdAt - a.createdAt)[0];
  const el = $('#last');
  if (!last) return el.classList.add('hidden');
  const t = tagById[last.tag];
  const g = gravityByLevel[last.gravity];
  el.classList.remove('hidden');
  el.innerHTML = `<span class="last-label">Dernière</span>
    <span class="mono">${fmtTime(last.gameTime)}</span>
    <span style="color:${t.color}">${t.emoji} ${esc(t.label)}</span>
    <span style="color:${g.color}">${'●'.repeat(g.level)}</span>
    <span class="last-comment">${esc(last.comment || '')}</span>
    <button class="undo" title="Supprimer cette note">✕</button>`;
  el.querySelector('.undo').addEventListener('click', () => api.deleteNote(last.id));
}

function toggleConfirm(on) {
  $('#confirm').classList.toggle('hidden', !on);
  if (!on) api.releaseFocus();
}

// ───────────────────────────── Saisie d'une note ─────────────────────────────
function steps() {
  return session && session.mode === 'team' ? ['tag', 'gravity', 'player', 'comment'] : ['tag', 'gravity', 'comment'];
}

function openDraft(gameTime) {
  $('#confirm').classList.add('hidden');
  draft = { gameTime, tag: null, gravity: null, player: null, step: 'tag' };
  $('#n-comment').value = '';
  $('#panel').classList.remove('hidden');
  document.body.classList.add('editing');
  renderDraft();
  window.focus();
  document.activeElement && document.activeElement.blur();
}

function closeDraft() {
  draft = null;
  $('#panel').classList.add('hidden');
  document.body.classList.remove('editing');
  $('#n-comment').blur();
  api.releaseFocus();
}

function setStep(step) {
  draft.step = step;
  renderDraft();
  if (step === 'comment') $('#n-comment').focus();
  else $('#n-comment').blur();
}

function nextStep() {
  const list = steps();
  const next = list.find((s) => s !== 'comment' && draft[s] == null) || 'comment';
  setStep(next);
}

function pick(field, value) {
  if (!draft) return;
  draft[field] = value;
  nextStep();
}

function adjust(delta) {
  if (!draft) return;
  draft.gameTime = Math.max(0, draft.gameTime + delta);
  renderDraft();
}

function renderDraft() {
  if (!draft) return;
  $('#n-time').textContent = fmtTime(draft.gameTime);
  document.querySelectorAll('.section').forEach((s) => {
    s.classList.toggle('current', s.dataset.step === draft.step);
    s.classList.toggle('done', s.dataset.step !== 'comment' && draft[s.dataset.step] != null);
  });
  document.querySelectorAll('[data-tag]').forEach((b) => b.classList.toggle('selected', b.dataset.tag === draft.tag));
  document.querySelectorAll('[data-grav]').forEach((b) => b.classList.toggle('selected', Number(b.dataset.grav) === draft.gravity));
  document.querySelectorAll('[data-player]').forEach((b) => b.classList.toggle('selected', b.dataset.player === draft.player));
}

async function save() {
  if (!draft) return;
  if (!draft.tag) {
    flash('[data-step="tag"]');
    return setStep('tag');
  }
  await api.addNote({
    gameTime: draft.gameTime,
    tag: draft.tag,
    gravity: draft.gravity || 2,
    player: draft.player,
    comment: $('#n-comment').value.trim(),
  });
  closeDraft();
}

function flash(sel) {
  const el = document.querySelector(sel);
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}

function onKey(e) {
  if (!draft) {
    if (e.key === 'Escape' && !$('#confirm').classList.contains('hidden')) toggleConfirm(false);
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    return closeDraft();
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    return save();
  }
  if (draft.step === 'comment') {
    // Retour arrière sur un champ vide = revenir à l'étape précédente
    if (e.key === 'Backspace' && !$('#n-comment').value) {
      e.preventDefault();
      const list = steps();
      setStep(list[list.length - 2]);
    }
    return;
  }

  const d = digitOf(e);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    return adjust(e.key === 'ArrowLeft' ? -5 : 5);
  }
  if (e.key === 'Backspace') {
    e.preventDefault();
    const list = steps();
    const i = list.indexOf(draft.step);
    if (i > 0) {
      const prev = list[i - 1];
      draft[prev] = null;
      setStep(prev);
    }
    return;
  }
  if (d != null) {
    e.preventDefault();
    if (draft.step === 'tag' && d >= 1 && d <= cfg.tags.length) pick('tag', cfg.tags[d - 1].id);
    else if (draft.step === 'gravity' && d >= 1 && d <= 3) pick('gravity', d);
    else if (draft.step === 'player' && d >= 0 && d < cfg.roles.length) pick('player', cfg.roles[d].id);
    return;
  }
  // Une lettre tapée : on passe directement au commentaire (si le tag est choisi).
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && draft.tag) setStep('comment');
}
