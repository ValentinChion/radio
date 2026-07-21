#!/usr/bin/env node
// Un seul binaire, un argv : sans argument → le TUI, `sync` → la sonde
// headless. Le clivage n'est pas CLI vs TUI, c'est headless vs interactif —
// launchd le force, il n'a ni humain ni terminal.

import {spawnSync} from 'node:child_process';
import {sync} from './core/sync.ts';
import {audit, saveAudit} from './core/audit.ts';
import {loadCards} from './core/cards.ts';
import {readTranscript} from './core/transcript.ts';
import {draftDantotsu, saveDraft} from './core/dantotsu.ts';

if (process.argv[2] === 'sync') {
	const r = sync();
	console.log(
		`${r.scanned} transcripts rouverts — ${r.found} frictions nouvelles, ${r.articulated} articulées ($${r.costUsd.toFixed(4)})`,
	);
} else if (process.argv[2] === 'audit') {
	const r = audit();
	saveAudit(r);
	console.log(
		`recall@${r.n} = ${Math.round(r.recall * 100)}% sur ${r.sampleSize} sessions — ${r.misses.length} ratée(s) à promouvoir ($${r.costUsd.toFixed(4)})`,
	);
	for (const m of r.misses) console.log(`  ✗ ${m.material}`);
} else if (process.argv[2] === 'draft') {
	// Sélecteur = startTs (argv-safe, contrairement à l'id qui contient des \0).
	const startTs = Number(process.argv[3]);
	const card = loadCards().find(c => c.startTs === startTs);
	if (!card) {
		console.error('carte introuvable');
		process.exit(1);
	}

	const markdown = draftDantotsu(card, readTranscript(card.transcript));
	if (!markdown) {
		console.error('échec de la rédaction du brouillon');
		process.exit(1);
	}

	const path = saveDraft(card, markdown);
	// Presse-papier sur macOS (best-effort) : le dantotsu est prêt à coller.
	try {
		spawnSync('pbcopy', {input: markdown});
	} catch {
		/* pas de pbcopy — le fichier suffit */
	}

	console.log(`brouillon écrit : ${path}`);
} else {
	const {startTui} = await import('./ui/app.tsx');
	startTui();
}
