// src/components/assistant/AssistantPanel.tsx
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { t } from '@/i18n';
import {
	type Claim,
	assistantService,
	type AssistError,
	clip,
	diffLines,
	extractLatex,
	type FixSuggestion,
	GENERATE_KINDS,
	type GenerateKind,
	MAX_SELECTION_CHARS,
	REWRITE_MODES,
	type RewriteMode,
} from '../../services/AssistantService';
import {
	addToBibliography,
	type CandidateWork,
	insertCitation,
	searchOpenAlex,
} from '../../services/CitationFinderService';
import { editorContextService } from '../../services/EditorContextService';
import {
	type BridgeStatus,
	type ChatMessage,
	hostBridge,
} from '../../services/HostBridge';
import { CloseIcon, DownloadIcon, StopIcon } from '../common/Icons';

const DISCLOSURE_KEY = 'papertex-ai-disclosure';

type Card =
	| { kind: 'rewrite'; mode: RewriteMode; original: string; text: string }
	| { kind: 'generate'; kindId: GenerateKind; blocks: string[] }
	| { kind: 'fix'; error: AssistError; suggestion: FixSuggestion }
	| { kind: 'synonyms'; word: string; list: string[] }
	| { kind: 'citations'; claims: Claim[] };

interface CitationSearch {
	claim: Claim;
	works: CandidateWork[];
	citedKey?: string;
}

const wordCount = (text: string): number =>
	text.trim() ? text.trim().split(/\s+/).length : 0;

