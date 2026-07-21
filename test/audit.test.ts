import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
	audit,
	extractJson,
	sampleRecent,
	type Finding,
	type Reader,
} from '../src/core/audit.ts';
import type {TranscriptFile} from '../src/core/transcript.ts';

const NOW = Date.parse('2026-07-21T09:00:00Z');
const DAY = 86_400_000;

const tf = (path: string, ageDays: number): TranscriptFile => ({
	path,
	project: 'p',
	size: 1,
	mtime: NOW - ageDays * DAY,
});

test('extractJson survit aux ``` et à la préface — le vrai comportement du modèle', () => {
	assert.deepEqual(extractJson('```json\n{"findings":[]}\n```'), {
		findings: [],
	});
	assert.deepEqual(
		extractJson('Voici :\n{"findings":[{"material":"x"}]} voilà'),
		{
			findings: [{material: 'x'}],
		},
	);
	assert.equal(extractJson('pas de json ici'), null);
});

test('l’échantillon ne retient que les sessions récentes', () => {
	const files = [tf('/a', 1), tf('/b', 10), tf('/c', 30), tf('/d', 100)];
	// pick = identité, pour observer le filtre sans hasard
	const sample = sampleRecent(files, NOW, 8, items => items);
	assert.deepEqual(
		sample.map(f => f.path),
		['/a', '/b'],
	);
});

// Un vrai transcript minimal avec une friction (thrash) détectable.
function sessionFile(dir: string, name: string): string {
	const base = Date.parse('2026-07-20T09:00:00Z');
	const lines = [0, 3, 6, 9].map(min =>
		JSON.stringify({
			type: 'assistant',
			timestamp: new Date(base + min * 60_000).toISOString(),
			message: {
				content: [
					{
						type: 'tool_use',
						id: `t${min}`,
						name: 'Edit',
						input: {file_path: '/src/x.ts'},
					},
				],
			},
		}),
	);
	const path = join(dir, name);
	writeFileSync(path, lines.join('\n'));
	return path;
}

function fixture() {
	const root = mkdtempSync(join(tmpdir(), 'radio-audit-'));
	const projects = join(root, 'projects');
	mkdirSync(join(projects, 'proj'), {recursive: true});
	process.env['RADIO_PROJECTS'] = projects;
	process.env['RADIO_DIR'] = join(root, 'radio');
	sessionFile(join(projects, 'proj'), 'a.jsonl');
	sessionFile(join(projects, 'proj'), 'b.jsonl');
}

const teardown = () => {
	delete process.env['RADIO_PROJECTS'];
	delete process.env['RADIO_DIR'];
};

test('recall = couvertes / total, et les ratées sont les non-couvertes', () => {
	fixture();
	// Le lecteur factice : première session tout couvert, seconde une matière ratée.
	let call = 0;
	const read: Reader = (
		_r,
		_lines,
		session,
	): {findings: Finding[]; costUsd: number} => {
		call++;
		return call === 1
			? {
					findings: [{session, material: 'm1', covered: true, why: ''}],
					costUsd: 0.01,
				}
			: {
					findings: [
						{session, material: 'm2', covered: true, why: ''},
						{session, material: 'm3', covered: false, why: 'sémantique pur'},
					],
					costUsd: 0.02,
				};
	};

	const r = audit(NOW, read, items => items); // pick = tout
	assert.equal(r.sampleSize, 2);
	assert.equal(r.findings.length, 3);
	assert.equal(r.recall, 2 / 3);
	assert.deepEqual(
		r.misses.map(m => m.material),
		['m3'],
	);
	assert.equal(r.costUsd, 0.03);
	teardown();
});

test('aucune matière trouvée = recall parfait, pas NaN', () => {
	fixture();
	const read: Reader = () => ({findings: [], costUsd: 0});
	const r = audit(NOW, read, items => items);
	assert.equal(r.recall, 1);
	assert.equal(r.misses.length, 0);
	teardown();
});
