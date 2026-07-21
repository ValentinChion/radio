// Le reçu, façon « focus friction » : pas les 159 tours, seulement les moments
// qui comptent. Radio classe déjà la friction ; ici on la donne à *lire* d'un
// coup d'œil — ce que tu as questionné, recadré, refusé, et où ça a cassé.
//
// Pur et testé (règle d'or ink.md) : le .tsx ne fait que styler ces moments.

import {DOUTE_RE, REJET_RE, isRejection, short} from './heuristics.ts';
import type {Turn, ToolUse} from './transcript.ts';

export type Moment = {
	ts: number;
	kind: 'question' | 'recadre' | 'rejet' | 'erreurs';
	label: string; // ce que tu as fait, en clair
	quote?: string; // tes mots, quand il y en a
};

// Question vs recadrage : deux façons de pousser en arrière. Une question ouvre
// (« pourquoi ? »), un recadrage corrige (« en fait… », « non »). La nuance
// aide à relire vite ce qui s'est passé.
const RECADRE_RE =
	/\b(en fait|actually|non[,. ]|nope|c'est faux|that's wrong|recommence|redo|j'ai oubli[ée]|i forgot|should|devrait|plutôt|instead)\b/i;

// Assez large pour lire un vrai message dans le reçu (qui enroule le texte) ;
// borné quand même pour qu'un collage énorme ne remplisse pas l'écran.
const quoteOf = (text: string, max = 600) => {
	const one = text.replace(/\s+/g, ' ').trim();
	return one.length > max ? one.slice(0, max - 1) + '…' : one;
};

// Les erreurs d'outil de la fenêtre, groupées par cible : « 3 erreurs sur X ».
function errorMoments(turns: Turn[]): Moment[] {
	const byId = new Map<string, ToolUse>();
	for (const turn of turns) for (const use of turn.uses) byId.set(use.id, use);

	const groups = new Map<string, {ts: number; count: number; target: string}>();
	for (const turn of turns) {
		for (const result of turn.results) {
			if (!result.isError || REJET_RE.test(result.text)) continue; // le rejet est un moment à part
			const target = byId.get(result.id)?.target ?? '';
			const key = target;
			const g = groups.get(key);
			if (g) g.count++;
			else groups.set(key, {ts: turn.ts, count: 1, target});
		}
	}

	return [...groups.values()].map(({ts, count, target}) => ({
		ts,
		kind: 'erreurs' as const,
		label: `${count} erreur${count > 1 ? 's' : ''} d'outil${target ? ` sur ${short(target)}` : ''}`,
	}));
}

// Les tours où l'humain a poussé en arrière : question, recadrage, ou refus.
function humanMoments(turns: Turn[]): Moment[] {
	const out: Moment[] = [];
	for (const [i, turn] of turns.entries()) {
		if (turn.role !== 'user') continue;

		// Un refus arrive souvent sans prose (c'est un tool_result) — le tester
		// avant le garde sur le texte vide, sinon on le rate.
		if (isRejection(turn)) {
			out.push({ts: turn.ts, kind: 'rejet', label: 'tu interromps / refuses'});
			continue;
		}

		if (turn.text === '') continue;
		const previous = turns[i - 1];
		const reprise =
			previous?.role === 'assistant' &&
			previous.uses.length > 0 &&
			turn.ts - previous.ts <= 2 * 60 * 1000;
		if (!DOUTE_RE.test(turn.text) && !reprise) continue;

		const recadre = RECADRE_RE.test(turn.text);
		out.push({
			ts: turn.ts,
			kind: recadre ? 'recadre' : 'question',
			label: recadre ? 'tu recadres' : 'tu questionnes',
			quote: quoteOf(turn.text),
		});
	}

	return out;
}

// La toute première demande de la fenêtre : d'où c'est parti. Toujours utile
// comme point d'ancrage, même quand aucun autre moment ne ressort.
export function opener(turns: Turn[]): Moment | null {
	const first = turns.find(t => t.role === 'user' && t.text !== '');
	return first
		? {
				ts: first.ts,
				kind: 'question',
				label: 'au départ',
				quote: quoteOf(first.text),
			}
		: null;
}

// Les moments qui comptent, dans l'ordre du temps. Dédoublonne l'ouverture si
// elle est déjà le premier moment saillant.
export function salientMoments(turns: Turn[]): Moment[] {
	const salient = [...errorMoments(turns), ...humanMoments(turns)].sort(
		(a, b) => a.ts - b.ts,
	);
	const start = opener(turns);
	if (start && !salient.some(m => m.ts === start.ts)) salient.unshift(start);
	return salient;
}
