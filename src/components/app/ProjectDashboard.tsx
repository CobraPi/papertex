// src/components/app/ProjectDashboard.tsx
// The project list: a header with the PaperTeX mark, a navigation column
// (New Project, All / Favorites / Archived), a search-and-sort toolbar, and
// the projects as cards or rows.
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import papertexLogo from '../../assets/images/papertex-logo.svg';
import { useAuth } from '../../hooks/useAuth';
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import type { Project, ProjectGroup, ProjectType } from '../../types/projects';
import type { TemplateProject } from '../../types/projects';
import { formatLastModified } from '../../utils/dateUtils';
import {
	filterProjects,
	type ProjectFilter,
	type ProjectSortKey,
	sortProjects,
} from '../../utils/projectListUtils';
import {
	buildUrlWithFragments,
	isValidYjsUrl,
	parseUrlFragments,
} from '../../utils/urlUtils';
import { copyProject } from '../../services/ProjectCopyService';
import { downloadZipIntoProject } from '../../services/ProjectZipService';
import { starterFileService } from '../../services/StarterFileService';
import DropdownMenu from '../common/DropdownMenu';
import FooterLinks from '../common/FooterLinks';
import Modal from '../common/Modal';
import PrivacyModal from '../common/PrivacyModal';
import {
	DownloadIcon,
	ExternalLinkIcon,
	FileTextIcon,
	GridIcon,
	ListIcon,
	NewProjectIcon,
	ProjectsIcon,
	SearchIcon,
	StarIcon,
	TemplatesIcon,
	UploadIcon,
	UserIcon,
} from '../common/Icons';
import ExportAccountModal from '../profile/ExportAccountModal';
import ProfileSettingsModal from '../profile/ProfileSettingsModal';
import ProjectActionsMenu from '../project/ProjectActionsMenu';
import ProjectDeleteModal from '../project/ProjectDeleteModal';
import ProjectExportModal from '../project/ProjectExportModal';
import ProjectForm from '../project/ProjectForm';
import ProjectImportModal from '../project/ProjectImportModal';
import TemplateImportModal from '../project/TemplateImportModal';
import SettingsButton from '../settings/SettingsButton';

const moduleLog = createNamedLogger('ProjectDashboard');

const SITE_PAGE = 'https://practicalwebtools.com/studio/latex-editor';
const VIEW_STORAGE_KEY = 'papertex-dashboard-view';

type Filter = ProjectFilter;
type SortKey = ProjectSortKey;
type ViewMode = 'grid' | 'list';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
	{ value: 'updatedAt', label: 'Last modified' },
	{ value: 'name', label: 'Title' },
	{ value: 'createdAt', label: 'Created' },
];

interface ProjectDashboardProps {
	onOpenProject: (
		projectDocUrl: string,
		projectName?: string,
		projectDescription?: string,
		projectId?: string,
	) => void;
}

