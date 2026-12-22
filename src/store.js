// Stockage local des fiches (JSON dans le dossier de données de l'application).
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let file = null;
let data = null;

function load() {
  if (data) return data;
  file = path.join(app.getPath('userData'), 'soryna-data.json');
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT' && fs.existsSync(file)) {
      // Fichier corrompu : on le garde de côté plutôt que de l'écraser.
      fs.copyFileSync(file, `${file}.corrompu-${Date.now()}`);
    }
    data = {};
  }
  data.version = 1;
  data.fiches = Array.isArray(data.fiches) ? data.fiches : [];
  data.settings = data.settings || {};
  return data;
}

function persist() {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function listFiches() {
  return [...load().fiches].sort((a, b) => b.createdAt - a.createdAt);
}

function getFiche(id) {
  return load().fiches.find((f) => f.id === id) || null;
}

function upsertFiche(fiche) {
  const d = load();
  const i = d.fiches.findIndex((f) => f.id === fiche.id);
  if (i >= 0) d.fiches[i] = fiche;
  else d.fiches.push(fiche);
  persist();
  return fiche;
}

function deleteFiche(id) {
  const d = load();
  d.fiches = d.fiches.filter((f) => f.id !== id);
  persist();
}

function getSettings() {
  return { ...load().settings };
}

function setSettings(patch) {
  const d = load();
  d.settings = { ...d.settings, ...patch };
  persist();
  return d.settings;
}

module.exports = { listFiches, getFiche, upsertFiche, deleteFiche, getSettings, setSettings };
