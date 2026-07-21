# radio — spec d'implémentation

**Date** : 2026-07-17
**Statut** : socle de détection en cours, validé sur transcripts réels ; TUI à venir
**Suite de** : `2026-07-17-radio-design.md` (le design reste la référence pour le *pourquoi* ;
ce document porte l'*état* et les décisions prises pendant l'implémentation)

---

## Où on en est

Le point de non-retour du projet — *« valider les heuristiques sur les vrais transcripts
avant tout le reste »* — est **franchi**. La détection tient. Ce qui suit est construit et,
sauf mention, testé.

### Construit

- **`src/core/transcript.ts`** — lecture tolérante de `~/.claude/projects/**/*.jsonl`.
  Ignore toute ligne qu'il ne comprend pas, ne lève jamais. Écarte les sidechains
  (sous-agents). Expose `parseTranscript`, `readTranscript`, `listTranscripts`, et les
  types `Turn` / `ToolUse` / `ToolResult`. `RADIO_PROJECTS` surcharge le chemin.
- **`src/core/heuristics.ts`** — les cinq détecteurs initiaux (`errors`, `thrash`, `retry`,
  `spinning`, `correction`), plus `detect()`, `window()`, et l'objet `WEIGHTS` calibré à la
  main. **À faire évoluer** — voir « Réorientation » plus bas.
