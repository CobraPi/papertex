import { fireEvent, render, screen } from '@testing-library/react';

import ReviewPanel from '@src/components/review/ReviewPanel';
import type { ReviewSnapshot } from '@src/types/review';

jest.mock('@/i18n', () => ({ t: (key: string) => key }));

jest.mock('@/logging', () => ({
	createNamedLogger: () => ({ error: jest.fn(), warn: jest.fn() }),
}));

jest.mock('@src/utils/editorNavigator', () => ({
	gotoEditor: jest.fn(),
}));

jest.mock('@src/utils/dateUtils', () => ({
	formatDate: () => '1/2/2026, 3:04:05 AM',
}));

const mockReview = {
	reviews: [] as ReviewSnapshot[],
	showReviews: true,
	acceptReview: jest.fn(),
	rejectReview: jest.fn(),
	resolveReview: jest.fn(),
	addResponse: jest.fn(),
	deleteResponse: jest.fn(),
	acceptAllReviews: jest.fn(),
	rejectAllReviews: jest.fn(),
	resolveAllReviews: jest.fn(),
};

jest.mock('@src/hooks/useReview', () => ({
	useReview: () => mockReview,
}));

const change = (id: string, line: number, docTop: number): ReviewSnapshot => ({
	id,
	user: 'You',
	timestamp: 0,
	originalText: '',
	currentText: `${id} sentence.`,
	responses: [],
	resolved: false,
	line,
	docTop,
});

// Reported out of document order, as edits on different lines can be.
const changes = [change('late', 60, 1_320), change('early', 5, 88)];

const itemIds = () =>
	[
		...document.querySelectorAll<HTMLElement>('.review-item'),
	].map((item) => item.dataset.reviewId);

const itemTops = () =>
	[...document.querySelectorAll<HTMLElement>('.review-item')].map(
		(item) => item.style.top,
	);

describe('ReviewPanel', () => {
	beforeEach(() => {
		mockReview.reviews = changes;
	});

	it("lists changes in document order when docked, without each one's line offset", () => {
		const { container } = render(<ReviewPanel layout='dock' />);

		const panel = container.querySelector<HTMLElement>('.review-panel');
		expect(panel?.dataset.layout).toBe('dock');
		expect(itemIds()).toEqual(['early', 'late']);
		expect(itemTops()).toEqual(['', '']);
		expect(
			container.querySelector<HTMLElement>('.review-panel-track')?.style
				.height,
		).toBe('');
		expect(
			screen.queryByTitle('Reset review panel position'),
		).not.toBeInTheDocument();
	});

	it('does not follow the editor scroll when docked', () => {
		const { container } = render(<ReviewPanel layout='dock' />);
		const content = container.querySelector<HTMLElement>('.ui-panel-content');
		if (!content) throw new Error('panel content missing');

		fireEvent(document, new CustomEvent('reviews-changed', {
			detail: { documentTop: -300, documentHeight: 5_000 },
		}));

		expect(content.scrollTop).toBe(0);
		expect(
			container.querySelector<HTMLElement>('.review-panel-track')?.style
				.marginTop,
		).toBe('');
	});

	it('pins each change beside its line when displayed as a side panel', () => {
		// Side mode expects the document's order and stacks cards that overlap.
		mockReview.reviews = [changes[1], changes[0]];
		render(<ReviewPanel />);

		expect(itemIds()).toEqual(['early', 'late']);
		expect(itemTops()).toEqual(['88px', '1320px']);
		expect(screen.getByTitle('Reset review panel position')).toBeInTheDocument();
	});
});
