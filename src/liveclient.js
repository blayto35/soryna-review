// Client de la "Live Client Data API" officielle de Riot, exposée en local par le
// jeu pendant une partie, un spectate ou un replay : https://127.0.0.1:2999
// Le certificat est auto-signé par Riot, d'où rejectUnauthorized: false
// (la requête ne sort jamais de la machine).
const https = require('https');

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true, maxSockets: 4 });

function get(path, timeout = 900) {
  return new Promise((resolve, reject) => {
    const req = https.get({ host: '127.0.0.1', port: 2999, path, agent, timeout }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

const gameStats = (timeout) => get('/liveclientdata/gamestats', timeout);
const events = () => get('/liveclientdata/eventdata');
const allGameData = () => get('/liveclientdata/allgamedata', 2000);

/** Extrait les infos utiles pour la fiche. */
function extractGameInfo(d) {
  const players = (d.allPlayers || []).map((p) => ({
    name: p.riotId || p.summonerName || '',
    champion: p.championName || '',
    team: p.team || '',
    position: p.position || '',
  }));
  const me = d.activePlayer && (d.activePlayer.riotId || d.activePlayer.summonerName);
  const mine = me ? players.find((p) => p.name === me) : null;
  return {
    gameMode: (d.gameData && d.gameData.gameMode) || '',
    activePlayer: me || '',
    champion: mine ? mine.champion : '',
    players,
  };
}

module.exports = { gameStats, events, allGameData, extractGameInfo };
