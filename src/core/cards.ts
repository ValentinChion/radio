// Les cartes : ce que `sync` produit et ce que le TUI consomme.
//
// Le journal est séparé et append-only, pour la même leçon que brain :
// l'historique doit survivre à la suppression des cartes. Une carte effacée
// laisse quand même sa trace dans le score.

import {appendJsonl, radioPath, readJson, writeJson} from './store.ts';
import type {SignalKind} from './heuristics.ts';

export type Card = {
	id: string; // signalId() — stable d'un passage à l'autre
	kind: SignalKind;
	target: string;
	detail: string; // la ligne des heuristiques, brute
	line: string; // la ligne articulée par le modèle — le crochet mémoire
	classification: 'dantotsu' | 'amélioration';
	score: number; // l'intensité de la friction — ce par quoi le tableau classe
	transcript: string; // pour rouvrir la fenêtre
	startTs: number;
	endTs: number;
	createdAt: number;
	doneAt?: number;
	dantotsuUrl?: string; // le dantotsu Notion écrit à partir de cette friction
};

export type Event = {
	at: number;
	event: 'found' | 'done' | 'rotted' | 'recurred';
	id: string;
	line?: string;
};

const cardsPath = () => radioPath('cards.json');
const journalPath = () => radioPath('journal.jsonl');

export const loadCards = (file = cardsPath()): Card[] => {
	const parsed = readJson<Card[]>(file, []);
	return Array.isArray(parsed) ? parsed : [];
};

export const saveCards = (cards: Card[], file = cardsPath()): void =>
	writeJson(file, cards);

export const journal = (event: Event, file = journalPath()): void =>
	appendJsonl(file, event);

// Convertir une carte : le geste central du jeu, celui qui donne du XP. On pose
// doneAt et on journalise. Le lien du dantotsu peut être posé maintenant ou plus
// tard (represser `d` sur une carte déjà faite ne fait qu'actualiser le lien).
export function convert(id: string, now = Date.now(), url?: string): Card[] {
	const cards = loadCards();
	const card = cards.find(c => c.id === id);
	if (!card) return cards;
	const firstTime = card.doneAt === undefined;
	if (firstTime) card.doneAt = now;
	if (url) card.dantotsuUrl = url;
	saveCards(cards);
	if (firstTime) journal({at: now, event: 'done', id, line: card.line});
	return cards;
}
