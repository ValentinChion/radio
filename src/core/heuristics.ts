// Les heuristiques : trouver la friction dans un transcript, gratuitement.
//
// Principe directeur (voir le design) : on **classe**, on ne filtre pas. Aucun
// détecteur n'a de note plancher — le seul « seuil » du système est un rang.
// Un signal minuscule est émis quand même ; il ne gagnera simplement jamais.

import {basename} from 'node:path';
import type {Turn, ToolUse} from './transcript.ts';

export type SignalKind =
	| 'errors' // grappe d'erreurs d'outil
	| 'thrash' // même fichier réécrit en boucle
	| 'retry' // même commande rejouée avec de petites mutations
	| 'spinning' // beaucoup de tours, rien qui change
	| 'doute' // l'utilisateur questionne, corrige, reprend la main
	| 'rejet' // l'utilisateur refuse ou interrompt un appel d'outil
	| 'emergent'; // le problème surgit après un tour de complétion

export type Signal = {
	kind: SignalKind;
	target: string; // fichier ou commande — '' si sans objet
	startTs: number;
	endTs: number;
	count: number;
	score: number;
	detail: string; // une ligne lisible, en français
};

// Le bouton de calibration : ces poids ne sortent pas d'une théorie, ils se
// règlent en regardant le tableau sur de vrais transcripts.
// Calibré à la main sur 89 transcripts réels : l'échelle est faite pour que les
// cinq espèces soient *comparables* dans un même classement, pas pour mesurer
// quoi que ce soit d'absolu. Revenir sur un fichier après être allé vérifier
// coûte cher ; une minute à tourner en rond coûte peu.
export const WEIGHTS = {
	error: 3, // par erreur d'outil
	edit: 6, // par reprise d'un même fichier (pas par édition — voir bursts())
	retry: 2, // par relance au-delà de la première
	spinMinute: 0.5, // par minute à tourner en rond
	doute: 2, // par tour où l'humain questionne ou corrige
	rejet: 5, // par refus explicite — rare, donc cher
	emergent: 4, // par problème soulevé après un « Done »
};

const GAP_MS = 15 * 60 * 1000; // au-delà, deux frictions sont deux histoires
const BURST_MS = 60 * 1000; // en deçà, c'est un seul geste découpé en morceaux
const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
// Ces mots ouvrent une commande sans en être le sujet : ils la préparent ou la
// décorent. Ce qu'on rejoue en boucle est ce qui vient après.
const PREAMBLE = new Set(['cd', 'echo', 'export', 'source', 'set', 'clear']);

const minutes = (ms: number) => Math.max(1, Math.round(ms / 60_000));

type Point = {ts: number; key: string; target: string};

// Regroupe des points de même clé séparés de moins de GAP_MS.
function cluster(points: Point[]): Array<{target: string; ts: number[]}> {
	const byKey = new Map<string, Point[]>();
	for (const p of points) {
		const list = byKey.get(p.key);
		if (list) list.push(p);
		else byKey.set(p.key, [p]);
	}

	const out: Array<{target: string; ts: number[]}> = [];
	for (const list of byKey.values()) {
		list.sort((a, b) => a.ts - b.ts);
		let run: Point[] = [];
		const flush = () => {
			if (run.length > 0)
				out.push({target: run[0]!.target, ts: run.map(p => p.ts)});
			run = [];
		};

		for (const p of list) {
			if (run.length > 0 && p.ts - run.at(-1)!.ts > GAP_MS) flush();
			run.push(p);
		}

		flush();
	}

	return out;
}

// Douze éditions du même fichier en une minute, c'est une seule modification
// découpée en hunks — pas de la lutte. La lutte, c'est d'y revenir *après* être
// allé vérifier. On ne compte donc que les reprises espacées.
function bursts(ts: number[]): number {
	let n = 0;
	let last = -Infinity;
	for (const t of ts) {
		if (t - last > BURST_MS) n++;
		last = t;
	}

	return n;
}

export const short = (target: string) =>
	target.includes('/') ? basename(target) : target.slice(0, 40);

// Le sujet d'une commande bash : ses premiers mots. Deux `npm test -- -t foo` /
// `npm test -- -t bar` sont la même lutte.
// ponytail: préfixe de tokens, pas de distance d'édition — si ça rate des
// mutations réelles (flags au milieu), passer à une similarité de Levenshtein.
export function commandKey(command: string): string {
	// Les commandes réelles sont composées : `cd <projet> && echo "=== x ===" &&
	// npm test`. Le sujet est la première commande qui *fait* quelque chose —
	// sinon tout un projet se regroupe sous son `cd`, ou pire, sous son `echo`.
	const segments = command
		.split(/&&|\|\||;|\n/)
		.map(s => s.trim())
		.filter(Boolean);
	const meaningful =
		segments.find(s => !PREAMBLE.has(s.split(/\s+/)[0]!.toLowerCase())) ??
		segments[0] ??
		'';

	return meaningful
		.split(/\s+/)
		.filter(t => !t.startsWith('-') && !/^\w+=/.test(t)) // pas les affectations `VAR=…`
		.slice(0, 2)
		.join(' ');
}

