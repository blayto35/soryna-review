// Données de référence partagées par le processus principal et les fenêtres.
// Pour ajouter / renommer un tag, il suffit de modifier cette liste
// (les touches 1..8 de l'overlay suivent l'ordre du tableau).

const TAGS = [
  {
    id: 'wave',
    label: 'Wave',
    emoji: '🌊',
    color: '#38bdf8',
    advice: "Regarder l'état de la vague avant chaque back, roam ou trade (freeze, slow push, crash).",
  },
  {
    id: 'vision',
    label: 'Vision',
    emoji: '👁️',
    color: '#a78bfa',
    advice: 'Poser la vision avant les objectifs et sur les zones de passage, pas après le danger.',
  },
  {
    id: 'trade',
    label: 'Trade',
    emoji: '⚔️',
    color: '#f87171',
    advice: "Trader quand l'adversaire last-hit ou utilise un sort clé, en respectant ses cooldowns et la vague.",
  },
  {
    id: 'macro',
    label: 'Macro',
    emoji: '🗺️',
    color: '#34d399',
    advice: 'Anticiper le prochain objectif 60 à 90 s à l’avance et jouer avec les timers.',
  },
  {
    id: 'teamfight',
    label: 'Teamfight',
    emoji: '💥',
    color: '#fb923c',
    advice: "Jouer son rôle dans le fight : attendre l'engage clé, cibler la bonne menace.",
  },
  {
    id: 'placement',
    label: 'Placement',
    emoji: '📍',
    color: '#f472b6',
    advice: 'Se placer en fonction des menaces non visibles et garder une sortie.',
  },
  {
    id: 'objectifs',
    label: 'Objectifs',
    emoji: '🐉',
    color: '#facc15',
    advice: "Préparer l'objectif : prio de lane, vision, resets synchronisés avant le spawn.",
  },
  {
    id: 'mental',
    label: 'Mental/Comms',
    emoji: '🧠',
    color: '#94a3b8',
    advice: 'Communiquer les infos utiles (timers, flashs, intentions) et rester focus sur le plan.',
  },
];

const GRAVITIES = [
  { level: 1, label: 'Mineure', color: '#facc15', weight: 1 },
  { level: 2, label: 'Moyenne', color: '#fb923c', weight: 2 },
  { level: 3, label: 'Grave', color: '#ef4444', weight: 4 },
];

// Mode Équipe : touche 0 = toute l'équipe, 1..5 = rôles.
const ROLES = [
  { id: 'team', label: 'Équipe' },
  { id: 'top', label: 'Top' },
  { id: 'jungle', label: 'Jungle' },
  { id: 'mid', label: 'Mid' },
  { id: 'adc', label: 'ADC' },
  { id: 'support', label: 'Support' },
];

const HOTKEYS = {
  note: 'Alt+N', // nouvelle note (capture le timing immédiatement)
  toggle: 'Alt+H', // masquer / afficher l'overlay
};

// Délai (s) sans réponse de l'API LoL, après avoir été connecté, avant de
// considérer que la partie est fermée et de terminer la review.
const DISCONNECT_END_DELAY = 15;

module.exports = { TAGS, GRAVITIES, ROLES, HOTKEYS, DISCONNECT_END_DELAY };
