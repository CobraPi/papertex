// src/services/DropboxSyncService.ts
// Keeps a project's files in step with a folder in the user's Dropbox.
// The first sync uploads the project; afterwards newer files win in each
// direction. Deletions are not carried over: a file removed on one side
// stays on the other, so nothing is lost by a stray delete.
import { nanoid } from 'nanoid';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import type { FileNode } from '../types/files';
import { getMimeType, isBinaryFile, isTemporaryFile } from '../utils/fileUtils';
import { collabService } from './CollabService';
import {
	DropboxError,
	dropboxAuthService,
} from './DropboxAuthService';
import { fileStoreService } from './FileStoreService';

const moduleLog = createNamedLogger('DropboxSyncService');

/** Dropbox's limit per upload with this call. */
const MAX_UPLOAD_BYTES = 150 * 1024 * 1024;
/** Edits closer than this to the last sync count as already synced. */
const SYNC_SKEW_MS = 2000;

export interface DropboxSyncConfig {
	/** The project is linked to a Dropbox folder. */
	linked: boolean;
	/** Sync automatically while the project is open. */
	autoSync: boolean;
	root: string;
	lastSync: number;
}

export interface LocalFileForSync {
	path: string;
	lastModified: number;
	size: number;
}

export interface RemoteFileForSync {
	path: string;
	modified: number;
	size: number;
}

export interface SyncPlan {
	pull: RemoteFileForSync[];
	push: LocalFileForSync[];
	/** Changed on both sides since the last sync; the local copy was kept. */
	conflicts: string[];
}

/**
 * Decides what a sync does. Paths are compared case-insensitively (Dropbox
 * reports lower-case paths); times are milliseconds since the epoch.
 */
export const planDropboxSync = (
	local: LocalFileForSync[],
	remote: RemoteFileForSync[],
	lastSync: number,
): SyncPlan => {
	const plan: SyncPlan = { pull: [], push: [], conflicts: [] };
	const localByPath = new Map(local.map((file) => [file.path.toLowerCase(), file]));
	const remoteByPath = new Map(remote.map((file) => [file.path.toLowerCase(), file]));
	const changedSince = (time: number) => time > lastSync + SYNC_SKEW_MS;
	const pushed = new Set<string>();

	// Local edits go up, unless Dropbox has a newer change of the same file.
	for (const localFile of local) {
		const key = localFile.path.toLowerCase();
		const remoteFile = remoteByPath.get(key);
		if (!remoteFile) {
			// A local file older than the last sync that is missing on Dropbox
			// was deleted there; do not upload it again.
			if (localFile.lastModified > lastSync - SYNC_SKEW_MS) {
				plan.push.push(localFile);
				pushed.add(key);
			}
			continue;
		}
		const localChanged = changedSince(localFile.lastModified);
		const remoteChanged = changedSince(remoteFile.modified);
		if (localChanged && (!remoteChanged || localFile.lastModified > remoteFile.modified)) {
			plan.push.push(localFile);
			pushed.add(key);
		}
	}

	// Dropbox edits come down for files that are new or newer here.
	for (const remoteFile of remote) {
		const key = remoteFile.path.toLowerCase();
		const localFile = localByPath.get(key);
		if (!localFile) {
			plan.pull.push(remoteFile);
			continue;
		}
		const remoteChanged = changedSince(remoteFile.modified);
		if (remoteChanged && changedSince(localFile.lastModified)) {
			plan.conflicts.push(remoteFile.path);
		}
		if (!pushed.has(key) && remoteChanged && remoteFile.modified > localFile.lastModified + SYNC_SKEW_MS) {
			plan.pull.push(remoteFile);
		}
	}
	return plan;
};

const configKey = (projectId: string) => `papertex-dropbox-sync:${projectId}`;

const readConfig = (projectId: string): DropboxSyncConfig => {
	try {
		const raw = localStorage.getItem(configKey(projectId));
		const parsed = raw ? (JSON.parse(raw) as Partial<DropboxSyncConfig>) : null;
		return {
			linked: parsed?.linked ?? false,
			autoSync: parsed?.autoSync ?? false,
			root: parsed?.root ?? '',
			lastSync: parsed?.lastSync ?? 0,
		};
	} catch {
		return { linked: false, autoSync: false, root: '', lastSync: 0 };
	}
};

/** `/PaperTeX/<project name>`, with characters Dropbox or the file tree dislike replaced. */
export const dropboxRootFor = (projectName: string): string =>
	`/PaperTeX/${projectName.replace(/[/\\?%*:|"<>]/g, '-').trim() || 'Project'}`;

const normalizePath = (path: string): string => (path.startsWith('/') ? path : `/${path}`);

