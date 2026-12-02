// src/services/AssistantService.ts
// The editor's AI features, built on the site's BYOK framework through the
// message bridge. Each feature builds its prompt, runs it with the user's
// own key, and parses the answer into something the panel can act on.
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import {
	type ChatMessage,
	hostBridge,
	type StreamResult,
} from './HostBridge';

const moduleLog = createNamedLogger('AssistantService');

export type RewriteMode =
	| 'paraphrase'
	| 'concise'
	| 'scientific'
	| 'split'
	| 'join'
	| 'translate'
	| 'grammar';

export const REWRITE_MODES: { id: RewriteMode; label: string; instruction: string }[] = [
	{
		id: 'paraphrase',
		label: 'Paraphrase',
		instruction: 'Rewrite the text in different words while keeping its meaning.',
	},
	{
		id: 'concise',
		label: 'Make concise',
		instruction: 'Make the text shorter and clearer without losing information.',
	},
	{
		id: 'scientific',
		label: 'Make more formal',
		instruction: 'Rewrite the text in a more formal, academic register.',
	},
	{
		id: 'split',
		label: 'Split sentences',
		instruction: 'Split long sentences into shorter ones.',
	},
	{
		id: 'join',
		label: 'Join sentences',
		instruction: 'Combine short sentences into fluent longer ones.',
	},
	{
		id: 'translate',
		label: 'Translate to English',
		instruction: 'Translate the text into English. Keep LaTeX commands unchanged.',
	},
	{
		id: 'grammar',
		label: 'Fix grammar',
		instruction: 'Correct grammar, spelling, and punctuation only. Keep the wording.',
	},
];

export type GenerateKind = 'latex' | 'equation' | 'table' | 'title-abstract';

export const GENERATE_KINDS: { id: GenerateKind; label: string; placeholder: string }[] = [
	{
		id: 'equation',
		label: 'Equation from a description',
		placeholder: 'e.g. the quadratic formula',
	},
	{
		id: 'table',
		label: 'Table from a description',
		placeholder: 'e.g. a 3-column table of sample means with standard deviations',
	},
	{
		id: 'latex',
		label: 'LaTeX from a prompt',
		placeholder: 'e.g. a two-column itemize list with bold labels',
	},
	{
		id: 'title-abstract',
		label: 'Title and abstract',
		placeholder: 'Written from the open document',
	},
];

export interface FixSuggestion {
	explanation: string;
	/** The corrected source of the reported line; empty when there is no safe fix. */
	replacement: string;
}

export interface Claim {
	claim: string;
	query: string;
}

export interface AssistError {
	message: string;
	file?: string;
	line?: number;
	lineContent?: string;
	fullMessage?: string;
}

export const ASSISTANT_SYSTEM = `You are the AI assistant inside PaperTeX, a LaTeX editor that runs in the browser.
Be brief and concrete. When the task asks for LaTeX, return LaTeX that compiles with a standard LaTeX installation and needs no extra package unless the document already loads it.
Keep the user's notation, labels, and citation keys. Never invent citations or references.`;

/** Longest document excerpt sent as context. */
export const MAX_CONTEXT_CHARS = 12_000;
/** Longest selection the rewrite tools accept. */
export const MAX_SELECTION_CHARS = 8_000;

const DEMO_FLAG = 'papertex-assistant-demo';

const isDemo = (): boolean => {
	try {
		return localStorage.getItem(DEMO_FLAG) === '1';
	} catch {
		return false;
	}
};

export const clip = (text: string, limit = MAX_CONTEXT_CHARS): string =>
	text.length > limit ? `${text.slice(0, limit)}\n…` : text;

export function stripCodeFences(text: string): string {
	const fenced = /```(?:[a-zA-Z]*)\s*\n([\s\S]*?)```/.exec(text);
	return fenced ? fenced[1].trim() : text.trim();
}

