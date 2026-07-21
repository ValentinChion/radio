// Le score. La règle complète et ses décisions : docs/…/2026-07-21-radio-score.md.

import {cameBack, recurrences} from './recurrence.ts';
import type {Card} from './cards.ts';

// Au-delà, la leçon est éventée. Bouton de calibration — voir la doc du score.
export const ROT_DAYS = 21;

// Convertir paie tout de suite ; tenir paie une deuxième fois. Le farm est un
// non-problème (garde-fou social) — voir la doc du score.
export const XP_REALISE = 1;
export const XP_TENUE_BONUS = 1;

export type Fate = 'fraîche' | 'tenue' | 'revenue' | 'pourrie';

export type Score = {
	xp: number;
	realises: number; // dantotsus convertis — tenue + revenue
	tenue: number;
	revenue: number;
	pourrie: number;
	fraîche: number;
};

export function fate(card: Card, later: Card[], now: number): Fate {
	if (card.doneAt !== undefined) {
		return cameBack(card, later) ? 'revenue' : 'tenue';
	}

	const age = (now - card.createdAt) / 86_400_000;
	return age > ROT_DAYS ? 'pourrie' : 'fraîche';
}

export function score(cards: Card[], now = Date.now()): Score {
	const later = recurrences(cards);
	const tally: Score = {
		xp: 0,
		realises: 0,
		tenue: 0,
		revenue: 0,
		pourrie: 0,
		fraîche: 0,
	};

	for (const card of cards) {
		const verdict = fate(card, later.get(card.id) ?? [], now);
		tally[verdict]++;
	}

	tally.realises = tally.tenue + tally.revenue;
	tally.xp = tally.realises * XP_REALISE + tally.tenue * XP_TENUE_BONUS;
	return tally;
}
