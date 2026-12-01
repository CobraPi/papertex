// src/components/project/ProjectActionsMenu.tsx
import type React from 'react';
import { useRef, useState } from 'react';

import { t } from '@/i18n';
import type { Project } from '../../types/projects';
import DropdownMenu from '../common/DropdownMenu';
import {
	DownloadIcon,
	DuplicateIcon,
	EditIcon,
	FolderIcon,
	FolderOpenIcon,
	MoreHorizontalIcon,
	TrashIcon,
} from '../common/Icons';

interface ProjectActionsMenuProps {
	project: Project;
	onRename: (project: Project) => void;
	onDownload: (project: Project) => void;
	onCopy: (project: Project) => void;
	onToggleArchive: (project: Project) => void;
	onDelete: (project: Project) => void;
}

/** The per-project menu: rename, download, copy, archive, delete. */
const ProjectActionsMenu: React.FC<ProjectActionsMenuProps> = ({
	project,
	onRename,
	onDownload,
	onCopy,
	onToggleArchive,
	onDelete,
}) => {
	const [isOpen, setIsOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);

	const run = (action: (project: Project) => void) => {
		setIsOpen(false);
		action(project);
	};

	return (
		<div
			className={`project-actions-menu ${isOpen ? 'open' : ''}`}
			onClick={(e) => e.stopPropagation()}
		>
			<button
				ref={triggerRef}
				type='button'
				className='ui-icon-button'
				data-variant='ghost'
				data-size='sm'
				title={t('Project actions')}
				aria-label={t('Project actions')}
				aria-expanded={isOpen}
				onClick={() => setIsOpen((open) => !open)}
			>
				<MoreHorizontalIcon />
			</button>
			<DropdownMenu
				targetRef={triggerRef}
				isOpen={isOpen}
				onClose={() => setIsOpen(false)}
				width={200}
			>
				<div className='ui-menu-section' data-variant='control'>
					<button
						type='button'
						className='ui-menu-item'
						onClick={() => run(onRename)}
					>
						<EditIcon />
						<span className='ui-menu-label'>{t('Rename')}</span>
					</button>
					<button
						type='button'
						className='ui-menu-item'
						onClick={() => run(onDownload)}
					>
						<DownloadIcon />
						<span className='ui-menu-label'>{t('Download')}</span>
					</button>
					<button
						type='button'
						className='ui-menu-item'
						onClick={() => run(onCopy)}
					>
						<DuplicateIcon />
						<span className='ui-menu-label'>{t('Make a copy')}</span>
					</button>
					<button
						type='button'
						className='ui-menu-item'
						onClick={() => run(onToggleArchive)}
					>
						{project.isArchived ? <FolderOpenIcon /> : <FolderIcon />}
						<span className='ui-menu-label'>
							{project.isArchived ? t('Unarchive') : t('Archive')}
						</span>
					</button>
					<button
						type='button'
						className='ui-menu-item project-actions-delete'
						onClick={() => run(onDelete)}
					>
						<TrashIcon />
						<span className='ui-menu-label'>{t('Delete')}</span>
					</button>
				</div>
			</DropdownMenu>
		</div>
	);
};

export default ProjectActionsMenu;
