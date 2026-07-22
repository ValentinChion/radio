import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderTranscript} from '../src/core/render.ts';
import {parseTranscript} from '../src/core/transcript.ts';
import type {Turn} from '../src/core/transcript.ts';

const at = (min: number): number =>
	Date.parse('2026-07-17T09:00:00Z') + min * 60_000;

test('garde intention et erreurs, jette le volume', () => {
	const turns: Turn[] = [
		{ts: at(0), role: 'user', text: 'corrige le resize', uses: [], results: []},
		{
			ts: at(1),
			role: 'assistant',
			text: 'je regarde',
			uses: [{id: 'a', name: 'Edit', target: '/src/app/route.ts'}],
			results: [],
		},
		{
			ts: at(2),
			role: 'user',
			text: '',
			uses: [],
			results: [
				{id: 'a', isError: true, text: 'File has not been read yet'},
				{id: 'b', isError: false, text: 'x'.repeat(5000)}, // volume : doit disparaître
			],
		},
	];

	const out = renderTranscript(turns);
	assert.match(out, /vous: corrige le resize/);
	assert.match(out, /· Edit route\.ts/); // basename, pas le chemin complet
	assert.match(out, /✗ File has not been read/);
	assert.doesNotMatch(out, /xxxx/); // la sortie qui a réussi n'est pas rendue
});

test('tronque la prose et les commandes longues', () => {
	const turns: Turn[] = [
		{ts: at(0), role: 'user', text: 'a'.repeat(1000), uses: [], results: []},
	];
	const out = renderTranscript(turns, {prose: 50});
	assert.ok(out.includes('…'));
	assert.ok(out.length < 200);
});

test('sur du vrai JSONL : ne plante pas, produit du texte', () => {
	const raw = [
		JSON.stringify({
			type: 'user',
			timestamp: '2026-07-17T09:00:00Z',
			message: {content: [{type: 'text', text: 'salut'}]},
		}),
		'{ligne cassée',
		JSON.stringify({
			type: 'assistant',
			timestamp: '2026-07-17T09:01:00Z',
			message: {
				content: [
					{
						type: 'tool_use',
						id: 'x',
						name: 'Bash',
						input: {command: 'npm test'},
					},
				],
			},
		}),
	].join('\n');

	const out = renderTranscript(parseTranscript(raw));
	assert.match(out, /vous: salut/);
	assert.match(out, /· Bash npm test/);
});

test('le code des edits : capturé sur demande, rendu sur demande, jamais par défaut', () => {
	const raw = JSON.stringify({
		type: 'assistant',
		timestamp: '2026-07-17T09:00:00Z',
		message: {
			content: [
				{
					type: 'tool_use',
					id: 'e',
					name: 'Edit',
					input: {
						file_path: '/src/client.test.ts',
						old_string: 'expect(mock.calls[0])',
						new_string: 'expect(mock.lastCall)',
					},
				},
			],
		},
	});

	// par défaut : rien du code (chemin chaud de la détection, mémoire préservée)
	assert.equal(parseTranscript(raw)[0]!.uses[0]!.code, undefined);
	// même capturé, le rendu compact ne le montre pas
	const rich = parseTranscript(raw, {withCode: true});
	assert.match(rich[0]!.uses[0]!.code!, /mock\.calls\[0\]/);
	assert.doesNotMatch(renderTranscript(rich), /mock\.calls/);
	// avec {code: true} : le diff avant → après apparaît
	const out = renderTranscript(rich, {code: true});
	assert.match(out, /avant:/);
	assert.match(out, /mock\.calls\[0\]/);
	assert.match(out, /mock\.lastCall/);
});
