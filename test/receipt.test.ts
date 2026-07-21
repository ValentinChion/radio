import {test} from 'node:test';
import assert from 'node:assert/strict';
import {salientMoments} from '../src/core/receipt.ts';
import type {Turn} from '../src/core/transcript.ts';

const at = (min: number) => Date.parse('2026-07-17T12:00:00Z') + min * 60_000;

const user = (min: number, text: string): Turn => ({
	ts: at(min),
	role: 'user',
	text,
	uses: [],
	results: [],
});

const did = (min: number, target: string): Turn => ({
	ts: at(min),
	role: 'assistant',
	text: '',
	uses: [{id: `t${min}`, name: 'Edit', target}],
	results: [],
});

const failed = (min: number, id: string, text: string): Turn => ({
	ts: at(min),
	role: 'user',
	text: '',
	uses: [],
	results: [{id, isError: true, text}],
});

test('retient question, recadrage, refus et erreurs — dans l’ordre du temps', () => {
	const turns: Turn[] = [
		user(0, 'ajoute un bouton de partage'),
		did(1, '/src/Share.tsx'),
		failed(2, 't1', 'File has not been read yet'),
		user(3, 'pourquoi tu as changé le layout ?'),
		user(5, 'en fait non, remets comme avant'),
		{
			ts: at(6),
			role: 'user',
			text: '',
			uses: [],
			results: [
				{id: 't1', isError: true, text: "The user doesn't want to proceed"},
			],
		},
	];

	const moments = salientMoments(turns);
	const kinds = moments.map(m => m.kind);
	// l'ouverture (au départ) + 1 erreur + question + recadre + rejet
	assert.deepEqual(kinds, [
		'question',
		'erreurs',
		'question',
		'recadre',
		'rejet',
	]);
	assert.equal(moments[0]!.label, 'au départ');
	assert.match(moments[2]!.quote!, /pourquoi/);
	assert.equal(moments[3]!.label, 'tu recadres');
	// les erreurs sont groupées et n'incluent pas le rejet
	assert.match(moments[1]!.label, /1 erreur/);
});

test('friction sans mots ni erreurs → seulement l’ouverture, jamais vide sans raison', () => {
	const turns: Turn[] = [
		user(0, 'refactor le module paiement'),
		did(1, '/a.ts'),
	];
	const moments = salientMoments(turns);
	assert.equal(moments.length, 1);
	assert.equal(moments[0]!.label, 'au départ');
});