const DiffView: React.FC<{ before: string; after: string }> = ({ before, after }) => (
	<pre className='assistant-diff'>
		{diffLines(before, after).map((line, index) => (
			<div key={index} className={`assistant-diff-line ${line.kind}`}>
				{line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
				{line.text}
			</div>
		))}
	</pre>
);

/**
 * The editor's AI assistant: chat about the open document, rewrite tools for
 * the selection, generators, synonyms, Error Assist, and a citation check.
 * Every request runs through the site's BYOK bridge with the user's own key.
 */
const AssistantPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
	const [status, setStatus] = useState<BridgeStatus | null>(hostBridge.status);
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [draft, setDraft] = useState('');
	const [streaming, setStreaming] = useState(false);
	const [streamText, setStreamText] = useState('');
	const [busy, setBusy] = useState<string | null>(null);
	const [card, setCard] = useState<Card | null>(null);
	const [citation, setCitation] = useState<CitationSearch | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [disclosureOpen, setDisclosureOpen] = useState(() => {
		try {
			return localStorage.getItem(DISCLOSURE_KEY) !== '1';
		} catch {
			return false;
		}
	});
	const [selectionLength, setSelectionLength] = useState(0);
	const abortRef = useRef<AbortController | null>(null);
	const logRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => hostBridge.subscribe(() => setStatus(hostBridge.status)), []);
	useEffect(() => {
		void assistantService.status();
		const update = () => setSelectionLength(editorContextService.getSnapshot().selection.length);
		const unsubscribe = editorContextService.subscribe(update);
		update();
		return unsubscribe;
	}, []);

	const selection = useMemo(
		() => editorContextService.getSnapshot().selection,
		// Re-read when the selection changes.
		// biome-ignore lint/correctness/useExhaustiveDependencies: selectionLength tracks the editor selection.
		[selectionLength],
	);
	const fileName = editorContextService.fileName;

	const stop = () => {
		abortRef.current?.abort();
		abortRef.current = null;
		setStreaming(false);
		setBusy(null);
	};

	const acceptDisclosure = () => {
		try {
			localStorage.setItem(DISCLOSURE_KEY, '1');
		} catch {
			// Without storage the notice shows again next time.
		}
		setDisclosureOpen(false);
	};

	/** Runs one assistant task with cancellation and error reporting. */
	const run = async (task: string, work: (signal: AbortSignal, onDelta: (text: string) => void) => Promise<void>) => {
		if (abortRef.current) return;
		if (disclosureOpen && !assistantService.demo) return;
		if (!assistantService.demo && (!hostBridge.embedded || (hostBridge.available && !status?.active))) {
			if (hostBridge.embedded) hostBridge.openKeyManager();
			setNotice(
				hostBridge.embedded
					? t('Add an AI provider key on this page, above the editor, to use the assistant.')
					: t('The AI assistant is available when the editor is opened from practicalwebtools.com.'),
			);
			return;
		}
		setNotice(null);
		const controller = new AbortController();
		abortRef.current = controller;
		setBusy(task);
		setStreamText('');
		try {
			await work(controller.signal, (delta) => setStreamText((current) => current + delta));
		} catch (error) {
			if (!controller.signal.aborted) {
				setNotice(error instanceof Error ? error.message : t('The AI request failed.'));
			}
		} finally {
			if (abortRef.current === controller) abortRef.current = null;
			setBusy(null);
			setStreamText('');
		}
	};

	// Event handlers registered once call the latest task runner through this ref.
	const runRef = useRef(run);
	runRef.current = run;

	const send = async () => {
		const text = draft.trim();
		if (!text || busy) return;
		const snapshot = editorContextService.getSnapshot();
		const context = snapshot.hasSelection ? snapshot.selection : snapshot.text;
		const next = [...messages, { role: 'user' as const, content: text }];
		setMessages(next);
		setDraft('');
		setStreaming(true);
		await run('chat', async (signal, onDelta) => {
			const answer = await assistantService.chat(next, context, { signal, onDelta });
			setMessages((current) => [...current, { role: 'assistant', content: answer }]);
		});
		setStreaming(false);
	};

	const rewrite = (mode: RewriteMode) =>
		run('rewrite', async (signal, onDelta) => {
			const original = editorContextService.getSnapshot().selection;
			const answer = await assistantService.rewrite(original, mode, { signal, onDelta });
			setCard({ kind: 'rewrite', mode, original, text: answer.trim() });
		});

	const generate = (kindId: GenerateKind, prompt: string) =>
		run('generate', async (signal, onDelta) => {
			const answer = await assistantService.generate(
				kindId,
				prompt,
				editorContextService.getSnapshot().text,
				{ signal, onDelta },
			);
			setCard({ kind: 'generate', kindId, blocks: extractLatex(answer) });
		});

	const findSynonyms = () =>
		run('synonyms', async (signal) => {
			const snapshot = editorContextService.getSnapshot();
			const word = snapshot.selection.trim();
			const line = snapshot.text.split('\n')[snapshot.line - 1] ?? '';
			const list = await assistantService.synonyms(word, line, { signal });
			setCard({ kind: 'synonyms', word, list });
		});

	// Error Assist: the log's "Suggest fix" button asks for a fix.
	useEffect(() => {
		const handle = (event: Event) => {
			const error = (event as CustomEvent<AssistError>).detail;
			void runRef.current('fix', async (signal, onDelta) => {
				const suggestion = await assistantService.explainAndFix(
					error,
					editorContextService.getSnapshot().text,
					{ signal, onDelta },
				);
				setCard({ kind: 'fix', error, suggestion });
			});
		};
		document.addEventListener('papertex-error-assist', handle);
		return () => document.removeEventListener('papertex-error-assist', handle);
	}, []);

	const checkCitations = () =>
		run('citations', async (signal) => {
			const claims = await assistantService.citationReview(editorContextService.getSnapshot().text, { signal });
			setCard({ kind: 'citations', claims });
			setNotice(claims.length === 0 ? t('No claims without a citation were found.') : null);
		});

	const findSources = async (claim: Claim) => {
		setCitation({ claim, works: [] });
		try {
			setCitation({ claim, works: await searchOpenAlex(claim.query) });
		} catch (error) {
			setNotice(error instanceof Error ? error.message : t('The OpenAlex search failed.'));
		}
	};

	const cite = async (work: CandidateWork) => {
		if (!citation) return;
		const key = await addToBibliography(work);
		const inserted = insertCitation(citation.claim.claim, key);
		setCitation({ ...citation, citedKey: key });
		setNotice(
			inserted
				? `${t('Cited')} ${key} ${t('and added its entry to the bibliography.')}`
				: `${t('Added')} ${key} ${t('to the bibliography. Place the citation where it belongs.')}`,
		);
	};

	useEffect(() => {
		logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
	}, [messages, streamText]);

	const provider = status?.providers.find((item) => item.id === status.providerId);
	const hasSelection = selection.trim().length > 0 && selection.length <= MAX_SELECTION_CHARS;
	const providerPicker = status && status.providers.length > 0 && (
		<div className='assistant-provider'>
			<select
				aria-label={t('AI provider')}
				value={status.providerId}
				onChange={(event) => void hostBridge.select(event.target.value, '')}
			>
				{status.providers.map((item) => (
					<option key={item.id} value={item.id}>
						{item.label}
						{item.hasKey ? '' : ` (${t('no key')})`}
					</option>
				))}
			</select>
			<select
				aria-label={t('AI model')}
				value={status.model}
				onChange={(event) => void hostBridge.select(status.providerId, event.target.value)}
			>
				{(provider?.models ?? []).map((model) => (
					<option key={model.id} value={model.id}>
						{model.label}
					</option>
				))}
			</select>
		</div>
	);

	return (
		<aside className='assistant-panel' aria-label={t('AI Assistant')}>
			<div className='assistant-header'>
				<span className='assistant-title'>{t('AI Assistant')}</span>
				{busy && (
					<button type='button' className='ui-icon-button' data-variant='subtle' data-size='sm' title={t('Stop')} onClick={stop}>
						<StopIcon />
					</button>
				)}
				<button
					type='button'
					className='ui-icon-button'
					data-variant='subtle'
					data-size='sm'
					title={t('Close')}
					aria-label={t('Close')}
					onClick={onClose}
				>
					<CloseIcon />
				</button>
			</div>

			{providerPicker}

			{hostBridge.embedded && hostBridge.available && !status?.active && (
				<button type='button' className='button secondary assistant-add-key' onClick={() => hostBridge.openKeyManager()}>
					{t('Add an AI key')}
				</button>
			)}

			{disclosureOpen && (
				<div className='ui-message assistant-disclosure' data-tone='info'>
					<p>
						{t(
							'AI features send what you ask about (your prompt, the selection, or the open document) to the AI provider you choose, using your own key. Nothing goes to practicalwebtools.com.',
						)}
					</p>
					<button type='button' className='button primary' onClick={acceptDisclosure}>
						{t('I understand')}
					</button>
				</div>
			)}

			<div className='assistant-context'>
				<span className='ui-badge' data-variant='label'>
					{fileName || t('No file open')}
				</span>
				{hasSelection ? (
					<span className='ui-badge' data-variant='label'>
						{t('Selection')}: {wordCount(selection)} {t('words')}
					</span>
				) : null}
			</div>

			{notice && <div className='ui-message' data-tone='warning'><p>{notice}</p></div>}

			<div ref={logRef} className='assistant-log'>
				{messages.length === 0 && !card && !streamText && (
					<p className='ui-meta'>
						{t('Ask about the open document, or select text to rewrite it. Nothing is sent until you ask.')}
					</p>
				)}
				{messages.map((message, index) => (
					<div key={index} className={`assistant-message ${message.role}`}>
						{message.content}
					</div>
				))}
				{streamText && <div className='assistant-message assistant streaming'>{streamText}</div>}

				{card?.kind === 'rewrite' && (
					<div className='assistant-card'>
						<strong>{REWRITE_MODES.find((item) => item.id === card.mode)?.label}</strong>
						<DiffView before={card.original} after={card.text} />
						<div className='ui-actions'>
							<button type='button' className='button primary' onClick={() => editorContextService.insert(card.text)}>
								{t('Replace selection')}
							</button>
							<button type='button' className='button secondary' onClick={() => editorContextService.insert(`\n${card.text}\n`)}>
								{t('Insert after selection')}
							</button>
							<button type='button' className='button secondary' onClick={() => void navigator.clipboard?.writeText(card.text)}>
								{t('Copy')}
							</button>
							<button type='button' className='button secondary' onClick={() => setCard(null)}>
								{t('Discard')}
							</button>
						</div>
					</div>
				)}

				{card?.kind === 'generate' && (
					<div className='assistant-card'>
						<strong>{GENERATE_KINDS.find((item) => item.id === card.kindId)?.label}</strong>
						{card.blocks.length === 0 ? (
							<p className='ui-meta'>{t('The answer contained no LaTeX.')}</p>
						) : (
							card.blocks.map((block, index) => (
								<div key={index} className='ui-stack' data-gap='xs'>
									<pre className='ui-code-block' data-wrap='true'>{clip(block, 4000)}</pre>
									<div className='ui-actions'>
										<button type='button' className='button primary' onClick={() => editorContextService.insert(block)}>
											<DownloadIcon />
											{t('Insert at cursor')}
										</button>
										<button type='button' className='button secondary' onClick={() => void navigator.clipboard?.writeText(block)}>
											{t('Copy')}
										</button>
									</div>
								</div>
							))
						)}
						<button type='button' className='button secondary' onClick={() => setCard(null)}>
							{t('Discard')}
						</button>
					</div>
				)}

				{card?.kind === 'fix' && (
					<div className='assistant-card'>
						<strong>{t('Error Assist')}</strong>
						<p className='assistant-error-line'>{card.error.message}</p>
						<p>{card.suggestion.explanation}</p>
						{card.suggestion.replacement ? (
							<>
								<DiffView before={card.error.lineContent ?? ''} after={card.suggestion.replacement} />
								<div className='ui-actions'>
									<button
										type='button'
										className='button primary'
										title={card.error.file && card.error.file !== fileName ? t('Open the file with the error to apply the fix') : undefined}
										disabled={!!card.error.file && card.error.file !== fileName}
										onClick={() => {
											if (card.error.line && editorContextService.replaceLines(card.error.line, card.error.line, card.suggestion.replacement)) {
												setCard(null);
												setNotice(t('Fix applied. Recompile to check it.'));
											}
										}}
									>
										{t('Apply fix')}
									</button>
									<button
										type='button'
										className='button secondary'
										onClick={() =>
											document.dispatchEvent(
												new CustomEvent('papertex-error-assist', { detail: card.error }),
											)
										}
									>
										{t('Try again')}
									</button>
								</div>
							</>
						) : (
							<button type='button' className='button primary' onClick={() => document.dispatchEvent(new CustomEvent('trigger-compile'))}>
								{t('Recompile')}
							</button>
						)}
						<button type='button' className='button secondary' onClick={() => setCard(null)}>
							{t('Dismiss')}
						</button>
					</div>
				)}

				{card?.kind === 'synonyms' && (
					<div className='assistant-card'>
						<strong>
							{t('Synonyms for')} “{card.word}”
						</strong>
						<div className='assistant-chips'>
							{card.list.length === 0 ? <p className='ui-meta'>{t('No synonyms were suggested.')}</p> : null}
							{card.list.map((item) => (
								<button
									key={item}
									type='button'
									className='button secondary'
									onClick={() => {
										editorContextService.insert(item);
										setCard(null);
									}}
								>
									{item}
								</button>
							))}
						</div>
						<button type='button' className='button secondary' onClick={() => setCard(null)}>
							{t('Discard')}
						</button>
					</div>
				)}

				{card?.kind === 'citations' && (
					<div className='assistant-card'>
						<strong>{t('Claims that may need a citation')}</strong>
						<ul className='assistant-claims'>
							{card.claims.map((item, index) => (
								<li key={index}>
									<span>{item.claim}</span>
									<button type='button' className='button secondary' disabled={!!citation && citation.claim !== item} onClick={() => void findSources(item)}>
										{t('Find sources')}
									</button>
								</li>
							))}
						</ul>
						{citation && (
							<div className='assistant-sources'>
								<strong>{citation.claim.claim}</strong>
								{citation.citedKey && (
									<p className='ui-meta'>
										{t('Cited')} {citation.citedKey}.
									</p>
								)}
								{citation.works.length === 0 ? <p className='ui-meta'>{t('No matching works on OpenAlex.')}</p> : null}
								{citation.works.map((work) => (
									<div key={work.id} className='assistant-source'>
										<div>
											<div>{work.title}</div>
											<div className='ui-meta'>
												{work.authors.slice(0, 3).join(', ')}
												{work.authors.length > 3 ? ' et al.' : ''} · {work.year}
												{work.venue ? ` · ${work.venue}` : ''}
											</div>
										</div>
										<button type='button' className='button primary' disabled={!!citation.citedKey} onClick={() => void cite(work)}>
											{t('Cite')}
										</button>
									</div>
								))}
							</div>
						)}
						<button type='button' className='button secondary' onClick={() => { setCard(null); setCitation(null); }}>
							{t('Close')}
						</button>
					</div>
				)}
			</div>

			<div className='assistant-input'>
				<textarea
					value={draft}
					placeholder={t('Ask about this document…')}
					rows={2}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && !event.shiftKey) {
							event.preventDefault();
							void send();
						}
					}}
				/>
				<button type='button' className='button primary' disabled={!draft.trim() || !!busy} onClick={() => void send()}>
					{streaming ? t('Answering…') : t('Send')}
				</button>
			</div>

			<div className='assistant-tools'>
				<div className='assistant-tool-row'>
					<span className='assistant-tool-label'>{t('Rewrite the selection')}</span>
					<div className='assistant-chips'>
						{REWRITE_MODES.map((mode) => (
							<button key={mode.id} type='button' className='button secondary' disabled={!hasSelection || !!busy} title={hasSelection ? undefined : t('Select text in the editor first')} onClick={() => void rewrite(mode.id)}>
								{mode.label}
							</button>
						))}
						<button type='button' className='button secondary' disabled={!hasSelection || !!busy} onClick={() => void findSynonyms()}>
							{t('Synonyms')}
						</button>
					</div>
				</div>
				<GenerateRow busy={!!busy} onGenerate={(kind, prompt) => void generate(kind, prompt)} />
				<div className='assistant-tool-row'>
					<div className='assistant-chips'>
						<button type='button' className='button secondary' disabled={!!busy} onClick={() => void generate('title-abstract', '')}>
							{t('Title and abstract')}
						</button>
						<button type='button' className='button secondary' disabled={!!busy} onClick={() => void checkCitations()}>
							{t('Check citations')}
						</button>
					</div>
				</div>
			</div>
		</aside>
	);
};

const GenerateRow: React.FC<{ busy: boolean; onGenerate: (kind: GenerateKind, prompt: string) => void }> = ({ busy, onGenerate }) => {
	const [kind, setKind] = useState<GenerateKind>('equation');
	const [prompt, setPrompt] = useState('');
	const current = GENERATE_KINDS.find((item) => item.id === kind) ?? GENERATE_KINDS[0];
	return (
		<div className='assistant-tool-row'>
			<span className='assistant-tool-label'>{t('Generate LaTeX')}</span>
			<select aria-label={t('Generator')} value={kind} onChange={(event) => setKind(event.target.value as GenerateKind)}>
				{GENERATE_KINDS.filter((item) => item.id !== 'title-abstract').map((item) => (
					<option key={item.id} value={item.id}>{item.label}</option>
				))}
			</select>
			<input
				type='text'
				value={prompt}
				placeholder={current.placeholder}
				onChange={(event) => setPrompt(event.target.value)}
			/>
			<button type='button' className='button primary' disabled={busy || !prompt.trim()} onClick={() => onGenerate(kind, prompt.trim())}>
				{t('Generate')}
			</button>
		</div>
	);
};

export default AssistantPanel;
