// Génération du résumé de fin de partie (3 points clés) et du message à envoyer.
const { TAGS, GRAVITIES, ROLES } = require('./constants');

const tagById = Object.fromEntries(TAGS.map((t) => [t.id, t]));
const gravityByLevel = Object.fromEntries(GRAVITIES.map((g) => [g.level, g]));
const roleById = Object.fromEntries(ROLES.map((r) => [r.id, r]));

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function phaseOf(sec) {
  if (sec < 14 * 60) return 'early';
  if (sec < 25 * 60) return 'mid';
  return 'late';
}
const PHASE_LABEL = { early: 'early game', mid: 'mid game', late: 'late game' };

function weight(note) {
  return (gravityByLevel[note.gravity] || gravityByLevel[2]).weight;
}

function playerLabel(fiche, roleId) {
  if (!roleId) return null;
  const role = roleById[roleId];
  if (!role) return null;
  const name = fiche.team && fiche.team.roster && fiche.team.roster[roleId];
  return name ? `${name} (${role.label})` : role.label;
}

/** Regroupe les notes par tag et les classe par importance. */
function rankGroups(notes) {
  const groups = new Map();
  for (const n of notes) {
    if (!tagById[n.tag]) continue;
    if (!groups.has(n.tag)) groups.set(n.tag, { tag: n.tag, notes: [], score: 0, maxGravity: 0 });
    const g = groups.get(n.tag);
    g.notes.push(n);
    g.score += weight(n);
    g.maxGravity = Math.max(g.maxGravity, n.gravity || 2);
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.score - a.score ||
      b.notes.length - a.notes.length ||
      b.maxGravity - a.maxGravity ||
      Math.min(...a.notes.map((n) => n.gameTime)) - Math.min(...b.notes.map((n) => n.gameTime))
  );
}

function describeGroup(fiche, group) {
  const tag = tagById[group.tag];
  const notes = [...group.notes].sort((a, b) => a.gameTime - b.gameTime);
  const count = notes.length;
  const graves = notes.filter((n) => n.gravity === 3).length;

  const parts = [`${count} erreur${count > 1 ? 's' : ''}`];
  if (graves) parts.push(`dont ${graves} grave${graves > 1 ? 's' : ''}`);

  // Phase de jeu dominante
  const phases = {};
  for (const n of notes) phases[phaseOf(n.gameTime)] = (phases[phaseOf(n.gameTime)] || 0) + 1;
  const [topPhase, phaseCount] = Object.entries(phases).sort((a, b) => b[1] - a[1])[0];
  if (count >= 2 && phaseCount / count >= 0.6) parts.push(`surtout en ${PHASE_LABEL[topPhase]}`);

  // Mode équipe : joueurs les plus concernés
  if (fiche.mode === 'team') {
    const byPlayer = {};
    for (const n of notes) if (n.player) byPlayer[n.player] = (byPlayer[n.player] || 0) + weight(n);
    const players = Object.entries(byPlayer)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([id]) => playerLabel(fiche, id))
      .filter(Boolean);
    if (players.length) parts.push(`concerne surtout ${players.join(', ')}`);
  }

  const times = notes.slice(0, 5).map((n) => fmtTime(n.gameTime));
  if (notes.length > 5) times.push('…');

  let text = `${tag.emoji} ${tag.label} — ${parts.join(', ')} (${times.join(', ')}).\n→ ${tag.advice}`;

  // Exemple concret : la note commentée la plus grave
  const example = [...notes]
    .filter((n) => n.comment && n.comment.trim())
    .sort((a, b) => (b.gravity || 0) - (a.gravity || 0) || a.gameTime - b.gameTime)[0];
  if (example) text += `\nEx. à ${fmtTime(example.gameTime)} : « ${example.comment.trim()} »`;
  return text;
}

/** Retourne exactement 3 points clés (texte éditable ensuite par le coach). */
function buildSummary(fiche) {
  const notes = fiche.notes || [];
  const groups = rankGroups(notes);
  const points = groups.slice(0, 3).map((g) => describeGroup(fiche, g));

  if (points.length < 3) {
    const used = new Set(groups.map((g) => g.tag));
    const clean = TAGS.filter((t) => !used.has(t.id)).map((t) => t.label);
    if (notes.length === 0) {
      points.push('✅ Aucune erreur notée sur cette partie : continuer sur cette lancée.');
    } else if (clean.length) {
      points.push(`✅ À garder — rien de notable à reprocher en ${clean.slice(0, 4).join(', ')}.`);
    }
    while (points.length < 3) {
      points.push('✏️ Point libre — à compléter par le coach.');
    }
  }
  return points.slice(0, 3);
}

function ficheTitle(fiche) {
  if (fiche.mode === 'team') return (fiche.team && fiche.team.name) || 'Équipe';
  return fiche.student || 'Joueur';
}

/** Message prêt à copier-coller (Discord, WhatsApp…). */
function formatShare(fiche) {
  const date = new Date(fiche.createdAt).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const info = [];
  const gi = fiche.gameInfo || {};
  if (gi.champion && fiche.mode !== 'team') info.push(gi.champion);
  if (gi.result) info.push(gi.result === 'Win' ? 'Victoire' : gi.result === 'Lose' ? 'Défaite' : gi.result);
  if (fiche.duration) info.push(fmtTime(fiche.duration));
  if (fiche.context) info.push(fiche.context);

  const points = fiche.summary && fiche.summary.length ? fiche.summary : buildSummary(fiche);
  const lines = [
    `**Soryna Review — ${ficheTitle(fiche)}** · ${date}${info.length ? ' · ' + info.join(' · ') : ''}`,
    '',
    '**Les 3 points clés de la game :**',
    ...points.map((p, i) => `**${i + 1}.** ${p.trim()}`),
  ];
  return lines.join('\n');
}

/** Détail complet des notes (pour un envoi plus long). */
function formatDetail(fiche) {
  const notes = [...(fiche.notes || [])].sort((a, b) => a.gameTime - b.gameTime);
  const lines = [formatShare(fiche), '', '**Détail des notes :**'];
  for (const n of notes) {
    const tag = tagById[n.tag];
    const g = gravityByLevel[n.gravity];
    const who = fiche.mode === 'team' && n.player ? ` [${playerLabel(fiche, n.player)}]` : '';
    lines.push(
      `\`${fmtTime(n.gameTime)}\` ${tag ? tag.emoji + ' ' + tag.label : n.tag} (${g ? g.label : '?'})${who}${
        n.comment ? ' — ' + n.comment : ''
      }`
    );
  }
  return lines.join('\n');
}

module.exports = { buildSummary, formatShare, formatDetail, fmtTime, ficheTitle };
