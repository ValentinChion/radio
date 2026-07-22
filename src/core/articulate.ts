// L'articulation : nommer une friction pour qu'elle réveille le moment vécu.
//
// Les heuristiques trouvent *où* est la friction ; elles ne savent pas la
// nommer. « 35 tours en 37 min » ne réveille rien six jours plus tard. Le
// modèle reçoit la fenêtre seule et rend une ligne — un crochet dans la
// mémoire, pas un rapport.

import {runClaude, claudeResult} from './claude.ts';
import {renderTranscript} from './render.ts';
import {window} from './heuristics.ts';
import type {Signal} from './heuristics.ts';
import type {Turn} from './transcript.ts';

export type Articulation = {
	kind: 'dantotsu' | 'amélioration';
	line: string;
	costUsd: number;
};

const PROMPT = `Tu lis la transcription compacte d'un moment de friction dans une session de codage assistée par IA.

Rends EXACTEMENT une ligne, rien d'autre, au format :
dantotsu|<la ligne>
ou
amélioration|<la ligne>

« dantotsu » = matière à réflexion, un sujet de fond qui mérite qu'on y revienne.
« amélioration » = une chose concrète à corriger ou à apprendre.

La ligne doit être un DÉCLENCHEUR DE MÉMOIRE pour la personne qui a vécu ce moment : nomme le sujet précis et son coût. Pas de conseil, pas de résumé du transcript. Maximum 100 caractères. En français.`;

export function articulate(
	turns: Turn[],
	signal: Signal,
	model = 'haiku',
): Articulation | null {
	const rendered = renderTranscript(window(turns, signal));
	if (rendered.trim() === '') return null;

	const raw = runClaude(
		PROMPT,
		`--- FRICTION : ${signal.detail} ---\n${rendered}`,
		model,
	);
	return raw === null ? null : parseArticulation(raw);
}

// Le modèle bavarde, préface, ou rend du JSON malformé. Rien de tout ça ne doit
// tuer un passage — et une ligne qu'on n'a pas su lire vaut mieux qu'une ligne
// inventée : on rend null, la friction reste au tableau sans être nommée.
// L'extraction texte+coût du JSON `claude -p` est partagée avec l'audit et le
// dantotsu (`claudeResult`) : ici on ne fait que lire la ligne au-dessus.
export function parseArticulation(raw: string): Articulation | null {
	const result = claudeResult(raw);
	if (!result) return null;

	const match = /^\s*(dantotsu|am[ée]lioration)\s*\|\s*(.+)$/im.exec(
		result.text,
	);
	if (!match) return null;

	return {
		kind: match[1]!.toLowerCase().startsWith('d') ? 'dantotsu' : 'amélioration',
		line: match[2]!.trim().slice(0, 120),
		costUsd: result.costUsd,
	};
}
