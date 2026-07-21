// Le point de non-retour : passer les heuristiques sur les vrais transcripts et
// regarder si le tableau est de la matière ou du bruit.
//
//   npm run validate            — top 15 toutes sessions confondues
//   npm run validate -- 30      — top 30

import {detect} from '../src/core/heuristics.ts';
import {listTranscripts, readTranscript} from '../src/core/transcript.ts';

const top = Number(process.argv[2] ?? 15);
const files = listTranscripts();
const rows: Array<{
	project: string;
	date: string;
	kind: string;
	score: number;
	detail: string;
}> = [];
const byKind: Record<string, number> = {};
let parsed = 0;
let empty = 0;

for (const file of files) {
	const turns = readTranscript(file.path);
	if (turns.length === 0) {
		empty++;
		continue;
	}

	parsed++;
	const signals = detect(turns);
	for (const s of signals) {
		byKind[s.kind] = (byKind[s.kind] ?? 0) + 1;
		rows.push({
			project: file.project.replace('-Users-valentinchion-', '').slice(0, 28),
			date: new Date(s.startTs).toISOString().slice(0, 16).replace('T', ' '),
			kind: s.kind,
			score: s.score,
			detail: s.detail,
		});
	}
}

rows.sort((a, b) => b.score - a.score);

console.log(
	`\n${files.length} transcripts — ${parsed} lus, ${empty} vides/illisibles — ${rows.length} signaux`,
);
console.log(
	Object.entries(byKind)
		.sort((a, b) => b[1] - a[1])
		.map(([k, n]) => `${k}: ${n}`)
		.join('  '),
);
console.log(`\nTop ${top} :\n`);
for (const [i, r] of rows.slice(0, top).entries()) {
	console.log(
		`${String(i + 1).padStart(2)}. [${String(Math.round(r.score)).padStart(3)}] ${r.kind.padEnd(
			10,
		)} ${r.date}  ${r.project.padEnd(28)} ${r.detail}`,
	);
}

console.log('');
