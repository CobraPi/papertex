// src/components/project/ShareProjectModal.tsx
// PaperTeX has no server, so sharing is asynchronous: a co-author receives a
// copy of the project (as a link or a project file), edits their copy, and
// shares it back.
import type React from 'react';
import { useEffect, useState } from 'react';

import { t } from '@/i18n';
import { useAuth } from '../../hooks/useAuth';
import { useSettings } from '../../hooks/useSettings';
import { accountExportService } from '../../services/AccountExportService';
import {
	buildProjectSnapshotLink,
	type ProjectSnapshotLink,
} from '../../services/ProjectSnapshotService';
import { DownloadIcon, ShareIcon } from '../common/Icons';
import CopyField from '../common/CopyField';
import Modal from '../common/Modal';

interface ShareProjectModalProps {
	isOpen: boolean;
	onClose: () => void;
	projectId: string;
	projectName: string;
}

/** The site page that opens the editor; empty when the app runs on its own. */
const SHARE_PAGE_SETTING = 'share-page-url';

const ShareProjectModal: React.FC<ShareProjectModalProps> = ({
	isOpen,
	onClose,
	projectId,
	projectName,
}) => {
	const { batchGetSettings } = useSettings();
	const { getProjectById } = useAuth();
	const [snapshot, setSnapshot] = useState<ProjectSnapshotLink | null>(null);
	const [isExporting, setIsExporting] = useState(false);

	useEffect(() => {
		if (!isOpen) {
			setSnapshot(null);
			return;
		}
		let cancelled = false;
		const pageUrl =
			(batchGetSettings([SHARE_PAGE_SETTING])[SHARE_PAGE_SETTING] as
				| string
				| undefined) || `${window.location.origin}${window.location.pathname}`;

		getProjectById(projectId).then((project) =>
			project
				? buildProjectSnapshotLink(project, pageUrl)
				: Promise.resolve(null),
		).then((link) => {
			if (!cancelled) setSnapshot(link ?? { url: null, fileCount: 0, tooLarge: true });
		});
		return () => {
			cancelled = true;
		};
	}, [isOpen, projectId, batchGetSettings, getProjectById]);

	const handleDownloadFile = async () => {
		setIsExporting(true);
		try {
			await accountExportService.exportProjects([projectId], {
				format: 'texlyre',
				includeDocuments: true,
				includeFiles: true,
				includeTemporaryFiles: false,
				fileName: `${projectName} (PaperTeX project)`,
			});
			onClose();
		} catch (error) {
			console.error('Failed to export project:', error);
		} finally {
			setIsExporting(false);
		}
	};

	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={t('Share')}
			icon={ShareIcon}
			size='medium'
		>
			<div className='ui-stack' data-gap='lg'>
				<div className='ui-stack' data-gap='xs'>
					<h4 className='ui-panel-title' data-size='body'>
						{t('Share "')}
						{projectName}"
					</h4>
					<p className='ui-meta'>
						{t(
							'Your project stays on this device. To work with others, send them a copy: they edit their copy and share it back with you.',
						)}
					</p>
				</div>

				<div className='ui-stack' data-gap='sm'>
					<strong>{t('Share a link')}</strong>
					<p className='ui-meta'>
						{t(
							'Anyone who opens the link gets their own copy of this project. The link contains the project source, so share it only with people you trust.',
						)}
					</p>
					{snapshot === null ? (
						<p className='ui-meta'>{t('Preparing link...')}</p>
					) : snapshot.url ? (
						<CopyField
							id='share-url'
							label={`${t('Snapshot')} · ${snapshot.fileCount} ${snapshot.fileCount === 1 ? t('file') : t('files')}`}
							value={snapshot.url}
							mono
						/>
					) : (
						<div className='ui-message' data-tone='warning'>
							<p>
								{t(
									'This project is too large for a link. Share a project file instead.',
								)}
							</p>
						</div>
					)}
				</div>

				<div className='ui-stack' data-gap='sm'>
					<strong>{t('Share a project file')}</strong>
					<p className='ui-meta'>
						{t(
							'Download a file with the project source and send it to your co-author. They open it with Upload project on the Projects page.',
						)}
					</p>
					<div className='ui-actions'>
						<button
							type='button'
							className='button primary'
							onClick={handleDownloadFile}
							disabled={isExporting}
						>
							<DownloadIcon />
							{isExporting
								? t('Preparing file...')
								: t('Download project file (.zip)')}
						</button>
					</div>
				</div>

				<div className='ui-message' data-tone='info'>
					<h5>{t('How co-authoring works')}</h5>
					<ol>
						<li>{t('Share a link or a project file.')}</li>
						<li>
							{t(
								'Your co-author turns on Track changes in the Review panel and edits their copy.',
							)}
						</li>
						<li>
							{t(
								'They share their project back with you. Upload it as a new project, then compare the two with History.',
							)}
						</li>
					</ol>
				</div>
			</div>
		</Modal>
	);
};

export default ShareProjectModal;
