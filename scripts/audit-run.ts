// Étape 2 de l'audit : passer l'échantillon au modèle pour trouver ce que les
// heuristiques ratent. Rend chaque session en compact, demande à Sonnet s'il y
// a matière à rétrospective — indépendamment de la douceur du parcours — puis
// recoupe avec la case du 2×2.
//
//   tsx scripts/audit-run.ts <fichier.jsonl> [<fichier.jsonl> ...]
//
// Recherche ponctuelle sur abonnement Max. Pas de clé API (sinon facturation).

import {execFileSync} from 'node:child_process';
import {readTranscript} from '../src/core/transcript.ts';
import {renderTranscript} from '../src/core/render.ts';

if (process.env.ANTHROPIC_API_KEY) {
	console.error(
		'ANTHROPIC_API_KEY est défini — cet audit facturerait au token. Abort.',
	);
	process.exit(1);
}

const PROMPT = `Tu analyses la transcription compacte d'une session de codage assistée par IA.

Question, en français, en 3 lignes maximum :
1. Indépendamment de la douceur du parcours, y a-t-il ici une MATIÈRE À RÉTROSPECTIVE ? Un bug qui n'aurait pas dû exister, un design repris, un contournement accepté, un motif récurrent ? (Pas « l'IA a galéré » — ça, on le détecte déjà. Ce qui t'intéresse : le fond du travail.)
2. Si oui : une ligne qui la nomme.
3. Quelle SIGNATURE STRUCTURELLE elle a laissée, s'il y en a une (erreurs d'outil ? éditions répétées ? un commit "fix" ? une remarque de l'utilisateur ? AUCUNE — visible seulement au sens ?).
Si rien ne mérite de rétrospective, dis-le franchement.`;

const files = process.argv.slice(2);
if (files.length === 0) {
	console.error('usage: tsx scripts/audit-run.ts <fichier.jsonl> ...');
	process.exit(1);
}

for (const path of files) {
	const turns = readTranscript(path);
	const rendered = renderTranscript(turns);
	const input = `${PROMPT}\n\n--- TRANSCRIPTION ---\n${rendered}`;
	console.log(
		`\n${'='.repeat(72)}\n${path}  (${turns.length} tours, ${rendered.length} car.)\n`,
	);
	try {
		const out = execFileSync(
			'claude',
			['-p', '--model', 'sonnet', '--allowed-tools', '', '--max-turns', '1'],
			{input, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024},
		);
		console.log(out.trim());
	} catch (error) {
		console.error('échec:', (error as Error).message.slice(0, 200));
	}
}
