// La récurrence : est-ce que la même friction revient ?
//
// C'est le seul signal honnête du jeu. Le reste du score en découle : une leçon
// qui a tenu, c'est une friction convertie qui n'est jamais revenue.

import type {Card} from './cards.ts';

// Ce qui fait qu'une friction est « la même » : sa forme et son sujet, jamais
// son moment. `signalId` porte le startTs — deux occurrences à trois semaines
// d'écart ont donc deux id, et c'est voulu : ce sont deux cartes. La signature
// est ce qui les relie.
//
// ponytail: une friction sans sujet (tourner en rond, un refus) ne récurre pas.
// Les relier par leur seule espèce mettrait tous les `spinning` de l'année dans
// le même sac. Si on veut les faire récurrer un jour, il leur faudra un sujet —
// le fichier dominant de la fenêtre, par exemple.
export function signature(card: Card): string {
	return card.target === '' ? '' : `${card.kind}\0${card.target}`;
}

// Pour chaque carte, les cartes ultérieures qui sont la même friction.
export function recurrences(cards: Card[]): Map<string, Card[]> {
	const bySignature = new Map<string, Card[]>();
	for (const card of cards) {
		const key = signature(card);
		if (key === '') continue;
		bySignature.set(key, [...(bySignature.get(key) ?? []), card]);
	}

	const out = new Map<string, Card[]>();
	for (const group of bySignature.values()) {
		const sorted = [...group].sort((a, b) => a.startTs - b.startTs);
		for (const [i, card] of sorted.entries()) {
			out.set(card.id, sorted.slice(i + 1));
		}
	}

	return out;
}

// Le cas qui compte pour le score : la friction est revenue *après* qu'on l'a
// convertie. Le Dantotsu n'a pas pris — information réelle sur la qualité de sa
// propre réflexion, et la seule chose que le score fait payer.
export function cameBack(card: Card, later: Card[]): boolean {
	if (card.doneAt === undefined) return false;
	return later.some(other => other.startTs > card.doneAt!);
}
