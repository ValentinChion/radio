import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
	advance,
	changed,
	loadWatermark,
	saveWatermark,
	signalId,
} from '../src/core/watermark.ts';
import {detect} from '../src/core/heuristics.ts';
import type {TranscriptFile} from '../src/core/transcript.ts';
import type {Turn} from '../src/core/transcript.ts';

const file = (path: string, size: number, mtime: number): TranscriptFile => ({
	path,
	project: 'p',
	size,
	mtime,
});

test('un fichier inchangé est sauté, un fichier qui grossit est rouvert', () => {
	const before = [file('/a.jsonl', 100, 10), file('/b.jsonl', 200, 20)];
	const mark = advance(before);

	assert.deepEqual(changed(before, mark), []);

	const after = [file('/a.jsonl', 150, 30), file('/b.jsonl', 200, 20)];
	assert.deepEqual(
		changed(after, mark).map(f => f.path),
		['/a.jsonl'],
	);
});

test('un fichier tronqué est rouvert, pas ignoré', () => {
	const mark = advance([file('/a.jsonl', 500, 10)]);
	const truncated = [file('/a.jsonl', 80, 40)];
	assert.equal(changed(truncated, mark).length, 1);
});

test('un transcript disparu sort du watermark', () => {
	const mark = advance([file('/a.jsonl', 1, 1), file('/b.jsonl', 1, 1)]);
	assert.deepEqual(Object.keys(advance([file('/a.jsonl', 1, 1)])), [
		'/a.jsonl',
	]);
	assert.ok('/b.jsonl' in mark); // il y était bien avant
});

test('aller-retour sur disque, et un watermark illisible coûte un scan complet', () => {
	const dir = mkdtempSync(join(tmpdir(), 'radio-'));
	process.env['RADIO_DIR'] = dir;
	const path = join(dir, 'watermark.json');

	const files = [file('/a.jsonl', 42, 7)];
	saveWatermark(advance(files), path);
	assert.deepEqual(changed(files, loadWatermark(path)), []);

	writeFileSync(path, '{tronqué');
	assert.deepEqual(changed(files, loadWatermark(path)), files); // tout à refaire

	delete process.env['RADIO_DIR'];
});

test('idempotence : deux passages sur le même transcript donnent les mêmes id', () => {
	const at = (min: number) => Date.parse('2026-07-17T09:00:00Z') + min * 60_000;
	const turns: Turn[] = [0, 3, 6, 9].map(min => ({
		ts: at(min),
		role: 'assistant' as const,
		text: '',
		uses: [{id: `t${min}`, name: 'Edit', target: '/src/a.ts'}],
		results: [],
	}));

	const ids = (t: Turn[]) => detect(t).map(s => signalId(s));
	assert.ok(ids(turns).length > 0); // sinon le test ne prouve rien
	assert.deepEqual(ids(turns), ids(turns));

	// Une reprise (`--resume`) recopie l'historique dans un nouveau fichier : la
	// même friction, lue depuis deux transcripts, doit rester une seule carte.
	const reprise = [...turns, {...turns[0]!, ts: at(400)}];
	assert.ok(ids(reprise).some(id => ids(turns).includes(id)));
});