/** The project's source files, without compile caches. */
const localFiles = async (projectId: string): Promise<FileNode[]> => {
	if (fileStoreService.getCurrentProjectId() !== projectId) {
		await fileStoreService.initialize(`yjs:${projectId}`);
	}
	const all = await fileStoreService.getAllFiles(false);
	return all.filter(
		(file) =>
			file.type === 'file' &&
			!file.isDeleted &&
			!isTemporaryFile(file.path) &&
			!file.path.startsWith('/.'),
	);
};

/** Live document text first, then the stored content. */
const bytesOf = (projectId: string, file: FileNode): Uint8Array | null => {
	if (file.documentId) {
		const container = collabService.getDocContainer(projectId, `yjs_${file.documentId}`);
		const live = container?.doc.getText('codemirror').toString();
		if (live !== undefined) return new TextEncoder().encode(live);
	}
	if (typeof file.content === 'string') return new TextEncoder().encode(file.content);
	if (file.content instanceof ArrayBuffer) return new Uint8Array(file.content);
	return null;
};

const writeProjectFile = async (
	projectId: string,
	path: string,
	data: Uint8Array,
): Promise<void> => {
	const normalized = normalizePath(path);
	const name = normalized.split('/').pop() || 'file';
	const binary = isBinaryFile(normalized);
	const copy = new Uint8Array(data);
	const content: string | ArrayBuffer = binary ? copy.buffer : new TextDecoder().decode(data);
	const existing = await fileStoreService.getFileByPath(normalized, true);
	const storedBytes =
		typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
	const file: FileNode =
		existing && existing.type === 'file'
			? { ...existing, content, isDeleted: false, lastModified: Date.now(), size: storedBytes.byteLength }
			: {
					id: nanoid(),
					name,
					path: normalized,
					type: 'file',
					content,
					isBinary: binary,
					mimeType: getMimeType(name),
					lastModified: Date.now(),
					size: storedBytes.byteLength,
				};
	await fileStoreService.storeFile(file, { showConflictDialog: false });
	if (file.documentId && typeof content === 'string') {
		await collabService.updateDocumentContent(projectId, file.documentId, () => content);
	}
};

export interface DropboxSyncReport {
	pulled: number;
	pushed: number;
	conflicts: number;
}

class DropboxSyncService {
	getConfig(projectId: string): DropboxSyncConfig {
		return readConfig(projectId);
	}

	updateConfig(projectId: string, patch: Partial<DropboxSyncConfig>): DropboxSyncConfig {
		const next = { ...readConfig(projectId), ...patch };
		try {
			localStorage.setItem(configKey(projectId), JSON.stringify(next));
		} catch {
			// Without storage the link lasts for the session.
		}
		return next;
	}

	unlink(projectId: string): void {
		try {
			localStorage.removeItem(configKey(projectId));
		} catch {
			// Nothing to remove.
		}
	}

	async syncProject(projectId: string, projectName: string): Promise<DropboxSyncReport> {
		const config = readConfig(projectId);
		const root = config.root || dropboxRootFor(projectName);
		const lastSync = config.lastSync;
		const report: DropboxSyncReport = { pulled: 0, pushed: 0, conflicts: 0 };

		await dropboxAuthService.createFolder('/PaperTeX');
		await dropboxAuthService.createFolder(root);

		const files = await localFiles(projectId);
		const remote = await dropboxAuthService.listFiles(root);
		const plan = planDropboxSync(
			files.map((file) => ({ path: file.path, lastModified: file.lastModified, size: file.size ?? 0 })),
			remote.map((entry) => ({ path: entry.path.replace(root, '') || '/', modified: entry.modified, size: entry.size })),
			lastSync,
		);

		for (const entry of plan.pull) {
			const blob = await dropboxAuthService.download(`${root}${entry.path === '/' ? '' : entry.path}`);
			await writeProjectFile(projectId, entry.path, new Uint8Array(await blob.arrayBuffer()));
			report.pulled += 1;
		}
		for (const entry of plan.push) {
			const file = files.find((candidate) => candidate.path === entry.path);
			if (!file) continue;
			const bytes = bytesOf(projectId, file);
			if (!bytes) continue;
			if (bytes.byteLength > MAX_UPLOAD_BYTES) {
				moduleLog.warn(`Skipped ${entry.path}: larger than Dropbox's upload limit`);
				continue;
			}
			const remotePath = `${root}${entry.path}`;
			await dropboxAuthService.upload(remotePath, new Blob([new Uint8Array(bytes)]));
			report.pushed += 1;
		}
		report.conflicts = plan.conflicts.length;

		this.updateConfig(projectId, { linked: true, root, lastSync: Date.now() });
		document.dispatchEvent(new CustomEvent('refresh-file-tree'));
		return report;
	}

	/** Whether a sync can run now, and a message when it cannot. */
	canSync(): { ok: true } | { ok: false; reason: string } {
		if (!dropboxAuthService.connected) return { ok: false, reason: t('Connect Dropbox first.') };
		return { ok: true };
	}
}

export const dropboxSyncService = new DropboxSyncService();
export { DropboxError };
