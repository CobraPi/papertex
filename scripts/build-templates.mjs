// scripts/build-templates.mjs
// Builds the bundled project templates: one ZIP per template under
// public/data/templates/, plus the catalog public/data/templates.json that
// the template gallery (templatesApiUrl in texlyre.config.ts) reads.
//
// Usage: node scripts/build-templates.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'data', 'templates');
const BASE = '/craft-apps/papertex/data/templates';
const today = new Date().toISOString().slice(0, 10);

const templates = [
	{
		id: 'article',
		category: 'papers',
		name: 'Article',
		description: 'A single-column article: title, author, abstract, sections and a bibliography.',
		tags: ['article', 'paper', 'essay'],
		files: {
			'main.tex': `\\documentclass[11pt]{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath, amssymb}
\\usepackage{graphicx}
\\usepackage{hyperref}

\\title{Your Title}
\\author{Your Name}
\\date{\\today}

\\begin{document}

\\maketitle

\\begin{abstract}
Your abstract goes here.
\\end{abstract}

\\section{Introduction}

Your text goes here. Cite with \\cite{knuth} and add math like $E = mc^2$.

\\section{Method}

\\begin{equation}
  \\int_0^1 x^2 \\, dx = \\frac{1}{3}
\\end{equation}

\\bibliographystyle{plain}
\\bibliography{references}

\\end{document}
`,
			'references.bib': `@book{knuth,
  author    = {Knuth, Donald E.},
  title     = {The {TeX}book},
  publisher = {Addison-Wesley},
  year      = {1984}
}
`,
		},
	},
	{
		id: 'report',
		category: 'papers',
		name: 'Report',
		description: 'A multi-chapter report with a table of contents, figures and tables.',
		tags: ['report', 'chapters', 'table of contents'],
		files: {
			'main.tex': `\\documentclass[11pt]{report}
\\usepackage[margin=1in]{geometry}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage{hyperref}

\\title{Your Report Title}
\\author{Your Name}
\\date{\\today}

\\begin{document}

\\maketitle

\\tableofcontents

\\chapter{Introduction}

Your introduction goes here.

\\chapter{Results}

\\section{Measurements}

\\begin{table}[htbp]
  \\centering
  \\begin{tabular}{lrr}
    \\toprule
    Sample & Value & Error \\\\
    \\midrule
    A & 1.2 & 0.1 \\\\
    B & 3.4 & 0.2 \\\\
    \\bottomrule
  \\end{tabular}
  \\caption{An example table.}
\\end{table}

\\chapter{Conclusion}

Your conclusion goes here.

\\end{document}
`,
		},
	},
	{
		id: 'beamer',
		category: 'presentations',
		name: 'Presentation (Beamer)',
		description: 'A slide deck with a title slide, bullets, blocks and a two-column layout.',
		tags: ['beamer', 'slides', 'presentation'],
		files: {
			'main.tex': `\\documentclass{beamer}
\\usetheme{Madrid}
\\usecolortheme{default}

\\title{Your Presentation}
\\author{Your Name}
\\date{\\today}

\\begin{document}

\\frame{\\titlepage}

\\begin{frame}{Outline}
  \\tableofcontents
\\end{frame}

\\section{Introduction}

\\begin{frame}{Why this matters}
  \\begin{itemize}
    \\item First point
    \\item Second point
    \\item Third point
  \\end{itemize}
\\end{frame}

\\section{Results}

\\begin{frame}{Key result}
  \\begin{block}{Finding}
    State the finding here.
  \\end{block}
  \\begin{alertblock}{Caveat}
    State the limitation here.
  \\end{alertblock}
\\end{frame}

\\begin{frame}{Two columns}
  \\begin{columns}
    \\column{0.5\\textwidth}
    Left column text.
    \\column{0.5\\textwidth}
    Right column text.
  \\end{columns}
\\end{frame}

\\section{Conclusion}

\\begin{frame}{Summary}
  \\begin{itemize}
    \\item Takeaway one
    \\item Takeaway two
  \\end{itemize}
\\end{frame}

\\end{document}
`,
		},
	},
	{
		id: 'resume',
		category: 'career',
		name: 'Résumé',
		description: 'A one-page résumé with sections for experience, education and skills.',
		tags: ['resume', 'cv', 'career'],
		files: {
			'main.tex': `\\documentclass[10pt,letterpaper]{article}
\\usepackage[margin=0.6in]{geometry}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage{hyperref}
\\pagestyle{empty}
\\hypersetup{colorlinks=true, urlcolor=blue}

\\titleformat{\\section}{\\large\\bfseries\\uppercase}{}{0em}{}[\\titlerule]
\\titlespacing{\\section}{0pt}{8pt}{4pt}
\\setlist[itemize]{leftmargin=1.2em, itemsep=1pt, topsep=2pt}

\\begin{document}

\\begin{center}
  {\\LARGE\\bfseries Your Name} \\\\[2pt]
  your.email@example.com \\textbar{} (555) 555-5555 \\textbar{} your-city \\textbar{} \\href{https://example.com}{example.com}
\\end{center}

\\section{Experience}

\\textbf{Job Title} \\hfill Company, City \\hfill Jan 2024 -- Present
\\begin{itemize}
  \\item Achieved a measurable result by doing something specific.
  \\item Led a project that delivered a measurable outcome.
\\end{itemize}

\\textbf{Earlier Job Title} \\hfill Earlier Company, City \\hfill Jun 2021 -- Dec 2023
\\begin{itemize}
  \\item Built or improved something, with the result you produced.
\\end{itemize}

\\section{Education}

\\textbf{Degree, Major} \\hfill University Name \\hfill Graduated 2021

\\section{Skills}

\\textbf{Tools:} skill, skill, skill \\quad \\textbf{Languages:} language, language

\\end{document}
`,
		},
	},
	{
		id: 'lab-report',
		category: 'papers',
		name: 'Lab report',
		description: 'A lab report with a purpose, procedure, results table, figure placeholder and references.',
		tags: ['lab', 'report', 'science', 'student'],
		files: {
			'main.tex': `\\documentclass[11pt]{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage{float}
\\usepackage[labelfont=bf]{caption}

\\title{Lab Report: Experiment Title}
\\author{Your Name \\\\ Lab Partner Name}
\\date{\\today}

\\begin{document}

\\maketitle

\\section{Purpose}

State what the experiment investigates and what you expect to find.

\\section{Procedure}

Describe the setup and the steps you followed.

\\section{Data and Results}

\\begin{table}[H]
  \\centering
  \\caption{Measurements}
  \\begin{tabular}{ccc}
    \\toprule
    Trial & Quantity 1 (unit) & Quantity 2 (unit) \\\\
    \\midrule
    1 & & \\\\
    2 & & \\\\
    3 & & \\\\
    \\bottomrule
  \\end{tabular}
\\end{table}

% Replace with the file name of your graph or photo.
% \\begin{figure}[H]
%   \\centering
%   \\includegraphics[width=0.7\\textwidth]{results.png}
%   \\caption{Results.}
% \\end{figure}

\\section{Analysis}

Show the calculations, for example
\\[
  \\%\\text{ error} = \\frac{\\lvert v_{\\text{measured}} - v_{\\text{accepted}} \\rvert}{v_{\\text{accepted}}} \\times 100.
\\]

\\section{Conclusion}

Summarize what the data show and how they compare with expectations.

\\begin{thebibliography}{9}
  \\bibitem{textbook} Author, \\textit{Title of textbook}, Publisher, Year.
\\end{thebibliography}

\\end{document}
`,
		},
	},
	{
		id: 'ieee-paper',
		category: 'papers',
		name: 'Conference paper (IEEE style)',
		description: 'A two-column IEEE-style paper with abstract, index terms and numbered citations.',
		tags: ['ieee', 'conference', 'two-column', 'engineering'],
		files: {
			'main.tex': `\\documentclass[conference]{IEEEtran}
\\usepackage{amsmath, amssymb}
\\usepackage{graphicx}
\\usepackage{booktabs}
\\usepackage{cite}

\\begin{document}

\\title{Your Paper Title: Subtitle if Needed}

\\author{\\IEEEauthorblockN{First Author}
\\IEEEauthorblockA{\\textit{Department, Institution} \\\\
\\textit{City, Country} \\\\
first@example.com}
\\and
\\IEEEauthorblockN{Second Author}
\\IEEEauthorblockA{\\textit{Department, Institution} \\\\
\\textit{City, Country} \\\\
second@example.com}}

\\maketitle

\\begin{abstract}
Write a 150--250 word summary of the problem, the approach and the main result.
\\end{abstract}

\\begin{IEEEkeywords}
keyword one, keyword two, keyword three
\\end{IEEEkeywords}

\\section{Introduction}

State the problem and why it matters. Cite prior work with \\cite{knuth}.

\\section{Method}

Describe the approach. Equations are numbered, for example
\\begin{equation}
  \\mathbf{y} = \\mathbf{W}\\mathbf{x} + \\mathbf{b}.
\\end{equation}

\\section{Results}

Report the outcome; refer to Fig.~\\ref{fig:placeholder} and Table~\\ref{tab:placeholder}.

\\begin{figure}[htbp]
  \\centering
  \\fbox{\\parbox[c][4cm][c]{0.9\\columnwidth}{\\centering Replace with \\texttt{\\string\\includegraphics}}}
  \\caption{A figure placeholder.}
  \\label{fig:placeholder}
\\end{figure}

\\begin{table}[htbp]
  \\caption{A table placeholder.}
  \\label{tab:placeholder}
  \\centering
  \\begin{tabular}{lrr}
    \\toprule
    Method & Score & Time (s) \\\\
    \\midrule
    Baseline & 0.00 & 0.0 \\\\
    Ours & 0.00 & 0.0 \\\\
    \\bottomrule
  \\end{tabular}
\\end{table}

\\section{Conclusion}

Summarize the contribution and name the next step.

\\begin{thebibliography}{00}
  \\bibitem{knuth} D. E. Knuth, \\textit{The \\TeX book}. Reading, MA, USA: Addison-Wesley, 1984.
\\end{thebibliography}

\\end{document}
`,
		},
	},
];

