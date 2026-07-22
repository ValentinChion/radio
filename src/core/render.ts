// Rendu compact d'une suite de tours en texte.
//
// Un seul format, trois usages : le reçu que le TUI montre à la demande, la
// fenêtre qu'on donne au modèle pour articuler, l'audit qui cherche les angles
// morts. On garde l'intention (prose, quel fichier, quelle commande, quelles
// erreurs) et on jette le volume (contenus de fichiers, sorties d'outil qui
// ont réussi). C'est ça qui rend l'appel modèle bon marché.

import {basename} from 'node:path';
import type {Turn} from './transcript.ts';

const clock = (ts: number) => {
	const d = new Date(ts);
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const squash = (text: string, max: number) => {
	const one = text.replace(/\s+/g, ' ').trim();
	return one.length > max ? one.slice(0, max) + '…' : one;
};

const shortTarget = (name: string, target: string) => {
	if (target === '') return '';
	if (name === 'Bash') return squash(target, 80);
	return target.includes('/') ? basename(target) : target;
};

export type RenderOptions = {
	prose?: number; // longueur max d'un bloc de prose
	error?: number; // longueur max d'un message d'erreur
	code?: boolean; // émettre le diff/contenu des edits (si capturé) — pour le dantotsu
};

export function renderTranscript(
	turns: Turn[],
	options: RenderOptions = {},
): string {
	const prose = options.prose ?? 600;
	const errorMax = options.error ?? 200;
	const lines: string[] = [];

	for (const turn of turns) {
		const who = turn.role === 'user' ? 'vous' : 'claude';
		if (turn.text !== '')
			lines.push(`[${clock(turn.ts)}] ${who}: ${squash(turn.text, prose)}`);

		for (const use of turn.uses) {
			const t = shortTarget(use.name, use.target);
			lines.push(`         · ${use.name}${t ? ` ${t}` : ''}`);
			if (options.code && use.code)
				for (const l of use.code.split('\n')) lines.push(`           | ${l}`);
		}

		for (const result of turn.results) {
			if (!result.isError) continue; // le succès est du volume, pas de la friction
			lines.push(`         ✗ ${squash(result.text, errorMax)}`);
		}
	}

	return lines.join('\n');
}
