// Sélection de l'échantillon d'audit — pour vérifier ce que les heuristiques
// *ratent*. Pas aléatoire : on vise les cases informatives d'un 2×2
//   lutte (score heuristique)  ×  matière (travail réel accompli).
//
// La case en haut à gauche — beaucoup de matière, peu de lutte — est le
// point aveugle : du vrai travail où les détecteurs n'ont rien vu. C'est là
// que se cache le « bug résolu en douceur qu'il aurait fallu analyser ».
//
//   npm run validate  (renommer plus tard) — ici : `tsx scripts/audit.ts`
//
// Étape 1 seulement : calculer, montrer le 2×2, sortir l'échantillon. Aucun
// appel modèle — on regarde la forme avant de dépenser un centime.

import {basename} from 'node:path';
import {detect} from '../src/core/heuristics.ts';
import {
	listTranscripts,
	readTranscript,
	type Turn,
} from '../src/core/transcript.ts';

const EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);

// Quotas par case (total ≈ 15), pondérés vers le point aveugle.
const QUOTAS = {hiSubLoStr: 6, hiSubHiStr: 3, loSubHiStr: 3, loSubLoStr: 3};
const PER_PROJECT_CAP = 2;

// Un défaut a existé et a été résolu — indépendamment de la douceur du
// parcours. Proxy structurel bon marché de la friction *de fond*.
function hasFixMarker(turns: Turn[]): boolean {
	for (const turn of turns) {
		if (
			turn.role === 'user' &&
			/\bbug\b|doesn'?t work|ne marche pas|pourquoi|why (is|does|do)|root cause|race condition/i.test(
				turn.text,
			)
		) {
			return true;
		}

		for (const use of turn.uses) {
			if (use.name === 'Bash' && /git commit[^\n]*\bfix/i.test(use.target))
				return true;
		}
	}

	return false;
}

type Feat = {
	project: string;
	date: string;
	path: string;
	struggle: number; // score heuristique le plus haut
	substance: number; // nombre d'éditions = travail réel
	turns: number;
	fix: boolean;
};

const feats: Feat[] = [];
for (const file of listTranscripts()) {
	const turns = readTranscript(file.path);
	if (turns.length === 0) continue;
	const edits = turns.reduce(
		(n, t) => n + t.uses.filter(u => EDIT_TOOLS.has(u.name)).length,
		0,
	);
	feats.push({
		project: file.project.replace('-Users-valentinchion-', '').slice(0, 26),
		date: new Date(turns[0]!.ts).toISOString().slice(0, 10),
		path: file.path,
		struggle: detect(turns)[0]?.score ?? 0,
		substance: edits,
		turns: turns.length,
		fix: hasFixMarker(turns),
	});
}

const median = (xs: number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.floor(s.length / 2)] ?? 0;
};

// Les seuils sortent des données elles-mêmes, pas d'un nombre magique.
const strM = median(feats.map(f => f.struggle));
const subM = median(feats.map(f => f.substance));

type Cell = keyof typeof QUOTAS;
const cellOf = (f: Feat): Cell => {
	const hiSub = f.substance > subM;
	const hiStr = f.struggle > strM;
	if (hiSub && !hiStr) return 'hiSubLoStr';
	if (hiSub && hiStr) return 'hiSubHiStr';
	if (!hiSub && hiStr) return 'loSubHiStr';
	return 'loSubLoStr';
};

const byCell: Record<Cell, Feat[]> = {
	hiSubLoStr: [],
	hiSubHiStr: [],
	loSubHiStr: [],
	loSubLoStr: [],
};
for (const f of feats) byCell[cellOf(f)].push(f);

// Informativité dans une case : dans le point aveugle, un fix-marker d'abord,
// puis le plus de matière. Ailleurs, le plus de matière.
const rank = (cell: Cell) => (a: Feat, b: Feat) => {
	if (cell === 'hiSubLoStr' && a.fix !== b.fix) return a.fix ? -1 : 1;
	return b.substance - a.substance;
};

const sample: Feat[] = [];
const perProject = new Map<string, number>();
for (const cell of Object.keys(QUOTAS) as Cell[]) {
	let taken = 0;
	for (const f of [...byCell[cell]].sort(rank(cell))) {
		if (taken >= QUOTAS[cell]) break;
		if ((perProject.get(f.project) ?? 0) >= PER_PROJECT_CAP) continue;
		sample.push(Object.assign(f, {cell}));
		perProject.set(f.project, (perProject.get(f.project) ?? 0) + 1);
		taken++;
	}
}

const LABEL: Record<Cell, string> = {
	hiSubLoStr: 'matière+ / lutte−  ← POINT AVEUGLE',
	hiSubHiStr: 'matière+ / lutte+  (contrôle)',
	loSubHiStr: 'matière− / lutte+  (faux positif ?)',
	loSubLoStr: 'matière− / lutte−  (sanity : vraiment calme ?)',
};

console.log(
	`\n${feats.length} sessions — seuils médians : lutte>${strM}, matière>${subM} éditions\n`,
);
console.log('Le 2×2 (population / échantillon retenu) :\n');
for (const cell of Object.keys(QUOTAS) as Cell[]) {
	const inSample = sample.filter(f => (f as any).cell === cell).length;
	console.log(
		`  ${LABEL[cell].padEnd(38)} ${String(byCell[cell].length).padStart(3)} sessions  → ${inSample} retenues`,
	);
}

console.log(`\nÉchantillon (${sample.length} sessions) :\n`);
for (const f of sample) {
	console.log(
		`  ${f.date}  lutte=${String(f.struggle).padStart(3)}  éd=${String(
			f.substance,
		).padStart(
			3,
		)}  tours=${String(f.turns).padStart(3)}  ${f.fix ? 'FIX' : '   '}  ${f.project.padEnd(
			26,
		)}  ${basename(f.path).slice(0, 8)}`,
	);
}

console.log('');
