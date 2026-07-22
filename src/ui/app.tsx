// Le négatoscope : on y regarde la radio de sa semaine. Couche Ink mince —
// tout le calcul est dans core/present.ts, core/score.ts, core/render.ts.

import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, watch} from 'node:fs';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, useStdout, render} from 'ink';
import TextInput from 'ink-text-input';
import {radioDir} from '../core/store.ts';
import {loadCards, convert, type Card} from '../core/cards.ts';
import {score as computeScore, type Score} from '../core/score.ts';
import {loadAudit, type AuditReport} from '../core/audit.ts';
import {readTranscript} from '../core/transcript.ts';
import {salientMoments, type Moment} from '../core/receipt.ts';
import {draftPath, partPath, costPath, errPath} from '../core/dantotsu.ts';
import {
	ago,
	clip,
	densityBar,
	draftSteps,
	glyph,
	projectOf,
	rankCards,
	receiptWindow,
	viewport,
	windowText,
	type DraftPhase,
	type Row,
	type Step,
} from '../core/present.ts';
import {FATE_COLOR, FILM, PLATE, SPINNER} from './theme.ts';

type View = 'table' | 'receipt' | 'health' | 'draft';

// L'état de la plaque en cours de révélation. La phase se déduit des fichiers de
// ~/.radio (`.part` → rédaction, `.md` → prêt, `.err` → échec).
type DraftState = {
	card: Card;
	phase: DraftPhase;
	body: string;
	cost: number | null;
	err: string;
};

type Data = {rows: Row[]; score: Score; audit: AuditReport | null};

const load = (): Data => {
	const cards = loadCards();
	return {
		rows: rankCards(cards, Date.now()),
		score: computeScore(cards),
		audit: loadAudit(),
	};
};

// Relancer un job headless sans quitter le TUI : on rejoue exactement la chaîne
// d'interpréteur qui nous a lancés (tsx en dev, node en prod), détaché.
function trigger(command: 'sync' | 'audit' | 'draft', arg?: string): void {
	const args = [...process.execArgv, process.argv[1]!, command];
	if (arg !== undefined) args.push(arg);
	spawn(process.execPath, args, {detached: true, stdio: 'ignore'}).unref();
}

// Un filet fin, taillé à la largeur utile (dedans le padding). Pas de repeat
// deviné : la largeur vient du vrai terminal, jamais surestimée → jamais de
// retour à la ligne.
function Rule({width, label}: {width: number; label?: string}) {
	if (label) {
		const tail = PLATE.h.repeat(Math.max(0, width - label.length - 4));
		return (
			<Text color={FILM.chrome}>
				{PLATE.h}
				{PLATE.h} {label} {tail}
			</Text>
		);
	}

	return <Text color={FILM.chrome}>{PLATE.h.repeat(Math.max(0, width))}</Text>;
}

function Header({score}: {score: Score}) {
	return (
		<Box justifyContent="space-between">
			<Box>
				<Text color={FILM.signal} bold>
					◤ R A D I O
				</Text>
				<Text color={FILM.dim}> · révélateur de friction</Text>
			</Box>
			<Box>
				<Text color={FILM.dim}>
					{score.realises} réalisé{score.realises > 1 ? 's' : ''} ·{' '}
				</Text>
				<Text color={FILM.accent} bold>
					XP {score.xp}
				</Text>
			</Box>
		</Box>
	);
}

function TableRow({
	row,
	selected,
	max,
	width,
}: {
	row: Row;
	selected: boolean;
	max: number;
	width: number;
}) {
	const color = FATE_COLOR[row.fate];
	const dim = row.fate === 'pourrie';
	const meta = `${projectOf(row.card.transcript)} · ${ago(row.card.startTs, Date.now())}`;
	const bar = densityBar(row.card.score ?? 0, max, 10);
	const room = Math.max(10, width - 4 - 10 - 2 - meta.length - 3);
	const line =
		row.card.line.length > room
			? row.card.line.slice(0, room - 1) + '…'
			: row.card.line;
	return (
		<Box>
			<Text color={selected ? FILM.accent : FILM.chrome}>
				{selected ? '▌ ' : '  '}
			</Text>
			<Text color={color} dimColor={dim} bold={row.fate === 'fraîche'}>
				{glyph(row)}{' '}
			</Text>
			<Text color={color} dimColor>
				{bar}
				{'  '}
			</Text>
			<Text color={color} dimColor={dim} inverse={selected}>
				{line.padEnd(room)}
			</Text>
			<Text color={FILM.dim}>{'   ' + meta}</Text>
		</Box>
	);
}

