// Lecture des transcripts Claude Code (`~/.claude/projects/**/*.jsonl`).
//
// Le format n'est pas documenté et bouge : la règle est de dégrader proprement.
// Toute ligne qu'on ne comprend pas est ignorée, jamais une exception.

import {homedir} from 'node:os';
import {join} from 'node:path';
import {readFileSync, readdirSync, statSync} from 'node:fs';

export type ToolUse = {
	id: string;
	name: string;
	target: string; // fichier édité/lu, ou commande bash — '' si sans objet
	code?: string; // le diff/contenu réel — capturé seulement à la demande (dantotsu)
};

export type ToolResult = {
	id: string;
	isError: boolean;
	text: string;
};

export type Turn = {
	ts: number; // ms epoch
	role: 'user' | 'assistant';
	text: string; // texte utilisateur réel ('' pour un tour sans prose)
	uses: ToolUse[];
	results: ToolResult[];
};

export function projectsDir(): string {
	return process.env.RADIO_PROJECTS ?? join(homedir(), '.claude', 'projects');
}

// Le « sujet » d'un appel d'outil : ce autour de quoi la friction tourne.
function targetOf(name: string, input: Record<string, unknown>): string {
	const file = input['file_path'] ?? input['notebook_path'] ?? input['path'];
	if (typeof file === 'string') return file;
	const command = input['command'];
	if (typeof command === 'string') return command;
	const pattern = input['pattern'];
	if (typeof pattern === 'string') return pattern;
	return '';
}

// Le code réel d'un appel d'outil : le diff d'un Edit, le contenu d'un Write.
// Coûteux en mémoire sur tout un transcript → jamais capturé par défaut, seulement
// pour le brouillon de dantotsu (qui a besoin de voir le code, pas juste le nom
// du fichier). Tronqué : on veut l'exemple, pas le fichier entier.
function codeOf(name: string, input: Record<string, unknown>): string {
	const cut = (v: unknown, n: number): string =>
		typeof v === 'string' ? (v.length > n ? v.slice(0, n) + '\n…' : v) : '';
	if (name === 'Edit' || name === 'Update') {
		const before = cut(input['old_string'], 600);
		const after = cut(input['new_string'], 600);
		return before || after ? `avant:\n${before}\naprès:\n${after}` : '';
	}
	if (name === 'MultiEdit' && Array.isArray(input['edits'])) {
		return (input['edits'] as Array<Record<string, unknown>>)
			.map(
				(e, i) =>
					`edit ${i + 1} avant:\n${cut(e?.['old_string'], 300)}\naprès:\n${cut(e?.['new_string'], 300)}`,
			)
			.join('\n');
	}
	if (name === 'Write' || name === 'Create') {
		const content = cut(input['content'], 800);
		return content ? `contenu:\n${content}` : '';
	}
	return '';
}

function textOf(content: unknown): string {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';
	return content
		.filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
		.map((b: any) => b.text as string)
		.join('\n');
}

// Bruit de plomberie : ni de la prose utilisateur, ni de la friction. Les slash-
// commands et l'injection de skills apparaissent comme des tours « user » — ce
// sont des balises ou des préambules, pas ce que l'humain a tapé. Non filtrés,
// ils polluent les reçus ET gonflent les détecteurs de faux doutes.
const NOISE_PREFIXES = [
	'<command-message>',
	'<command-name>',
	'<local-command',
	'<system-reminder>',
	'<task-notification>',
	'<user-prompt-submit-hook',
	'Caveat:',
	'Base directory for this skill:',
];

function isNoise(text: string): boolean {
	const t = text.trim();
	if (t === '') return true;
	return NOISE_PREFIXES.some(p => t.startsWith(p));
}

export function parseTranscript(
	raw: string,
	opts: {withCode?: boolean} = {},
): Turn[] {
	const turns: Turn[] = [];
	for (const line of raw.split('\n')) {
		if (line.trim() === '') continue;
		let row: any;
		try {
			row = JSON.parse(line);
		} catch {
			continue; // ligne tronquée (écriture en cours) — on l'ignore
		}

		if (row?.type !== 'user' && row?.type !== 'assistant') continue;
		// ponytail: les sidechains (sous-agents) sont écartées — la friction qui
		// compte est celle dont l'humain garde un souvenir à réveiller.
		if (row.isSidechain) continue;
		const ts = Date.parse(row.timestamp ?? '');
		if (Number.isNaN(ts)) continue;

		const content = row.message?.content;
		const uses: ToolUse[] = [];
		const results: ToolResult[] = [];
		if (Array.isArray(content)) {
			for (const block of content) {
				if (block?.type === 'tool_use' && typeof block.name === 'string') {
					const input = block.input ?? {};
					const code = opts.withCode ? codeOf(block.name, input) : '';
					uses.push({
						id: String(block.id ?? ''),
						name: block.name,
						target: targetOf(block.name, input),
						...(code ? {code} : {}),
					});
				} else if (block?.type === 'tool_result') {
					results.push({
						id: String(block.tool_use_id ?? ''),
						isError: block.is_error === true,
						text: textOf(block.content).slice(0, 2000),
					});
				}
			}
		}

		const text = textOf(content);
		turns.push({
			ts,
			role: row.type,
			text: isNoise(text) ? '' : text,
			uses,
			results,
		});
	}

	return turns.sort((a, b) => a.ts - b.ts);
}

export function readTranscript(
	path: string,
	opts: {withCode?: boolean} = {},
): Turn[] {
	try {
		return parseTranscript(readFileSync(path, 'utf8'), opts);
	} catch {
		return [];
	}
}

// Un index des appels d'outil par leur id. Un `tool_result` ne porte que l'id
// de l'appel qui l'a produit ; pour retrouver sa cible (le fichier, la commande)
// il faut cet index. Les détecteurs d'erreurs et le reçu en ont tous deux
// besoin — un seul endroit qui le construit.
export function toolUsesById(turns: Turn[]): Map<string, ToolUse> {
	const byId = new Map<string, ToolUse>();
	for (const turn of turns) for (const use of turn.uses) byId.set(use.id, use);
	return byId;
}

export type TranscriptFile = {
	path: string;
	project: string;
	mtime: number;
	size: number;
};

export function listTranscripts(dir = projectsDir()): TranscriptFile[] {
	const out: TranscriptFile[] = [];
	let projects: string[] = [];
	try {
		projects = readdirSync(dir);
	} catch {
		return out;
	}

	for (const project of projects) {
		let files: string[] = [];
		try {
			files = readdirSync(join(dir, project));
		} catch {
			continue;
		}

		for (const file of files) {
			if (!file.endsWith('.jsonl')) continue;
			const path = join(dir, project, file);
			try {
				const s = statSync(path);
				out.push({path, project, mtime: s.mtimeMs, size: s.size});
			} catch {
				continue;
			}
		}
	}

	return out;
}
