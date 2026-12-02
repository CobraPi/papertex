// src/extensions/codemirror/toolbar/symbolPaletteItem.tsx
import type { EditorView } from '@codemirror/view';
import { renderToString } from 'react-dom/server';

import { t } from '@/i18n';
import { ToolbarSymbolPaletteIcon } from '../../../components/common/Icons';
import { notificationService } from '../../../services/NotificationService';
import { SymbolPalette } from '../../../utils/popover/SymbolPalette';
import { insertText } from './helpers';
import type { PaletteSymbol } from './symbolPaletteData';
import type { ToolbarItem } from './types';

type PaletteFileType = 'latex' | 'typst';

const palettes = new WeakMap<EditorView, SymbolPalette>();

const hasPackage = (source: string, packageName: string): boolean =>
	new RegExp(
		`\\\\usepackage(?:\\[[^\\]]*\\])?\\{[^}]*\\b${packageName}\\b[^}]*\\}`,
	).test(source);

/**
 * Adds `\usepackage{<name>}` after the `\documentclass` line. Returns false
 * when the package is already loaded or the document has no preamble.
 */
const addPackage = (view: EditorView, packageName: string): boolean => {
	const source = view.state.doc.toString();
	if (hasPackage(source, packageName)) return false;

	const preamble = /\\documentclass(?:\[[^\]]*\])?\{[^}]*\}[^\n]*/.exec(
		source,
	);
	if (!preamble) return false;

	view.dispatch({
		changes: {
			from: preamble.index + preamble[0].length,
			insert: `\n\\usepackage{${packageName}}`,
		},
	});
	return true;
};

const insertSymbol = (
	view: EditorView,
	symbol: PaletteSymbol,
	fileType: PaletteFileType,
): boolean => {
	if (fileType === 'latex' && symbol.package) {
		if (addPackage(view, symbol.package)) {
			notificationService.showInfo(
				`${t('This symbol needs a package, so it was added to the preamble:')} \\usepackage{${symbol.package}}`,
			);
		}
	}
	if (fileType === 'typst') return insertText(view, symbol.glyph);
	return insertText(view, symbol.latex, symbol.cursor ?? 0);
};

/** The toolbar button that opens the symbol palette. */
export const createSymbolPalette = (fileType: PaletteFileType): ToolbarItem => ({
	key: `${fileType}-symbol-palette`,
	label: t('Symbol palette'),
	icon: renderToString(<ToolbarSymbolPaletteIcon />),
	command: (view: EditorView): boolean => {
		const toolbar = document.querySelector('.ui-toolbar[data-role="plugin"]');
		const button = toolbar?.querySelector(
			`[data-item="${fileType}-symbol-palette"]`,
		) as HTMLElement | null;
		if (!button) return false;

		let palette = palettes.get(view);
		if (palette?.container.isConnected) {
			palette.close();
			return true;
		}
		palette?.destroy();
		palette = new SymbolPalette(view, button, {
			onSelect: (paletteView, symbol) =>
				insertSymbol(paletteView, symbol, fileType),
		});
		palettes.set(view, palette);
		palette.open();
		return true;
	},
});
