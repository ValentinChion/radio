// L'appel `claude -p`, partagé par tout ce qui interroge le modèle (articulate,
// audit). Un seul endroit — parce que la garantie qui compte est une garantie de
// sécurité : la clé API ne doit JAMAIS suivre dans l'enfant, sinon la dépense
// bascule en euros au lieu du quota Max, en silence. La dupliquer, c'est risquer
// qu'un jour un côté soit corrigé et pas l'autre.

import {execFileSync} from 'node:child_process';

// `claude -p` utilise ANTHROPIC_API_KEY dès qu'elle est présente, sans le dire.
// On la retire de l'environnement de l'enfant : la seule auth qui reste est le
// login Claude Code (abonnement Max), et la dépense est du quota, pas des euros.
export function subscriptionEnv(): NodeJS.ProcessEnv {
	const env = {...process.env};
	delete env['ANTHROPIC_API_KEY'];
	return env;
}

// Rend le stdout brut (JSON, via --output-format json) ou null si l'appel a raté.
// Aucun appelant ne doit mourir parce que le modèle a hoqueté.
export function runClaude(
	prompt: string,
	input: string,
	model: string,
): string | null {
	try {
		return execFileSync(
			'claude',
			[
				'-p',
				'--model',
				model,
				'--allowed-tools',
				'',
				'--max-turns',
				'1',
				'--output-format',
				'json',
			],
			{
				input: `${prompt}\n\n${input}`,
				encoding: 'utf8',
				env: subscriptionEnv(),
				maxBuffer: 10 * 1024 * 1024,
			},
		);
	} catch {
		return null;
	}
}

// Extrait le texte de réponse et le coût déclaré d'une sortie `claude -p --json`.
export function claudeResult(
	raw: string,
): {text: string; costUsd: number} | null {
	try {
		const parsed = JSON.parse(raw);
		const cost = Number(parsed?.total_cost_usd ?? 0);
		return {
			text: String(parsed?.result ?? ''),
			costUsd: Number.isFinite(cost) ? cost : 0,
		};
	} catch {
		return null;
	}
}
