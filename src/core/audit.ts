// `radio audit` — le contrôle qualité des heuristiques elles-mêmes.
//
// `sync` fait confiance aux détecteurs pour trouver et classer. L'audit vérifie
// ce qu'ils *ratent* : il passe un modèle sur un échantillon de sessions et
// mesure le recall@N — la part de la matière trouvée par le modèle que les
// heuristiques avaient déjà classée dans leur top N.
//
// L'échantillon est ALÉATOIRE, pas stratifié. C'est délibéré : un recall honnête
// veut un échantillon représentatif. Viser le point aveugle (ce que fait
// `scripts/audit.ts`) sert à *explorer* ce qu'on rate ; ça biaiserait la mesure.

import {detect} from './heuristics.ts';
import {renderTranscript} from './render.ts';
import {runClaude, claudeResult} from './claude.ts';
import {listTranscripts, readTranscript} from './transcript.ts';
import {radioPath, writeJson, readJson} from './store.ts';
import type {TranscriptFile} from './transcript.ts';

const RECENT_DAYS = 14;
const SAMPLE = 8;
const N = 10; // profondeur du top des heuristiques qu'on crédite

export type Finding = {
	session: string;
	material: string; // la matière que le modèle a vue
	covered: boolean; // une des N lignes heuristiques la couvre-t-elle ?
	why: string;
};

export type AuditReport = {
	at: number;
	sampleSize: number;
	n: number;
	recall: number; // couvertes / total, dans [0,1] — null-safe : 1 si aucune matière
	findings: Finding[];
	misses: Finding[]; // les non-couvertes : la matière à promouvoir en détecteur
	costUsd: number;
};

const PROMPT = `Tu lis la transcription compacte d'une session de codage assistée par IA, puis la liste des frictions que des heuristiques automatiques y ont détectées.

Trouve toute MATIÈRE À RÉTROSPECTIVE — un bug qui n'aurait pas dû exister, un design repris, un contournement accepté, un motif récurrent — indépendamment de la douceur du parcours.

Pour CHAQUE matière trouvée, dis si elle est déjà COUVERTE par l'une des frictions heuristiques listées.

Réponds en JSON strict, rien d'autre :
{"findings":[{"material":"<une ligne>","covered":true|false,"why":"<pourquoi couverte ou non, une ligne>"}]}
Si rien ne mérite de rétrospective, réponds {"findings":[]}.`;

// Le modèle enrobe volontiers son JSON dans des ``` ou une préface. On extrait
// le premier objet { … } plutôt que de parser brut — sinon un simple ```json
// fait échouer tout l'audit en silence (constaté : recall 100 % sur 0 matière).
export function extractJson(text: string): {findings?: unknown} | null {
	const match = /\{[\s\S]*\}/.exec(text);
	if (!match) return null;
	try {
		return JSON.parse(match[0]);
	} catch {
		return null;
	}
}

// Le lecteur modèle, injectable — sinon les tests appelleraient un vrai LLM.
export type Reader = (
	rendered: string,
	heuristicLines: string[],
	session: string,
) => {findings: Finding[]; costUsd: number} | null;

const defaultReader: Reader = (rendered, heuristicLines, session) => {
	const lines = heuristicLines.length
		? heuristicLines.map((l, i) => `${i + 1}. ${l}`).join('\n')
		: '(aucune)';
	const raw = runClaude(
		PROMPT,
		`--- FRICTIONS HEURISTIQUES (top ${N}) ---\n${lines}\n\n--- TRANSCRIPTION ---\n${rendered}`,
		'sonnet',
	);
	if (raw === null) return null;
	const result = claudeResult(raw);
	if (!result) return null;

	const parsed = extractJson(result.text);
	if (!parsed) return null;

	const findings: Finding[] = Array.isArray((parsed as any)?.findings)
		? (parsed as any).findings.map((f: any) => ({
				session,
				material: String(f?.material ?? ''),
				covered: f?.covered === true,
				why: String(f?.why ?? ''),
			}))
		: [];
	return {findings, costUsd: result.costUsd};
};

// Un tirage aléatoire de k éléments, injectable pour rendre les tests
// déterministes (Math.random n'a pas de graine).
export type Pick = <T>(items: T[], k: number) => T[];

const defaultPick: Pick = (items, k) => {
	const shuffled = [...items].sort(() => Math.random() - 0.5);
	return shuffled.slice(0, k);
};

export function sampleRecent(
	files: TranscriptFile[],
	now: number,
	k = SAMPLE,
	pick: Pick = defaultPick,
): TranscriptFile[] {
	const cutoff = now - RECENT_DAYS * 86_400_000;
	const recent = files.filter(f => f.mtime >= cutoff);
	return pick(recent, k);
}

export function audit(
	now = Date.now(),
	read: Reader = defaultReader,
	pick: Pick = defaultPick,
): AuditReport {
	const sample = sampleRecent(listTranscripts(), now, SAMPLE, pick);

	const findings: Finding[] = [];
	let costUsd = 0;
	for (const file of sample) {
		const turns = readTranscript(file.path);
		if (turns.length === 0) continue;
		const lines = detect(turns)
			.slice(0, N)
			.map(s => s.detail);
		const out = read(renderTranscript(turns), lines, file.path);
		if (!out) continue;
		findings.push(...out.findings);
		costUsd += out.costUsd;
	}

	const covered = findings.filter(f => f.covered).length;
	// Aucune matière trouvée = rien à rater = recall parfait. Sans ce cas, une
	// session propre donnerait 0/0 = NaN et salirait la moyenne.
	const recall = findings.length === 0 ? 1 : covered / findings.length;

	return {
		at: now,
		sampleSize: sample.length,
		n: N,
		recall,
		findings,
		misses: findings.filter(f => !f.covered),
		costUsd,
	};
}

const reportPath = () => radioPath('audit.json');

export const saveAudit = (report: AuditReport): void =>
	writeJson(reportPath(), report);

// Le TUI lit le dernier rapport sans relancer le job. null = jamais audité.
export const loadAudit = (): AuditReport | null =>
	readJson<AuditReport | null>(reportPath(), null);
