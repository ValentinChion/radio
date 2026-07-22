# radio — la vue « révélation » (brouillon de dantotsu en direct)

**Date** : 2026-07-21
**Statut** : implémenté (`core/claude.ts`, `core/dantotsu.ts`, `core/present.ts`,
`ui/app.tsx`, `cli.ts`), testé
**Suite de** : `2026-07-17-radio-design.md`, `2026-07-21-radio-score.md`

> Note d'implémentation : l'en-tête déterministe est émis dès le départ (structure
> immédiate), donc la phase visible passe vite en `rédaction` ; le spinner couvre
> le thinking du modèle (~20-30 s sur les cartes complexes) avant que le corps ne
> se grave. Conforme à Q3-A — pas d'écran mort.

## Le problème

`b` lance un brouillon de dantotsu. Aujourd'hui : `spawn(..., {detached: true,
stdio: 'ignore'}).unref()` — l'enfant est invisible. Le TUI n'apprend la fin que
via `fs.watch(~/.radio)` qui voit apparaître le `.md`, et pose un flash qui
s'efface en 2,5 s. Pendant la rédaction : **rien**. En cas d'échec (`claude`
injoignable, sortie vide) : **rien du tout**, jamais — le pire cas du « j'ai
aucune info sur ce qui se passe ».

Et le markdown fini n'est **affiché nulle part** dans le TUI : il vit dans
`~/.radio/dantotsu-*.md` + presse-papier, point. Le seul signe persistant au
niveau carte est `⇢ dantotsu : <url>` dans le reçu, et seulement **après** avoir
lié l'URL avec `c` (`app.tsx:226`).

## Ce qu'on construit

Une **vue dédiée** (`view: 'draft'`) qui suit la rédaction en direct : un fil
d'étapes, le markdown qui se streame token par token, un état d'échec visible, et
un coût. La même vue sert de **visualiseur** du brouillon déjà fait et de
**garde-fou** avant de régénérer.

## Décisions (arbre résolu avec /design-with-me)

| # | Décision | Choix |
|---|---|---|
| Q1 | Périmètre | **Brouillon markdown observable.** Pas de création de page Notion (reste un copier-coller manuel via `c`). Le LLM *propose*, l'humain publie — principe du standard dantotsu. |
| Q2 | Canal d'observation | **Fichier `.part` tailé.** `radio draft` reste headless ; streame les deltas dans `~/.radio/dantotsu-*.md.part`, puis `rename` en `.md`. Le TUI réutilise le watcher existant. Le brouillon survit si on quitte l'écran. |
| Q3 | Streaming | **Vrai token-par-token** via `claude -p --output-format stream-json`. Spinner « analyse… » avant le 1er token, puis le markdown s'écrit en direct. Pas de trace de thinking (coûteux, peu de valeur pour un échafaudage). |
| Q4 | Surface | **Vue plein écran** cohérente avec `receipt`/`health`. Fil `analyse ▸ rédaction ▸ prêt`. `échap` revient à la table, la rédaction continue en fond. |
| Q5 | Échec | **État `échec` visible et persistant.** L'enfant sort ≠ 0 et laisse un marqueur ; le TUI l'affiche jusqu'à `b` (réessayer) ou `échap`. Le contrat « échoue en silence » ne vaut que pour le sync launchd. |
| Q6 | Coût | **Affiché tel quel** (`$0.0123`), comme `sync`/`audit`. C'est du **quota Max, pas des euros** (`subscriptionEnv()` retire `ANTHROPIC_API_KEY`) : chiffre notionnel « ce que ça aurait coûté en API ». |
| Q7 | Débordement | **Auto-follow pendant le stream** (on colle au bas), puis **scroll `↑↓` une fois prêt** pour lire en entier ; liserés « ⋮ N plus haut / plus bas ». Ajouté après coup (le Q7-B différé) : lire dans le TUI était un vrai besoin. Copie explicite `y` (pbcopy) — le presse-papier n'est plus garanti quand on **rouvre** un brouillon — et le chemin du `.md` affiché pour l'ouvrir ailleurs. |
| Q8 | Brouillon déjà là | **`b` ouvre l'existant** (lu du disque, pas de régénération) avec un garde-fou « déjà révélé · `r` re-révéler ». `r` seul régénère. Si `dantotsuUrl` posé : liseré `⇢ déjà lié`. |

## Le langage visuel

On étend le négatoscope, on n'invente rien (`theme.ts`). Métaphore directrice :
**la révélation d'une plaque radio**. Le dantotsu est l'image latente qui se
forme sur le film — ça prolonge le flash `révélation en cours…` déjà utilisé au
sync. Le cadre `PLATE` (trait fin arrondi) encadre littéralement la plaque en
développement. On lit par la luminance : `FILM.signal` pour l'image qui apparaît,
`FILM.accent` (le froid unique) pour la tête d'écriture et l'état fixé/XP,
`FILM.chrome`/`dim` pour le cadre et le méta, `FILM.warn` (ambre) pour l'échec.

### États du fil (glyphes = indicateurs de statut radio)

- `○` en attente — `FILM.chrome`
- `⠹` actif — spinner Braille (`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`), `FILM.signal`
- `✓` fait — `FILM.accent`
- `✗` échec — `FILM.warn`

### Maquette — état `rédaction` (streaming)

```
◆ le mock jamais utilisé — 35 tours en 37 min              radio · il y a 2j