const ProjectDashboard: React.FC<ProjectDashboardProps> = ({
	onOpenProject,
}) => {
	const {
		getProjects,
		createProject,
		updateProject,
		deleteProject,
		toggleFavorite,
	} = useAuth();

	const [projects, setProjects] = useState<Project[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isBusy, setIsBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<Filter>('all');
	const [sortKey, setSortKey] = useState<SortKey>('updatedAt');
	const [viewMode, setViewMode] = useState<ViewMode>(() =>
		localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid',
	);

	const [isNewProjectMenuOpen, setIsNewProjectMenuOpen] = useState(false);
	const newProjectButtonRef = useRef<HTMLButtonElement>(null);

	const [showCreateModal, setShowCreateModal] = useState(false);
	const [showImportModal, setShowImportModal] = useState(false);
	const [showTemplatesModal, setShowTemplatesModal] = useState(false);
	const [showRenameModal, setShowRenameModal] = useState(false);
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	const [showExportModal, setShowExportModal] = useState(false);
	const [showProfileModal, setShowProfileModal] = useState(false);
	const [showAccountExportModal, setShowAccountExportModal] = useState(false);
	const [showPrivacyModal, setShowPrivacyModal] = useState(false);
	const [projectInDialog, setProjectInDialog] = useState<Project | null>(null);

	const loadProjects = useCallback(async () => {
		setProjects(await getProjects());
	}, [getProjects]);

	useEffect(() => {
		loadProjects()
			.catch((err) => {
				moduleLog.error('Failed to load projects:', err);
				setError(t('Failed to load projects'));
			})
			.finally(() => setIsLoading(false));
	}, [loadProjects]);

	const changeViewMode = (mode: ViewMode) => {
		setViewMode(mode);
		localStorage.setItem(VIEW_STORAGE_KEY, mode);
	};

	const openProject = (project: Project) => {
		if (!project.docUrl || !isValidYjsUrl(project.docUrl)) {
			setError(t('Invalid document URL format: {url}', { url: project.docUrl }));
			return;
		}

		let finalUrl = project.docUrl;
		if (project.lastOpenedDocId || project.lastOpenedFilePath) {
			const fragments = parseUrlFragments(finalUrl);
			finalUrl = buildUrlWithFragments(
				fragments.yjsUrl,
				project.lastOpenedDocId,
				project.lastOpenedFilePath,
			);
		}

		onOpenProject(finalUrl, project.name, project.description, project.id);
	};

	/** Runs a project action and reports failures instead of throwing. */
	const runAction = async (action: () => Promise<unknown>) => {
		setError(null);
		setIsBusy(true);
		try {
			await action();
			await loadProjects();
		} catch (err) {
			moduleLog.error('Project action failed:', err);
			setError(err instanceof Error ? err.message : t('Something went wrong'));
		} finally {
			setIsBusy(false);
		}
	};

	const handleCreateProject = async (projectData: {
		name: string;
		description: string;
		type: ProjectType;
		group?: ProjectGroup;
		compilerId?: string;
		tags: string[];
		docUrl?: string;
		isFavorite: boolean;
	}) => {
		const newProject = await createProject(projectData);
		if (projectData.type === 'latex' && newProject.docUrl) {
			starterFileService.mark(
				newProject.docUrl.replace(/^yjs:/, ''),
				projectData.name,
			);
		}
		await loadProjects();
		setShowCreateModal(false);
		openProject(newProject);
	};

	const handleTemplateSelected = async (template: TemplateProject) => {
		setShowTemplatesModal(false);
		await runAction(async () => {
			const newProject = await createProject({
				name: template.name,
				description: template.description,
				type: template.type || 'latex',
				group: template.group,
				tags: template.tags,
				isFavorite: false,
			});
			await downloadZipIntoProject(
				template.downloadUrl,
				newProject.docUrl.replace(/^yjs:/, ''),
			);
			await loadProjects();
			openProject(newProject);
		});
	};

	const handleRenameProject = async (projectData: {
		name: string;
		description: string;
		tags: string[];
		isFavorite: boolean;
	}) => {
		if (!projectInDialog) return;
		await runAction(() =>
			updateProject({ ...projectInDialog, ...projectData }),
		);
		setShowRenameModal(false);
	};

	const handleDeleteProjects = async (projectIds: string[]) => {
		await runAction(async () => {
			for (const projectId of projectIds) await deleteProject(projectId);
		});
		setShowDeleteModal(false);
	};

	const counts = useMemo(
		() => ({
			all: projects.filter((project) => !project.isArchived).length,
			favorites: projects.filter(
				(project) => project.isFavorite && !project.isArchived,
			).length,
			archived: projects.filter((project) => project.isArchived).length,
		}),
		[projects],
	);

	const visibleProjects = useMemo(
		() => sortProjects(filterProjects(projects, filter, query), sortKey),
		[projects, filter, query, sortKey],
	);

	const dialogFor = (setter: (open: boolean) => void) => (project: Project) => {
		setError(null);
		setProjectInDialog(project);
		setter(true);
	};

	const FILTERS: { id: Filter; label: string }[] = [
		{ id: 'all', label: t('All projects') },
		{ id: 'favorites', label: t('Favorites') },
		{ id: 'archived', label: t('Archived') },
	];

	const renderProject = (project: Project) =>
		viewMode === 'grid' ? (
			<ProjectTile
				key={project.id}
				project={project}
				onOpen={openProject}
				onToggleFavorite={() => runAction(() => toggleFavorite(project.id))}
				onRename={dialogFor(setShowRenameModal)}
				onDownload={dialogFor(setShowExportModal)}
				onCopy={() =>
					runAction(async () => {
						await copyProject(
							project,
							`${project.name} ${t('(copy)')}`,
						);
					})
				}
				onToggleArchive={() =>
					runAction(() =>
						updateProject({ ...project, isArchived: !project.isArchived }),
					)
				}
				onDelete={dialogFor(setShowDeleteModal)}
			/>
		) : (
			<ProjectRow
				key={project.id}
				project={project}
				onOpen={openProject}
				onToggleFavorite={() => runAction(() => toggleFavorite(project.id))}
				onRename={dialogFor(setShowRenameModal)}
				onDownload={dialogFor(setShowExportModal)}
				onCopy={() =>
					runAction(async () => {
						await copyProject(
							project,
							`${project.name} ${t('(copy)')}`,
						);
					})
				}
				onToggleArchive={() =>
					runAction(() =>
						updateProject({ ...project, isArchived: !project.isArchived }),
					)
				}
				onDelete={dialogFor(setShowDeleteModal)}
			/>
		);

	return (
		<div className='app-container papertex-dashboard'>
			<header data-role='projects' className='dashboard-header'>
				<a className='dashboard-brand' href={SITE_PAGE}>
					<img src={papertexLogo} alt={t('PaperTeX')} />
					<span>{t('Projects')}</span>
				</a>
				<div className='dashboard-header-actions'>
					<button
						type='button'
						className='button secondary'
						data-size='sm'
						title={t('Back up all projects')}
						onClick={() => setShowAccountExportModal(true)}
					>
						<DownloadIcon />
						{t('Back up all projects')}
					</button>
					<SettingsButton />
					<button
						type='button'
						className='ui-icon-button'
						data-variant='ghost'
						data-size='sm'
						title={t('Profile settings')}
						aria-label={t('Profile settings')}
						onClick={() => setShowProfileModal(true)}
					>
						<UserIcon />
					</button>
				</div>
			</header>

			<div className='main-content dashboard-main'>
				<aside className='dashboard-nav'>
					<div className='dashboard-nav-top'>
						<button
							ref={newProjectButtonRef}
							type='button'
							className='button primary dashboard-new-project'
							aria-haspopup='menu'
							aria-expanded={isNewProjectMenuOpen}
							onClick={() =>
								setIsNewProjectMenuOpen((open) => !open)
							}
						>
							<NewProjectIcon />
							{t('New Project')}
						</button>
						<DropdownMenu
							targetRef={newProjectButtonRef}
							isOpen={isNewProjectMenuOpen}
							onClose={() => setIsNewProjectMenuOpen(false)}
							width={230}
						>
							<div className='ui-menu-section' data-variant='control'>
								<button
									type='button'
									className='ui-menu-item'
									onClick={() => {
										setIsNewProjectMenuOpen(false);
										setError(null);
										setShowCreateModal(true);
									}}
								>
									<FileTextIcon />
									<span className='ui-menu-label'>{t('Blank project')}</span>
								</button>
								<button
									type='button'
									className='ui-menu-item'
									onClick={() => {
										setIsNewProjectMenuOpen(false);
										setError(null);
										setShowImportModal(true);
									}}
								>
									<UploadIcon />
									<span className='ui-menu-label'>{t('Upload project')}</span>
								</button>
								<button
									type='button'
									className='ui-menu-item'
									onClick={() => {
										setIsNewProjectMenuOpen(false);
										setShowTemplatesModal(true);
									}}
								>
									<TemplatesIcon />
									<span className='ui-menu-label'>{t('Templates')}</span>
								</button>
							</div>
						</DropdownMenu>

						<nav className='dashboard-nav-links' aria-label={t('Project views')}>
							{FILTERS.map(({ id, label }) => (
								<button
									key={id}
									type='button'
									className={`dashboard-nav-link ${
										filter === id ? 'active' : ''
									}`}
									aria-current={filter === id ? 'page' : undefined}
									onClick={() => setFilter(id)}
								>
									{id === 'all' ? <ProjectsIcon /> : <FileTextIcon />}
									<span>{label}</span>
									<span className='dashboard-nav-count'>{counts[id]}</span>
								</button>
							))}
						</nav>
					</div>

					<div className='dashboard-nav-bottom'>
						<a href={SITE_PAGE} target='_blank' rel='noreferrer'>
							<ExternalLinkIcon />
							{t('Help and guides')}
						</a>
					</div>
				</aside>

				<section className='dashboard-content' aria-label={t('Projects')}>
					<div className='dashboard-toolbar'>
						<label className='dashboard-search'>
							<SearchIcon />
							<input
								type='search'
								className='ui-field-control'
								placeholder={t('Search projects…')}
								aria-label={t('Search projects…')}
								value={query}
								onChange={(e) => setQuery(e.target.value)}
							/>
						</label>
						<label className='dashboard-sort'>
							<span>{t('Sort by')}</span>
							<select
								className='ui-field-control'
								value={sortKey}
								onChange={(e) => setSortKey(e.target.value as SortKey)}
								aria-label={t('Sort by')}
							>
								{SORT_OPTIONS.map(({ value, label }) => (
									<option key={value} value={value}>
										{t(label)}
									</option>
								))}
							</select>
						</label>
						<div className='dashboard-view-toggle' role='group' aria-label={t('View')}>
							<button
								type='button'
								className={`button ${viewMode === 'grid' ? 'primary' : 'secondary'}`}
								data-size='sm'
								title={t('Grid view')}
								aria-pressed={viewMode === 'grid'}
								onClick={() => changeViewMode('grid')}
							>
								<GridIcon />
							</button>
							<button
								type='button'
								className={`button ${viewMode === 'list' ? 'primary' : 'secondary'}`}
								data-size='sm'
								title={t('List view')}
								aria-pressed={viewMode === 'list'}
								onClick={() => changeViewMode('list')}
							>
								<ListIcon />
							</button>
						</div>
					</div>

					{error && (
						<div className='form-error dashboard-error' role='alert'>
							{error}
						</div>
					)}

					{isLoading ? (
						<div className='dashboard-empty'>
							<div className='loading-spinner' />
							<p>{t('Loading projects…')}</p>
						</div>
					) : visibleProjects.length === 0 ? (
						<div className='dashboard-empty'>
							{projects.length === 0 ? (
								<>
									<h2>{t('No projects yet')}</h2>
									<p>
										{t(
											'Create a blank project, upload an existing one, or start from a template.',
										)}
									</p>
									<div className='dashboard-empty-actions'>
										<button
											type='button'
											className='button primary'
											onClick={() => setShowCreateModal(true)}
										>
											<NewProjectIcon />
											{t('Blank project')}
										</button>
										<button
											type='button'
											className='button secondary'
											onClick={() => setShowTemplatesModal(true)}
										>
											<TemplatesIcon />
											{t('Templates')}
										</button>
										<button
											type='button'
											className='button secondary'
											onClick={() => setShowImportModal(true)}
										>
											<UploadIcon />
											{t('Upload project')}
										</button>
									</div>
								</>
							) : (
								<p>{t('No projects found matching the current criteria')}</p>
							)}
						</div>
					) : viewMode === 'grid' ? (
						<div className='dashboard-grid'>
							<button
								type='button'
								className='project-tile project-tile-new'
								onClick={() => {
									setError(null);
									setShowCreateModal(true);
								}}
							>
								<NewProjectIcon />
								<span>{t('New Project')}</span>
							</button>
							{visibleProjects.map(renderProject)}
						</div>
					) : (
						<div className='dashboard-list'>
							<div className='dashboard-list-head'>
								<span>{t('Title')}</span>
								<span>{t('Owner')}</span>
								<span>{t('Last modified')}</span>
								<span />
							</div>
							{visibleProjects.map(renderProject)}
						</div>
					)}

					{isBusy && (
						<div className='dashboard-busy' role='status'>
							<div className='loading-spinner' />
						</div>
					)}
				</section>
			</div>

			<footer>
				<FooterLinks onShowPrivacy={() => setShowPrivacyModal(true)} />
			</footer>

			<Modal
				isOpen={showCreateModal}
				onClose={() => setShowCreateModal(false)}
				title={t('Create New Project')}
				icon={NewProjectIcon}
			>
				<ProjectForm
					onSubmit={handleCreateProject}
					onCancel={() => setShowCreateModal(false)}
					isSubmitting={isBusy}
				/>
			</Modal>

			<Modal
				isOpen={showRenameModal}
				onClose={() => setShowRenameModal(false)}
				title={t('Rename Project')}
				icon={FileTextIcon}
			>
				{projectInDialog && (
					<ProjectForm
						project={projectInDialog}
						onSubmit={handleRenameProject}
						onCancel={() => setShowRenameModal(false)}
						isSubmitting={isBusy}
					/>
				)}
			</Modal>

			<ProjectImportModal
				isOpen={showImportModal}
				onClose={() => setShowImportModal(false)}
				onProjectsImported={() => loadProjects()}
			/>

			<TemplateImportModal
				isOpen={showTemplatesModal}
				onClose={() => setShowTemplatesModal(false)}
				onTemplateSelected={handleTemplateSelected}
			/>

			<ProjectExportModal
				isOpen={showExportModal}
				onClose={() => setShowExportModal(false)}
				selectedProjects={projectInDialog ? [projectInDialog] : []}
			/>

			<ProjectDeleteModal
				isOpen={showDeleteModal}
				onClose={() => setShowDeleteModal(false)}
				selectedProjects={projectInDialog ? [projectInDialog] : []}
				onDeleteProjects={handleDeleteProjects}
			/>

			<ProfileSettingsModal
				isOpen={showProfileModal}
				onClose={() => setShowProfileModal(false)}
			/>

			<ExportAccountModal
				isOpen={showAccountExportModal}
				onClose={() => setShowAccountExportModal(false)}
			/>

			<PrivacyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
		</div>
	);
};

interface ProjectItemProps {
	project: Project;
	onOpen: (project: Project) => void;
	onToggleFavorite: () => void;
	onRename: (project: Project) => void;
	onDownload: (project: Project) => void;
	onCopy: (project: Project) => void;
	onToggleArchive: (project: Project) => void;
	onDelete: (project: Project) => void;
}

const ownerLine = (project: Project) =>
	`${t('You')} · ${t('Last modified')} ${formatLastModified(project.updatedAt)}`;

/** A project as a card. */
const ProjectTile: React.FC<ProjectItemProps> = ({
	project,
	onOpen,
	onToggleFavorite,
	...actions
}) => (
	<article
		className='project-tile'
		role='button'
		tabIndex={0}
		aria-label={project.name}
		onClick={() => onOpen(project)}
		onKeyDown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onOpen(project);
			}
		}}
	>
		<div className='project-tile-preview'>
			<FileTextIcon />
		</div>
		<div className='project-tile-body'>
			<h3 title={project.name}>{project.name}</h3>
			<p className='ui-meta'>{ownerLine(project)}</p>
		</div>
		<button
			type='button'
			className={`ui-icon-button project-tile-star ${
				project.isFavorite ? 'active' : ''
			}`}
			data-variant='ghost'
			data-size='sm'
			title={project.isFavorite ? t('Remove from favorites') : t('Add to favorites')}
			aria-label={
				project.isFavorite ? t('Remove from favorites') : t('Add to favorites')
			}
			aria-pressed={project.isFavorite}
			onClick={(e) => {
				e.stopPropagation();
				onToggleFavorite();
			}}
		>
			<StarIcon filled={project.isFavorite} />
		</button>
		<ProjectActionsMenu project={project} {...actions} />
	</article>
);

