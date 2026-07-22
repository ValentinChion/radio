import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseStreamLine, subscriptionEnv} from '../src/core/claude.ts';

test('subscriptionEnv retire la clé API — la dépense reste du quota, pas des euros', () => {
	process.env['ANTHROPIC_API_KEY'] = 'sk-secret';
	assert.equal(subscriptionEnv()['ANTHROPIC_API_KEY'], undefined);
	delete process.env['ANTHROPIC_API_KEY'];
});

test('parseStreamLine extrait le texte des deltas, le coût du verdict, rien du reste', () => {
	const delta = parseStreamLine(
		JSON.stringify({
			type: 'stream_event',
			event: {
				type: 'content_block_delta',
				delta: {type: 'text_delta', text: 'salut'},
			},
		}),
	);
	assert.deepEqual(delta, {text: 'salut'});

	const result = parseStreamLine(
		JSON.stringify({type: 'result', total_cost_usd: 0.012, is_error: false}),
	);
	assert.deepEqual(result, {cost: 0.012, isError: false});

	// Le thinking, les events système/hook, une ligne vide, du JSON cassé : ignorés.
	const thinking = JSON.stringify({
		type: 'stream_event',
		event: {
			type: 'content_block_delta',
			delta: {type: 'thinking_delta', thinking: '…'},
		},
	});
	assert.equal(parseStreamLine(thinking), null);
	assert.equal(parseStreamLine('{"type":"system","subtype":"init"}'), null);
	assert.equal(parseStreamLine('   '), null);
	assert.equal(parseStreamLine('{pas du json'), null);
});

test('parseStreamLine remonte is_error du verdict raté', () => {
	const r = parseStreamLine(
		JSON.stringify({type: 'result', total_cost_usd: 0, is_error: true}),
	);
	assert.deepEqual(r, {cost: 0, isError: true});
});