- **`src/core/render.ts`** — rendu compact d'une suite de tours en texte. **Testé**
  (`test/render.test.ts`). Un seul format pour trois usages : reçu du TUI, fenêtre pour le
  modèle, entrée de l'audit. Garde l'intention (prose, fichier, commande, erreurs), jette le
  volume (contenus, sorties d'outil réussies). C'est ce qui rend l'appel modèle bon marché.
- **`scripts/`** — **échafaudage, pas le produit.** `validate.ts` (classe les 89
  transcripts), `audit.ts` (sélection stratifiée de l'échantillon), `audit-run.ts` (passage
  Sonnet). Ils ont dé-risqué la prémisse ; ils ne shippent pas tels quels.

### Corrections au design

- **89 sessions, pas 301.** Les 213 fichiers `.jsonl` supplémentaires sont des transcripts
  de sous-agents (dossiers `**/subagents/`), exclus par design. Le vrai dénominateur est 89.
- La commande d'articulation du design écrit `claude --bare -p …`. `--bare` n'est pas confirmé
  sur le CLI installé ; l'invocation qui marche est
  `claude -p --model <m> --allowed-tools "" --max-turns 1`, entrée sur stdin.

---

## Ce que l'audit a établi (le résultat central de cette session)

On a passé un échantillon **choisi, pas aléatoire** (14 sessions, stratifiées sur un 2×2
`lutte × matière`, en visant la case « beaucoup de matière / peu de lutte » — l'angle mort)
à Sonnet, avec la question : *« indépendamment de la douceur du parcours, y a-t-il matière à
rétrospective, et quelle signature structurelle a-t-elle laissée ? »*. Résultats bruts dans
`scripts/audit-results.txt`.

### 1. L'angle mort est réel et massif

**14 sessions sur 14** contenaient de la matière à rétrospective que les cinq détecteurs
initiaux classent *bas*. Confirmé : la friction de fond existe indépendamment de la lutte —
un bug résolu proprement dont la vraie leçon est « pourquoi il existait ».

### 2. La signature dominante n'est pas la lutte-machine, c'est **la réaction humaine**

Le design pariait sur erreurs / thrash / tourner-en-rond. L'audit montre que le signal le
plus récurrent et le plus portable, c'est **tes propres tours** : tu doutes, tu questionnes,
tu corriges, tu rejettes.

| Signature | ~Sessions | Détectable à bas coût |
|---|---|---|
| L'utilisateur questionne / doute / corrige (« pourquoi ? », « t'es sûr ? », « j'ai oublié », « recommence ») | 7 | **Oui** — contenu des tours user |
| L'utilisateur rejette / interrompt un appel d'outil (« STOP ») | 3 | **Oui** — `tool_result` de rejet, très net |
| Le problème surgit **après** un "Done" (émerge à l'usage) | 2 | Oui — problème user après complétion |
| Le périmètre gonfle en route (specs au goutte-à-goutte) | 3 | Moyen — rafales de petites demandes / `AskUserQuestion` en série |
| **Aucune signature — purement sémantique** | 2 | **Non** |

Point décisif : **ça généralise au-delà du code.** Deux sessions n'éditaient rien (un
entretien technique évalué, une analyse NPS) et la friction était pile dans le « tu es sûr ? »
répété. C'est la réponse à *« et les frictions qui ne sont pas liées à l'usage de l'IA ? »* :
elles se lisent dans la manière dont l'humain pousse en arrière.

### 3. Un résidu ~15 % est vraiment invisible

Asymétrie frontend/backend d'un clamp, self-test qui passe mais rate le cas limite réel :
**aucun filet bon marché** ne les attrape. C'est le job de l'audit (Sonnet occasionnel), pas
de la sonde horaire.

---

## Réorientation de la détection

Suite au point 2, faire évoluer `heuristics.ts` — chaque ajout à quelques lignes,
déterministe, **re-validé sur les 89 transcripts** avant de continuer :

1. **Généraliser `correction` → `doute`.** Détecter les tours user par *contenu*
   (questions « pourquoi / why / (es-tu|t'es) sûr », corrections « en fait / non / j'ai
   oublié / recommence »), pas seulement par le timing d'une reprise en main. Plus gros ROI.
2. **Sortir `rejet` de `errors`.** Un « the user doesn't want to proceed » n'est pas une
   panne d'outil, c'est un signal fort aujourd'hui noyé dans les erreurs techniques.
3. **Ajouter `surgit-à-l'usage`.** Problème soulevé par l'utilisateur après un tour de
   complétion de l'assistant.

Ces signaux **classent**, ils ne filtrent pas (principe directeur inchangé : rang, jamais
note plancher).

---

## Décisions d'architecture prises cette session

**A. Pas d'heuristiques auto-modifiantes.** Idée écartée : une commande où un modèle réécrit
les détecteurs/poids (même « seulement quand la qualité chute »). Ça détruit les quatre
propriétés qui font la valeur de la détection : déterminisme, auditabilité, gratuité,
testabilité. La détection doit rester du code écrit à la main, versionné, testé. Le modèle
*diagnostique*, il n'écrit jamais le code qui tourne toutes les heures.

**B. `radio audit` + recall@N à la place.** La boucle correcte et paresseuse :
`radio audit` (Sonnet sur les sessions récentes) **propose** ce que les heuristiques ratent ;
l'humain **promeut** ça en détecteur (quelques lignes, testées). L'audit imprime une stat de
santé — **recall@N** = part de la matière trouvée par le modèle que les heuristiques ont
classée dans le top N. « Les heuristiques prennent la poussière » devient un *nombre qu'on lit
sur un rapport*, pas une machine autonome à surveiller. Le résidu sémantique du point 3
ci-dessus est exactement ce que recall@N mesure.

**C. Commandes headless *produisent*, le TUI *consomme*.** Le clivage n'est pas « CLI vs
TUI », c'est headless vs interactif, et launchd le force : `sync` tourne sans humain ni
terminal, il ne *peut pas* vivre dans un TUI. Donc :

| | rôle | surface |
|---|---|---|
| `radio sync` | sonde headless horaire (launchd) | commande — produit les cartes |
| `radio` | consultation : tableau, cartes, reçus, score, santé | **le TUI** — toutes les vues ici |
| audit | check de recall, occasionnel, lent, coûteux | script/commande qui **écrit un rapport** que le TUI lit |

Un seul binaire (`bin: radio`), un `argv` : sans argument → TUI, `sync` → chemin headless
(calqué sur `brain`). **Pas de zoo de sous-commandes** pour ce qu'on consulte — ce sont des
vues du TUI. Et on ne fait jamais attendre l'humain derrière une touche sur un job de 3 min
qui brûle du quota : l'audit tourne comme commande, le TUI n'affiche que son dernier rapport.

**D. Garde-fou clé API confirmé.** `ANTHROPIC_API_KEY` défini ⇒ refus (déjà en place dans
`audit-run.ts`, à reprendre dans `core/articulate.ts`). Auth par abonnement Max vérifiée : le
CLI local n'a pas de clé, `claude -p` passe bien par le login.

---

## Ordre d'implémentation révisé

1. **Heuristiques v2** — ajouter `doute`, `rejet`, `surgit-à-l'usage` (Réorientation
   ci-dessus). Re-valider sur les 89 transcripts. ← *prochaine étape*
2. **Tests des purs** (design §Tests) : `heuristics.ts` sur fixtures réelles (un cas par
   forme + une session « sans friction notable » qui doit quand même classer), `watermark.ts`
   (idempotence), `recurrence.ts`, `score.ts` (table complète, dont « convertie mais revenue »).
3. **`core/watermark.ts`** — scan incrémental, insensible aux crashs.
4. **`core/articulate.ts`** — `claude -p` fenêtré, garde-fou clé API, classification
   `dantotsu` / `amélioration` + une ligne. Réutilise `render.ts`.
5. **`core/recurrence.ts`** + **`core/score.ts`** — XP = leçons qui tiennent (design §Le jeu).
6. **`radio audit`** — recall@N, écrit un rapport que le TUI lira. Réutilise `render.ts` +
   `audit-run.ts`.
7. **Le TUI** — vues : tableau, reçus (via `render.ts`), score, santé (lit le rapport
   d'audit). Conventions `brain/standards/ink.md` : logique pure dans `core/`, `.tsx` mince.
8. **Le plist launchd** pour `radio sync`.

## Données (inchangé, rappel)

`~/.radio/` — JSON à plat (`RADIO_DIR` surcharge) : `watermark.json`, `cards.json`,
`journal.jsonl` (append-only : `found` | `done` | `rotted` | `recurred`). Le rapport d'audit
le plus récent s'y range aussi, pour que le TUI le lise sans relancer le job.
