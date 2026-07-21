# radio

**Le révélateur d'accrocs de tes sessions de code assistées par IA.**

Tu codes avec Claude Code toute la semaine. Certaines sessions accrochent — une
grappe d'erreurs, le même fichier réécrit dix fois, un « non, pas comme ça »,
trente-cinq tours pour rien. Sur le moment tu passes outre. Le vendredi, tout
ça s'est effacé.

`radio` relève ces accrocs pendant que tu dors, les nomme pour qu'ils réveillent
le moment vécu, et te les rend classés par intensité — prêts à devenir des
[dantotsus](#le-dantotsu).

```
  radio · révélateur d'accrocs                         3 réalisés · 12 XP

  ▉▉▉▉▉▉▉▊   claude tourne 35 min sur un mock jamais utilisé   radio · 2j
  ▉▉▉▉▊      test rejoué 6× avec la même assertion             api   · 2j
  ▉▉▍        refus : « c'est pas ce que je voulais »           web   · 4j
  ░          renommage en boucle, rien qui prend               radio · 6j

  ↑↓ naviguer   ⏎ reçu   b brouillon IA   c lier   h santé   q
```

## L'idée

Une **radiographie**. L'accroc est de la lumière sur un film sombre : plus la
friction est intense, plus l'os ressort. Une leçon qu'on laisse pourrir
s'estompe, cendre — elle ne crie pas « ÉCHEC ».

Deux principes tiennent tout le reste :

- **On classe, on ne filtre pas.** Aucun détecteur n'a de note plancher. Le seul
  seuil du système est un _rang_ : un accroc minuscule est capté quand même, il
  ne gagnera simplement jamais la tête du tableau.
- **Le modèle nomme, il ne juge pas.** Les heuristiques trouvent _où_ ça a
  coincé, gratuitement. Le LLM ne sert qu'à écrire la ligne qui te rappellera le
  moment — « 35 tours en 37 min » ne réveille rien six jours plus tard.

## Le pipeline

```
~/.claude/projects/**/*.jsonl
        │
        ▼
  radio sync ──── détecte (heuristiques, gratuit)
   (toutes les    articule (claude -p, quota Max)
    heures)       range en cartes → ~/.radio/
        │
        ▼
  radio (TUI) ─── lis, convertis, note le score
        │
        ▼
  brouillon de dantotsu  →  ta cohorte  →  XP
```

`sync` tourne **headless**, sous launchd, sans humain ni terminal : tout ce qui
peut échouer échoue en silence, un passage raté est rattrapé au suivant. Un
**watermark** retient jusqu'où il a déjà lu ; il ne rouvre que ce qui a bougé.

## Installer

```sh
pnpm install
pnpm start          # lance le TUI (tsx, sans build)
```

Requiert **Node ≥ 22** et le CLI **`claude`** connecté à un abonnement (le login
Claude Code suffit — la clé API est retirée de l'environnement, la dépense reste
du quota, jamais des euros).

Planifie la sonde à l'heure (exemple cron, ou un `.plist` launchd équivalent) :

```sh
0 * * * *  cd /chemin/vers/radio && pnpm start sync
```

## Utiliser

### Le TUI

`radio` (ou `pnpm start`) ouvre le négatoscope.

| touche  | effet                                                                             |
| ------- | --------------------------------------------------------------------------------- |
| `↑` `↓` | naviguer dans le tableau                                                          |
| `⏎`     | le **reçu** : les moments qui comptent, pas les 159 tours                         |
| `b`     | amorcer un **brouillon de dantotsu** (IA, headless — copié dans le presse-papier) |
| `c`     | **clore + lier** le dantotsu (colle l'URL Notion → XP)                            |
| `h`     | la **santé** : score, leçons tenues / revenues / pourries                         |
| `r`     | rafraîchir · `s` sync · `a` audit                                                 |
| `q`     | quitter                                                                           |

### En ligne de commande (headless)

```sh
radio sync          # relève, détecte, articule, range
radio audit         # recall@N — contrôle qualité des heuristiques
radio draft <ts>    # brouillon de dantotsu pour la carte startTs=<ts>
```

## Le score

Le seul signal honnête, c'est la **récurrence** : est-ce que le même accroc
revient ? Tout le reste en découle. Une carte a un sort :

| sort        | ce que c'est                                                  |
| ----------- | ------------------------------------------------------------- |
| **fraîche** | captée, pas encore traitée                                    |
| **tenue**   | convertie en dantotsu, jamais revenue — la leçon a pris       |
| **revenue** | convertie, mais l'accroc est réapparu — la leçon n'a pas pris |
| **pourrie** | jamais traitée, éventée (> 21 jours)                          |

Convertir paie tout de suite ; **tenir paie une deuxième fois**. Le farm de XP
est un non-problème : les dantotsus sont challengés par la cohorte.

## Le dantotsu

Un **dantotsu** est une analyse de cause racine, standard de la Theodo Academy.
`radio` n'écrit pas le dantotsu à ta place — il en fait l'**échafaudage
mécanique** : le défaut vu, la chaîne causale, les filets qui ont manqué, tirés
du transcript. Le cœur — _la méprise du développeur_ — t'est seulement **proposé
comme hypothèse** à valider avec ton équipe. L'affirmer, ce serait retomber dans
le form-filling que le standard condamne.

## Où c'est rangé

Tout vit dans `~/.radio/` — du JSON à plat, un watermark, un journal `.jsonl`.
Rien de caché, rien à migrer. (`RADIO_DIR` pour déplacer.)

## Développer

```sh
pnpm test           # prettier --check + node --test (tsx, sans build)
```

Le calcul de présentation est **pur et testé** (`core/present.ts`,
`core/receipt.ts`) ; le `.tsx` ne fait que le mettre en `<Text>`. Design et
décisions : `docs/superpowers/specs/`.

---

MIT.
