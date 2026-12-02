import { act, render, screen } from '@testing-library/react';

import { SourceMapProvider } from '@src/contexts/SourceMapContext';
import { latexSourceMapService } from '@src/services/LaTeXSourceMapService';
import { useSourceMap } from '@src/hooks/useSourceMap';

jest.mock('@/logging', () => ({
	createNamedLogger: () => ({
		error: jest.fn(),
		warn: jest.fn(),
		info: jest.fn(),
	}),
}));

jest.mock('@src/hooks/useLaTeX', () => ({
	useLaTeX: () => ({ activeCompiler: 'latex' }),
}));

jest.mock('@src/hooks/useTypst', () => ({
	useTypst: () => ({ activeCompiler: null }),
}));

jest.mock('@src/hooks/useSettings', () => ({
	useSettings: () => ({ getSetting: () => ({ value: true }) }),
}));

jest.mock('@src/hooks/useProperties', () => ({
	useProperties: () => ({
		getProperty: jest.fn(() => undefined),
		setProperty: jest.fn(),
		registerProperty: jest.fn(),
	}),
}));

jest.mock('@src/utils/editorNavigator', () => ({
	gotoEditor: jest.fn(),
}));

jest.mock('@src/services/FileStoreService', () => ({
	fileStoreService: { getAllFiles: jest.fn(), getCurrentProjectId: jest.fn() },
}));

jest.mock('@src/services/TypstSourceMapService', () => ({
	typstSourceMapService: {
		clear: jest.fn(),
		isAvailable: () => false,
		addListener: jest.fn(() => () => undefined),
	},
}));

const Availability: React.FC = () => (
	<span data-testid='available'>
		{String(useSourceMap().isAvailable)}
	</span>
);

const loadSingleBoxMap = () => {
	const text = [
		'SyncTeX Version:1',
		'Input:1:./main.tex',
		'Content:',
		'{1',
		'[1,7:72,100:470,12,0',
		'}',
		'Postamble:',
	].join('\n');
	latexSourceMapService.loadFromBytes(new TextEncoder().encode(text));
};

describe('SourceMapProvider', () => {
	afterEach(() => {
		latexSourceMapService.clear();
	});

	it('answers from a map loaded while the project is open', () => {
		render(
			<SourceMapProvider>
				<Availability />
			</SourceMapProvider>,
		);
		act(() => loadSingleBoxMap());

		expect(latexSourceMapService.isAvailable()).toBe(true);
		expect(screen.getByTestId('available')).toHaveTextContent('true');
	});

	it('drops a map left by an earlier project when it opens', () => {
		loadSingleBoxMap();
		expect(latexSourceMapService.isAvailable()).toBe(true);

		render(
			<SourceMapProvider>
				<Availability />
			</SourceMapProvider>,
		);

		expect(latexSourceMapService.isAvailable()).toBe(false);
		expect(screen.getByTestId('available')).toHaveTextContent('false');
	});
});