─── RÉVÉLATION ──────────────────────────────────────────────────────────
  ✓ analyse   ▸   ⠹ rédaction   ▸   ○ prêt              sonnet · ~$0.004

╭─────────────────────────────────────────────────────────────────────────╮
│ # 🎓 Dantotsu — le mock jamais utilisé                                    │
│ > Échafaudage radio · radio · 2026-07-19 · signal thrash (densité 82)     │
│                                                                           │
│ ## 1. Défaut vu par l'utilisateur                                         │
│ 35 minutes à faire tourner un mock que rien n'appelle ; le test vert ne   │
│ prouvait rien.▏                                                           │
╰─────────────────────────────────────────────────────────────────────────╯
  échap · retour (la rédaction continue en fond)
```

- `▏` : tête d'écriture qui pulse au bas du flux, `FILM.accent`.
- Lignes `##` (titres) en `FILM.signal` bold ; le bloc `>` déterministe en `dim`.
- Auto-follow : on n'affiche que les dernières lignes qui tiennent dans la
  plaque ; `⋮ N lignes plus haut` en `chrome` quand ça déborde.

### Maquette — état `prêt`

```
  ✓ analyse   ▸   ✓ rédaction   ▸   ✓ prêt                       $0.012
  … (plaque figée) …
  prêt · collé dans le presse-papier · c · lier   ·   échap · retour
```

### Maquette — état `échec`

```
  ✓ analyse   ▸   ✗ échec                                        —
  claude injoignable — brouillon non écrit.
  b · réessayer   ·   échap · retour
```

### Maquette — brouillon déjà présent (Q8, `b` sur un `.md` existant)

```
─── DÉJÀ RÉVÉLÉ ──────────────────────────────────────────────────────────
  ⇢ déjà lié : https://notion.so/…            (si dantotsuUrl posé, en accent)
  ce brouillon existe (2026-07-19)   r · re-révéler   c · lier   échap
╭── … le .md lu du disque, figé, sans spinner … ──╯
```

## Architecture

### `src/core/claude.ts` — nouvelle fonction `streamClaude`

À côté de `runClaude` (l'articulation et l'audit gardent leur `execFileSync`
bloquant). Signature :

```ts
// Retourne le coût final, ou null en cas d'échec. Chaque delta de texte passe
// par onDelta au fil de l'eau.
export function streamClaude(
  prompt: string,
  input: string,
  model: string,
  onDelta: (text: string) => void,
): Promise<{costUsd: number} | null>
```

- `spawn('claude', ['-p','--model',model,'--allowed-tools','','--max-turns','1',
  '--output-format','stream-json','--verbose'], {env: subscriptionEnv()})`.
- Lit le stdout ligne par ligne (NDJSON). Pour chaque event de type
  `assistant`/`content_block_delta` : extraire le texte, `onDelta(text)`. Le
  dernier event (`result`) porte `total_cost_usd`.
