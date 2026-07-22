import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	ago,
	clip,
	densityBar,
	draftSteps,
	glyph,
	hhmm,
	projectOf,
	rankCards,
	viewport,
	windowText,
} from '../src/core/present.ts';
import type {Card} from '../src/core/cards.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-07-21T09:00:00Z');
const daysAgo = (n: number) => NOW - n * DAY;

const card = (over: Partial<Card> & {id: string}): Card => ({
	kind: 'thrash',
	target: '/src/a.ts',
	detail: '',
	line: '',
	classification: 'dantotsu',
	score: 10,
	transcript: '/proj/t.jsonl',
	startTs: daysAgo(1),
	endTs: daysAgo(1),
	createdAt: daysAgo(1),
	...over,
});

test('densityBar : vide, plein, proportionnel', () => {
	assert.equal(densityBar(0, 100, 10), '·'.repeat(10));
	assert.equal(densityBar(100, 100, 10), '█'.repeat(10));
	assert.match(densityBar(50, 100, 10), /^█████·+$/); // moitié pleine
	assert.equal(densityBar(5, 0, 10), '·'.repeat(10)); // max nul → pas de division
});

test('le tableau classe la friction vive avant les leçons, la cendre en dernier', () => {
	const rows = rankCards(
		[
			card({id: 'pourrie', createdAt: daysAgo(40)}), // rot
			card({id: 'faible', score: 2}),
			card({id: 'forte', score: 30}),
			card({id: 'tenue', score: 99, doneAt: daysAgo(3), target: '/z.ts'}),
		],
		NOW,
	);
	assert.deepEqual(
		rows.map(r => r.card.id),
		['forte', 'faible', 'tenue', 'pourrie'],
	);
});

test('le glyphe distingue matière, correction, leçon tenue et cendre', () => {
	const at = (over: Partial<Card> & {id: string}) =>
		rankCards([card(over)], NOW)[0]!;
	assert.equal(glyph(at({id: 'a', classification: 'dantotsu'})), '◆');
	assert.equal(glyph(at({id: 'b', classification: 'amélioration'})), '▸');
	assert.equal(glyph(at({id: 'c', doneAt: daysAgo(2), target: '/z.ts'})), '✓');
	assert.equal(glyph(at({id: 'd', createdAt: daysAgo(40)})), '·');
});

test('ago : humain et court', () => {
	assert.equal(ago(NOW, NOW), "aujourd'hui");
	assert.equal(ago(daysAgo(1), NOW), 'hier');
	assert.equal(ago(daysAgo(3), NOW), 'il y a 3 j');
	assert.equal(ago(daysAgo(14), NOW), 'il y a 2 sem');
});

test('hhmm : heure et minute zéro-paddées', () => {
	assert.equal(hhmm(Date.parse('2026-07-21T09:05:00')), '09:05');
	assert.equal(hhmm(Date.parse('2026-07-21T23:59:00')), '23:59');
	assert.equal(hhmm(Date.parse('2026-07-21T00:00:00')), '00:00');
});

test('clip : ne dépasse jamais la largeur, ajoute … si coupé', () => {
	assert.equal(clip('court', 20), 'court');
	assert.equal(clip('x'.repeat(30), 10).length, 10);
	assert.ok(clip('x'.repeat(30), 10).endsWith('…'));
});

test('viewport : tout tient → pas de défilement', () => {
	assert.deepEqual(viewport(5, 2, 10), {start: 0, above: 0, below: 0});
});

test('viewport : la sélection reste visible, en haut, au milieu, en bas', () => {
	assert.deepEqual(viewport(20, 0, 5), {start: 0, above: 0, below: 15}); // haut
	assert.deepEqual(viewport(20, 19, 5), {start: 15, above: 15, below: 0}); // bas
	const mid = viewport(20, 10, 5);
	assert.ok(mid.start <= 10 && 10 < mid.start + 5); // 10 dans la fenêtre
	assert.equal(mid.above + 5 + mid.below, 20); // le compte se conserve
});

test('projectOf : le dossier de transcript devient un nom de projet lisible', () => {
	assert.equal(
		projectOf('/x/-Users-val-src-b2b-portal-pro/abc.jsonl'),
		'src/b2b/portal/pro',
	);
});

test('draftSteps : l’étape active avance, prêt clôt tout, échec est terminal', () => {
	const state = (p: Parameters<typeof draftSteps>[0]) =>
		draftSteps(p).map(s => s.state);
	assert.deepEqual(state('analyse'), ['active', 'pending', 'pending']);
	assert.deepEqual(state('rédaction'), ['done', 'active', 'pending']);
	assert.deepEqual(state('prêt'), ['done', 'done', 'done']);
	const fail = draftSteps('échec');
	assert.deepEqual(
		fail.map(s => s.state),
		['done', 'failed'],
	);
	assert.equal(fail[1]!.label, 'échec');
});

test('windowText : auto-follow colle à la queue, le scroll lit du haut', () => {
	const body = 'a\nb\nc\nd\ne\n'; // le flux finit par \n → pas de ligne vide
	// +∞ par défaut → la queue (pendant le stream)
	assert.deepEqual(windowText(body, 2, 10), {
		lines: ['d', 'e'],
		above: 3,
		below: 0,
	});
	// fromTop=0 → le haut ; below indique ce qui reste dessous
	assert.deepEqual(windowText(body, 2, 10, 0), {
		lines: ['a', 'b'],
		above: 0,
		below: 3,
	});
	// scroll au milieu
	assert.deepEqual(windowText(body, 2, 10, 1), {
		lines: ['b', 'c'],
		above: 1,
		below: 2,
	});
	// tout tient → pas de débordement
	assert.deepEqual(windowText(body, 10, 10, 0), {
		lines: ['a', 'b', 'c', 'd', 'e'],
		above: 0,
		below: 0,
	});
	// chaque ligne coupée à la largeur (jamais de retour à la ligne)
	const {lines} = windowText('x'.repeat(20), 5, 8, 0);
	assert.equal(lines[0]!.length, 8);
	assert.match(lines[0]!, /…$/);
});
