import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detect} from '../src/core/heuristics.ts';
import type {Turn} from '../src/core/transcript.ts';

const at = (min: number): number =>
	Date.parse('2026-07-17T09:00:00Z') + min * 60_000;

const user = (min: number, text: string): Turn => ({
	ts: at(min),
	role: 'user',
	text,
	uses: [],
	results: [],
});

const said = (min: number, text: string): Turn => ({
	ts: at(min),
	role: 'assistant',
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

const kinds = (turns: Turn[]) => new Set(detect(turns).map(s => s.kind));

test('doute : le contenu suffit, même sans reprise en main immédiate', () => {
	const turns = [
		did(0, '/src/a.ts'),
		user(30, "pourquoi tu as fait ça ? t'es sûr de ton coup ?"),
	];
	assert.ok(kinds(turns).has('doute'));
});

test('doute : une reprise en main sèche compte aussi', () => {
	assert.ok(kinds([did(0, '/src/a.ts'), user(1, 'stop, pas ça')]).has('doute'));
});

test('un tour user anodin ne produit rien', () => {
	assert.equal(
		kinds([said(0, 'voilà, c est fait'), user(30, 'merci, continue')]).size,
		0,
	);
});

test('rejet : sorti des erreurs, pas noyé dedans', () => {
	const turns: Turn[] = [
		did(0, '/src/a.ts'),
		{
			ts: at(1),
			role: 'user',
			text: '',
			uses: [],
			results: [
				{
					id: 't0',
					isError: true,
					text: "The user doesn't want to proceed with this tool use.",
				},
			],
		},
	];
	const found = kinds(turns);
	assert.ok(found.has('rejet'));
	assert.ok(!found.has('errors'));
});

test('emergent : un problème après une conclusion, pas une réponse quelconque', () => {
	const conclusion = said(0, 'Done — le resize marche.');
	assert.ok(
		kinds([
			conclusion,
			user(20, 'ça marche pas en fait, le clamp est cassé'),
		]).has('emergent'),
	);
	assert.ok(
		!kinds([conclusion, user(20, 'super, on passe à la suite')]).has(
			'emergent',
		),
	);
});
