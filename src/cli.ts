#!/usr/bin/env node
// Un seul binaire, un argv : sans argument → le TUI, `sync` → la sonde
// headless. Le clivage n'est pas CLI vs TUI, c'est headless vs interactif —
// launchd le force, il n'a ni humain ni terminal.

import {sync} from './core/sync.ts';
import {audit, saveAudit} from './core/audit.ts';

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
} else {
	console.error(
		'le TUI n’existe pas encore — `radio sync` / `radio audit` en attendant',
	);
	process.exit(1);
}