function useKey(use: ToolUse): string {
	if (use.target === '') return '';
	return use.name === 'Bash' ? commandKey(use.target) : use.target;
}

function detectErrors(turns: Turn[]): Signal[] {
	const byId = new Map<string, ToolUse>();
	for (const turn of turns) for (const use of turn.uses) byId.set(use.id, use);

	const points: Point[] = [];
	for (const turn of turns) {
		for (const result of turn.results) {
			if (!result.isError) continue;
			if (REJET_RE.test(result.text)) continue; // un refus n'est pas une panne — voir detectRejet
			const use = byId.get(result.id);
			const target = use?.target ?? '';
			points.push({
				ts: turn.ts,
				key: `${use?.name ?? '?'}:${useKey(use ?? ({} as ToolUse))}`,
				target,
			});
		}
	}

	return cluster(points).map(({target, ts}) => ({
		kind: 'errors' as const,
		target,
		startTs: ts[0]!,
		endTs: ts.at(-1)!,
		count: ts.length,
		score: ts.length * WEIGHTS.error,
		detail: `${ts.length} erreur${ts.length > 1 ? 's' : ''}${
			target ? ` sur ${short(target)}` : ''
		} en ${minutes(ts.at(-1)! - ts[0]!)} min`,
	}));
}

function detectThrash(turns: Turn[]): Signal[] {
	const points: Point[] = [];
	for (const turn of turns) {
		for (const use of turn.uses) {
			if (!EDIT_TOOLS.has(use.name) || use.target === '') continue;
			points.push({ts: turn.ts, key: use.target, target: use.target});
		}
	}

	return cluster(points)
		.map(({target, ts}) => ({target, ts, reprises: bursts(ts)}))
		.filter(c => c.reprises > 1) // y revenir une fois, ce n'est pas y revenir
		.map(({target, ts, reprises}) => ({
			kind: 'thrash' as const,
			target,
			startTs: ts[0]!,
			endTs: ts.at(-1)!,
			count: ts.length,
			score: (reprises - 1) * WEIGHTS.edit,
			detail: `${short(target)} repris ${reprises} fois (${ts.length} éditions) en ${minutes(
				ts.at(-1)! - ts[0]!,
			)} min`,
		}));
}

function detectRetry(turns: Turn[]): Signal[] {
	const points: Point[] = [];
	for (const turn of turns) {
		for (const use of turn.uses) {
			if (use.name !== 'Bash' || use.target === '') continue;
			const key = commandKey(use.target);
			if (key === '') continue; // sinon toutes les commandes illisibles se regroupent en une
			points.push({ts: turn.ts, key, target: use.target});
		}
	}

	return cluster(points)
		.filter(c => c.ts.length > 2) // deux fois, c'est un enchaînement ; trois, une boucle
		.map(({target, ts}) => ({
			kind: 'retry' as const,
			target,
			startTs: ts[0]!,
			endTs: ts.at(-1)!,
			count: ts.length,
			score: (ts.length - 1) * WEIGHTS.retry,
			detail: `\`${commandKey(target)}\` rejoué ${ts.length} fois en ${minutes(
				ts.at(-1)! - ts[0]!,
			)} min`,
		}));
}

// Tourner en rond : des tours qui s'enchaînent sans qu'aucun fichier ne change.
function detectSpinning(turns: Turn[]): Signal[] {
	const out: Signal[] = [];
	let run: Turn[] = [];
	const flush = () => {
		if (run.length >= 6) {
			const span = run.at(-1)!.ts - run[0]!.ts;
			const mins = minutes(span);
			if (span > 0) {
				out.push({
					kind: 'spinning',
					target: '',
					startTs: run[0]!.ts,
					endTs: run.at(-1)!.ts,
					count: run.length,
					score: mins * WEIGHTS.spinMinute,
					detail: `${run.length} tours en ${mins} min sans qu'un fichier change`,
				});
			}
		}

		run = [];
	};

	for (const turn of turns) {
		const edited = turn.uses.some(u => EDIT_TOOLS.has(u.name));
		const stale = run.length > 0 && turn.ts - run.at(-1)!.ts > GAP_MS;
		if (edited || stale) flush();
		if (!edited) run.push(turn);
	}

	flush();
	return out;
}

