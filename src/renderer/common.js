// Petits utilitaires partagés par les deux fenêtres.
window.fmtTime = function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

window.parseTime = function parseTime(str) {
  const m = String(str || '').trim().match(/^(\d{1,3})(?:[:.,h ](\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2] || 0);
};

window.esc = function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
};

// Index d'une touche chiffre, indépendant de la disposition (AZERTY/QWERTY).
window.digitOf = function digitOf(e) {
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  return m ? Number(m[1]) : null;
};
