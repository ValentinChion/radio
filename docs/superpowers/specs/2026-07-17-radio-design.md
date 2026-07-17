# radio — design

**Date** : 2026-07-17
**Statut** : design validé, implémentation à planifier

---

## Le problème

Le rappel Dantotsu se déclenche. Page blanche.

Ce n'est pas un problème de discipline ni de rappel — le rappel existe déjà (brain) et
fonctionne. Le problème est la **matière** : la friction a eu lieu il y a trois jours, et
la mémoire a effacé la lutte. Un problème résolu ne ressemble plus à un problème. Au
moment où il faudrait réfléchir, il n'y a plus rien à quoi réfléchir.

Conséquence : les occasions d'amélioration continue passent, une par une, sans jamais
être saisies.

## L'insight

**Les transcripts Claude Code enregistrent déjà la lutte.**

Pas ce qui a été fait — ce qui a *mal* tourné. Les trois tentatives avant la bonne. Les
quarante minutes à tourner en rond. L'impasse dont on est ressorti. Le contournement
qu'on a accepté faute de mieux.

Rien d'autre ne détient ça :

- l'historique shell est une liste de commandes, sans intention, sans issue, sans échec ;
- l'historique git est *pire* : un commit est l'histoire **après** nettoyage, c'est-à-dire
  exactement la preuve dont on a besoin, détruite.

La friction est déjà écrite. Elle est simplement invisible. `radio` la révèle — au sens
radiographique : l'image est intégralement présente sur le film, latente ; le révélateur
ne fait que la rendre visible.

301 transcripts sur disque à ce jour, dont 99 contiennent des erreurs d'outil (321
occurrences), tous horodatés. La matière existe.

## Non-objectifs

- **`radio` ne parle pas à brain.** brain rappelle, `radio` répond à « à propos de quoi ? ».
  L'intégration, c'est l'humain. Pas de `brain add`, pas de couplage, pas de couture.
- **Pas de panneau permanent.** Un affichage passif toujours visible devient papier peint
  en trois jours. `radio` s'ouvre, il ne squatte pas un split.
- **Pas de clé API.** Voir « Garde-fous ».
- **Pas de rappel, pas de notification.** brain le fait déjà.

## Principe directeur — le tableau n'est jamais vide

Correction fondamentale, issue du kaizen : **il y a toujours du gâchis.** Si on n'en voit
pas, c'est qu'on a cessé de voir.

Donc :

- **Classer, ne pas filtrer.** Aucun seuil produisant du silence. Il y a toujours un
  « pire moment de la semaine », même bénin. `radio` affiche toujours le top N.

  > Précision, parce que les deux se confondent facilement : le seul « seuil » du système
  > est un **rang** (top N), jamais une **note plancher** (`score > X`). Une semaine molle
  > remplit quand même les N places avec de la friction plus subtile. Le seul cas où le
  > tableau est vide, c'est zéro friction détectée — et ce cas se lit *« cherche mieux »*,
  > pas *« bravo »*. Les réglages de coût évoqués dans « Garde-fous » bougent **N**, pas un
  > plancher : le tableau reste plein, il est juste plus court.
- **« Rien détecté » est un constat sur l'outil, pas sur l'utilisateur.** Le message honnête
  est *« aucune occasion détectée — elle est cachée, creuse »*. Jamais *« semaine propre,
  bravo »*. Ce second message est un mensonge confortable, et il pourrirait la crédibilité
  de l'outil en une semaine.
- Corollaire : pas de « semaine calme = rien à faire ». L'amélioration est quotidienne.

## Architecture

Deux commandes, un seul binaire. Aucun processus résident.

### `radio sync` — la sonde

Lancé **toutes les heures par launchd** (natif macOS : un plist, zéro code de daemon,
zéro bug de cycle de vie).

