import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {convert, loadCards, type Card} from '../src/core/cards.ts';

const NOW = 1_700_000_000_000;

const card = (over: Partial<Card> & {id: string}): Card => ({
	kind: 'thrash',
	target: '/a.ts',
	detail: '',
	line: 'une friction',
	classification: 'dantotsu',
	score: 10,
	transcript: '/t.jsonl',
	startTs: NOW,
	endTs: NOW,
	createdAt: NOW,
	...over,
});

function fixture(cards: Card[]) {
	const dir = mkdtempSync(join(tmpdir(), 'radio-cards-'));
	mkdirSync(dir, {recursive: true});
	writeFileSync(join(dir, 'cards.json'), JSON.stringify(cards));
	process.env['RADIO_DIR'] = dir;
	return dir;
}

test('convertir pose doneAt, le lien, et journalise une fois', () => {
	const dir = fixture([card({id: 'a'})]);

	convert('a', NOW, 'https://notion.so/dantotsu');
	const [c] = loadCards();
	assert.equal(c!.doneAt, NOW);
	assert.equal(c!.dantotsuUrl, 'https://notion.so/dantotsu');

	const journal = readFileSync(join(dir, 'journal.jsonl'), 'utf8').trim();
	assert.equal(journal.split('\n').length, 1);
	assert.match(journal, /"event":"done"/);

	// Represser : n'actualise que le lien, ne re-date pas, ne re-journalise pas.
	convert('a', NOW + 999, 'https://notion.so/v2');
	assert.equal(loadCards()[0]!.doneAt, NOW); // date d'origine gardée
	assert.equal(loadCards()[0]!.dantotsuUrl, 'https://notion.so/v2');
	assert.equal(
		readFileSync(join(dir, 'journal.jsonl'), 'utf8').trim().split('\n').length,
		1,
	);

	delete process.env['RADIO_DIR'];
});

test('convertir sans lien reste possible — on convertit quand même', () => {
	fixture([card({id: 'b'})]);
	convert('b', NOW);
	const [c] = loadCards();
	assert.equal(c!.doneAt, NOW);
	assert.equal(c!.dantotsuUrl, undefined);
	delete process.env['RADIO_DIR'];
});
