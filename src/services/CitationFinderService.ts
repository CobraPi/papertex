// src/services/CitationFinderService.ts
// Finds papers for a claim on OpenAlex (a public, key-free index), turns a
// chosen paper into a BibTeX entry, and adds the citation to the project:
// a \cite command after the claim and the entry in a .bib file.
import { nanoid } from 'nanoid';

import { editorContextService } from './EditorContextService';
import { fileStoreService } from './FileStoreService';

const OPENALEX_WORKS = 'https://api.openalex.org/works';
const DEFAULT_BIB_FILE = '/references.bib';

export interface CandidateWork {
	id: string;
	key: string;
	title: string;
	year: number;
	authors: string[];
	venue: string;
	doi?: string;
	citedBy: number;
}

interface OpenAlexAuthorship {
	author?: { display_name?: string };
}

interface OpenAlexWork {
	id?: string;
	title?: string;
	display_name?: string;
	publication_year?: number;
	authorships?: OpenAlexAuthorship[];
	primary_location?: { source?: { display_name?: string } | null };
	doi?: string;
	cited_by_count?: number;
}

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** `lastnames2020firsttitleword`, the way people usually key their entries. */
export const bibtexKeyFor = (authors: string[], year: number, title: string): string => {
	const surname = authors[0]?.split(/\s+/).pop() ?? '';
	const word = title.split(/\s+/).find((part) => /^[A-Za-z]{3,}$/.test(part)) ?? '';
	const key = `${surname}${year || ''}${word}`.toLowerCase().replace(/[^a-z0-9]/g, '');
	return key || `ref${year || ''}`;
};

export function workToBibtex(work: CandidateWork): string {
	const fields: [string, string][] = [
		['title', `{${work.title}}`],
		['author', `{${work.authors.join(' and ')}}`],
		['year', `{${work.year}}`],
	];
	if (work.venue) fields.push(['journal', `{${work.venue}}`]);
	if (work.doi) fields.push(['doi', `{${work.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}}`]);
	return `@article{${work.key},\n${fields.map(([name, value]) => `  ${name} = ${value}`).join(',\n')}\n}\n`;
}

export async function searchOpenAlex(query: string): Promise<CandidateWork[]> {
	const url = `${OPENALEX_WORKS}?search=${encodeURIComponent(query)}&per_page=4&select=id,title,publication_year,authorships,primary_location,doi,cited_by_count`;
	const response = await fetch(url, { headers: { Accept: 'application/json' } });
	if (!response.ok) throw new Error(`OpenAlex: ${response.status} ${response.statusText}`);
	const data = (await response.json()) as { results?: OpenAlexWork[] };
	return (data.results ?? []).flatMap((work) => {
		const title = asText(work.title) || asText(work.display_name);
		if (!title) return [];
		const authors = (work.authorships ?? [])
			.map((authorship) => asText(authorship.author?.display_name))
			.filter(Boolean);
		const year = work.publication_year ?? 0;
		return [
			{
				id: asText(work.id),
				key: bibtexKeyFor(authors, year, title),
				title,
				year,
				authors,
				venue: asText(work.primary_location?.source?.display_name),
				doi: asText(work.doi) || undefined,
				citedBy: work.cited_by_count ?? 0,
			},
		];
	});
}

/**
 * Appends a BibTeX entry to the project's first .bib file, creating
 * references.bib when the project has none. Returns the key actually used.
 */
export async function addToBibliography(work: CandidateWork): Promise<string> {
	const files = await fileStoreService.getAllFiles(false);
	const bibFiles = files.filter((file) => file.type === 'file' && file.path.endsWith('.bib') && !file.isDeleted);
	const target = bibFiles[0];
	const existing =
		target && typeof target.content === 'string'
			? target.content
			: target && target.content instanceof ArrayBuffer
				? new TextDecoder().decode(target.content)
				: '';
	const taken = new Set([...existing.matchAll(/@\w+\{([^,]+),/g)].map((match) => match[1].trim()));
	let key = work.key || `ref${Date.now()}`;
	for (let counter = 2; taken.has(key); counter++) key = `${work.key}${counter}`;

	const entry = `${existing.trimEnd() ? '\n\n' : ''}${workToBibtex({ ...work, key })}`;
	if (target) {
		await fileStoreService.updateFileContent(target.id, `${existing.trimEnd()}${entry}`, {
			preserveTimestamp: true,
		});
	} else {
		await fileStoreService.storeFile(
			{
				id: nanoid(),
				name: DEFAULT_BIB_FILE.slice(1),
				path: DEFAULT_BIB_FILE,
				type: 'file',
				content: entry,
				isBinary: false,
				mimeType: 'text/x-bibtex',
				lastModified: Date.now(),
			},
			{ showConflictDialog: false },
		);
	}
	document.dispatchEvent(new CustomEvent('refresh-file-tree'));
	return key;
}

/** Inserts `\cite{key}` right after the sentence that contains the claim. */
export function insertCitation(claim: string, key: string): boolean {
	return editorContextService.insertAfterClaim(claim, `\cite{${key}}`);
}