1. **Watermark.** Scan de `~/.claude/projects/**/*.jsonl`, ne traite que ce qui a changé
   depuis le dernier passage. Idempotent, insensible aux crashs, ne peut pas rater une
   session — parce qu'il ne dépend pas qu'on le *prévienne*.

   > Un hook `SessionEnd` a été envisagé et écarté : il n'est **pas garanti** en cas de
   > kill ou de crash (fermeture de fenêtre de terminal), et il se déclenche sur `/clear`,
   > donc en plein travail. Les transcripts, eux, sont sur disque quoi qu'il arrive. Une
   > sonnette peu fiable est pire qu'aller relever la boîte aux lettres.

2. **Heuristiques structurelles — gratuites, déterministes, sans modèle.** La friction a
   une signature dans le JSONL :
   - grappes de `tool_result` avec `is_error: true` (concentration dans le temps et sur un
     même fichier) ;
   - *thrash* : même fichier édité N fois d'affilée ;
   - boucles de retry : commandes bash quasi identiques rejouées avec de petites mutations ;
   - tourner en rond : longue série de tours sans qu'aucun fichier ne change réellement ;
   - corrections : relance utilisateur immédiatement après un tour assistant (il a fallu
     redresser).

   Ces heuristiques **classent tout**, sans seuil de silence.

3. **Fenêtrage.** Une heuristique ne dit pas seulement *qu'*il y a eu friction : elle
   isole la **fenêtre** — les 40 minutes, les 17 erreurs, le fichier concerné. On extrait
   quelques centaines de lignes, pas une session de 100k tokens.

4. **Articulation — un appel modèle par candidat retenu.**

   ```
   claude --bare -p --model haiku --allowedTools "" --max-turns 1 --output-format json
   ```

   Le modèle reçoit **la fenêtre seule**, et rend :
   - une **classification** : `dantotsu` (matière à réflexion) ou `amélioration` (chose
     concrète à corriger/apprendre) — c'est lui qui tranche, pas l'utilisateur ;
   - **une ligne**, un déclencheur de mémoire, pas un rapport.

   Exemple : `Dantotsu : la garde de resize Ink — 40 min, 17 erreurs, mardi`

   La ligne suffit : on la lit, tout revient. Ce qui manquait au moment du rappel, ce
   n'était pas le transcript, c'était **le crochet dans sa propre mémoire**.

