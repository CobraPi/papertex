// src/services/ProjectCopyService.ts
import type { Project } from '../types/projects';
import { generateYjsProjectId } from '../utils/urlUtils';
import { authService } from './AuthService';
import { UnifiedDataStructureService } from './BackupLayoutService';
import { ProjectDataService } from './ProjectDataService';

/**
 * Copies a project together with its files into a new project, through the
 * same serialize/deserialize path the ZIP import uses.
 */
export async function copyProject(
	project: Project,
	name: string,
): Promise<Project> {
	const serializer = new ProjectDataService();
	const documents = await serializer.serializeProjectDocuments(project);
	const files = await serializer.serializeProjectFiles(project, false, false);

	const id = generateYjsProjectId();
	const now = Date.now();
	const copy: Project = {
		...project,
		id,
		name,
		docUrl: `yjs:${id}`,
		createdAt: now,
		updatedAt: now,
		isFavorite: false,
		isArchived: false,
		lastOpenedDocId: undefined,
		lastOpenedFilePath: undefined,
	};
	const metadata = new UnifiedDataStructureService().convertProjectToMetadata(
		copy,
		'export',
	);

	await authService.createOrUpdateProject(copy, false);
	await serializer.deserializeToIndexedDB(
		{
			manifest: { version: '1.0.0', lastSync: now, mode: 'import' },
			account: null,
			projects: [metadata],
			projectData: new Map([
				[
					id,
					{
						metadata,
						documents: documents.documents,
						documentContents: documents.documentContents,
						files: files.files,
						fileContents: files.fileContents,
					},
				],
			]),
		},
		id,
		copy.docUrl,
	);

	return copy;
}
