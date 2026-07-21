// Le watermark : la mémoire de « jusqu'où j'ai déjà lu ».
//
// `radio sync` tourne toutes les heures. Sans mémoire, il redétecte chaque
// heure les mêmes frictions. Le watermark note l'état de chaque transcript au
// dernier passage ; le passage suivant ne rouvre que ce qui a bougé.
//
// Il ne dépend pas qu'on le prévienne (pas de hook) : il relève la boîte aux
// lettres. Un crash ne fait que lui faire refaire un tour.

import {radioPath, readJson, writeJson} from './store.ts';
import type {TranscriptFile} from './transcript.ts';
import type {Signal} from './heuristics.ts';

export type Mark = {size: number; mtime: number};
export type Watermark = Record<string, Mark>;

const path = () => radioPath('watermark.json');

// Un watermark corrompu doit coûter un scan complet, pas un plantage.
export const loadWatermark = (file = path()): Watermark =>
	readJson<Watermark>(file, {});

export const saveWatermark = (mark: Watermark, file = path()): void =>
	writeJson(file, mark);

// Ce qui a bougé depuis le dernier passage. Un fichier inchangé (même taille,
// même mtime) est sauté ; tout le reste est rouvert — y compris un fichier qui
// a *rétréci*, signe d'une troncature ou d'une compaction, dont les offsets
// d'avant ne veulent plus rien dire.
//
// ponytail: on rouvre le fichier entier, on ne lit pas que la queue. Une
// friction est une grappe de tours ; reprendre à un offset la couperait en deux
// et produirait deux signaux faibles au lieu d'un vrai. Les transcripts font
// quelques Mo, le parse est gratuit devant l'appel modèle qui suit. Si un jour
// un fichier devient assez gros pour que ça se sente, garder l'offset ici et
// reculer de quelques tours avant de reprendre.
export function changed(
	files: TranscriptFile[],
	mark: Watermark,
): TranscriptFile[] {
	return files.filter(file => {
		const seen = mark[file.path];
		return !seen || seen.size !== file.size || seen.mtime !== file.mtime;
	});
}

// L'état à enregistrer après un passage réussi. Construit à partir des fichiers
// vus maintenant : un transcript disparu sort du watermark tout seul.
export function advance(files: TranscriptFile[]): Watermark {
	const mark: Watermark = {};
	for (const file of files)
		mark[file.path] = {size: file.size, mtime: file.mtime};
	return mark;
}

// L'identité d'une friction, stable d'un passage à l'autre. C'est elle qui rend
// le cycle idempotent : rouvrir un fichier entier reproduit les mêmes signaux,
// et les mêmes signaux portent les mêmes id — donc pas de carte en double.
//
// Le chemin du transcript n'en fait délibérément pas partie. Une reprise
// (`--resume`) écrit un *nouveau* fichier qui recopie tout l'historique de
// l'ancien : mesuré ici, 850 des 856 lignes d'une session se retrouvaient dans
// sa continuation, et chaque friction sortait deux fois. La friction est un
// moment vécu, pas un fichier — deux fichiers qui racontent la même minute
// racontent la même friction. La carte garde le chemin de son côté, pour
// pouvoir rouvrir la fenêtre.
export function signalId(signal: Signal): string {
	return [signal.kind, signal.target, signal.startTs].join('\0');
}
