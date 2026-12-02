// src/services/ProjectSnapshotService.ts
// A snapshot is a plain ZIP of a project's source: every document as text
// plus the project's files, without compile caches. It is what travels in a
// share link or a project file, so the recipient gets an independent copy.
import JSZip from 'jszip';

import { createNamedLogger } from '@/logging';
import type { Project } from '../types/projects';
import { isTemporaryFile } from '../utils/fileUtils';
import { fileStoreService } from './FileStoreService';
import { ProjectDataService } from './ProjectDataService';

const moduleLog = createNamedLogger('ProjectSnapshotService');

/**
 * Longest share link we offer to copy. The link carries the snapshot, and
 * chat and mail apps often cut longer URLs.
 */
export const MAX_SNAPSHOT_LINK_LENGTH = 150_000;

/** Files above this size are left out of a link and need a project file. */
const MAX_SNAPSHOT_BYTES = 4 * 1024 * 1024;

export interface ProjectSnapshot {
	blob: Blob;
	fileCount: number;
	/** The source is too big to travel in a link; share a project file. */
	tooLarge: boolean;
}

export interface ProjectSnapshotLink {
	url: string | null;
	fileCount: number;
	/** The snapshot is too big to travel in a link. */
	tooLarge: boolean;
}

const projectIdOf = (project: Project): string => {
	const id = project.docUrl?.startsWith('yjs:')
		? (project.docUrl.slice(4) as string)
		: project.docUrl;
	return id || project.id;
};

const toBase64 = async (blob: Blob): Promise<string> => {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = '';
	const chunk = 0x8000;
	for (let i = 0; i < bytes.length; i += chunk) {
		binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
	}
	return btoa(binary);
};

export async function buildProjectSnapshot(
	project: Project,
): Promise<ProjectSnapshot> {
	const zip = new JSZip();
	let fileCount = 0;
	let totalBytes = 0;

	const { documents, documentContents } =
		await new ProjectDataService().serializeProjectDocuments(project);
	const documentIds = new Set<string>();
	for (const document of documents) {
		const content = documentContents.get(document.id)?.readableContent;
		if (content == null) continue;
		documentIds.add(document.id);
		const path = document.name.startsWith('/')
			? document.name
			: `/${document.name}`;
		zip.file(path.slice(1), content);
		fileCount += 1;
		totalBytes += content.length;
	}

	const projectId = projectIdOf(project);
	if (!fileStoreService.isConnectedToProject(projectId)) {
		await fileStoreService.initialize(`yjs:${projectId}`);
	}
	const files = await fileStoreService.getAllFiles(false);
	for (const file of files) {
		if (file.type !== 'file' || isTemporaryFile(file.path)) continue;
		if (file.documentId && documentIds.has(file.documentId)) continue;
		const content =
			typeof file.content === 'string'
				? file.content
				: file.content instanceof ArrayBuffer
					? file.content
					: undefined;
		if (!content) continue;
		totalBytes +=
			typeof content === 'string' ? content.length : content.byteLength;
		if (totalBytes > MAX_SNAPSHOT_BYTES) break;
		zip.file(file.path.replace(/^\/+/, ''), content);
		fileCount += 1;
	}

	if (totalBytes > MAX_SNAPSHOT_BYTES) {
		return { blob: new Blob(), fileCount, tooLarge: true };
	}

	return {
		blob: await zip.generateAsync({ type: 'blob' }),
		fileCount,
		tooLarge: false,
	};
}

/**
 * A link that opens the project as a new copy. The snapshot rides in the URL
 * fragment, which stays in the browser and is never sent to a server.
 */
export async function buildProjectSnapshotLink(
	project: Project,
	pageUrl: string,
): Promise<ProjectSnapshotLink> {
	try {
		const snapshot = await buildProjectSnapshot(project);
		if (snapshot.tooLarge) {
			return { url: null, fileCount: snapshot.fileCount, tooLarge: true };
		}
		const dataUrl = `data:application/zip;base64,${await toBase64(snapshot.blob)}`;
		const url = `${pageUrl}#newProjectName:${encodeURIComponent(project.name)}&newProjectFiles:${encodeURIComponent(dataUrl)}`;
		return {
			url: url.length <= MAX_SNAPSHOT_LINK_LENGTH ? url : null,
			fileCount: snapshot.fileCount,
			tooLarge: url.length > MAX_SNAPSHOT_LINK_LENGTH,
		};
	} catch (error) {
		moduleLog.error('Failed to build project snapshot:', error);
		return { url: null, fileCount: 0, tooLarge: true };
	}
}
