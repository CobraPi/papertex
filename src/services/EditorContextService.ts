// src/services/EditorContextService.ts
// The assistant works on the editor that is open: it reads the document and
// the selection, and inserts text at the cursor. The editor publishes its
// CodeMirror view here; consumers read a snapshot when they need one.
import type { EditorView } from '@codemirror/view';

export interface EditorContextSnapshot {
	fileName: string;
	text: string;
	selection: string;
	/** 1-based line of the cursor, or of the selection start. */
	line: number;
	hasSelection: boolean;
	isEmpty: boolean;
}

interface EditorContext {
	view: EditorView | null;
	fileName?: string;
	fileId?: string;
	documentId?: string;
	isEditingFile: boolean;
}

class EditorContextService {
	private context: EditorContext = { view: null, isEditingFile: false };
	private readonly listeners = new Set<() => void>();

	update(partial: Partial<EditorContext>): void {
		this.context = { ...this.context, ...partial };
		this.listeners.forEach((listener) => listener());
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	get fileName(): string {
		return this.context.fileName ?? '';
	}

	getSnapshot(): EditorContextSnapshot {
		const view = this.context.view;
		if (!view) {
			return {
				fileName: this.fileName,
				text: '',
				selection: '',
				line: 0,
				hasSelection: false,
				isEmpty: true,
			};
		}
		const range = view.state.selection.main;
		const selection = view.state.doc.sliceString(range.from, range.to);
		return {
			fileName: this.fileName,
			text: view.state.doc.toString(),
			selection,
			line: view.state.doc.lineAt(range.from).number,
			hasSelection: selection.trim().length > 0,
			isEmpty: view.state.doc.length === 0,
		};
	}

	/**
	 * Replaces the selection (or inserts at the cursor) and puts the cursor at
	 * the end. Sent as an "input" edit, so Track changes wraps it as an
	 * insertion when it is on.
	 */
	insert(text: string): boolean {
		const view = this.context.view;
		if (!view) return false;
		const range = view.state.selection.main;
		view.dispatch({
			changes: { from: range.from, to: range.to, insert: text },
			selection: { anchor: range.from + text.length },
			userEvent: 'input.paste',
			scrollIntoView: true,
		});
		view.focus();
		return true;
	}

	/** Replaces lines `fromLine` to `toLine` (1-based, inclusive). */
	replaceLines(fromLine: number, toLine: number, text: string): boolean {
		const view = this.context.view;
		if (!view) return false;
		const doc = view.state.doc;
		if (fromLine < 1 || toLine < fromLine || toLine > doc.lines) return false;
		const from = doc.line(fromLine).from;
		const to = doc.line(toLine).to;
		view.dispatch({
			changes: { from, to, insert: text },
			selection: { anchor: from + text.length },
			userEvent: 'input.paste',
			scrollIntoView: true,
		});
		view.focus();
		return true;
	}

	/**
	 * Inserts `text` after the sentence that contains `claim`. Returns false
	 * when the claim is not in the document or already has a citation.
	 */
	insertAfterClaim(claim: string, text: string): boolean {
		const view = this.context.view;
		if (!view) return false;
		const doc = view.state.doc.toString();
		const start = doc.indexOf(claim.slice(0, 60));
		if (start < 0) return false;
		const window = doc.slice(start, start + claim.length + 400);
		const sentenceEnd = window.search(/[.!?](?=\s|$)/);
		const sentence = window.slice(0, sentenceEnd >= 0 ? sentenceEnd + 1 : claim.length);
		if (/\\cite\w*\{/.test(sentence)) return false;
		const at = start + sentence.length;
		view.dispatch({
			changes: { from: at, insert: text },
			selection: { anchor: at + text.length },
			userEvent: 'input.paste',
			scrollIntoView: true,
		});
		view.focus();
		return true;
	}

	/** Opens the file at a line, when the file is the one being edited. */
	goToLine(line: number): void {
		const view = this.context.view;
		if (!view || line < 1) return;
		const pos = view.state.doc.line(Math.min(line, view.state.doc.lines)).from;
		view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
		view.focus();
	}
}

export const editorContextService = new EditorContextService();
