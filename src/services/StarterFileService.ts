// src/services/StarterFileService.ts
// A new LaTeX project should open on a document, the way a new document in a
// word processor does. The dashboard marks a freshly created project here;
// the file explorer seeds it the first time its (empty) file tree loads and
// clears the mark, so it never runs twice for the same project.
const MARK_KEY = 'papertex-starter-project';

export interface StarterMark {
	projectId: string;
	title: string;
}

export const starterFileService = {
	mark(projectId: string, title: string): void {
		try {
			const mark: StarterMark = { projectId, title };
			sessionStorage.setItem(MARK_KEY, JSON.stringify(mark));
		} catch {
			// Storage can be unavailable; the project then simply starts empty.
		}
	},

	/** Returns the mark and clears it when it belongs to this project. */
	take(projectId: string): StarterMark | null {
		let mark: StarterMark | null = null;
		try {
			const raw = sessionStorage.getItem(MARK_KEY);
			if (raw) mark = JSON.parse(raw) as StarterMark;
		} catch {
			return null;
		}
		if (!mark || mark.projectId !== projectId) return null;
		sessionStorage.removeItem(MARK_KEY);
		return mark;
	},

	document(title: string): { name: string; content: string } {
		return {
			name: 'main.tex',
			content: [
				'\\documentclass{article}',
				'',
				`\\title{${title}}`,
				'\\author{}',
				'\\date{\\today}',
				'',
				'\\begin{document}',
				'',
				'\\maketitle',
				'',
				'\\section{Introduction}',
				'',
				'Your text goes here.',
				'',
				'\\end{document}',
				'',
			].join('\n'),
		};
	},
};
