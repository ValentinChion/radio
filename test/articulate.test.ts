import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseArticulation} from '../src/core/articulate.ts';
import {subscriptionEnv} from '../src/core/claude.ts';

const reply = (result: string, cost = 0.03) =>
	JSON.stringify({result, total_cost_usd: cost});

test('la clé API ne suit jamais dans le process enfant', () => {
	process.env['ANTHROPIC_API_KEY'] = 'sk-ne-doit-pas-passer';
	const env = subscriptionEnv();
	assert.equal(env['ANTHROPIC_API_KEY'], undefined);
	assert.ok(env['PATH'], 'le reste de l’environnement doit survivre');
	// on ne touche pas au process courant, seulement à ce qu'on transmet
	assert.equal(process.env['ANTHROPIC_API_KEY'], 'sk-ne-doit-pas-passer');
	delete process.env['ANTHROPIC_API_KEY'];
});

test('lit la classification, la ligne et le coût', () => {
	const a = parseArticulation(
		reply('dantotsu|la garde de resize Ink — 40 min, 17 erreurs'),
	);
	assert.equal(a?.kind, 'dantotsu');
	assert.equal(a?.line, 'la garde de resize Ink — 40 min, 17 erreurs');
	assert.equal(a?.costUsd, 0.03);
});

test('accepte « amélioration » avec ou sans accent, et une préface bavarde', () => {
	assert.equal(
		parseArticulation(reply('amelioration|x'))?.kind,
		'amélioration',
	);
	assert.equal(
		parseArticulation(reply('Voici ma réponse :\namélioration|le clamp'))?.line,
		'le clamp',
	);
});

test('rien plutôt qu’une ligne inventée', () => {
	assert.equal(parseArticulation(reply('je ne sais pas trop quoi dire')), null);
	assert.equal(parseArticulation('{JSON tronqué'), null);
	assert.equal(parseArticulation(reply('dantotsu|')), null); // ligne vide
});

test('une ligne à rallonge est coupée, pas rejetée', () => {
	const a = parseArticulation(reply(`dantotsu|${'x'.repeat(400)}`));
	assert.equal(a?.line.length, 120);
});
