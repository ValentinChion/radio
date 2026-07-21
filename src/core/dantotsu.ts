// Co-construire le début d'un dantotsu à partir d'une friction.
//
// Le LLM ne fait que l'ÉCHAFAUDAGE mécanique — ce qu'il peut réellement tirer du
// transcript : le défaut vu, la chaîne causale, les filets qui ont manqué. Le
// cœur du dantotsu (la méprise du dev) lui est seulement PROPOSÉ comme hypothèse
// à valider avec la cohorte, jamais affirmé — sinon on retombe dans le
// « form-filling » que le standard condamne. Les étapes 5-7 restent à l'humain.

import {mkdirSync, writeFileSync} from 'node:fs';
import {runClaude, claudeResult} from './claude.ts';
import {renderTranscript} from './render.ts';
import {projectOf, receiptWindow} from './present.ts';
import {radioDir, radioPath} from './store.ts';
import type {Card} from './cards.ts';
import type {Turn} from './transcript.ts';

const PROMPT = `Tu aides un développeur à DÉMARRER un Dantotsu (analyse de cause racine, standard Theodo Academy) à partir d'un moment de friction capté pendant une session de code assistée par IA.

Tu produis un brouillon markdown EN FRANÇAIS. Règle d'or : tu ne fais que l'échafaudage mécanique. Le cœur du Dantotsu — la méprise du développeur — lui appartient ; tu la PROPOSES comme hypothèse à valider, tu ne l'affirmes jamais.

Rends EXACTEMENT cette structure, rien avant, rien après :

## 1. Défaut vu par l'utilisateur
[Ce qui n'a pas marché, côté résultat/utilisateur, d'après la session. Si ce n'est pas un bug classique (tourner en rond, débat de design), reformule en « ce que ça a coûté ».]

## 2. Chaîne causale
[La séquence observable : symptôme → parce que Y → parce que Z → le geste fautif. Factuel, tiré du transcript.]

## 3. Cause d'occurrence — 🔲 HYPOTHÈSE À VALIDER AVEC TA COHORTE
[Propose UNE hypothèse au format « Je pensais ___, en fait ___ ». Rappelle en une ligne que c'est une supposition : le transcript montre ce qui a été fait, pas ce qui était cru. Ne la présente jamais comme la vérité.]

## 4. Causes de non-détection — candidats
[Les filets qui auraient pu attraper ça plus tôt : typing, linter, validation locale, CI, code review, PO/QA, monitoring. Marque lesquels semblent en cause, à confirmer.]

## 5. Contre-mesure
→ à compléter (le correctif minimal qui nettoie et simplifie)

## 6. Éradication
→ à compléter (où le même défaut peut exister ailleurs, comment le rendre impossible)

## 7. Aller plus loin
→ à compléter (weak point management)`;

const stripFences = (text: string): string => {
	const m = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/.exec(text.trim());
	return (m ? m[1]! : text).trim();
};

export type Drafter = (heuristic: string, rendered: string) => string | null;

const defaultDraft: Drafter = (heuristic, rendered) => {
	const raw = runClaude(
		PROMPT,
		`--- SIGNAL HEURISTIQUE ---\n${heuristic}\n\n--- SESSION ---\n${rendered}`,
		'sonnet',
	);
	if (raw === null) return null;
	const result = claudeResult(raw);
	return result && result.text.trim() ? stripFences(result.text) : null;
};

// L'en-tête est déterministe (pas de modèle) : titre, provenance, et le rappel
// que c'est un point de départ, pas un dantotsu fini.
function header(card: Card): string {
	const date = new Date(card.startTs).toISOString().slice(0, 10);
	return [
		`# 🎓 Dantotsu — ${card.line}`,
		'',
		`> Échafaudage radio · ${projectOf(card.transcript)} · ${date} · signal \`${card.kind}\` (densité ${Math.round(card.score ?? 0)})`,
		`> À co-construire : l'étape 3 est une **hypothèse** à valider, les étapes 5-7 sont à toi et ta cohorte.`,
		'',
		'---',
		'',
	].join('\n');
}

export function draftDantotsu(
	card: Card,
	turns: Turn[],
	say: Drafter = defaultDraft,
): string | null {
	const rendered = renderTranscript(
		receiptWindow(turns, card.startTs, card.endTs),
	);
	if (rendered.trim() === '') return null;
	const heuristic = `${card.classification} · ${card.detail} · crochet : ${card.line}`;
	const body = say(heuristic, rendered);
	return body ? header(card) + body + '\n' : null;
}

// Le brouillon se range à plat dans ~/.radio, un fichier par friction. Le TUI
// (qui surveille ce dossier) signale qu'il est prêt ; l'humain le colle dans Notion.
export function draftPath(card: Card): string {
	return radioPath(`dantotsu-${card.kind}-${card.startTs}.md`);
}

export function saveDraft(card: Card, markdown: string): string {
	mkdirSync(radioDir(), {recursive: true});
	const file = draftPath(card);
	writeFileSync(file, markdown);
	return file;
}
