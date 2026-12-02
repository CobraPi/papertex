// src/components/project/DropboxSyncModal.tsx
import type React from 'react';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import {
	type DropboxAccount,
	dropboxAuthService,
} from '../../services/DropboxAuthService';
import {
	type DropboxSyncReport,
	dropboxRootFor,
	dropboxSyncService,
} from '../../services/DropboxSyncService';
import { SyncIcon } from '../common/Icons';
import Modal from '../common/Modal';

interface DropboxSyncModalProps {
	isOpen: boolean;
	onClose: () => void;
	projectId: string;
	projectName: string;
}

const SYNC_ICON = SyncIcon;

const formatTime = (time: number): string =>
	time ? new Date(time).toLocaleString() : t('Never');

/**
 * Links the project to a folder in the user's Dropbox and syncs it on
 * demand or automatically. Signing in goes through Dropbox's own page and
 * comes back to the editor with an access code.
 */
const DropboxSyncModal: React.FC<DropboxSyncModalProps> = ({
	isOpen,
	onClose,
	projectId,
	projectName,
}) => {
	const [account, setAccount] = useState<DropboxAccount | undefined>(
		dropboxAuthService.account,
	);
	const [config, setConfig] = useState(() => dropboxSyncService.getConfig(projectId));
	const [status, setStatus] = useState<string | null>(null);
	const [working, setWorking] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		setAccount(dropboxAuthService.account);
		setConfig(dropboxSyncService.getConfig(projectId));
	}, [isOpen, projectId]);

	const sync = async () => {
		setWorking(true);
		setStatus(t('Syncing with Dropbox…'));
		try {
			const report: DropboxSyncReport = await dropboxSyncService.syncProject(
				projectId,
				projectName,
			);
			const parts = [
				report.pulled ? `${report.pulled} ${t('file(s) downloaded')}` : null,
				report.pushed ? `${report.pushed} ${t('file(s) uploaded')}` : null,
			].filter(Boolean);
			const conflictNote = report.conflicts
				? ` ${report.conflicts} ${t('file(s) changed on both sides; the newer copy was kept.')}`
				: '';
			setStatus(
				`${parts.length ? parts.join(', ') : t('Everything is already in sync.')} (${formatTime(Date.now())})${conflictNote}`,
			);
			setConfig(dropboxSyncService.getConfig(projectId));
		} catch (error) {
			setStatus(error instanceof Error ? error.message : t('Dropbox sync failed.'));
		} finally {
			setWorking(false);
		}
	};

	const connect = () => {
		const returnHash = window.location.hash.startsWith('#') ? window.location.hash : '';
		void dropboxAuthService.startLogin(projectId, returnHash || `#yjs:${projectId}`);
	};

	const unlink = async () => {
		dropboxSyncService.unlink(projectId);
		await dropboxAuthService.disconnect();
		setAccount(undefined);
		setConfig(dropboxSyncService.getConfig(projectId));
		setStatus(t('Dropbox is disconnected. Files already in Dropbox stay there.'));
	};

	const toggleAutoSync = (value: boolean) => {
		setConfig(dropboxSyncService.updateConfig(projectId, { autoSync: value, linked: true }));
	};

	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={t('Dropbox Sync')}
			icon={SYNC_ICON}
			size='medium'
		>
			<div className='ui-stack' data-gap='md'>
				{!account ? (
					<>
						<p className='ui-meta'>
							{t(
								'Keep a copy of this project in your Dropbox. You sign in on Dropbox’s own page; this editor only receives a token that lets it read and write the files you choose.',
							)}
						</p>
						<button
							type='button'
							className='button primary papertex-auto-width'
							onClick={connect}
						>
							{t('Connect Dropbox')}
						</button>
					</>
				) : (
					<>
						<div className='ui-stack' data-gap='xs'>
							<strong>
								{t('Signed in as')} {account.name || account.email || t('Dropbox user')}
							</strong>
							{account.email && account.name ? <span className='ui-meta'>{account.email}</span> : null}
							<span className='ui-meta'>
								{t('Folder')}: <code>{dropboxRootFor(projectName)}</code>
							</span>
							<span className='ui-meta'>
								{t('Last synced')}: {formatTime(config.lastSync)}
							</span>
						</div>
						<label className='checkbox-control'>
							<input
								type='checkbox'
								checked={config.autoSync}
								onChange={(event) => toggleAutoSync(event.target.checked)}
							/>
							<span>{t('Sync automatically every 5 minutes while this project is open')}</span>
						</label>
						<div className='ui-actions'>
							<button
								type='button'
								className='button primary'
								onClick={() => void sync()}
								disabled={working}
							>
								{working ? t('Syncing…') : t('Sync now')}
							</button>
							<button type='button' className='button secondary' onClick={() => void unlink()} disabled={working}>
								{t('Disconnect Dropbox')}
							</button>
						</div>
					</>
				)}
				{status && <div className='ui-message' data-tone='info'><p>{status}</p></div>}
				<p className='ui-note'>
					{t(
						'Files changed in Dropbox are downloaded when you sync; files edited here are uploaded. Deleting a file on one side does not delete it on the other.',
					)}
				</p>
			</div>
		</Modal>
	);
};

export default DropboxSyncModal;
