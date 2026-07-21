// `~/.radio/` — JSON à plat, même philosophie que `~/.brain/`.

import {homedir} from 'node:os';
import {join} from 'node:path';
import {
	readFileSync,
	writeFileSync,
	appendFileSync,
	renameSync,
	mkdirSync,
} from 'node:fs';

export function radioDir(): string {
	return process.env['RADIO_DIR'] ?? join(homedir(), '.radio');
}

export const radioPath = (name: string) => join(radioDir(), name);

// Un fichier absent ou corrompu rend la valeur par défaut. Rien de ce qu'on
// range ici ne vaut qu'un passage horaire meure pour lui.
export function readJson<T>(file: string, fallback: T): T {
	try {
		const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
		return parsed === null || typeof parsed !== 'object'
			? fallback
			: (parsed as T);
	} catch {
		return fallback;
	}
}

// Écriture atomique : un kill entre les deux laisse l'ancien fichier intact,
// jamais un JSON à moitié écrit qu'on relirait comme vide.
export function writeJson(file: string, value: unknown): void {
	mkdirSync(radioDir(), {recursive: true});
	const temporary = `${file}.tmp`;
	writeFileSync(temporary, JSON.stringify(value, null, '\t'));
	renameSync(temporary, file);
}

export function appendJsonl(file: string, row: unknown): void {
	mkdirSync(radioDir(), {recursive: true});
	appendFileSync(file, `${JSON.stringify(row)}\n`);
}