function TableView({
	rows,
	index,
	width,
	capacity,
}: {
	rows: Row[];
	index: number;
	width: number;
	capacity: number;
}) {
	if (rows.length === 0) {
		return (
			<Box flexDirection="column" marginTop={1}>
				<Text color={FILM.dim}>
					La plaque est vierge — aucune session révélée.
				</Text>
				<Text color={FILM.chrome}>
					Lance une exposition : {'`radio sync`'} (ou {'`s`'} ici).
				</Text>
			</Box>
		);
	}

	const max = rows.reduce((m, r) => Math.max(m, r.card.score ?? 0), 0);
	const {start, above, below} = viewport(rows.length, index, capacity);
	const slice = rows.slice(start, start + capacity);

	// En-tête de colonnes, aligné sur TableRow : 4 (marqueur+glyphe) · densité
	// (12) · occasion, puis projet·quand collé à droite.
	const headLeft = '    ' + 'densité'.padEnd(12) + 'occasion';
	const headRight = 'projet · quand';
	const header =
		headLeft +
		' '.repeat(Math.max(1, width - headLeft.length - headRight.length)) +
		headRight;

	return (
		<Box flexDirection="column">
			<Text color={FILM.chrome}>{clip(header, width)}</Text>
			<Text color={FILM.chrome}>
				{above > 0 ? `   ↑ ${above} de plus` : ' '}
			</Text>
			{slice.map((row, i) => (
				<TableRow
					key={row.card.id}
					row={row}
					selected={start + i === index}
					max={max}
					width={width}
				/>
			))}
			<Text color={FILM.chrome}>
				{below > 0 ? `   ↓ ${below} de plus` : ' '}
			</Text>
		</Box>
	);
}

