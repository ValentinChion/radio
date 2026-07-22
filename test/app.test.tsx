// Le seul test Ink : un parcours nominal. La couverture fine est dans les
// modules purs (present, dantotsu, claude, score…) ; ici on vérifie que la couche
// se câble, rend, et que `b` ouvre bien la vue révélation. Un seul `render` par
// process : ink casse l'input d'une instance montée après une autre (raw-mode
// global). Et il faut laisser useInput se monter AVANT de simuler une frappe.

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

test('le TUI rend le tableau, puis `b` ouvre la vue révélation sur un brouillon existant', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'radio-ui-'));
	mkdirSync(dir, {recursive: true});
	const strong = card({id: 'a', line: 'la garde de resize Ink', score: 30});
	writeFileSync(
		join(dir, 'cards.json'),
		JSON.stringify([
			strong,
			card({id: 'b', line: 'clamp asymétrique frontend', score: 12}),
		]),
	);
	// un brouillon déjà sur disque pour la carte sélectionnée → `b` le ROUVRE
	// (chemin Q8), sans relancer aucun job headless (donc aucun spawn en test).
	writeFileSync(
		join(dir, `dantotsu-${strong.kind}-${strong.startTs}.md`),
		'# 🎓 Dantotsu — la garde de resize Ink\n## 1. Défaut vu\ncorps du brouillon\n',
	);
	writeFileSync(
		join(dir, `dantotsu-${strong.kind}-${strong.startTs}.cost`),
		'0.0123',
	);
	process.env['RADIO_DIR'] = dir;

	const {lastFrame, stdin, unmount} = render(
		(await import('../src/ui/app.tsx')).appElement({autoSync: false}),
	);
	// unmount TOUJOURS (même si une assertion casse) : sinon le fs.watch de l'app
	// fuit et le runner ne rend jamais la main.
	try {
		const table = lastFrame() ?? '';
		assert.match(table, /R A D I O/); // le bandeau
		assert.match(table, /resize Ink/); // la carte forte
		assert.match(table, /█/); // la densité radiographique
		assert.match(table, /clore/); // le pied

		await new Promise(r => setTimeout(r, 120)); // laisser useInput se monter
		stdin.write('b');
		await new Promise(r => setTimeout(r, 250));
		const draft = lastFrame() ?? '';
		assert.match(draft, /RÉVÉLATION/); // le fil d'étapes
		assert.match(draft, /prêt/); // phase finale (brouillon déjà là)
		assert.match(draft, /corps du brouillon/); // le markdown rendu dans la plaque
		assert.match(draft, /\$0\.0123/); // le coût, lu du sidecar
	} finally {
		unmount();
		delete process.env['RADIO_DIR'];
	}
});
