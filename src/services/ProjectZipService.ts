// src/services/ProjectZipService.ts
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { batchExtractArchive } from '../utils/archiveUtils';
import { fileStoreService } from './FileStoreService';

const moduleLog = createNamedLogger('ProjectZipService');

/** Stores the contents of a ZIP at the root of a project's file tree. */
export async function storeZipInProject(
	zipFile: File,
	projectId: string,
): Promise<void> {
	await fileStoreService.initialize(`yjs:${projectId}`);

	const { files, directories } = await batchExtractArchive(zipFile, '/');
	await fileStoreService.batchStoreFiles([...directories, ...files], {
		showConflictDialog: false,
		preserveTimestamp: false,
	});
}

/** Downloads a ZIP (for example a template) and stores it in a project. */
export async function downloadZipIntoProject(
	zipUrl: string,
	projectId: string,
): Promise<void> {
	const response = await fetch(zipUrl);
	if (!response.ok) {
		throw new Error(
			t('Failed to download zip: {status}', { status: response.statusText }),
		);
	}

	const zipFile = new File([await response.blob()], 'template.zip', {
		type: 'application/zip',
	});
	await storeZipInProject(zipFile, projectId);
}
