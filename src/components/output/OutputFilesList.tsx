// src/components/output/OutputFilesList.tsx
import type React from 'react';
import { useMemo } from 'react';

import { t } from '@/i18n';
import { useFileTree } from '../../hooks/useFileTree';
import type { FileNode } from '../../types/files';
import { toArrayBuffer } from '../../utils/fileUtils';
import { DownloadIcon } from '../common/Icons';

/** Where compilation writes its results inside the project's file tree. */
const OUTPUT_DIRECTORIES = ['/.texlyre_src/__output', '/.texlyre_src/__work'];

const findDirectory = (
	nodes: FileNode[],
	segments: string[],
): FileNode | undefined => {
	const node = nodes.find(
		(candidate) =>
			candidate.type === 'directory' && candidate.name === segments[0],
	);
	if (!node) return undefined;
	return segments.length === 1
		? node
		: findDirectory(node.children ?? [], segments.slice(1));
};

const outputFiles = (roots: FileNode[]): FileNode[] =>
	OUTPUT_DIRECTORIES.flatMap((directory) =>
		(findDirectory(
			roots,
			directory.split('/').filter(Boolean),
		)?.children ?? []).filter(
			(file) => file.type === 'file' && !file.isDeleted,
		),
	);

const formatSize = (bytes: number): string => {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const saveFile = (file: FileNode) => {
	if (!file.content) return;
	const blob = new Blob(
		[typeof file.content === 'string' ? file.content : toArrayBuffer(file.content)],
		{ type: file.mimeType || 'application/octet-stream' },
	);
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = file.name;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
};

/**
 * The files a compilation produced (PDF, log, auxiliary files), each with a
 * download button. Shown in the logs view, as in Overleaf's "Logs and output
 * files".
 */
const OutputFilesList: React.FC = () => {
	const { fileTree, getFile } = useFileTree();

	const files = useMemo(
		() => outputFiles(Array.isArray(fileTree) ? fileTree : []),
		[fileTree],
	);

	const handleDownload = async (file: FileNode) => {
		const node = file.content !== undefined ? file : await getFile(file.id);
		if (node) saveFile(node);
	};

	if (files.length === 0) return null;

	return (
		<div className='output-files-panel'>
			<div className='output-files-header'>{t('Output files')}</div>
			<ul className='output-files-list'>
				{files.map((file) => (
					<li key={file.id} className='output-files-row'>
						<span className='output-files-name' title={file.path}>
							{file.name}
						</span>
						<span className='output-files-size'>
							{formatSize(file.size ?? 0)}
						</span>
						<button
							type='button'
							className='ui-icon-button'
							data-variant='subtle'
							data-size='sm'
							title={`${t('Download')} ${file.name}`}
							aria-label={`${t('Download')} ${file.name}`}
							onClick={() => void handleDownload(file)}
						>
							<DownloadIcon />
						</button>
					</li>
				))}
			</ul>
		</div>
	);
};

export default OutputFilesList;
