import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	fate,
	score,
	ROT_DAYS,
	XP_REALISE,
	XP_TENUE_BONUS,
} from '../src/core/score.ts';
import {recurrences, signature} from '../src/core/recurrence.ts';
import type {Card} from '../src/core/cards.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-07-20T09:00:00Z');
const daysAgo = (n: number) => NOW - n * DAY;

const card = (over: Partial<Card> & {id: string}): Card => ({
	kind: 'thrash',
	target: '/src/a.ts',
	detail: '',
	line: '',
	classification: 'dantotsu',
	score: 10,
	transcript: '/t.jsonl',
	startTs: daysAgo(1),
	endTs: daysAgo(1),
	createdAt: daysAgo(1),
	...over,
});

const verdict = (cards: Card[], id: string) => {
	const later = recurrences(cards);
	const found = cards.find(c => c.id === id)!;
	return fate(found, later.get(id) ?? [], NOW);
};

test('la table du score, ligne par ligne', () => {
	const fraîche = card({id: 'f'});
	const tenue = card({id: 't', doneAt: daysAgo(5)});
	const pourrie = card({id: 'p', createdAt: daysAgo(ROT_DAYS + 1)});

	assert.equal(verdict([fraîche], 'f'), 'fraîche');
	assert.equal(verdict([tenue], 't'), 'tenue');
	assert.equal(verdict([pourrie], 'p'), 'pourrie');
});

test('convertie mais revenue : le Dantotsu n’a pas pris', () => {
	const converti = card({id: 'a', startTs: daysAgo(20), doneAt: daysAgo(15)});
	const retour = card({id: 'b', startTs: daysAgo(2), createdAt: daysAgo(2)});

	assert.equal(verdict([converti, retour], 'a'), 'revenue');
	// La carte de retour, elle, est neuve : elle n'est pas punie deux fois.
	assert.equal(verdict([converti, retour], 'b'), 'fraîche');
});

test('revenue AVANT la conversion ne compte pas — c’est ce qu’on a converti', () => {
	// Deux occurrences, puis on convertit la première en connaissance de cause.
	const première = card({id: 'a', startTs: daysAgo(20), doneAt: daysAgo(1)});
	const seconde = card({id: 'b', startTs: daysAgo(10), createdAt: daysAgo(10)});
	assert.equal(verdict([première, seconde], 'a'), 'tenue');
});

test('une friction sans sujet ne récurre pas', () => {
	const a = card({id: 'a', kind: 'spinning', target: '', doneAt: daysAgo(9)});
	const b = card({id: 'b', kind: 'spinning', target: '', startTs: daysAgo(2)});
	assert.equal(signature(a), '');
	assert.equal(verdict([a, b], 'a'), 'tenue'); // pas reliées
});

test('le XP ne monte que sur les leçons qui tiennent', () => {
	const cards = [
		card({id: 't1', target: '/x.ts', doneAt: daysAgo(5)}),
		card({id: 't2', target: '/y.ts', doneAt: daysAgo(5)}),
		card({
			id: 'r1',
			target: '/z.ts',
			startTs: daysAgo(20),
			doneAt: daysAgo(15),
		}),
		card({id: 'r2', target: '/z.ts', startTs: daysAgo(2)}),
		card({id: 'p1', target: '/w.ts', createdAt: daysAgo(ROT_DAYS + 2)}),
		card({id: 'f1', target: '/v.ts'}),
	];

	const s = score(cards, NOW);
	assert.deepEqual(
		{
			tenue: s.tenue,
			revenue: s.revenue,
			pourrie: s.pourrie,
			fraîche: s.fraîche,
		},
		{tenue: 2, revenue: 1, pourrie: 1, fraîche: 2},
	);
	assert.equal(s.realises, 3); // 2 tenues + 1 revenue, tous convertis
	assert.equal(s.xp, 5); // 3 réalisés (×1) + 2 tenues (bonus ×1)
});

test('convertir donne du XP tout de suite, avant même que la leçon tienne', () => {
	const juste = card({id: 'a', target: '/x.ts', doneAt: daysAgo(0)});
	const s = score([juste], NOW);
	assert.equal(s.realises, 1);
	assert.equal(s.xp, XP_REALISE + XP_TENUE_BONUS); // tenue par défaut tant que rien ne revient
});

test('une revenue garde son XP de réalisation, mais pas le bonus', () => {
	const converti = card({
		id: 'a',
		target: '/z.ts',
		startTs: daysAgo(20),
		doneAt: daysAgo(15),
	});
	const retour = card({id: 'b', target: '/z.ts', startTs: daysAgo(2)});
	const s = score([converti, retour], NOW);
	assert.equal(s.revenue, 1);
	assert.equal(s.xp, XP_REALISE); // le +1 de réalisation reste, le bonus non
});

test('une semaine sans friction ne fait pas chuter le score', () => {
	// La semaine calme doit rester payée.
	const acquis = [
		card({id: 'a', target: '/x.ts', doneAt: daysAgo(40)}),
		card({id: 'b', target: '/y.ts', doneAt: daysAgo(38)}),
	];
	const before = score(acquis, NOW).xp;
	assert.equal(before, 2 * (XP_REALISE + XP_TENUE_BONUS));
	// Rien de neuf cette semaine : le score ne bouge pas.
	assert.equal(score(acquis, NOW + 7 * DAY).xp, before);
});