/** A project as a row in the list view. */
const ProjectRow: React.FC<ProjectItemProps> = ({
	project,
	onOpen,
	onToggleFavorite,
	...actions
}) => (
	<div
		className='project-row'
		role='button'
		tabIndex={0}
		aria-label={project.name}
		onClick={() => onOpen(project)}
		onKeyDown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onOpen(project);
			}
		}}
	>
		<button
			type='button'
			className={`ui-icon-button project-row-star ${
				project.isFavorite ? 'active' : ''
			}`}
			data-variant='ghost'
			data-size='sm'
			title={project.isFavorite ? t('Remove from favorites') : t('Add to favorites')}
			aria-label={
				project.isFavorite ? t('Remove from favorites') : t('Add to favorites')
			}
			aria-pressed={project.isFavorite}
			onClick={(e) => {
				e.stopPropagation();
				onToggleFavorite();
			}}
		>
			<StarIcon filled={project.isFavorite} />
		</button>
		<span className='project-row-title' title={project.name}>
			{project.name}
		</span>
		<span className='project-row-owner'>{t('You')}</span>
		<span className='project-row-modified'>{formatLastModified(project.updatedAt)}</span>
		<ProjectActionsMenu project={project} {...actions} />
	</div>
);

export default ProjectDashboard;
