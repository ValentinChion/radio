# radio — le score

**Date** : 2026-07-21
**Statut** : implémenté (`src/core/score.ts`, `src/core/recurrence.ts`), testé
**Suite de** : `2026-07-17-radio-design.md` §Le jeu (le *pourquoi* d'origine)

Ce document porte la règle du score telle qu'elle tourne. Le design garde le
*pourquoi* profond (« ce qui fait qu'on ouvre l'outil ») ; ici, la mécanique
exacte et les décisions prises pendant l'implémentation.

---

## Ce que le score mesure

Une seule question honnête : **est-ce que la même friction revient ?**

Une carte a un sort parmi quatre, et c'est lui qui décide du XP :

| Sort | Ce que c'est | Réalisés | XP |
|---|---|---|---|
| `fraîche` | nouvelle, pas encore convertie | — | 0 |
| `tenue` | convertie, jamais revenue | +1 | **+2** |
| `revenue` | convertie, mais la friction est revenue | +1 | **+1** |
| `pourrie` | 21 jours sans conversion — éventée | — | 0 |

```
xp = réalisés × XP_REALISE  +  tenues × XP_TENUE_BONUS
```

avec `XP_REALISE = 1` et `XP_TENUE_BONUS = 1` aujourd'hui. Ce sont deux boutons
de calibration : les écarter creuse la différence entre *faire* et *faire
tenir*.

`réalisés = tenue + revenue` (tout dantotsu converti) est exposé à part, pour que
l'interface puisse montrer « 12 réalisés · 8 tenus » et rendre le bonus lisible.

## Deux propriétés qu'on tient

**Le XP ne descend jamais.** Une `revenue` ne perd pas son point de réalisation —
elle n'obtient simplement pas le bonus. Une `pourrie` ne retire rien : elle se
lit comme cendre à l'écran (estompage, disparition), pas comme un nombre
négatif. La perte est visuelle, jamais une accusation.

**Une semaine calme reste payée.** Zéro friction cette semaine parce que les
conversions passées ont tenu : le XP ne bouge pas, il ne retombe pas à zéro.
C'était le défaut du XP naïf (« un point par conversion ») que le design
refusait — un score qui paie la souffrance et ne rend rien à la compétence
pointe dans le mauvais sens.

## Le farm est un non-problème

Le modèle donne un point dès la conversion, avant même que la leçon tienne.
C'est, littéralement, le « point par conversion » que le design refusait comme
farmable — cliquer « done » suffit à gagner `XP_REALISE`.

On l'accepte en connaissance de cause : **le garde-fou est social, pas dans le
code.** Un dantotsu se fait challenger par l'équipe. Un dantotsu bidon se fait
démonter en revue et te fait juste passer pour un boulet. Farmer n'a aucun
intérêt.

Conséquence : **ne pas ajouter de mécanique anti-farm** (clawback, XP provisoire
repris sur une `revenue`). Ce serait résoudre un problème que le contexte social
règle déjà. Le retour immédiat de la conversion — ce qui fait qu'on ouvre
l'outil — vaut plus que la pureté du compteur.

## Deux détails de mécanique

**La péremption — 21 jours.** Au-delà, la leçon est éventée : on ne se souvient
plus du moment, il n'y a plus rien à en tirer. Ce n'est pas une minuterie
artificielle pour mettre la pression, c'est ce qui arrive à la mémoire ; le jeu
ne fait que le montrer. `ROT_DAYS` est un bouton de calibration : à baisser ou
monter en regardant si des cartes encore vivantes s'éteignent trop tôt.

**La récurrence — par signature, pas par moment.** Deux occurrences de la même
friction sont reliées par `(kind, target)`, jamais par leur horodatage. Une
`revenue` n'est comptée que si le retour survient **après** la conversion : ce
qu'on a converti en connaissance de cause ne se retourne pas contre soi.

Une friction **sans sujet** (`spinning`, `rejet`, `emergent` — cible vide) **ne
récurre pas** : les relier par leur seule espèce mettrait tous les `spinning` de
l'année dans le même sac. Pour qu'elles récurrent un jour, il leur faudra un
sujet (le fichier dominant de leur fenêtre, par exemple). Voir la note
`ponytail:` dans `recurrence.ts`.
