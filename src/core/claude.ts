// L'appel `claude -p`, partagé par tout ce qui interroge le modèle (articulate,
// audit). Un seul endroit — parce que la garantie qui compte est une garantie de
// sécurité : la clé API ne doit JAMAIS suivre dans l'enfant, sinon la dépense
// bascule en euros au lieu du quota Max, en silence. La dupliquer, c'est risquer
// qu'un jour un côté soit corrigé et pas l'autre.

import {execFileSync, spawn} from 'node:child_process';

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

// Une ligne de la sortie `--output-format stream-json` qui nous intéresse : un
// delta de texte, ou le verdict final (coût + succès). Tout le reste — le
// thinking, les events système/hook — est ignoré (pur, testé à part).
export function parseStreamLine(
	line: string,
): {text?: string; cost?: number; isError?: boolean} | null {
	const t = line.trim();
	if (!t) return null;
	let o: any;
	try {
		o = JSON.parse(t);
	} catch {
		return null;
	}
	if (o?.type === 'result') {
		const cost = Number(o.total_cost_usd ?? 0);
		return {
			cost: Number.isFinite(cost) ? cost : 0,
			isError: Boolean(o.is_error),
		};
	}
	if (
		o?.type === 'stream_event' &&
		o.event?.type === 'content_block_delta' &&
		o.event.delta?.type === 'text_delta'
	) {
		return {text: String(o.event.delta.text ?? '')};
	}
	return null;
}

// Comme runClaude, mais streamé : chaque delta de texte passe par onDelta au fil
// de l'eau. Résout le coût final, ou null si l'appel a raté (mort, non-zéro, ou
// is_error). Même garde-fou sécurité : subscriptionEnv() retire la clé API.
export function streamClaude(
	prompt: string,
	input: string,
	model: string,
	onDelta: (text: string) => void,
): Promise<{costUsd: number} | null> {
	return new Promise(resolve => {
		let child;
		try {
			child = spawn(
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
					'stream-json',
					'--include-partial-messages',
					'--verbose',
				],
				{env: subscriptionEnv(), stdio: ['pipe', 'pipe', 'ignore']},
			);
		} catch {
			return resolve(null);
		}

		let cost = 0;
		let ok = false;
		let buf = '';
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => {
			buf += chunk;
			let nl: number;
			while ((nl = buf.indexOf('\n')) !== -1) {
				const ev = parseStreamLine(buf.slice(0, nl));
				buf = buf.slice(nl + 1);
				if (ev?.text) onDelta(ev.text);
				if (ev?.cost !== undefined) {
					cost = ev.cost;
					ok = !ev.isError;
				}
			}
		});
		child.on('error', () => resolve(null));
		child.on('close', code =>
			resolve(ok && code === 0 ? {costUsd: cost} : null),
		);
		child.stdin.end(`${prompt}\n\n${input}`);
	});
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
