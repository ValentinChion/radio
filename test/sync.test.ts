import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sync} from '../src/core/sync.ts';
import {loadCards} from '../src/core/cards.ts';
import {changed, loadWatermark} from '../src/core/watermark.ts';
import {listTranscripts} from '../src/core/transcript.ts';
import type {Articulation} from '../src/core/articulate.ts';

// Le modèle, en dur : les tests de sync vérifient la comptabilité du passage,
// pas la qualité d'une ligne. Un vrai appel les rendrait lents et payants.
const stub = (): Articulation => ({
	kind: 'dantotsu',
	line: 'une ligne',
	costUsd: 0.01,
});

// Un transcript synthétique : `edits` éditions espacées, sur `file`.
function transcript(file: string, edits: number, startMin: number): string {
	const base = Date.parse('2026-07-17T09:00:00Z');
	const lines = [];
	for (let i = 0; i < edits; i++) {
		lines.push(
			JSON.stringify({
				type: 'assistant',
				timestamp: new Date(base + (startMin + i * 3) * 60_000).toISOString(),
				message: {
					content: [
						{
							type: 'tool_use',
							id: `t${i}`,
							name: 'Edit',
							input: {file_path: file},
						},
					],
				},
			}),
		);
	}

	return lines.join('\n');
}

function fixture(): {projects: string; radio: string} {
	const root = mkdtempSync(join(tmpdir(), 'radio-sync-'));
	const projects = join(root, 'projects');
	mkdirSync(join(projects, 'projet-a'), {recursive: true});
	process.env['RADIO_PROJECTS'] = projects;
	process.env['RADIO_DIR'] = join(root, 'radio');
	return {projects, radio: join(root, 'radio')};
}

test('la limite N ne scelle pas les frictions laissées de côté', () => {
	const {projects} = fixture();
	// Trois transcripts, chacun porte une friction ; on n'en articule qu'une.
	for (const [i, name] of ['a', 'b', 'c'].entries()) {
		writeFileSync(
			join(projects, 'projet-a', `${name}.jsonl`),
			transcript(`/src/${name}.ts`, 5 + i, 0),
		);
	}

	const result = sync(1, stub);
	assert.ok(result.found >= 3, 'les trois frictions doivent être vues');

	// Le fichier dont la friction n'a pas été traitée doit rester « à rouvrir ».
	const mark = loadWatermark();
	const stillTodo = changed(listTranscripts(), mark);
	assert.ok(
		stillTodo.length >= 2,
		`les fichiers en attente doivent rester au menu, vu: ${stillTodo.length}`,
	);

	delete process.env['RADIO_PROJECTS'];
	delete process.env['RADIO_DIR'];
});

test('un second passage ne recrée pas les cartes du premier', () => {
	const {projects} = fixture();
	writeFileSync(
		join(projects, 'projet-a', 'a.jsonl'),
		transcript('/src/a.ts', 6, 0),
	);

	sync(2, stub);
	const after = loadCards().length;
	assert.ok(after > 0, 'le premier passage doit créer des cartes');
	sync(2, stub);
	assert.equal(loadCards().length, after, 'aucune carte en double');

	delete process.env['RADIO_PROJECTS'];
	delete process.env['RADIO_DIR'];
});