- Même garde-fou sécurité que `runClaude` : `subscriptionEnv()` obligatoire.
  ⚠️ tester que la clé API ne fuit jamais dans l'enfant (voir Tests).

### `src/core/dantotsu.ts` — un `Drafter` qui streame

Le `Drafter` actuel est synchrone (`(h, r) => string | null`). On ajoute un
chemin streaming sans casser le pur/testé :

```ts
export type StreamingDrafter = (
  heuristic: string,
  rendered: string,
  onDelta: (t: string) => void,
) => Promise<{costUsd: number} | null>
```

`draftDantotsu` garde sa forme pure pour les tests (header déterministe +
`stripFences`) ; la version streaming émet d'abord le `header(card)` via
`onDelta`, puis relaie les deltas du modèle. `stripFences` se fait à la fin sur
l'accumulé avant le `rename` (les fences arrivent en 1er/dernier token).

### `src/cli.ts` — `radio draft <ts>` écrit le `.part`

- Ouvre `dantotsu-*.md.part` en écriture, `onDelta` = append.
- Succès : `stripFences` sur l'accumulé, réécrit proprement, `rename(.part → .md)`
  (atomique, un seul event de création pour le watcher), `pbcopy`, code 0.
- Échec (`streamClaude` → null, ou session illisible) : écrit un marqueur
  `dantotsu-*.err` avec la raison courte, supprime le `.part`, code ≠ 0.

### `src/ui/app.tsx` — la vue

- Nouvel état `view: 'draft'`, plus l'état local du flux : `phase`
  (`analyse|rédaction|prêt|échec`), `body` (accumulé), `cost`, `error`.
- `b` : si `.md` existe → `view='draft'` en mode lecture (lit le fichier, phase
  `prêt`, garde-fou Q8). Sinon → `trigger('draft', ts)`, `view='draft'`, phase
  `analyse`.
- Le watcher `~/.radio` (déjà là) gagne trois cas : `.part` modifié → lire la
  queue, phase `rédaction`, re-render (auto-follow) ; `.md` créé → phase `prêt` +
  relire ; `.err` créé → phase `échec` + lire la raison.
- `r` dans la vue draft → régénère (écrase). `c` → réutilise `submitUrl`. `échap`
  → `view='table'` (la rédaction continue).
- Spinner : un `useEffect` avec un `setInterval` qui avance l'index Braille tant
  que `phase ∈ {analyse, rédaction}`.

### Calcul pur, testé (règle d'or ink)

Tout ce qui n'est pas de l'IO va dans `core/present.ts` (ou un `core/reveal.ts`),
le `.tsx` ne fait que `<Text>` :

- l'état du fil d'étapes (`phase → [{glyph, color}]`) ;
- le clip auto-follow (dernières lignes qui tiennent + « ⋮ N plus haut ») ;
- le parsing de la queue du `.part`.

## Fichiers touchés

- `src/core/claude.ts` — `streamClaude`
- `src/core/dantotsu.ts` — `StreamingDrafter`, header via delta
- `src/core/present.ts` — état du fil, clip auto-follow (purs)
- `src/cli.ts` — `draft` écrit `.part`/`.err`, rename atomique
- `src/ui/app.tsx` — vue `draft`, watcher étendu, keybindings `r`
- `src/ui/theme.ts` — frames du spinner Braille, glyphes de statut (si absents)

## Tests à ajouter

- `streamClaude` : `subscriptionEnv()` retire bien `ANTHROPIC_API_KEY` (sécurité,
  non négociable) ; parsing NDJSON → deltas + coût final ; sortie corrompue → null.
- present : fil d'étapes par phase ; clip auto-follow (déborde / tient pile /
  vide) ; parsing de la queue `.part`.
- cli `draft` : succès → `.md` + `pbcopy` ; échec → `.err` + pas de `.md` + code ≠ 0.

## Hors périmètre (YAGNI, à rouvrir si besoin)

- Création automatique de la page Notion (Q1-B).
- Trace de thinking du modèle (Q3-B).
