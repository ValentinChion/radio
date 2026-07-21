import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, existsSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
	draftDantotsu,
	draftPath,
	saveDraft,
	type Drafter,
} from '../src/core/dantotsu.ts';
import type {Card} from '../src/core/cards.ts';
import type {Turn} from '../src/core/transcript.ts';

const NOW = Date.parse('2026-07-21T09:00:00Z');

const card = (over: Partial<Card> = {}): Card => ({
	id: 'x',
	kind: 'thrash',
	target: '/src/a.ts',
	detail: '6 éditions en 13 min',
	line: 'la garde de resize Ink',
	classification: 'dantotsu',
	score: 30,
	transcript: '/proj/-Users-v-src-radio/t.jsonl',
	startTs: NOW,
	endTs: NOW + 60_000,
	createdAt: NOW,
	...over,
});

const turns: Turn[] = [
	{ts: NOW, role: 'user', text: 'corrige le resize', uses: [], results: []},
	{ts: NOW + 30_000, role: 'assistant', text: 'ok', uses: [], results: []},
];

test('le brouillon reçoit la matière de la carte, et porte l’en-tête radio', () => {
	let seen = {heuristic: '', rendered: ''};
	const stub: Drafter = (heuristic, rendered) => {
		seen = {heuristic, rendered};
		return '## 1. Défaut vu par l’utilisateur\n…';
	};

	const md = draftDantotsu(card(), turns, stub)!;
	// le modèle a bien reçu le crochet + le signal + la session
	assert.match(seen.heuristic, /resize Ink/);
	assert.match(seen.heuristic, /6 éditions/);
	assert.match(seen.rendered, /corrige le resize/);
	// l'en-tête déterministe encadre le corps du modèle
	assert.match(md, /# 🎓 Dantotsu — la garde de resize Ink/);
	assert.match(md, /hypothèse/i); // le rappel que l'étape 3 est à valider
	assert.match(md, /## 1\. Défaut/);
});

test('pas de session à montrer → pas de brouillon (plutôt que du vide)', () => {
	assert.equal(
		draftDantotsu(
			card({startTs: 0, endTs: 0}),
			[],
			() => 'ne devrait pas être appelé',
		),
		null,
	);
});

test('saveDraft écrit un fichier par friction dans ~/.radio', () => {
	const dir = mkdtempSync(join(tmpdir(), 'radio-draft-'));
	process.env['RADIO_DIR'] = dir;
	const c = card();
	const path = saveDraft(c, '# brouillon');
	assert.equal(path, draftPath(c));
	assert.ok(existsSync(path));
	assert.equal(readFileSync(path, 'utf8'), '# brouillon');
	delete process.env['RADIO_DIR'];
});
