#!/usr/bin/env node
// Un seul binaire, un argv : sans argument → le TUI, `sync` → la sonde
// headless. Le clivage n'est pas CLI vs TUI, c'est headless vs interactif —
// launchd le force, il n'a ni humain ni terminal.

import {spawnSync} from 'node:child_process';
import {
	createWriteStream,
	mkdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import {sync} from './core/sync.ts';
import {audit, saveAudit} from './core/audit.ts';
import {loadCards} from './core/cards.ts';
import {readTranscript} from './core/transcript.ts';
import {radioDir} from './core/store.ts';
import {
	streamDantotsu,
	draftPath,
	partPath,
	errPath,
	costPath,
} from './core/dantotsu.ts';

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

	// On streame les deltas dans le .part (que le TUI tail), puis on range :
	// succès → réécrit propre + rename atomique en .md + coût dans .cost ; échec
	// → un .err avec la raison. La phase se lit à la présence de ces fichiers.
	mkdirSync(radioDir(), {recursive: true});
	rmSync(errPath(card), {force: true}); // efface un échec précédent
	const part = createWriteStream(partPath(card));
	const res = await streamDantotsu(
		card,
		readTranscript(card.transcript, {withCode: true}), // le brouillon a besoin du code
		t => part.write(t),
	);
	await new Promise<void>(r => part.end(r));

	if (!res) {
		writeFileSync(
			errPath(card),
			'claude injoignable ou session illisible — brouillon non écrit.',
		);
		rmSync(partPath(card), {force: true});
		console.error('échec de la rédaction du brouillon');
		process.exit(1);
	}

	writeFileSync(partPath(card), res.markdown); // réécrit propre (fences retirées)
	writeFileSync(costPath(card), String(res.costUsd));
	renameSync(partPath(card), draftPath(card)); // atomique : un seul event de création
	// Presse-papier sur macOS (best-effort) : le dantotsu est prêt à coller.
	try {
		spawnSync('pbcopy', {input: res.markdown});
	} catch {
		/* pas de pbcopy — le fichier suffit */
	}

	console.log(`brouillon écrit : ${draftPath(card)}`);
} else {
	const {startTui} = await import('./ui/app.tsx');
	startTui();
}
