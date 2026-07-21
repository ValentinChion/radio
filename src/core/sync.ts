// `radio sync` — la sonde. Relève les transcripts, détecte, articule, range.
//
// Tourne sous launchd, sans humain ni terminal. Tout ce qui peut échouer ici
// doit échouer discrètement : un passage raté est rattrapé au suivant.

import {existsSync, mkdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {detect} from './heuristics.ts';
import {articulate} from './articulate.ts';
import {listTranscripts, readTranscript} from './transcript.ts';
import {
	advance,
	changed,
	loadWatermark,
	saveWatermark,
	signalId,
} from './watermark.ts';
import {journal, loadCards, saveCards} from './cards.ts';
import type {Card} from './cards.ts';
import {radioDir, radioPath} from './store.ts';

// Le nombre de cartes articulées par passage. C'est le bouton de coût : chaque
// articulation vaut ~20 s et un appel modèle. Si ça dérape, on baisse N et rien
// d'autre ne change — le tableau reste plein, juste plus court.
const N = 5;

const LOCK_MS = 15 * 60 * 1000;

// Le TUI peut lancer un sync pendant que launchd en lance un : deux passages
// concurrents écriraient cards.json en même temps. Un lockfile suffit.
// ponytail: lock par fichier, périmé au bout de 15 min pour qu'un crash ne
// bloque pas la sonde à vie. Pas de PID à vérifier — si ça devient un problème,
// écrire le pid et tester `process.kill(pid, 0)`.
function lock(): (() => void) | null {
	const file = radioPath('sync.lock');
	try {
		mkdirSync(radioDir(), {recursive: true}); // premier passage : rien n'existe encore
		if (existsSync(file) && Date.now() - statSync(file).mtimeMs < LOCK_MS) {
			return null;
		}

		writeFileSync(file, String(process.pid));
		return () => rmSync(file, {force: true});
	} catch {
		return null;
	}
}

export type SyncResult = {
	scanned: number;
	found: number; // frictions nouvelles vues
	articulated: number; // cartes réellement créées
	costUsd: number;
};

// `say` est injectable pour une seule raison : sans ça, la suite de tests
// appellerait un vrai modèle — lente, non déterministe, et payée en quota.
export function sync(limit = N, say = articulate): SyncResult {
	const release = lock();
	if (!release) return {scanned: 0, found: 0, articulated: 0, costUsd: 0};

	try {
		const files = listTranscripts();
		const mark = loadWatermark();
		const todo = changed(files, mark);
		const cards = loadCards();
		const known = new Set(cards.map(c => c.id));

		type Candidate = {
			id: string;
			path: string;
			turns: ReturnType<typeof readTranscript>;
			signal: ReturnType<typeof detect>[number];
		};
		const candidates: Candidate[] = [];
		for (const file of todo) {
			const turns = readTranscript(file.path);
			for (const signal of detect(turns)) {
				const id = signalId(signal);
				if (known.has(id)) continue;
				known.add(id); // une friction vue dans deux transcripts (`--resume`) reste une
				candidates.push({id, path: file.path, turns, signal});
			}
		}

		candidates.sort((a, b) => b.signal.score - a.signal.score);
		const retained = candidates.slice(0, limit);

		let costUsd = 0;
		let articulated = 0;
		for (const {id, path, turns, signal} of retained) {
			const said = say(turns, signal);
			if (!said) continue; // rien plutôt qu'une ligne inventée
			costUsd += said.costUsd;
			const card: Card = {
				id,
				kind: signal.kind,
				target: signal.target,
				detail: signal.detail,
				line: said.line,
				classification: said.kind,
				score: signal.score,
				transcript: path,
				startTs: signal.startTs,
				endTs: signal.endTs,
				createdAt: Date.now(),
			};
			cards.push(card);
			articulated++;
			journal({at: card.createdAt, event: 'found', id, line: said.line});
		}

		saveCards(cards);

		// Le piège : avancer le watermark sur *tous* les fichiers scellerait les
		// frictions laissées de côté par la limite — leur fichier serait « déjà
		// lu » au prochain passage et elles ne remonteraient jamais. On laisse
		// donc en arrière les fichiers dont il reste des candidats.
		const leftover = new Set(candidates.slice(limit).map(c => c.path));
		saveWatermark(advance(files.filter(f => !leftover.has(f.path))));

		return {
			scanned: todo.length,
			found: candidates.length,
			articulated,
			costUsd,
		};
	} finally {
		release();
	}
}
