// src/utils/projectListUtils.ts
// Pure helpers behind the project dashboard's search, views and sorting.
import type { Project } from '../types/projects';

export type ProjectFilter = 'all' | 'favorites' | 'archived';
export type ProjectSortKey = 'updatedAt' | 'name' | 'createdAt';

export function sortProjects(
	projects: Project[],
	key: ProjectSortKey,
): Project[] {
	return [...projects].sort((a, b) => {
		if (key === 'name') return a.name.localeCompare(b.name);
		return b[key] - a[key];
	});
}

export function filterProjects(
	projects: Project[],
	filter: ProjectFilter,
	query: string,
): Project[] {
	const needle = query.trim().toLowerCase();
	return projects.filter((project) => {
		const inView =
			filter === 'all'
				? !project.isArchived
				: filter === 'favorites'
					? project.isFavorite && !project.isArchived
					: Boolean(project.isArchived);
		if (!inView) return false;
		return (
			!needle ||
			project.name.toLowerCase().includes(needle) ||
			project.description.toLowerCase().includes(needle) ||
			project.tags.some((tag) => tag.toLowerCase().includes(needle))
		);
	});
}
