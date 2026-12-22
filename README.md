# Soryna Review

*par Blayto* — application de la gamme Soryna (charte commune dans [brand/](brand/), accent cyan `#22D3EE`).

Outil de coaching League of Legends pour Windows : un overlay au-dessus de la game pour noter les erreurs avec le timing exact, puis un résumé en 3 points clés à envoyer aux élèves.

## Télécharger

Site : https://blayto35.github.io/soryna-review/ — ou directement dans les [Releases](https://github.com/blayto35/soryna-review/releases/latest) :
- `SorynaReview-Setup.exe` : l'installeur
- `SorynaReview-Portable.exe` : la version portable, sans installation

## Publier une nouvelle version

Les `.exe` sont compilés automatiquement sur Windows par GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) :

```bash
npm version patch        # 1.0.0 → 1.0.1, crée le tag v1.0.1
git push --follow-tags   # lance la compilation et crée la Release
```

Le site (`site/`) est republié sur GitHub Pages à chaque push qui le modifie. Ses boutons pointent toujours vers la dernière Release.

Pour lancer l'appli en local sans compiler : `npm install` puis `npm start`.

## Utilisation

1. **Au lancement**, choisis le mode : **Solo** (un élève) ou **Équipe** (5 joueurs, erreurs attribuées par rôle).
2. **Lancer** : saisis l'élève ou l'équipe, puis l'overlay s'affiche par-dessus le jeu.
   ⚠️ LoL doit être en mode **Sans bordure** (Paramètres › Vidéo › Mode fenêtre). En plein écran exclusif, aucun overlay ne peut s'afficher.
3. **Noter une erreur** : `Alt+N` (le timing est capturé à l'instant de l'appui), puis :
   - `1`–`8` : tag (Wave, Vision, Trade, Macro, Teamfight, Placement, Objectifs, Mental/Comms)
   - `1`–`3` : gravité (Mineure, Moyenne, Grave)
   - `0`–`5` : joueur, en mode Équipe seulement (Équipe, Top, Jungle, Mid, ADC, Support)
   - commentaire facultatif, puis `Entrée`. Le focus revient au jeu.
   - `Échap` annule, `⌫` revient à l'étape précédente, `←`/`→` décale le timing de 5 s.
4. `Alt+H` masque ou affiche l'overlay.
5. **Fin de partie** : elle est détectée automatiquement (ou bouton ⏹). La fiche s'ouvre avec les 3 points clés : tu peux les modifier, puis **Copier pour les élèves** (format Discord).

### Timing
Le temps de jeu est lu dans l'API officielle locale de Riot (`https://127.0.0.1:2999`), disponible en partie, en spectate et en replay. Sans partie détectée (VOD YouTube, Twitch…), l'overlay propose un **chrono manuel** que tu peux régler (`mm:ss`) pour le caler sur la vidéo.

### Données
Les fiches sont enregistrées dans `%APPDATA%\Soryna Review\soryna-data.json`.

### Personnaliser
Les tags, conseils, gravités et raccourcis se trouvent dans `src/constants.js`.

## Développement
- `npm test` : tests du générateur de résumé
- `npm run mock-lol -- 600 60` : simule une partie LoL (début à 10:00, fin au bout de 60 s) pour tester l'overlay sans le jeu