export function parseJson<T>(text: string): T | null {
	const candidate = stripCodeFences(text).replace(/^[^{[]*/, '');
	try {
		return JSON.parse(candidate) as T;
	} catch {
		return null;
	}
}

/** Every fenced code block; when there is none, the whole answer if it looks like LaTeX. */
export function extractLatex(text: string): string[] {
	const blocks = [...text.matchAll(/```(?:latex|tex)?\s*\n([\s\S]*?)```/g)].map(
		(match) => match[1].trim(),
	);
	if (blocks.length > 0) return blocks.filter(Boolean);
	const plain = text.trim();
	return plain && plain.includes('\\') ? [plain] : [];
}

export function parseFix(text: string): FixSuggestion {
	const parsed = parseJson<Partial<FixSuggestion>>(text);
	if (parsed && typeof parsed.explanation === 'string') {
		return {
			explanation: parsed.explanation.trim(),
			replacement: typeof parsed.replacement === 'string' ? parsed.replacement : '',
		};
	}
	return { explanation: stripCodeFences(text), replacement: '' };
}

export function parseSynonyms(text: string): string[] {
	const parsed = parseJson<{ synonyms?: unknown }>(text);
	const list = parsed?.synonyms;
	if (Array.isArray(list)) {
		return list.filter((item): item is string => typeof item === 'string').slice(0, 12);
	}
	return text
		.split(/[\n,;]+/)
		.map((item) => item.trim().replace(/^[-*•\d.\s]+/, ''))
		.filter(Boolean)
		.slice(0, 12);
}

export function parseClaims(text: string): Claim[] {
	const parsed = parseJson<{ claims?: unknown }>(text);
	const list = parsed?.claims;
	if (!Array.isArray(list)) return [];
	return list.flatMap((item) => {
		if (typeof item !== 'object' || item === null) return [];
		const claim = (item as { claim?: unknown }).claim;
		const query = (item as { query?: unknown }).query;
		return typeof claim === 'string' && claim.trim()
			? [{ claim: claim.trim(), query: typeof query === 'string' && query ? query : claim.trim() }]
			: [];
	});
}

export interface DiffLine {
	kind: 'same' | 'added' | 'removed';
	text: string;
}

/** A line diff (longest common subsequence) for showing a suggested change. */
export function diffLines(before: string, after: string): DiffLine[] {
	const a = before.split('\n');
	const b = after.split('\n');
	const table: number[][] = Array.from({ length: a.length + 1 }, () =>
		new Array<number>(b.length + 1).fill(0),
	);
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
		}
	}
	const result: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			result.push({ kind: 'same', text: a[i] });
			i += 1;
			j += 1;
		} else if (table[i + 1][j] >= table[i][j + 1]) {
			result.push({ kind: 'removed', text: a[i] });
			i += 1;
		} else {
			result.push({ kind: 'added', text: b[j] });
			j += 1;
		}
	}
	while (i < a.length) result.push({ kind: 'removed', text: a[i++] });
	while (j < b.length) result.push({ kind: 'added', text: b[j++] });
	return result;
}

export interface RunOptions {
	onDelta?: (text: string) => void;
	signal?: AbortSignal;
	maxTokens?: number;
}

const DEMO_RESPONSES: Record<string, string> = {
	rewrite: 'This is a demo rewrite of the selected text, produced without an AI key.',
	fix: JSON.stringify({
		explanation: 'Demo: the command was used outside math mode.',
		replacement: 'The corrected line appears here in demo mode.',
	}),
	equation: '```latex\n\\[\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n\\]\n```',
	table: '```latex\n\\begin{table}[ht]\n\\centering\n\\begin{tabular}{lcc}\n\\hline\nSample & Mean & SD \\\\\n\\hline\nA & 1.2 & 0.3 \\\\\nB & 2.4 & 0.5 \\\\\n\\hline\n\\end{tabular}\n\\caption{Demo table}\n\\end{table}\n```',
	latex: '```latex\n\\begin{itemize}\n\t\\item \\textbf{First point:} demo text.\n\t\\item \\textbf{Second point:} demo text.\n\\end{itemize}\n```',
	'title-abstract': '```latex\n\\title{A Demo Title}\n\\begin{abstract}\nA demo abstract written from the document.\n\\end{abstract}\n```',
	synonyms: JSON.stringify({ synonyms: ['demo synonym one', 'demo synonym two', 'demo synonym three'] }),
	claims: JSON.stringify({ claims: [{ claim: 'Demo claim that needs a source.', query: 'demo query' }] }),
	chat: 'This is a demo answer. Add an AI key on the editor page to get real answers.',
};

class AssistantService {
	/**
	 * Demo mode answers with canned text, for tests and previews without a
	 * key. Enabled by the papertex-assistant-demo flag in local storage.
	 */
	get demo(): boolean {
		return isDemo();
	}

	async status() {
		return hostBridge.refreshStatus();
	}

	/** Runs a conversation and returns the full answer. */
	async run(messages: ChatMessage[], options: RunOptions = {}): Promise<string> {
		const last = messages[messages.length - 1]?.content ?? '';
		const demoTask = /\[task:([a-z-]+)\]/.exec(last)?.[1];
		if (isDemo()) {
			const answer = DEMO_RESPONSES[demoTask ?? 'chat'] ?? DEMO_RESPONSES.chat;
			await new Promise((resolve) => setTimeout(resolve, 250));
			options.onDelta?.(answer);
			return answer;
		}
		const handle = hostBridge.stream({ messages, ...options });
		let result: StreamResult;
		try {
			result = await handle.promise;
		} catch (error) {
			moduleLog.warn('Assistant request failed:', error);
			if (options.signal?.aborted) throw error;
			const code = (error as { code?: string }).code;
			if (code === 'not_embedded') {
				throw new Error(t('The AI assistant is available when the editor is opened from practicalwebtools.com.'));
			}
			if (code === 'not_configured') {
				throw new Error(t('Add an AI provider key on this page to use the assistant.'));
			}
			throw error instanceof Error ? error : new Error(String(error));
		}
		options.signal?.throwIfAborted();
		return result.text;
	}

