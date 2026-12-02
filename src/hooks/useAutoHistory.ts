// src/hooks/useAutoHistory.ts
import { useEffect } from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { gitService } from '../services/GitService';
import { useAuth } from './useAuth';

const moduleLog = createNamedLogger('useAutoHistory');

/** How often unsaved edits become a version. */
const AUTOSAVE_INTERVAL_MS = 3 * 60 * 1000;
/** Delay of the first check after a project opens. */
const FIRST_SAVE_DELAY_MS = 20 * 1000;

/**
 * Keeps a version history without the user asking for it, as Overleaf does:
 * the history starts with the project, and while there are changes a new
 * "Autosaved version" is saved every few minutes.
 */
export function useAutoHistory(projectId: string | null): void {
	const { user } = useAuth();

	useEffect(() => {
		if (!projectId) return;

		let running = false;
		const saveIfChanged = async () => {
			if (running) return;
			running = true;
			try {
				if (!(await gitService.isInitialized(projectId))) {
					await gitService.initialize(projectId);
				}
				if ((await gitService.getChanges(projectId)).length === 0) return;
				await gitService.commit(projectId, t('Autosaved version'), user);
				document.dispatchEvent(new CustomEvent('refresh-file-tree'));
			} catch (error) {
				moduleLog.warn('Failed to save an automatic version:', error);
			} finally {
				running = false;
			}
		};

		const first = window.setTimeout(saveIfChanged, FIRST_SAVE_DELAY_MS);
		const timer = window.setInterval(saveIfChanged, AUTOSAVE_INTERVAL_MS);
		return () => {
			window.clearTimeout(first);
			window.clearInterval(timer);
		};
	}, [projectId, user]);
}