5. **Détection de récurrence.** Une friction déjà vue a une signature (même fichier, même
   forme d'erreur, même boucle). `sync` la marque comme **récurrente** — c'est la donnée
   centrale du jeu (voir plus bas).

### `radio` — la consultation

Un TUI. On l'ouvre quand on veut de la matière. Il montre le tableau : les occasions de la
semaine, classées. On lit, on choisit, on va faire son Dantotsu. Les reçus complets
(extrait de transcript, grappe d'erreurs, durée) sont accessibles à la demande, quand une
ligne ne suffit pas à réveiller le souvenir.

## Le jeu

Ce n'est pas de la décoration posée sur la partie utile. **C'est ce qui fait qu'on ouvre
l'outil** — et un outil qu'on n'ouvre pas vaut zéro, quelle que soit la qualité de la sonde.
(Précédent à ne pas répéter : `/stats` dans brain, bien conçu, jamais consulté.)

### La mécanique : trier de la matière qui pourrit

- **Les cartes arrivent du travail réel.** Impossible à farmer : le dénominateur est sa
  propre friction.
- **Les cartes pourrissent — honnêtement.** Un Dantotsu sur un truc d'il y a trois semaines
  ne vaut *rien* : c'est oublié, la leçon est éventée. La péremption n'est pas une minuterie
  artificielle pour mettre la pression, c'est **littéralement ce qui arrive à la mémoire**.
  Le jeu ne fait que montrer la vérité. (Même intuition que la péremption des notes dans
  brain — pin / keep / sweep.)
- **On ne peut pas tout faire.** Cinq frictions, un vendredi. Rareté réelle.
- **Donc on choisit.** ← C'est la décision intéressante. Elle est dans la **dépense**, pas
  dans le gain.

### Le score : les leçons qui tiennent

Le XP naïf (un point par conversion) est **à l'envers** et doit être refusé :

- semaine A : 10 frictions, 8 Dantotsus → 8 XP 🎉
- semaine B : 0 friction, parce que les Dantotsus passés ont marché → 0 XP 💀

La semaine B est l'objectif. Un score qui paie la souffrance et ne rend rien à la
compétence pointe dans le mauvais sens. (Note : sous le principe directeur ci-dessus, la
semaine B n'existe pas vraiment — mais l'incitation resterait fausse, et c'est ça le
défaut.)

Le seul signal honnête : **est-ce que la même friction revient ?**

| Situation | Score |
|---|---|
| Friction nouvelle | Neutre. Matière fraîche, on travaille sur du dur. |
| Convertie, ne revient jamais | **XP.** La leçon a tenu. C'est tout le but. |
| Convertie, revient quand même | Perte. Le Dantotsu n'a pas pris — information réelle et utile sur la qualité de sa propre réflexion. |
| Pourrie sans conversion | Perte, silencieuse, sans accusation. |

**Le XP est un compteur de leçons qui ont tenu.** Il ne monte que quand on est réellement
devenu meilleur, il ne se farme pas en souffrant, et il ne récompense pas la détection
(c'est l'outil qui détecte, pas l'humain).

Pas de badges, pas de streak, pas de niveaux. La rareté et la péremption suffisent.

### Ton

La pourriture se lit comme une **perte**, jamais comme une **accusation**. Cendre,
estompage, disparition — pas de « ÉCHEC » rouge.

## Données

`~/.radio/` — JSON à plat, même philosophie que `~/.brain/`.

- `watermark.json` — dernier passage de `sync` (par fichier/offset).
- `cards.json` — les cartes : id, fenêtre source (chemin transcript + bornes), signature,
  classification, ligne articulée, `createdAt`, `doneAt`, récurrence.
- `journal.jsonl` — append-only, événements (`found` | `done` | `rotted` | `recurred`).
  Même leçon que brain : l'historique doit survivre à la suppression des cartes.

Surchargeable par `RADIO_DIR` (calque de `BRAIN_DIR`).

## Garde-fous

- **Refuser de tourner si `ANTHROPIC_API_KEY` est défini.** Les docs sont explicites : en
  mode `-p`, la clé est **toujours** utilisée quand elle est présente. `radio` basculerait
  silencieusement en facturation au token — exactement ce qu'on veut éviter, sans aucun
  signal visible. Un `unset` ou un refus net : c'est la différence entre « gratuit » et une
  facture surprise.
- **Auth abonnement.** `claude -p` utilise le login Claude Code existant (Max). La dépense
  est en **quota rate-limit** (fenêtre glissante 5 h, partagée avec les sessions
  interactives), pas en euros.
- **`--output-format json`** expose `total_cost_usd` : `radio` logge ce qu'il consomme même
  sous abonnement.
- **Le fenêtrage est le vrai garde-fou de coût.** Quelques centaines de lignes par appel,
  pas une session entière. Si ça dérape un jour, on baisse **N** (le nombre de cartes
  articulées par passage) et rien d'autre ne change — le tableau reste plein, juste plus
  court. Jamais de note plancher : voir « Principe directeur ».

## Décisions notables

**1. `radio` est séparé de brain, et ne lui parle pas.**
Historique : on a d'abord conçu `brain add` pour que `radio` dépose des tâches. Abandonné —
ça résolvait le problème du *rappel*, qui est déjà résolu. Le manque, c'est la matière.
brain rappelle, `radio` répond « à propos de quoi ». L'humain fait la jointure.

À noter, parce que c'est réellement discutable : `Item.source` existe déjà dans brain, et
brain ingère déjà des données externes (Azure DevOps, Google Calendar). L'argument « ça
briserait la pureté de brain » est **faux** et a été retiré. Les vraies raisons de la
séparation :
- toutes les intégrations de brain sont des **affichages** ; `radio` **produit** ;
- brain est instantané et sans dépendance runtime ; `radio` est lent et appelle un modèle ;
- brain redémarre sans arrêt — un appel modèle près de son démarrage est une fuite de quota.

**2. Watermark, pas de hook.** Voir `radio sync`, étape 1.

**3. Heuristiques pour trouver, modèle pour écrire.** La détection doit être fiable, donc
elle ne doit pas pouvoir échouer pour raison de coût. Le jugement ne sert qu'à formuler.

**4. Pas de panneau toujours ouvert.** Un affichage en lecture seule devient invisible, et
n'a pas de notion de clôture (fait / pas fait) — or la clôture est nécessaire au score. Le
reconstruire reviendrait à reconstruire brain, à côté de brain, en moins bien.

**5. Le nom.** `radio` au sens *radiographie* : l'image est déjà là, latente, invisible. Le
candidat retenu un temps était `sonar` (sonde active, « pas de contact » ≠ « rien à
signaler »). `radio` perd cette propriété dans le nom — elle est donc déplacée dans la
copie de l'interface (voir « Principe directeur »). npm : `radio` est squatté (0.0.0),
`radio-tui` est libre → paquet `radio-tui`, binaire `radio`, calqué sur `brain-tui` / `brain`.

## Risques

- **Le modèle économique repose sur une décision suspendue.** Anthropic avait prévu de
  sortir l'usage `-p`/SDK de la facturation par abonnement, et a **suspendu** (juin 2026,
  toujours suspendu). Si ça reprend, `radio` a besoin d'une clé API ou meurt. Mitigation :
  le volume d'appels visé (une poignée par jour, fenêtrés) survit aux deux régimes. Raison
  supplémentaire de **ne pas** se mettre à appeler le modèle par session.
- **Qualité des heuristiques.** Si elles remontent du bruit, le tableau devient du bruit et
  l'outil meurt. À valider sur les 301 transcripts existants **avant** d'écrire le TUI.
- **Format des transcripts.** Non documenté publiquement, susceptible de bouger. Le parsing
  doit dégrader proprement (ignorer ce qu'on ne comprend pas), jamais planter.
- **Collision de marque.** SonarQube/SonarSource occupe l'espace « outil dev » — sans objet
  ici puisqu'on prend `radio`, mais à garder en tête si le nom rebouge.

## Tests

Conventions brain (`standards/ink.md`) reprises : **logique pure dans `src/core/`, `.tsx`
mince**. Si une logique mérite un test, elle appartient à un module pur.

- `core/heuristics.ts` — cœur du sujet, testé sur des fixtures de transcripts réels
  extraits des 301 disponibles. Les cas : grappe d'erreurs, thrash, retry, tour en rond,
  correction, et un transcript sans friction notable (doit quand même classer, pas taire).
- `core/watermark.ts` — idempotence : deux passages consécutifs ne produisent aucun
  doublon ; un fichier tronqué/modifié est retraité correctement.
- `core/recurrence.ts` — deux frictions de même signature à deux semaines d'écart sont
  reliées.
- `core/score.ts` — la table du score, y compris le cas « convertie mais revenue ».
- TUI : quelques interactions de fumée, pas plus.

## Ordre d'implémentation suggéré

1. `core/watermark.ts` + parsing tolérant des transcripts.
2. `core/heuristics.ts` — **valider sur les 301 transcripts avant d'aller plus loin.**
   C'est le point de non-retour du projet : si la détection est du bruit, tout le reste est
   inutile.
3. `core/articulate.ts` — l'appel `claude -p`, fenêtré, avec le garde-fou `ANTHROPIC_API_KEY`.
4. `core/recurrence.ts` + `core/score.ts`.
5. Le TUI.
6. Le plist launchd.