	async chat(
		history: ChatMessage[],
		documentContext: string,
		options: RunOptions = {},
	): Promise<string> {
		const messages: ChatMessage[] = [
			{ role: 'system', content: ASSISTANT_SYSTEM },
			...history.slice(-12),
		];
		if (documentContext) {
			messages.splice(1, 0, {
				role: 'system',
				content: `The file open in the editor:\n\`\`\`latex\n${clip(documentContext)}\n\`\`\``,
			});
		}
		return this.run(messages, options);
	}

	async rewrite(text: string, mode: RewriteMode, options: RunOptions = {}): Promise<string> {
		const instruction = REWRITE_MODES.find((item) => item.id === mode)?.instruction;
		return this.run(
			[
				{ role: 'system', content: ASSISTANT_SYSTEM },
				{
					role: 'user',
					content: `${instruction}\nReturn only the rewritten text, with no commentary.\n\n[task:rewrite]\n${clip(text, MAX_SELECTION_CHARS)}`,
				},
			],
			options,
		);
	}

	async explainAndFix(
		error: AssistError,
		documentText: string,
		options: RunOptions = {},
	): Promise<FixSuggestion> {
		const lines = documentText.split('\n');
		const line = error.line && error.line > 0 ? error.line : lines.length;
		const from = Math.max(1, line - 6);
		const to = Math.min(lines.length, line + 3);
		const excerpt = lines
			.slice(from - 1, to)
			.map((text, index) => `${from + index}${from + index === line ? '>' : ':'} ${text}`)
			.join('\n');
		const answer = await this.run(
			[
				{ role: 'system', content: ASSISTANT_SYSTEM },
				{
					role: 'user',
					content: `A LaTeX compilation failed. Explain the error in two sentences and, when you are confident, correct the marked line (>).
Return JSON only: {"explanation": "...", "replacement": "<the corrected marked line, or empty string when no safe fix exists>}
Keep LaTeX commands and packages that are already loaded; do not add packages.
\n\n[task:fix]\nError: ${error.fullMessage || error.message}\nFile: ${error.file || 'main.tex'}, line ${line}\n${error.lineContent ? `Reported line: ${error.lineContent}\n` : ''}Source:\n${excerpt}`,
				},
			],
			options,
		);
		return parseFix(answer);
	}

	async generate(
		kind: GenerateKind,
		prompt: string,
		documentText: string,
		options: RunOptions = {},
	): Promise<string> {
		const tasks: Record<GenerateKind, string> = {
			equation:
				'Write the LaTeX for the described equation or expression. Use \\[ ... \\] for a display equation or $...$ for an inline one.',
			table:
				'Write a LaTeX table for the description, using \\begin{table}, tabular and \\hline (no extra packages). Include a caption.',
			latex: 'Write LaTeX for the request.',
			'title-abstract':
				'From the document below, propose a \\title{...} and an abstract wrapped in \\begin{abstract}...\\end{abstract}.',
		};
		const messages: ChatMessage[] = [
			{ role: 'system', content: ASSISTANT_SYSTEM },
			{
				role: 'user',
				content: `${tasks[kind]}\nReturn the LaTeX in one \`\`\`latex code block and nothing else.\n\n[task:${kind}]\n${prompt ? `Request: ${prompt}\n` : ''}${
					kind === 'title-abstract' ? `Document:\n\`\`\`latex\n${clip(documentText)}\n\`\`\`\n` : ''
				}`,
			},
		];
		return this.run(messages, { ...options, maxTokens: options.maxTokens ?? 1200 });
	}

	async synonyms(word: string, sentence: string, options: RunOptions = {}): Promise<string[]> {
		const answer = await this.run(
			[
				{ role: 'system', content: ASSISTANT_SYSTEM },
				{
					role: 'user',
					content: `Suggest up to eight synonyms for the word "${word}" as used in this sentence. Prefer academic wording. Return JSON only: {"synonyms": ["...", ...]}\n\n[task:synonyms]\n${sentence}`,
				},
			],
			{ ...options, maxTokens: 200 },
		);
		return parseSynonyms(answer);
	}

	async citationReview(text: string, options: RunOptions = {}): Promise<Claim[]> {
		const answer = await this.run(
			[
				{ role: 'system', content: ASSISTANT_SYSTEM },
				{
					role: 'user',
					content: `Find up to six factual claims in the text that would need a citation and do not have one yet (no \\cite nearby).
For each, write a short search query that would find a supporting paper. Return JSON only: {"claims": [{"claim": "...", "query": "..."}]}. Return an empty list when nothing needs a citation.\n\n[task:claims]\n${clip(text)}`,
				},
			],
			{ ...options, maxTokens: 800 },
		);
		return parseClaims(answer);
	}
}

export const assistantService = new AssistantService();