const categories = [
	{ id: 'papers', name: 'Papers and reports', description: 'Articles, reports and lab write-ups.' },
	{ id: 'presentations', name: 'Presentations', description: 'Slide decks built with Beamer.' },
	{ id: 'career', name: 'Career', description: 'Résumés and application documents.' },
];

function previewSvg(title) {
	const esc = title.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
	return [
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">',
		'<rect width="320" height="180" fill="#f8f7f4"/>',
		'<rect x="70" y="18" width="180" height="144" rx="4" fill="#ffffff" stroke="#c9c7c0"/>',
		'<rect x="100" y="38" width="120" height="10" rx="2" fill="#3b5bdb"/>',
		...[60, 72, 84, 108, 120, 132, 144].map((y) => `<rect x="88" y="${y}" width="${y % 2 ? 104 : 124}" height="5" rx="2" fill="#d9d7d0"/>`),
		`<text x="160" y="175" font-family="system-ui, sans-serif" font-size="11" text-anchor="middle" fill="#6b6f80">${esc}</text>`,
		'</svg>',
	].join('');
}

fs.rmSync(outDir, { recursive: true, force: true });
for (const template of templates) {
	const dir = path.join(outDir, template.id);
	fs.mkdirSync(dir, { recursive: true });
	const zip = new JSZip();
	for (const [name, content] of Object.entries(template.files)) zip.file(name, content);
	const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
	fs.writeFileSync(path.join(dir, 'template.zip'), bytes);
	fs.writeFileSync(path.join(dir, 'preview.svg'), previewSvg(template.name));
}

const catalog = {
	lastUpdated: `${today}T00:00:00Z`,
	version: '1.0.0',
	categories: categories.map((category) => ({
		...category,
		templates: templates
			.filter((template) => template.category === category.id)
			.map((template) => ({
				id: template.id,
				name: template.name,
				description: template.description,
				category: template.category,
				tags: template.tags,
				author: 'PaperTeX',
				version: '1.0.0',
				lastUpdated: `${today}T00:00:00Z`,
				downloadUrl: `${BASE}/${template.id}/template.zip`,
				previewImage: `${BASE}/${template.id}/preview.svg`,
				type: 'latex',
			})),
	})),
};
fs.writeFileSync(path.join(root, 'public', 'data', 'templates.json'), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Built ${templates.length} templates in ${path.relative(root, outDir)}`);
