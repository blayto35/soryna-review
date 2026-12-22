// Simule l'API Live Client de LoL (https://127.0.0.1:2999) pour tester sans le jeu.
//   npm run mock-lol            → partie qui démarre à 00:00 et se termine après 90 s
//   npm run mock-lol -- 600 30  → démarre à 10:00, se termine après 30 s
const https = require('https');
const selfsigned = require('selfsigned');

const startAt = Number(process.argv[2] || 0);
const endAfter = Number(process.argv[3] || 90);
const t0 = Date.now();
const gameTime = () => startAt + (Date.now() - t0) / 1000;
const ended = () => (Date.now() - t0) / 1000 >= endAfter;

const players = [
  ['Kayn0#EUW', 'Ahri', 'ORDER'], ['Vex#EUW', 'LeeSin', 'ORDER'], ['Rok#EUW', 'Garen', 'ORDER'],
  ['Lumi#EUW', 'Jinx', 'ORDER'], ['Pap#EUW', 'Thresh', 'ORDER'], ['Foe#EUW', 'Syndra', 'CHAOS'],
].map(([riotId, championName, team]) => ({ riotId, championName, team, position: '' }));

(async () => {
  const pems = await selfsigned.generate([{ name: 'commonName', value: '127.0.0.1' }], { days: 1 });
  https
    .createServer({ key: pems.private, cert: pems.cert }, (req, res) => {
      const send = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/liveclientdata/gamestats')) return send({ gameTime: gameTime(), gameMode: 'CLASSIC' });
      if (req.url.startsWith('/liveclientdata/eventdata'))
        return send({ Events: ended() ? [{ EventName: 'GameEnd', Result: 'Win' }] : [{ EventName: 'GameStart' }] });
      if (req.url.startsWith('/liveclientdata/allgamedata'))
        return send({ activePlayer: { riotId: 'Kayn0#EUW' }, allPlayers: players, gameData: { gameMode: 'CLASSIC' } });
      res.writeHead(404); res.end();
    })
    .listen(2999, '127.0.0.1', () => console.log(`Faux LoL sur https://127.0.0.1:2999 — début ${startAt}s, fin dans ${endAfter}s`));
})();
