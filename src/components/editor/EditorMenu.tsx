// src/components/editor/EditorMenu.tsx
import type React from 'react';
import { useRef, useState } from 'react';

import { t } from '@/i18n';
import DropdownMenu from '../common/DropdownMenu';
import {
	DownloadIcon,
	EditIcon,
	ExternalLinkIcon,
	KeyboardIcon,
	ProjectsIcon,
	GitRemoteIcon,
	SettingsIcon,
	SyncIcon,
	UserIcon,
	ZipFileIcon,
} from '../common/Icons';

interface EditorMenuProps {
	onBackToProjects: () => void;
	onRenameProject: () => void;
	onDownloadPdf: () => void;
	onExportProject: () => void;
	onOpenSettings: () => void;
	onOpenShortcuts: () => void;
	onOpenBackup: () => void;
	onOpenProfile: () => void;
	onOpenGitSync: () => void;
	onOpenDropbox: () => void;
}

interface MenuEntry {
	label: string;
	icon: React.ComponentType;
	run: () => void;
}

/** The editor's main menu, behind the button at the top left. */
const EditorMenu: React.FC<EditorMenuProps> = ({
	onBackToProjects,
	onRenameProject,
	onDownloadPdf,
	onExportProject,
	onOpenSettings,
	onOpenShortcuts,
	onOpenBackup,
	onOpenProfile,
	onOpenGitSync,
	onOpenDropbox,
}) => {
	const [isOpen, setIsOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement>(null);

	const sections: { title: string; entries: MenuEntry[] }[] = [
		{
			title: t('Project'),
			entries: [
				{
					label: t('Back to projects'),
					icon: ProjectsIcon,
					run: onBackToProjects,
				},
				{
					label: t('Rename project'),
					icon: EditIcon,
					run: onRenameProject,
				},
			],
		},
		{
			title: t('Download'),
			entries: [
				{ label: t('PDF'), icon: DownloadIcon, run: onDownloadPdf },
				{
					label: t('Project source (.zip)'),
					icon: ZipFileIcon,
					run: onExportProject,
				},
			],
		},
		{
			title: t('Settings'),
			entries: [
				{ label: t('All settings'), icon: SettingsIcon, run: onOpenSettings },
				{
					label: t('Keyboard shortcuts'),
					icon: KeyboardIcon,
					run: onOpenShortcuts,
				},
			],
		},
		{
			title: t('Sync'),
			entries: [
				{
					label: t('GitHub or Git sync…'),
					icon: GitRemoteIcon,
					run: onOpenGitSync,
				},
					{
						label: t('Dropbox sync…'),
						icon: SyncIcon,
						run: onOpenDropbox,
					},
			],
		},
		{
			title: t('Your data'),
			entries: [
				{
					label: t('Back up all projects'),
					icon: SyncIcon,
					run: onOpenBackup,
				},
				{
					label: t('Profile settings'),
					icon: UserIcon,
					run: onOpenProfile,
				},
			],
		},
	];

	const close = () => setIsOpen(false);

	return (
		<>
			<button
				ref={buttonRef}
				type='button'
				className='ui-icon-button'
				data-variant='subtle'
				data-size='sm'
				title={t('Menu')}
				aria-label={t('Menu')}
				aria-haspopup='menu'
				aria-expanded={isOpen}
				onClick={() => setIsOpen((open) => !open)}
			>
				☰
			</button>
			<DropdownMenu
				targetRef={buttonRef}
				isOpen={isOpen}
				onClose={close}
				width={250}
			>
				{sections.map(({ title, entries }) => (
					<div className='ui-menu-section' data-variant='control' key={title}>
						<div className='ui-menu-title' data-variant='control'>
							{title}
						</div>
						{entries.map(({ label, icon: Icon, run }) => (
							<button
								key={label}
								type='button'
								className='ui-menu-item'
								onClick={() => {
									close();
									run();
								}}
							>
								<Icon />
								<span className='ui-menu-label'>{label}</span>
							</button>
						))}
					</div>
				))}
				<div className='ui-menu-section' data-variant='control'>
					<a
						className='ui-menu-item papertex-menu-link'
						href='https://practicalwebtools.com/studio/latex-editor'
						target='_blank'
						rel='noreferrer'
						onClick={close}
					>
						<ExternalLinkIcon />
						<span className='ui-menu-label'>{t('Help and guides')}</span>
					</a>
				</div>
			</DropdownMenu>
		</>
	);
};

export default EditorMenu;
