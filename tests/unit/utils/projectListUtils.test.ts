import {
	filterProjects,
	sortProjects,
} from '@src/utils/projectListUtils';
import type { Project } from '@src/types/projects';

const make = (overrides: Partial<Project>): Project => ({
	id: overrides.name,
	name: 'Untitled',
	description: '',
	type: 'latex',
	docUrl: `yjs:${overrides.name}`,
	createdAt: 1,
	updatedAt: 2,
	ownerId: 'me',
	tags: [],
	isFavorite: false,
	...overrides,
});

const projects = [
	make({ name: 'Zebra', updatedAt: 300, createdAt: 100, tags: ['thesis'] }),
	make({ name: 'apple', updatedAt: 200, createdAt: 300, isFavorite: true }),
	make({
		name: 'Old notes',
		description: 'kept for reference',
		updatedAt: 100,
		createdAt: 200,
		isArchived: true,
	}),
];

describe('project list helpers', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

	it('hides archived projects unless the archived view is selected', () => {
		expect(filterProjects(projects, 'all', '').map((p) => p.name)).toEqual([
			'Zebra',
			'apple',
		]);
		expect(filterProjects(projects, 'archived', '').map((p) => p.name)).toEqual([
			'Old notes',
		]);
	});

	it('shows only favorites in the favorites view', () => {
		expect(filterProjects(projects, 'favorites', '').map((p) => p.name)).toEqual([
			'apple',
		]);
	});

	it('matches the search against name, description and tags', () => {
		expect(filterProjects(projects, 'all', ' ZEB ').map((p) => p.name)).toEqual([
			'Zebra',
		]);
		expect(
			filterProjects(projects, 'archived', 'reference').map((p) => p.name),
		).toEqual(['Old notes']);
		expect(filterProjects(projects, 'all', 'thesis').map((p) => p.name)).toEqual([
			'Zebra',
		]);
		expect(filterProjects(projects, 'all', 'missing')).toEqual([]);
	});

	it('sorts by date descending and by title regardless of case', () => {
		expect(sortProjects(projects, 'updatedAt').map((p) => p.name)).toEqual([
			'Zebra',
			'apple',
			'Old notes',
		]);
		expect(sortProjects(projects, 'createdAt').map((p) => p.name)).toEqual([
			'apple',
			'Old notes',
			'Zebra',
		]);
		expect(sortProjects(projects, 'name').map((p) => p.name)).toEqual([
			'apple',
			'Old notes',
			'Zebra',
		]);
	});

	it('does not reorder the input array', () => {
		const copy = [...projects];
		sortProjects(projects, 'name');
		expect(projects).toEqual(copy);
	});
});
