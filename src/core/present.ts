// La couche de présentation, pure et testée. Le .tsx ne fait que la mettre en
// <Text> ; tout le calcul de ce qui s'affiche vit ici (règle d'or ink.md).
//
// Métaphore directrice (design) : une radiographie. L'intensité de la friction
// se lit comme une densité sur le film — plus c'est dense, plus l'os ressort.
// La pourriture ne crie pas « ÉCHEC » : elle s'estompe, cendre.

import {fate, type Fate} from './score.ts';
import {recurrences} from './recurrence.ts';
import type {Card} from './cards.ts';
import type {Turn} from './transcript.ts';

// Couper à la largeur, sur une seule ligne. Le retour à la ligne dans le cadre
// est l'ennemi : une ligne qui déborde décale tout le calcul de hauteur et fait
// défiler l'écran (l'en-tête part en haut, des fantômes restent en bas).
export const clip = (text: string, width: number): string =>
	text.length > width ? text.slice(0, Math.max(0, width - 1)) + '…' : text;

// Une barre de densité au huitième de cellule : la friction gravée sur le film.
const EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];

export function densityBar(value: number, max: number, width = 10): string {
	if (max <= 0 || value <= 0) return '·'.repeat(width);
	const filled = Math.min(width, (value / max) * width);
	const whole = Math.floor(filled);
	const rest = EIGHTHS[Math.round((filled - whole) * 8)] ?? '';
	return ('█'.repeat(whole) + rest).padEnd(width, '·');
}

// L'ordre du tableau : la friction vive d'abord (par densité), les leçons
// converties ensuite (calmes), la cendre en dernier. Jamais vide — il y a
// toujours un pire moment de la semaine (principe directeur).
const FATE_RANK: Record<Fate, number> = {
	fraîche: 0,
	tenue: 1,
	revenue: 1,
	pourrie: 2,
};

export type Row = {card: Card; fate: Fate};

export function rankCards(cards: Card[], now: number): Row[] {
	const later = recurrences(cards);
	return cards
		.map(card => ({card, fate: fate(card, later.get(card.id) ?? [], now)}))
		.sort(
			(a, b) =>
				FATE_RANK[a.fate] - FATE_RANK[b.fate] ||
				(b.card.score ?? 0) - (a.card.score ?? 0),
		);
}

// La fenêtre visible d'une longue liste : on n'affiche que `capacity` rangs et
// on fait défiler autour de la sélection, pour ne jamais pousser l'en-tête ni le
// détail hors de l'écran. Sans état — la position se déduit de la sélection, la
// sélection reste centrée sauf près des bords.
export function viewport(
	total: number,
	selected: number,
	capacity: number,
): {start: number; above: number; below: number} {
	if (capacity <= 0 || total <= capacity) return {start: 0, above: 0, below: 0};
	const start = Math.max(
		0,
		Math.min(selected - Math.floor(capacity / 2), total - capacity),
	);
	return {start, above: start, below: total - (start + capacity)};
}

// Le marqueur d'une carte : sa classe et son sort, en un glyphe. Dantotsu =
// plein (matière de fond), amélioration = flèche (chose à corriger).
export function glyph(row: Row): string {
	if (row.fate === 'pourrie') return '·';
	if (row.fate === 'tenue') return '✓';
	if (row.fate === 'revenue') return '↻';
	return row.card.classification === 'dantotsu' ? '◆' : '▸';
}

// La fenêtre d'un reçu : les tours qui couvrent la friction, un peu de contexte
// autour. Pure — la lecture disque reste au bord (le .tsx lit, passe les tours).
export function receiptWindow(
	turns: Turn[],
	startTs: number,
	endTs: number,
	pad = 2,
): Turn[] {
	const first = turns.findIndex(t => t.ts >= startTs);
	const last = turns.findLastIndex(t => t.ts <= endTs);
	if (first === -1 || last === -1) return [];
	return turns.slice(Math.max(0, first - pad), last + 1 + pad);
}

// L'heure d'un instant, « hh:mm », zéro-paddée. Le format du reçu et du rendu
// compact — un seul endroit, pour que le .tsx ne recalcule rien (règle d'or).
export function hhmm(ts: number): string {
	const d = new Date(ts);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// La date d'une carte, lisible : « il y a 3 j », « aujourd'hui ». Le rappel a
// besoin du quand autant que du quoi.
export function ago(ts: number, now: number): string {
	const days = Math.floor((now - ts) / 86_400_000);
	if (days <= 0) return "aujourd'hui";
	if (days === 1) return 'hier';
	if (days < 7) return `il y a ${days} j`;
	const weeks = Math.floor(days / 7);
	return weeks === 1 ? 'il y a 1 sem' : `il y a ${weeks} sem`;
}

export const projectOf = (transcript: string): string => {
	const parent = transcript.split('/').at(-2) ?? '';
	return parent.replace(/^-Users-[^-]+-/, '').replace(/-/g, '/');
};

// La révélation d'un brouillon : la plaque se développe en trois temps. `échec`
// est un état terminal à part — l'analyse a eu lieu, la rédaction a cassé.
export type DraftPhase = 'analyse' | 'rédaction' | 'prêt' | 'échec';

export type Step = {
	label: string;
	state: 'done' | 'active' | 'pending' | 'failed';
};

export function draftSteps(phase: DraftPhase): Step[] {
	if (phase === 'échec')
		return [
			{label: 'analyse', state: 'done'},
			{label: 'échec', state: 'failed'},
		];
	const order = ['analyse', 'rédaction', 'prêt'] as const;
	const done = phase === 'prêt' ? order.length : order.indexOf(phase);
	return order.map((label, i) => ({
		label,
		state: i < done ? 'done' : i === done ? 'active' : 'pending',
	}));
}

// Une fenêtre de `capacity` lignes dans un texte, coupée à la largeur. `fromTop`
// est le rang de la première ligne montrée (borné) : pendant le stream on passe
// +∞ pour coller à la queue (auto-follow, comme un log) ; une fois prêt, on passe
// la position de scroll pour lire du haut. `above`/`below` = ce qui déborde du
// cadre, de chaque côté.
export function windowText(
	text: string,
	capacity: number,
	width: number,
	fromTop = Number.MAX_SAFE_INTEGER,
): {lines: string[]; above: number; below: number} {
	const all = text.split('\n');
	if (all.length > 0 && all[all.length - 1] === '') all.pop(); // le flux finit par \n
	const lines = all.map(l => clip(l, width));
	if (capacity <= 0 || lines.length <= capacity)
		return {lines, above: 0, below: 0};
	const maxTop = lines.length - capacity;
	const top = Math.min(Math.max(0, fromTop), maxTop);
	return {
		lines: lines.slice(top, top + capacity),
		above: top,
		below: maxTop - top,
	};
}