// Le signal le plus portable, établi par l'audit : ce ne sont pas les pannes de
// la machine, c'est la réaction de l'humain. Il doute, il corrige, il refuse.
// Ces motifs restent volontairement grossiers — un faux positif ne fait que
// classer un peu haut, il ne filtre rien.
export const DOUTE_RE =
	/\b(pourquoi|why|t'?es s[ûu]r|es-tu s[ûu]r|are you sure|en fait|actually|j'ai oubli[ée]|i forgot|recommence|redo|non[,. ]|nope|c'est faux|that's wrong|ça marche pas|doesn'?t work)\b/i;

// L'utilisateur reprend la main tout de suite après un tour d'outils : il a
// fallu redresser. On la garde en plus du contenu — un « stop, pas ça » sec
// n'emploie aucun mot du motif.
const CORRECTION_MS = 2 * 60 * 1000;

function detectDoute(turns: Turn[]): Signal[] {
	const points: Point[] = [];
	for (const [i, turn] of turns.entries()) {
		if (turn.role !== 'user' || turn.text === '') continue;
		const previous = turns[i - 1];
		const reprise =
			previous?.role === 'assistant' &&
			previous.uses.length > 0 &&
			turn.ts - previous.ts <= CORRECTION_MS;
		if (!reprise && !DOUTE_RE.test(turn.text)) continue;
		points.push({
			ts: turn.ts,
			key: 'doute',
			target: previous?.uses[0]?.target ?? '',
		});
	}

	return cluster(points).map(({target, ts}) => ({
		kind: 'doute' as const,
		target,
		startTs: ts[0]!,
		endTs: ts.at(-1)!,
		count: ts.length,
		score: ts.length * WEIGHTS.doute,
		detail: `${ts.length} fois où tu doutes ou corriges en ${minutes(ts.at(-1)! - ts[0]!)} min`,
	}));
}

// Un refus n'est pas une panne d'outil : c'est le signal le plus net qu'on ait.
export const REJET_RE = /the user doesn'?t want|\[request interrupted by user/i;

export const isRejection = (turn: Turn) =>
	turn.results.some(r => REJET_RE.test(r.text)) ||
	(turn.role === 'user' && REJET_RE.test(turn.text));

function detectRejet(turns: Turn[]): Signal[] {
	const points: Point[] = [];
	for (const turn of turns) {
		if (!isRejection(turn)) continue;
		points.push({ts: turn.ts, key: 'rejet', target: ''});
	}

	return cluster(points).map(({ts}) => ({
		kind: 'rejet' as const,
		target: '',
		startTs: ts[0]!,
		endTs: ts.at(-1)!,
		count: ts.length,
		score: ts.length * WEIGHTS.rejet,
		detail: `${ts.length} refus ou interruption${ts.length > 1 ? 's' : ''} d'un appel d'outil`,
	}));
}

// Le problème qui surgit à l'usage : l'assistant a conclu (un tour de prose,
// sans outil), et l'humain revient dessus. La leçon n'est pas dans la lutte,
// elle est dans ce qui a été manqué.
//
// Le filet du contenu est indispensable ici : sans lui, « l'humain répond à un
// tour de prose » décrit une conversation, pas une friction, et le détecteur
// remplit le classement à lui seul. Il faut que ça *rate* quelque chose.
const PROBLEME_RE =
	/\b(bug|erreur|error|cass[ée]|broken|plante|crash|[çc]a marche pas|ne marche pas|fonctionne pas|doesn'?t work|not working|il manque|manque|missing|encore|toujours|still|[ée]chou|fail)\b/i;

function detectEmergent(turns: Turn[]): Signal[] {
	const points: Point[] = [];
	for (const [i, turn] of turns.entries()) {
		if (turn.role !== 'user' || turn.text === '' || isRejection(turn)) continue;
		const previous = turns[i - 1];
		if (!previous || previous.role !== 'assistant') continue;
		if (previous.uses.length > 0 || previous.text === '') continue; // pas une conclusion
		if (!PROBLEME_RE.test(turn.text) && !DOUTE_RE.test(turn.text)) continue;
		points.push({ts: turn.ts, key: 'emergent', target: ''});
	}

	return cluster(points).map(({ts}) => ({
		kind: 'emergent' as const,
		target: '',
		startTs: ts[0]!,
		endTs: ts.at(-1)!,
		count: ts.length,
		score: ts.length * WEIGHTS.emergent,
		detail: `${ts.length} relance${ts.length > 1 ? 's' : ''} après un tour de complétion`,
	}));
}

export function detect(turns: Turn[]): Signal[] {
	return [
		...detectErrors(turns),
		...detectThrash(turns),
		...detectRetry(turns),
		...detectSpinning(turns),
		...detectDoute(turns),
		...detectRejet(turns),
		...detectEmergent(turns),
	].sort((a, b) => b.score - a.score || b.endTs - a.endTs);
}

// La fenêtre à envoyer au modèle : les tours qui couvrent le signal, plus un peu
// de contexte de part et d'autre. C'est le vrai garde-fou de coût.
export function window(turns: Turn[], signal: Signal, pad = 2): Turn[] {
	const first = turns.findIndex(t => t.ts >= signal.startTs);
	const last = turns.findLastIndex(t => t.ts <= signal.endTs);
	if (first === -1 || last === -1) return [];
	return turns.slice(Math.max(0, first - pad), last + 1 + pad);
}
