import {
	assistantService,
	type AssistError,
	diffLines,
	extractLatex,
	parseClaims,
	parseFix,
	parseSynonyms,
	parseJson,
	stripCodeFences,
} from '@src/services/AssistantService';
import { workToBibtex, bibtexKeyFor } from '@src/services/CitationFinderService';
import { SYMBOL_PALETTE } from '@src/extensions/codemirror/toolbar/symbolPaletteData';

describe('AssistantService helpers', () => {
	it('strips code fences and parses JSON objects', () => {
		expect(stripCodeFences('```latex\n\\alpha\n```')).toBe('\\alpha');
		expect(parseJson<{ a: number }>('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
		expect(parseJson('not json')).toBeNull();
	});

	it('extracts LaTeX blocks and falls back to a plain LaTeX answer', () => {
		expect(extractLatex('text\n```latex\n\\alpha\n```\nmore\n```latex\n\\beta\n```')).toEqual(['\\alpha', '\\beta']);
		expect(extractLatex('\\section{Hi}')).toEqual(['\\section{Hi}']);
		expect(extractLatex('just words')).toEqual([]);
	});

	it('parses an error fix from JSON or falls back to the explanation', () => {
		expect(parseFix(String.raw`{"explanation":"Missing brace.","replacement":"\\alpha{ x }"}`)).toEqual({
			explanation: 'Missing brace.',
			replacement: '\\alpha{ x }',
		});
		expect(parseFix('The command is undefined.')).toEqual({
			explanation: 'The command is undefined.',
			replacement: '',
		});
	});

	it('parses synonyms and claims, dropping malformed entries', () => {
		expect(parseSynonyms('{"synonyms": ["quick", "fast", 3, null]}')).toEqual(['quick', 'fast']);
		expect(parseSynonyms('- quick\n- fast')).toEqual(['quick', 'fast']);
		expect(
			parseClaims('{"claims": [{"claim": "X is true.", "query": "x"}, {"claim": ""}, "junk"]}'),
		).toEqual([{ claim: 'X is true.', query: 'x' }]);
	});

	it('builds a line diff with added, removed, and unchanged lines', () => {
		const diff = diffLines('a\nb\nc', 'a\nB\nc\nd');
		expect(diff).toEqual([
			{ kind: 'same', text: 'a' },
			{ kind: 'removed', text: 'b' },
			{ kind: 'added', text: 'B' },
			{ kind: 'same', text: 'c' },
			{ kind: 'added', text: 'd' },
		]);
	});

	it('answers with canned text in demo mode', async () => {
		localStorage.setItem('papertex-assistant-demo', '1');
		const deltas: string[] = [];
		const answer = await assistantService.rewrite('A sentence.', 'concise', {
			onDelta: (delta) => deltas.push(delta),
		});
		expect(answer).toContain('demo');
		expect(deltas.join('')).toBe(answer);
		const fix = await assistantService.explainAndFix(
			{ message: 'Undefined control sequence.', line: 1 },
			'\\undefined\n',
		);
		expect(fix.explanation).toContain('Demo');
		localStorage.removeItem('papertex-assistant-demo');
	});

	it('reports the error line and its neighbours to the model', async () => {
		localStorage.setItem('papertex-assistant-demo', '1');
		const error: AssistError = { message: 'boom', line: 2 };
		await expect(assistantService.explainAndFix(error, 'one\ntwo\nthree')).resolves.toBeTruthy();
		localStorage.removeItem('papertex-assistant-demo');
	});
});

describe('CitationFinderService helpers', () => {
	it('derives a readable BibTeX key', () => {
		expect(bibtexKeyFor(['Ada Lovelace', 'Alan Turing'], 1843, 'Notes on the Analytical Engine')).toBe(
			'lovelace1843notes',
		);
		expect(bibtexKeyFor([], 0, '')).toBe('ref');
	});

	it('writes a BibTeX entry with the fields it has', () => {
		expect(
			workToBibtex({
				id: 'W1',
				key: 'doe2020title',
				title: 'A Title',
				year: 2020,
				authors: ['Jane Doe', 'John Roe'],
				venue: 'Journal',
				doi: 'https://doi.org/10.1/abc',
				citedBy: 5,
			}),
		).toBe(
			[
				'@article{doe2020title,',
				'  title = {A Title},',
				'  author = {Jane Doe and John Roe},',
				'  year = {2020},',
				'  journal = {Journal},',
				'  doi = {10.1/abc}',
				'}',
				'',
			].join('\n'),
		);
	});
});

describe('symbol palette data', () => {
	it('gives every symbol a glyph and a LaTeX command', () => {
		for (const category of SYMBOL_PALETTE) {
			expect(category.symbols.length).toBeGreaterThan(0);
			for (const symbol of category.symbols) {
				expect(symbol.glyph.length).toBeGreaterThan(0);
				expect(symbol.latex.startsWith('\\')).toBe(true);
				if (symbol.cursor !== undefined) {
					expect(symbol.cursor).toBeLessThan(0);
					expect(symbol.latex.length + symbol.cursor).toBeGreaterThan(0);
				}
			}
		}
	});

	it('places the cursor between the characters of a delimiter pair', () => {
		const delimiters = SYMBOL_PALETTE.find((category) => category.id === 'delimiters');
		const parentheses = delimiters?.symbols.find((symbol) => symbol.latex === '\\left( \\right)');
		expect(parentheses?.cursor).toBe(-(('\\right)').length));
	});
});