const hhmm = (ts: number) => {
	const d = new Date(ts);
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const momentColor = (m: Moment): string => {
	if (m.label === 'au départ') return FILM.dim;
	if (m.kind === 'rejet' || m.kind === 'erreurs') return FILM.warn;
	if (m.kind === 'recadre') return FILM.accent;
	return FILM.signal;
};

// un rang ; ici on montre la carte sélectionnée en entier. Chaque ligne est
// coupée à la largeur — jamais de retour à la ligne, sinon le cadre déborde et
// l'écran défile. Le reçu (⏎) donne ce qui s'est réellement passé.
function Detail({card, width}: {card: Card; width: number}) {
	const glyph = card.doneAt
		? '✓'
		: card.classification === 'dantotsu'
			? '◆'
			: '▸';
	const color = card.doneAt ? FILM.accent : FILM.signal;
	const meta = `${card.classification} · densité ${Math.round(card.score ?? 0)} · ${projectOf(
		card.transcript,
	)} · ${ago(card.startTs, Date.now())}`;
	return (
		<Box flexDirection="column" marginTop={1}>
			<Rule width={width} label="DÉTAIL" />
			<Box>
				<Text color={color} bold>
					{glyph}{' '}
				</Text>
				<Text color={color} bold>
					{clip(card.line, width - 2)}
				</Text>
			</Box>
			<Text color={FILM.dim}>{clip(card.detail, width)}</Text>
			<Text color={FILM.chrome}>{clip(meta, width)}</Text>
			{/* Ligne toujours présente (hauteur fixe) : le dantotsu lié, ou l'invite
			    à en lier un. Sur une friction revenue, c'est LE moment de le rouvrir. */}
			{card.dantotsuUrl ? (
				<Text color={FILM.accent}>
					⇢ dantotsu : {clip(card.dantotsuUrl, width - 12)}
				</Text>
			) : (
				<Text color={FILM.chrome}>
					{clip(
						card.doneAt
							? 'b · brouillon IA   ·   c · lier le dantotsu'
							: 'b · brouillon IA   ·   c · clore + lier   ·   ⏎ · reçu',
						width,
					)}
				</Text>
			)}
		</Box>
	);
}

// Le reçu « focus friction » : la carte en tête, puis les moments qui comptent
// (tes questions, tes recadrages, les refus, les erreurs), pas les 159 tours.
// Bornée à la hauteur — chaque moment tient sur 1-2 lignes, on coupe le surplus.
function Receipt({
	card,
	moments,
	width,
	height,
}: {
	card: Card;
	moments: Moment[];
	width: number;
	height: number;
}) {
	// Ici le texte n'est PAS coupé : les citations s'enroulent sur plusieurs
	// lignes — c'est le plein écran, on est là pour lire ce qui s'est passé. On
	// borne juste le nombre de moments à ce qui tient en hauteur (chaque citation
	// coûte ~ceil(longueur / largeur) lignes), pour ne jamais faire défiler.
	const budget = Math.max(3, height - 12);
	const shown: Moment[] = [];
	let used = 0;
	for (const m of moments) {
		const qLines = m.quote
			? Math.ceil((m.quote.length + 4) / Math.max(10, width - 2))
			: 0;
		const cost = 1 + qLines;
		if (used + cost > budget && shown.length > 0) break;
		used += cost;
		shown.push(m);
	}

	return (
		<Box flexDirection="column">
			<Box>
				<Text color={FATE_COLOR[card.doneAt ? 'tenue' : 'fraîche']} bold>
					{card.classification === 'dantotsu' ? '◆ ' : '▸ '}
				</Text>
				<Text color={FILM.signal} bold>
					{clip(card.line, width - 2)}
				</Text>
			</Box>
			<Text color={FILM.dim}>
				{clip(
					`${card.detail} · ${projectOf(card.transcript)} · ${ago(card.startTs, Date.now())}`,
					width,
				)}
			</Text>
			<Box marginTop={1}>
				<Text color={FILM.chrome}>
					{moments.length === 0
						? 'Aucun moment net — friction diffuse. ⏎ n’aide pas ici.'
						: `${moments.length} moment${moments.length > 1 ? 's' : ''} qui compte${moments.length > 1 ? 'nt' : ''}`}
				</Text>
			</Box>
			<Box marginTop={1} flexDirection="column" gap={1}>
				{shown.map((m, i) => (
					<Box key={i} flexDirection="column">
						<Box>
							<Text color={momentColor(m)}>▸ </Text>
							<Text color={FILM.dim}>{hhmm(m.ts)} · </Text>
							<Text color={momentColor(m)}>{m.label}</Text>
						</Box>
						{m.quote ? (
							<Box paddingLeft={2}>
								<Text color={FILM.dim}>« {m.quote} »</Text>
							</Box>
						) : null}
					</Box>
				))}
				{moments.length > shown.length ? (
					<Text color={FILM.chrome}>
						… et {moments.length - shown.length} autre
						{moments.length - shown.length > 1 ? 's' : ''} (transcript complet
						sur disque)
					</Text>
				) : null}
			</Box>
		</Box>
	);
}

function Health({
	score,
	audit,
	width,
}: {
	score: Score;
	audit: AuditReport | null;
	width: number;
}) {
	return (
		<Box flexDirection="column" gap={1}>
			<Box flexDirection="column">
				<Text color={FILM.accent} bold>
					XP {score.xp}
				</Text>
				<Text color={FILM.dim}>
					{score.tenue} tenues · {score.revenue} revenues · {score.pourrie} en
					cendre · {score.fraîche} fraîches
				</Text>
			</Box>
			<Box flexDirection="column">
				<Rule width={width} label="SANTÉ DES HEURISTIQUES" />
				{audit ? (
					<>
						<Text color={FILM.signal}>
							recall@{audit.n} = {Math.round(audit.recall * 100)}%{' '}
							<Text color={FILM.dim}>
								sur {audit.sampleSize} sessions, {audit.misses.length} ratée(s)
							</Text>
						</Text>
						{audit.misses.slice(0, 6).map((m, i) => (
							<Text key={i} color={FILM.warn}>
								✗{' '}
								{m.material.length > width - 4
									? m.material.slice(0, width - 5) + '…'
									: m.material}
							</Text>
						))}
					</>
				) : (
					<Text color={FILM.chrome}>
						Jamais audité — {'`radio audit`'} (ou {'`a`'} ici).
					</Text>
				)}
			</Box>
		</Box>
	);
}

const STEP_COLOR = {
	done: FILM.accent,
	active: FILM.signal,
	pending: FILM.chrome,
	failed: FILM.warn,
} as const;

// Le fil de la révélation : analyse ▸ rédaction ▸ prêt. L'étape active pulse (le
// spinner de la plaque qui se développe).
function StepFil({steps, spinner}: {steps: Step[]; spinner: string}) {
	const g = (s: Step): string =>
		s.state === 'done'
			? '✓'
			: s.state === 'failed'
				? '✗'
				: s.state === 'active'
					? spinner
					: '○';
	return (
		<Box>
			{steps.map((s, i) => (
				<Box key={s.label}>
					{i > 0 ? <Text color={FILM.chrome}>{'  ▸  '}</Text> : null}
					<Text color={STEP_COLOR[s.state]} bold={s.state === 'active'}>
						{g(s)} {s.label}
					</Text>
				</Box>
			))}
		</Box>
	);
}

// La plaque qui se révèle : le brouillon s'écrit en direct dans le cadre. On lit
// par la luminance — l'image en signal, la tête d'écriture ▏ en accent (le froid
// unique). Auto-follow : on colle à la queue, jamais de défilement.
function DraftView({
	dstate,
	spinner,
	scroll,
	width,
	height,
}: {
	dstate: DraftState;
	spinner: string;
	scroll: number;
	width: number;
	height: number;
}) {
	const {card, phase, body, cost, err} = dstate;
	// Cadre fixe autour de la plaque (bandeau, filet, étapes, marges, repères
	// haut/bas, bordures, chemin, pied) = 17 lignes ; +1 de rab pour que la vue
	// n'atteigne JAMAIS la hauteur exacte du terminal — sinon il défile et le
	// bandeau part en laissant des fantômes.
	const cap = Math.max(3, height - 18);
	// Pendant le stream on colle à la queue (défaut +∞) ; une fois prêt, on lit à
	// la position de scroll (du haut). Largeur interne de la plaque = width − 4
	// (bordure 2 + paddingX 2) : clipper plus large ferait wrapper les lignes
	// longues, la vue grandirait et l'écran défilerait (le fantôme du bandeau).
	const {lines, above, below} = windowText(
		body,
		cap,
		width - 4,
		phase === 'prêt' ? scroll : undefined,
	);
	const meta = `${projectOf(card.transcript)} · densité ${Math.round(
		card.score ?? 0,
	)} · ${ago(card.startTs, Date.now())}`;

	return (
		<Box flexDirection="column">
			<Text color={FILM.signal} bold>
				◆ {clip(card.line, width - 2)}
			</Text>
			<Text color={FILM.dim}>{clip(meta, width)}</Text>
			{card.dantotsuUrl ? (
				<Text color={FILM.accent}>
					⇢ déjà lié : {clip(card.dantotsuUrl, width - 12)}
				</Text>
			) : null}

			<Box marginTop={1}>
				<Rule width={width} label="RÉVÉLATION" />
			</Box>
			<Box justifyContent="space-between">
				<StepFil steps={draftSteps(phase)} spinner={spinner} />
				<Text color={phase === 'prêt' ? FILM.accent : FILM.chrome}>
					{phase === 'prêt' && cost !== null
						? `$${cost.toFixed(4)}`
						: phase === 'échec'
							? '—'
							: 'sonnet'}
				</Text>
			</Box>

			{phase === 'échec' ? (
				<Box marginTop={1}>
					<Text color={FILM.warn}>
						{clip(err || 'échec de la rédaction', width)}
					</Text>
				</Box>
			) : (
				<>
					<Box
						marginTop={1}
						flexDirection="column"
						paddingX={1}
						width={width}
						borderStyle="round"
						borderColor={FILM.chrome}
					>
						<Text color={FILM.chrome}>
							{above > 0 ? `⋮ ${above} plus haut` : ' '}
						</Text>
						{lines.length === 0 ? (
							<Text color={FILM.dim}>analyse de la session…</Text>
						) : (
							lines.map((l, i) => (
								<Box key={i}>
									<Text
										color={l.startsWith('>') ? FILM.dim : FILM.signal}
										bold={l.startsWith('##')}
									>
										{l}
									</Text>
									{i === lines.length - 1 &&
									phase === 'rédaction' &&
									below === 0 ? (
										<Text color={FILM.accent}>▏</Text>
									) : null}
								</Box>
							))
						)}
						<Text color={FILM.chrome}>
							{below > 0 ? `⋮ ${below} plus bas` : ' '}
						</Text>
					</Box>
					{phase === 'prêt' ? (
						<Text color={FILM.dim}>
							{clip(`brouillon : ${draftPath(card)}`, width)}
						</Text>
					) : null}
				</>
			)}
		</Box>
	);
}

function Footer({
	view,
	flash,
	width,
}: {
	view: View;
	flash: string;
	width: number;
}) {
	const keys =
		view === 'table'
			? '↑↓ · ⏎ reçu · b brouillon · c clore · h santé · s/a jobs · r ↻ · q ✕'
			: view === 'draft'
				? '↑↓ lire · y copier · c lier · r régénère · échap retour · q ✕'
				: 'échap retour · q ✕';
	return (
		<Box marginTop={1} flexDirection="column">
			<Rule width={width} />
			<Box justifyContent="space-between">
				<Text color={FILM.chrome}>{keys}</Text>
				{flash ? <Text color={FILM.accent}>{flash + '  '}</Text> : null}
			</Box>
		</Box>
	);
}

// La saisie du lien Notion. On ne réinvente pas le clavier : ink-text-input gère
// curseur, backspace, coller (convention ink.md).
function UrlPrompt({
	draft,
	onChange,
	onSubmit,
	width,
}: {
	draft: string;
	onChange: (v: string) => void;
	onSubmit: (v: string) => void;
	width: number;
}) {
	return (
		<Box marginTop={1} flexDirection="column">
			<Rule width={width} label="LIER LE DANTOTSU" />
			<Box>
				<Text color={FILM.chrome}>⇢ url · ⏎ valide · échap annule </Text>
				<TextInput value={draft} onChange={onChange} onSubmit={onSubmit} />
			</Box>
		</Box>
	);
}

function App({autoSync = true}: {autoSync?: boolean}) {
	const {exit} = useApp();
	const {stdout} = useStdout();
	// La largeur utile : le terminal moins le padding du cadre. Jamais
	// surestimée — sinon les filets débordent et reviennent à la ligne.
	const width = Math.min(stdout?.columns ?? 80, 110) - 2;
	const height = stdout?.rows ?? 30;
	// Ce que la liste peut montrer sans pousser l'en-tête ni le détail dehors.
	// Cadre fixe = 14 lignes (bandeau 1, filet 1, en-tête colonnes 1, les deux
	// « … de plus » 2, détail 6, pied 3) ; +1 de rab pour que la trame n'atteigne
	// jamais la hauteur exacte du terminal — sinon il défile et l'en-tête part.
	const listCapacity = Math.max(3, height - 15);

	const [data, setData] = useState<Data>(load);
	const [view, setView] = useState<View>('table');
	const [index, setIndex] = useState(0);
	const [flash, setFlash] = useState('');
	const [mode, setMode] = useState<'nav' | 'input'>('nav');
	const [draft, setDraft] = useState('');
	const [dstate, setDstate] = useState<DraftState | null>(null);
	const [spin, setSpin] = useState(0);
	const [scroll, setScroll] = useState(0); // lecture de la plaque, une fois prête
	// Le watcher est monté une fois ; il lit le brouillon actif via ce ref, jamais
	// via une closure figée sur le premier render.
	const dstateRef = useRef<DraftState | null>(null);
	dstateRef.current = dstate;

	const reload = () => setData(load());
	const rows = data.rows;
	const clamped = Math.min(index, Math.max(0, rows.length - 1));
	const current = rows[clamped]?.card;

	// Les moments saillants de la carte sélectionnée — lus une fois par carte
	// (le transcript est sur disque), pas à chaque render (flash, etc.).
	const moments = useMemo(
		() =>
			current
				? salientMoments(
						receiptWindow(
							readTranscript(current.transcript),
							current.startTs,
							current.endTs,
						),
					)
				: [],
		[current?.id],
	);

	useEffect(() => {
		if (!flash) return;
		const t = setTimeout(() => setFlash(''), 2500);
		return () => clearTimeout(t);
	}, [flash]);

	// L'image latente pulse tant que la plaque se développe.
	useEffect(() => {
		if (view !== 'draft') return;
		if (dstate?.phase !== 'analyse' && dstate?.phase !== 'rédaction') return;
		const t = setInterval(() => setSpin(s => (s + 1) % SPINNER.length), 120);
		return () => clearInterval(t);
	}, [view, dstate?.phase]);

	// On surveille ~/.radio : rafraîchir quand les cartes/l'audit atterrissent,
	// signaler quand un brouillon de dantotsu est prêt. Et à l'ouverture (si
	// autoSync) on révèle la plaque — le watermark fait que ce seul passage
	// rattrape tout ce qui s'est accumulé, pas besoin de launchd.
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout>;
		let dTimer: ReturnType<typeof setTimeout>;
		let watcher: ReturnType<typeof watch> | undefined;
		try {
			mkdirSync(radioDir(), {recursive: true});
			watcher = watch(radioDir(), (_e, file) => {
				if (file === 'cards.json' || file === 'audit.json') {
					clearTimeout(timer); // l'écriture atomique (tmp+rename) fait deux événements
					timer = setTimeout(reload, 300);
				} else if (file && file.startsWith('dantotsu-')) {
					// Un fichier du brouillon a bougé : si c'est celui de la carte
					// affichée, on relit sa phase. Le reste (autres cartes) est ignoré.
					const dc = dstateRef.current?.card;
					if (!dc || !file.startsWith(`dantotsu-${dc.kind}-${dc.startTs}`))
						return;
					clearTimeout(dTimer);
					dTimer = setTimeout(() => applyDraftFiles(dc), 60);
				}
			});
		} catch {
			/* ~/.radio inaccessible — pas de surveillance, tant pis */
		}

		if (autoSync) {
			trigger('sync');
			setFlash('révélation en cours…');
		}

		return () => {
			watcher?.close();
			clearTimeout(timer);
			clearTimeout(dTimer);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [autoSync]);

	const readFileSafe = (p: string): string => {
		try {
			return readFileSync(p, 'utf8');
		} catch {
			return '';
		}
	};
	const copyToClipboard = (text: string) => {
		try {
			spawnSync('pbcopy', {input: text});
		} catch {
			/* pas de pbcopy — le fichier reste la source */
		}
	};
	const readCost = (card: Card): number | null => {
		const n = Number(readFileSafe(costPath(card)));
		return readFileSafe(costPath(card)) !== '' && Number.isFinite(n) ? n : null;
	};

	// Le watcher a vu bouger un fichier du brouillon actif : on relit celui qui
	// existe et on met la phase à jour (garde : n'écrase que si c'est la même carte).
	const applyDraftFiles = (card: Card) => {
		const same = (s: DraftState | null) =>
			s !== null && s.card.startTs === card.startTs;
		if (existsSync(errPath(card))) {
			setDstate(s =>
				same(s) ? {...s!, phase: 'échec', err: readFileSafe(errPath(card))} : s,
			);
		} else if (existsSync(draftPath(card))) {
			const body = readFileSafe(draftPath(card));
			const cost = readCost(card);
			setDstate(s => (same(s) ? {...s!, phase: 'prêt', body, cost} : s));
			setFlash('brouillon prêt · collé dans le presse-papier');
		} else if (existsSync(partPath(card))) {
			setDstate(s =>
				same(s)
					? {...s!, phase: 'rédaction', body: readFileSafe(partPath(card))}
					: s,
			);
		}
	};

	// b : ouvre la vue draft. Un .md déjà là et pas de force → on le rouvre tel
	// quel (Q8, garde-fou avant de régénérer) ; sinon on lance la révélation.
	const startDraft = (card: Card, force: boolean) => {
		setView('draft');
		setScroll(0); // on relit toujours du haut
		if (!force && existsSync(draftPath(card))) {
			setDstate({
				card,
				phase: 'prêt',
				body: readFileSafe(draftPath(card)),
				cost: readCost(card),
				err: '',
			});
			return;
		}
		setDstate({card, phase: 'analyse', body: '', cost: null, err: ''});
		trigger('draft', String(card.startTs));
	};

	// Valider le lien : convertit (si pas déjà fait) et pose l'url. Vide = on
	// convertit quand même, sans lien. En vue draft, la cible est la carte du
	// brouillon (pas la sélection du tableau).
	const submitUrl = (value: string) => {
		const target = view === 'draft' ? dstate?.card : current;
		if (target) {
			const wasDone = target.doneAt !== undefined;
			const url = value.trim();
			convert(target.id, Date.now(), url);
			reload();
			setFlash(wasDone ? 'dantotsu lié' : 'clos · +XP');
			if (url)
				setDstate(s => (s ? {...s, card: {...s.card, dantotsuUrl: url}} : s));
		}
		setDraft('');
		setMode('nav');
	};

	useInput(
		(input, key) => {
			if (input === 'q') return exit();
			if (view === 'draft') {
				if (key.escape) setView('table');
				else if (key.upArrow) setScroll(s => Math.max(0, s - 1));
				else if (key.downArrow)
					setScroll(s =>
						Math.min(
							s + 1,
							Math.max(0, (dstate?.body.split('\n').length ?? 1) - 1),
						),
					);
				else if (input === 'y' && dstate) {
					copyToClipboard(dstate.body);
					setFlash('copié dans le presse-papier');
				} else if (input === 'r' && dstate) startDraft(dstate.card, true);
				else if (input === 'c' && dstate) {
					setDraft(dstate.card.dantotsuUrl ?? '');
					setMode('input');
				}
				return;
			}
			if (view !== 'table') {
				if (key.escape || input === 'h') setView('table');
				return;
			}

			if (key.upArrow) setIndex(i => Math.max(0, i - 1));
			else if (key.downArrow) setIndex(i => Math.min(rows.length - 1, i + 1));
			else if (key.return && current) setView('receipt');
			else if (input === 'h') setView('health');
			else if (input === 'r') {
				reload();
				setFlash('rafraîchi');
			} else if (input === 'b' && current) {
				startDraft(current, false);
			} else if (input === 'c' && current) {
				setDraft(current.dantotsuUrl ?? '');
				setMode('input');
			} else if (input === 's') {
				trigger('sync');
				setFlash('sync lancé (headless) — r pour rafraîchir');
			} else if (input === 'a') {
				trigger('audit');
				setFlash('audit lancé (headless) — r pour rafraîchir');
			}
		},
		{isActive: mode === 'nav'},
	);

	// Le seul rôle de ce handler : échap annule la saisie. La frappe et ⏎ vont à
	// TextInput. Un useInput par zone (ink.md) — celui-ci n'est actif qu'en saisie.
	useInput(
		(_input, key) => {
			if (key.escape) {
				setDraft('');
				setMode('nav');
			}
		},
		{isActive: mode === 'input'},
	);

	return (
		<Box flexDirection="column" height={height} paddingX={1}>
			<Header score={data.score} />
			<Rule width={width} />
			{/* La zone de contenu grandit pour remplir l'écran : le pied se colle
			    en bas, comme un vrai négatoscope plein cadre. */}
			<Box flexGrow={1} flexDirection="column">
				{view === 'table' ? (
					<TableView
						rows={rows}
						index={clamped}
						width={width}
						capacity={listCapacity}
					/>
				) : view === 'receipt' && current ? (
					<Receipt
						card={current}
						moments={moments}
						width={width}
						height={height}
					/>
				) : view === 'draft' && dstate ? (
					<DraftView
						dstate={dstate}
						spinner={SPINNER[spin] ?? SPINNER[0]!}
						scroll={scroll}
						width={width}
						height={height}
					/>
				) : (
					<Health score={data.score} audit={data.audit} width={width} />
				)}
			</Box>
			{view === 'table' && current ? (
				<Detail card={current} width={width} />
			) : null}
			{mode === 'input' ? (
				<UrlPrompt
					draft={draft}
					onChange={setDraft}
					onSubmit={submitUrl}
					width={width}
				/>
			) : (
				<Footer view={view} flash={flash} width={width} />
			)}
		</Box>
	);
}

// L'élément nu. `autoSync: false` en test : sinon on lancerait un vrai `sync`
// détaché (et sous le test runner, argv pointe sur le runner, pas sur le CLI).
export const appElement = (opts: {autoSync?: boolean} = {}) => (
	<App autoSync={opts.autoSync ?? true} />
);

// Plein écran : on bascule dans le buffer alterné du terminal (comme vim/less)
// puis on rend le shell intact en sortant. Deux séquences ANSI — pas de dépendance
// pour ce qu'une string fait. `?1049h` entre, `?1049l` restaure.
export function startTui(): void {
	process.stdout.write('\x1b[?1049h');
	const restore = () => process.stdout.write('\x1b[?1049l');
	process.on('exit', restore); // filet si l'app meurt sans passer par exit()
	const {waitUntilExit} = render(appElement());
	waitUntilExit().then(restore, restore);
}
