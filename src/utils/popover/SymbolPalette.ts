// src/utils/popover/SymbolPalette.ts
import type { EditorView } from '@codemirror/view';

import { t } from '@/i18n';
import {
	type PaletteSymbol,
	SYMBOL_PALETTE,
} from '../../extensions/codemirror/toolbar/symbolPaletteData';
import { PopoverAnchor } from './popoverAnchor';

export interface SymbolPaletteOptions {
	onSelect: (view: EditorView, symbol: PaletteSymbol) => void;
}

/**
 * The symbol palette: category tabs, a search box and a grid of symbols.
 * Clicking a symbol inserts it through `onSelect`; the palette stays open
 * until the pointer clicks elsewhere, so several symbols can be inserted in
 * a row.
 */
export class SymbolPalette {
	public readonly container: HTMLDivElement;
	private readonly search: HTMLInputElement;
	private readonly tabs: HTMLDivElement;
	private readonly grid: HTMLDivElement;
	private readonly anchor: PopoverAnchor;
	private activeCategory = SYMBOL_PALETTE[0]?.id ?? '';

	constructor(
		private readonly view: EditorView,
		button: HTMLElement,
		private readonly options: SymbolPaletteOptions,
	) {
		this.container = document.createElement('div');
		this.container.className = 'popover popover-symbols';

		this.search = document.createElement('input');
		this.search.type = 'search';
		this.search.className = 'popover-symbols-search';
		this.search.placeholder = t('Search symbols');
		this.search.setAttribute('aria-label', t('Search symbols'));
		this.search.addEventListener('input', () => this.renderGrid());

		this.tabs = document.createElement('div');
		this.tabs.className = 'popover-symbols-tabs';
		this.tabs.setAttribute('role', 'tablist');
		for (const category of SYMBOL_PALETTE) {
			const tab = document.createElement('button');
			tab.type = 'button';
			tab.className = 'popover-symbols-tab';
			tab.textContent = t(category.label);
			tab.setAttribute('role', 'tab');
			tab.dataset.category = category.id;
			tab.addEventListener('click', () => {
				this.activeCategory = category.id;
				this.search.value = '';
				this.renderTabs();
				this.renderGrid();
			});
			this.tabs.appendChild(tab);
		}

		this.grid = document.createElement('div');
		this.grid.className = 'popover-symbols-grid';
		this.grid.addEventListener('click', (event) => {
			const cell = (event.target as HTMLElement).closest<HTMLElement>(
				'[data-latex]',
			);
			const symbol = cell ? (cell as HTMLElement & { symbol?: PaletteSymbol }).symbol : undefined;
			if (symbol) this.options.onSelect(this.view, symbol);
		});

		this.container.appendChild(this.search);
		this.container.appendChild(this.tabs);
		this.container.appendChild(this.grid);
		this.renderTabs();
		this.renderGrid();

		this.container.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') this.close();
		});

		this.anchor = new PopoverAnchor(button, this.container, () => {
			this.search.value = '';
			this.renderGrid();
		});
	}

	toggle(): void {
		if (this.anchor.opened) {
			this.close();
		} else {
			this.open();
		}
	}

	open(): void {
		this.anchor.open();
		// The palette is wider than its button: keep it inside the window.
		const width = this.container.offsetWidth;
		const maxLeft = window.innerWidth - width - 8;
		if (maxLeft < 0 || this.container.offsetLeft > maxLeft) {
			this.container.style.left = `${Math.max(8, maxLeft)}px`;
		}
		this.search.focus();
	}

	close(): void {
		this.anchor.close();
		this.view.focus();
	}

	destroy(): void {
		this.anchor.destroy();
	}

	private renderTabs(): void {
		for (const tab of this.tabs.children) {
			tab.setAttribute(
				'aria-selected',
				(tab as HTMLElement).dataset.category === this.activeCategory
					? 'true'
					: 'false',
			);
		}
	}

	private matches(symbol: PaletteSymbol, query: string): boolean {
		if (!query) return true;
		const haystack = `${symbol.glyph} ${symbol.latex} ${symbol.keywords ?? ''}`.toLowerCase();
		return haystack.includes(query);
	}

	private renderGrid(): void {
		const query = this.search.value.trim().toLowerCase();
		const category = SYMBOL_PALETTE.find((c) => c.id === this.activeCategory);
		const symbols = (category?.symbols ?? []).filter((symbol) =>
			this.matches(symbol, query),
		);

		this.grid.replaceChildren();
		for (const symbol of symbols) {
			const cell = document.createElement('button');
			cell.type = 'button';
			cell.className = 'popover-symbols-cell';
			cell.dataset.latex = symbol.latex;
			cell.textContent = symbol.glyph;
			cell.title = symbol.latex;
			(cell as HTMLElement & { symbol?: PaletteSymbol }).symbol = symbol;
			this.grid.appendChild(cell);
		}

		if (symbols.length === 0) {
			const empty = document.createElement('p');
			empty.className = 'popover-symbols-empty';
			empty.textContent = t('No symbols match this search.');
			this.grid.appendChild(empty);
		}
	}
}
