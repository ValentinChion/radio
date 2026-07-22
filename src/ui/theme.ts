// La palette radiographique. Une seule idée : le film est sombre, la friction
// est de la lumière. On lit par la luminance, pas par la couleur — un accent
// froid unique, le reste en niveaux de gris. La cendre (pourriture) s'estompe.

export const FILM = {
	signal: '#cfe6ff', // l'image latente révélée — friction vive
	accent: '#5fd7ff', // le froid unique — leçon convertie, XP
	chrome: '#5a6472', // le cadre du négatoscope
	dim: '#7a8493', // secondaire
	ash: '#4a4a4a', // la pourriture — presque effacée
	warn: '#d7af5f', // récurrence : la leçon n'a pas pris (ambre, pas rouge)
} as const;

export const FATE_COLOR = {
	fraîche: FILM.signal,
	tenue: FILM.accent,
	revenue: FILM.warn,
	pourrie: FILM.ash,
} as const;

// L'image latente qui se forme : le spinner de la révélation en cours.
export const SPINNER = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';

// Cadre au trait fin, comme la bordure d'une plaque sur le négatoscope.
export const PLATE = {
	tl: '╭',
	tr: '╮',
	bl: '╰',
	br: '╯',
	h: '─',
	v: '│',
} as const;
