// src/services/EditorViewService.ts
// Which panes the editor shows: 'split' (editor and output), 'editor', or
// 'pdf'. A tiny store rather than a settings property, because the header's
// toggle and the editor layout both need the current value and the layout
// must re-render when it changes. The choice is remembered on the device.
import { useSyncExternalStore } from 'react';

export type EditorView = 'split' | 'editor' | 'pdf';

const STORAGE_KEY = 'papertex-editor-view';

const isEditorView = (value: unknown): value is EditorView =>
	value === 'split' || value === 'editor' || value === 'pdf';

const initialView = (): EditorView => {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		return isEditorView(stored) ? stored : 'split';
	} catch {
		return 'split';
	}
};

let currentView = initialView();
const listeners = new Set<() => void>();

export const editorViewService = {
	get: (): EditorView => currentView,

	set(next: EditorView): void {
		if (next === currentView) return;
		currentView = next;
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// Storage can be unavailable; the choice then lasts for the session.
		}
		listeners.forEach((listener) => listener());
	},

	subscribe(listener: () => void): () => void {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	},
};

export function useEditorView(): EditorView {
	return useSyncExternalStore(editorViewService.subscribe, editorViewService.get);
}
