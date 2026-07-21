// Le seul test Ink : un parcours nominal. La couverture est dans les modules
// purs (present, score…) ; ici on vérifie juste que la couche se câble et rend.

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {render} from 'ink-testing-library';
import type {Card} from '../src/core/cards.ts';

const NOW = Date.now();
const card = (over: Partial<Card> & {id: string}): Card => ({
	kind: 'thrash',
	target: '/src/a.ts',
	detail: '6 éditions',
	line: 'la garde de resize Ink',
	classification: 'dantotsu',
	score: 30,
	transcript: '/proj/-Users-x-src-radio/t.jsonl',
	startTs: NOW - 3 * 86_400_000,
	endTs: NOW - 3 * 86_400_000,
	createdAt: NOW - 3 * 86_400_000,
	...over,
});

test('le TUI rend le bandeau, le tableau et le pied sans planter', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'radio-ui-'));
	mkdirSync(dir, {recursive: true});
	writeFileSync(
		join(dir, 'cards.json'),
		JSON.stringify([
			card({id: 'a', line: 'la garde de resize Ink', score: 30}),
			card({id: 'b', line: 'clamp asymétrique frontend', score: 12}),
		]),
	);
	process.env['RADIO_DIR'] = dir;

	const {lastFrame, unmount} = render(
		(await import('../src/ui/app.tsx')).appElement({autoSync: false}),
	);
	const frame = lastFrame() ?? '';

	assert.match(frame, /R A D I O/); // le bandeau
	assert.match(frame, /resize Ink/); // la carte forte
	assert.match(frame, /█/); // la densité radiographique
	assert.match(frame, /clore/); // le pied
	unmount();

	delete process.env['RADIO_DIR'];
});
