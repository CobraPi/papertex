// src/hooks/useDropboxAutoSync.ts
import { useEffect } from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { dropboxAuthService } from '../services/DropboxAuthService';
import { dropboxSyncService } from '../services/DropboxSyncService';

const moduleLog = createNamedLogger('useDropboxAutoSync');

/** How often a linked project syncs on its own. */
const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;
/** Set by the router after a Dropbox sign-in comes back to the editor. */
export const SYNC_AFTER_SIGN_IN = 'papertex-dropbox-sync-after-open';

const notify = (type: 'success' | 'error', message: string) =>
	document.dispatchEvent(
		new CustomEvent('toast-notification', { detail: { type, message } }),
	);

/**
 * Syncs the open project with Dropbox: once right after a Dropbox sign-in
 * returns to the editor, and then every few minutes when automatic sync is
 * on for the project.
 */
export function useDropboxAutoSync(projectId: string | null, projectName: string): void {
	useEffect(() => {
		if (!projectId) return;

		const sync = async (announce: boolean) => {
			const afterSignIn = sessionStorage.getItem(SYNC_AFTER_SIGN_IN) === '1';
			if (afterSignIn) sessionStorage.removeItem(SYNC_AFTER_SIGN_IN);
			const config = dropboxSyncService.getConfig(projectId);
			const wanted = afterSignIn || (config.linked && config.autoSync);
			if (!wanted || !dropboxAuthService.connected) return;
			try {
				const report = await dropboxSyncService.syncProject(projectId, projectName);
				if (announce || report.pulled || report.pushed) {
					const parts = [
						report.pulled ? `${report.pulled} ${t('downloaded')}` : null,
						report.pushed ? `${report.pushed} ${t('uploaded')}` : null,
					].filter(Boolean);
					notify('success', `${t('Dropbox sync:')} ${parts.join(', ') || t('up to date.')}`);
				}
			} catch (error) {
				moduleLog.warn('Dropbox sync failed:', error);
				notify('error', `${t('Dropbox sync failed:')} ${error instanceof Error ? error.message : ''}`);
			}
		};

		const first = window.setTimeout(() => void sync(true), 3000);
		const interval = window.setInterval(() => void sync(false), AUTO_SYNC_INTERVAL_MS);
		return () => {
			window.clearTimeout(first);
			window.clearInterval(interval);
		};
	}, [projectId, projectName]);
}
