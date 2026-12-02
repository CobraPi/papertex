// src/components/app/EditorApp.tsx
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';
import { ChatProvider } from '../../contexts/ChatContext';
import { CollabProvider } from '../../contexts/CollabContext';
import { SharedToolsProvider } from '../../contexts/SharedToolsContext';
import { FileSyncProvider } from '../../contexts/PeerFileSyncContext';
import { FileTreeProvider } from '../../contexts/FileTreeContext';
import { LaTeXProvider } from '../../contexts/LaTeXContext';
import { TypstProvider } from '../../contexts/TypstContext';
import { ExternalTypesetterProvider } from '../../contexts/ExternalTypesetterContext';
import { SourceMapProvider } from '../../contexts/SourceMapContext';
import { ContentFormatterProvider } from '../../contexts/ContentFormatterContext';
import { useAuth } from '../../hooks/useAuth';
import { useWheelScroll } from '../../hooks/useWheelScroll';
import { useLaTeX } from '../../hooks/useLaTeX';
import { useTypst } from '../../hooks/useTypst';
import { useCollab } from '../../hooks/useCollab';
import { useGlobalKeyboard } from '../../hooks/useGlobalKeyboard';
import { useDiskBackup } from '../../hooks/useDiskBackup';
import { useChelys } from '../../hooks/useChelys';
import { useSettings } from '../../hooks/useSettings';
import {
	fileStorageEventEmitter,
	fileStoreService,
} from '../../services/FileStoreService';
import { storageSyncService } from '../../services/StorageSyncService';
import { typesetterRegistryService } from '../../services/TypesetterRegistryService';
import { popoutViewerService } from '../../services/PopoutViewerService';
import type { DocumentList } from '../../types/documents';
import type { YjsDocUrl } from '../../types/yjs';
import type { TypstOutputFormat } from '../../types/typst';
import type { LaTeXEngine } from '../../types/latex';
import type { ProjectType, ProjectGroup } from '../../types/projects';
import BackupModal from '../backup/BackupModal';
import { EditIcon, ProjectsIcon, SparklesIcon,
} from '../common/Icons';
import Modal from '../common/Modal';
import ToastContainer from '../common/ToastContainer';
import TypesetterInfo from '../common/TypesetterInfo';
import WorkspaceStatusIndicator from '../workspace/WorkspaceStatusIndicator';
import FileDocumentController from '../editor/FileDocumentController';
import AssistantPanel from '../assistant/AssistantPanel';
import DropboxSyncModal from '../project/DropboxSyncModal';
import { useDropboxAutoSync } from '../../hooks/useDropboxAutoSync';
import EditorMenu from '../editor/EditorMenu';
import EditorViewToggle from '../editor/EditorViewToggle';
import LaTeXCompileButton from '../output/LaTeXCompileButton';
import LaTeXExportButton from '../output/LaTeXExportButton';
import TypstCompileButton from '../output/TypstCompileButton';
import TypstExportButton from '../output/TypstExportButton';
import ExternalCompileButton from '../output/ExternalCompileButton';
import ExternalExportButton from '../output/ExternalExportButton';
import ExportAccountModal from '../profile/ExportAccountModal';
import DeleteAccountModal from '../profile/DeleteAccountModal';
import ProfileSettingsModal, {
	type ProfileSettingsTab,
} from '../profile/ProfileSettingsModal';
import ProjectForm from '../project/ProjectForm';
import ShareProjectButton from '../project/ShareProjectButton';
import ShareProjectModal from '../project/ShareProjectModal';
import SettingsModal from '../settings/SettingsModal';
import KeyboardShortcutsModal from '../common/KeyboardShortcutsModal';
import PrivacyModal from '../common/PrivacyModal';
import GuestUpgradeBanner from '../auth/GuestUpgradeBanner';
import GuestUpgradeModal from '../auth/GuestUpgradeModal';
import { isValidYjsUrl, pushHash } from '../../utils/urlUtils';
import { clickWhenReady } from '../../utils/editorNavigator';
import FooterLinks from '../common/FooterLinks';
import ServiceStatusBanner from '../common/ServiceStatusBanner';
import QuotaBanner from '../common/QuotaBanner';

const moduleLog = createNamedLogger('EditorApp');

interface EditorAppProps {
	docUrl: YjsDocUrl;
	onBackToProjects: () => void;
	onLogout: () => void;
	targetDocId?: string | null;
	targetFilePath?: string | null;
}

const EditorAppView: React.FC<EditorAppProps> = ({
	docUrl,
	onBackToProjects,
	onLogout,
	targetDocId,
	targetFilePath,
}) => {
	const {
		collabService,
		data: doc,
		changeData: changeDoc,
		isConnected,
		provider,
	} = useCollab<DocumentList>();
	const hasDoc = !!doc;

	const { user, updateProject, getProjectById, isGuestUser } = useAuth();
	const isGuest = isGuestUser(user);
	const userId = user?.id;
	const {
		status,
		activities,
		requestAccess,
		synchronize,
		importChanges,
		disconnect,
		clearActivity,
		clearAllActivities,
		changeDirectory,
	} = useDiskBackup();
	const headerRightRef = useWheelScroll<HTMLDivElement>();
	const [showProfileModal, setShowProfileModal] = useState(false);
	const [profileTab, setProfileTab] = useState<ProfileSettingsTab>('account');
	const [showAccountExportModal, setShowAccountExportModal] = useState(false);
	const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] =
		useState(false);
	const [showAutoBackupModal, setShowAutoBackupModal] = useState(false);
	const [showShareModal, setShowShareModal] = useState(false);
	const [showDropboxModal, setShowDropboxModal] = useState(false);
	const [showGuestUpgradeModal, setShowGuestUpgradeModal] = useState(false);
	const [isEditingMetadata, setIsEditingMetadata] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [localDocId, setLocalDocId] = useState<string>('');
	const externalAutoCompiledRef = useRef<string | null>(null);
	const [linkedFileInfo, setLinkedFileInfo] = useState<{
		fileName?: string;
		filePath?: string;
		fileId?: string;
	} | null>(null);
	const lastSyncedMetadata = useRef({
		name: '',
		description: '',
		type: 'latex' as ProjectType,
		group: undefined as ProjectGroup | undefined,
		compilerId: undefined as string | undefined,
		mainFile: undefined as string | undefined,
		latexEngine: undefined as LaTeXEngine | undefined,
		typstEngine: undefined as string | undefined,
		typstOutputFormat: undefined as TypstOutputFormat | undefined,
	});
	const { isCompiling, triggerAutoCompile } = useLaTeX();
	const {
		isCompiling: isTypstCompiling,
		triggerAutoCompile: triggerTypstAutoCompile,
	} = useTypst();
	const { storageUnlocked } = useChelys();
	const { getSetting } = useSettings();
	const storageProjectId = docUrl.startsWith('yjs:') ? docUrl.slice(4) : docUrl;
	const storageReadyProjectRef = useRef<string | null>(null);

	useEffect(() => {
		if (!provider?.awareness || !user) return;
		const projectId = docUrl.startsWith('yjs:') ? docUrl.slice(4) : docUrl;
		collabService.setUserInfo(projectId, 'yjs_metadata', user);
	}, [collabService, docUrl, provider?.awareness, user]);

	const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
	const [showSettings, setShowSettings] = useState(false);
	const [showAssistant, setShowAssistant] = useState(() => {
		try {
			return localStorage.getItem('papertex-assistant-open') === '1';
		} catch {
			return false;
		}
	});
	const [showPrivacy, setShowPrivacy] = useState(false);

	const assistantEnabled =
		(getSetting('assistant-enable')?.value as boolean | undefined) ?? true;

	const toggleAssistant = (open?: boolean) => {
		setShowAssistant((current) => {
			const next = open ?? !current;
			try {
				localStorage.setItem('papertex-assistant-open', next ? '1' : '0');
			} catch {
				// Without storage the choice lasts for the session.
			}
			return next;
		});
	};

	// Error Assist opens the assistant from the log's "Suggest fix" button.
	useEffect(() => {
		const open = () => toggleAssistant(true);
		document.addEventListener('papertex-error-assist', open);
		return () => document.removeEventListener('papertex-error-assist', open);
		// biome-ignore lint/correctness/useExhaustiveDependencies: toggleAssistant only reads and writes storage.
	}, []);

	const selectedDocument = doc?.documents?.find((d) => d.id === localDocId);
	const projectName = doc?.projectMetadata?.name || 'Untitled Project';
	const projectDescription = doc?.projectMetadata?.description || '';

	// Dropbox: sync once after a sign-in returns here, then on schedule.
	useDropboxAutoSync(storageProjectId, projectName);

	const projectType = doc?.projectMetadata?.type || 'latex';
	const projectTypeKnown = doc?.projectMetadata?.type !== undefined;
	const projectCompilerId = doc?.projectMetadata?.compilerId;
	const activeTypesetterProvider = typesetterRegistryService.resolve(
		projectType,
		projectCompilerId,
	);
	const externalAutoCompileOnOpen =
		(getSetting('external-typesetter-auto-compile-on-open')
			?.value as boolean) ?? false;

	useGlobalKeyboard();

	const queueStorageSync = useCallback(() => {
		if (!userId || isGuest || !storageUnlocked) return;
		storageSyncService.scheduleBoundProjectSync(userId, storageProjectId);
	}, [userId, isGuest, storageUnlocked, storageProjectId]);

	useEffect(() => {
		if (!doc) return;
		if (storageReadyProjectRef.current !== storageProjectId) {
			storageReadyProjectRef.current = storageProjectId;
			return;
		}
		queueStorageSync();
	}, [doc, queueStorageSync, storageProjectId]);

	useEffect(
		() =>
			fileStorageEventEmitter.onChange(() => {
				if (
					storageReadyProjectRef.current === storageProjectId &&
					fileStoreService.getCurrentProjectId() === storageProjectId
				) {
					queueStorageSync();
				}
			}),
		[queueStorageSync, storageProjectId],
	);

	useEffect(() => {
		const onGitBackupChanged = (event: Event) => {
			if (
				(event as CustomEvent<{ projectId: string }>).detail?.projectId ===
				storageProjectId
			) {
				queueStorageSync();
			}
		};
		document.addEventListener('git-backup-changed', onGitBackupChanged);
		return () =>
			document.removeEventListener('git-backup-changed', onGitBackupChanged);
	}, [queueStorageSync, storageProjectId]);

	useEffect(() => {
		window.addEventListener('online', queueStorageSync);
		return () => window.removeEventListener('online', queueStorageSync);
	}, [queueStorageSync]);

	const updateContent = (docId: string, content: string) => {
		changeDoc((d) => {
			if (d.documents) {
				const docIndex = d.documents.findIndex((doc) => doc.id === docId);
				if (docIndex !== -1) {
					d.documents[docIndex].content = content;
				}
			}
		});
	};
	const handleAccountDeleted = async () => {
		setIsDeleteAccountModalOpen(false);
		await onLogout();
	};

	const handleGuestUpgradeSuccess = () => {
		setShowGuestUpgradeModal(false);
	};

	const handleCreateDocument = () => {
		changeDoc((d) => {
			if (!d.documents) {
				d.documents = [];
			}
			const newDocId = Math.random().toString(36).substring(2, 15);
			const newDocName = `Document ${d.documents.length + 1}`;
			d.documents.push({
				id: newDocId,
				name: newDocName,
				content: '',
				createdAt: Date.now(),
			});
			d.currentDocId = newDocId;
		});
		if (doc?.documents) {
			setLocalDocId(doc.documents[doc.documents.length - 1].id);
		}
	};

	const handleSelectDocument = useCallback((docId: string) => {
		setLocalDocId(docId);
	}, []);

	const handleUpdateContent = (content: string) => {
		updateContent(localDocId, content);
	};

	const handleRenameDocument = (docId: string, newName: string) => {
		changeDoc((d) => {
			if (d.documents) {
				const docIndex = d.documents.findIndex((doc) => doc.id === docId);
				if (docIndex !== -1) {
					d.documents[docIndex].name = newName;
				}
			}
		});
	};

	const persistProjectMetadata = useCallback(
		async (metadata: {
			name?: string;
			description?: string;
			type?: ProjectType;
			group?: ProjectGroup;
			compilerId?: string;
			mainFile?: string;
			latexEngine?: LaTeXEngine;
			typstEngine?: string;
			typstOutputFormat?: TypstOutputFormat;
		}) => {
			const projectId = sessionStorage.getItem('currentProjectId');
			const name = metadata.name;

			if (
				!name ||
				name === 'Untitled Project' ||
				name === 'Shared Project' ||
				!projectId
			) {
				return;
			}

			const next = {
				name,
				description: metadata.description || '',
				type: metadata.type || ('latex' as ProjectType),
				group: metadata.group,
				compilerId: metadata.compilerId,
				mainFile: metadata.mainFile,
				latexEngine: metadata.latexEngine,
				typstEngine: metadata.typstEngine,
				typstOutputFormat: metadata.typstOutputFormat,
			};
			const previous = lastSyncedMetadata.current;

			if (
				previous.name === next.name &&
				previous.description === next.description &&
				previous.type === next.type &&
				previous.group === next.group &&
				previous.compilerId === next.compilerId &&
				previous.mainFile === next.mainFile &&
				previous.latexEngine === next.latexEngine &&
				previous.typstEngine === next.typstEngine &&
				previous.typstOutputFormat === next.typstOutputFormat
			) {
				return;
			}

			lastSyncedMetadata.current = next;

			try {
				const project = await getProjectById(projectId);
				if (project) {
					await updateProject({
						...project,
						name: next.name,
						description: next.description,
						type: next.type,
						group: next.group ?? project.group,
						compilerId: next.compilerId,
					});
					document.dispatchEvent(new CustomEvent('project-metadata-updated'));
				}
			} catch (error) {
				moduleLog.error('Failed to sync project metadata:', error);
			}
		},
		[getProjectById, updateProject],
	);

	const handleUpdateProjectMetadata = async (projectData: {
		name: string;
		description: string;
		type?: ProjectType;
		group?: ProjectGroup;
		compilerId?: string;
	}) => {
		setIsSubmitting(true);
		changeDoc((d) => {
			if (!d.projectMetadata) {
				d.projectMetadata = {
					name: projectData.name,
					description: projectData.description,
					type: projectData.type || 'latex',
					group: projectData.group,
					compilerId: projectData.compilerId,
				};
			} else {
				d.projectMetadata.name = projectData.name;
				d.projectMetadata.description = projectData.description;
				d.projectMetadata.type = projectData.type || 'latex';
				d.projectMetadata.group = projectData.group;
				d.projectMetadata.compilerId = projectData.compilerId;
			}
		});
		await persistProjectMetadata({
			...doc?.projectMetadata,
			...projectData,
		});
		setIsSubmitting(false);
		setIsEditingMetadata(false);
	};

	const handleNavigateToLinkedFile = () => {
		if (linkedFileInfo?.filePath) {
			document.dispatchEvent(
				new CustomEvent('navigate-to-linked-file', {
					detail: {
						filePath: linkedFileInfo.filePath,
						fileId: linkedFileInfo.fileId,
					},
				}),
			);
		}
	};

	const handleExpandLatexOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-latex-output'));
		}
	};

	const handleExpandTypstOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-typst-output'));
		}
	};

	const handleExpandExternalOutput = () => {
		if (!popoutViewerService.isWindowOpen()) {
			document.dispatchEvent(new CustomEvent('expand-external-output'));
		}
	};

	useEffect(() => {
		const handleCompile = () => {
			if (isCompiling || isTypstCompiling) return;

			const buttonSelectors =
				projectType === 'typst'
					? [
							'.header-typst-compile-button .compile-button',
							'.header-compile-button .compile-button',
						]
					: [
							'.header-compile-button .compile-button',
							'.header-typst-compile-button .compile-button',
						];

			clickWhenReady(buttonSelectors);
		};

		const handleCompileClean = () => {
			if (isCompiling || isTypstCompiling) return;

			const containerSelectors =
				projectType === 'typst'
					? ['.header-typst-compile-button', '.header-compile-button']
					: ['.header-compile-button', '.header-typst-compile-button'];

			for (const selector of containerSelectors) {
				const container = document.querySelector(selector) as any;
				if (container && container.clearAndCompile) {
					container.clearAndCompile();
					return;
				}
			}
		};

		const handleStopCompilation = () => {
			if (isCompiling) {
				const latexCompileButton = document.querySelector(
					'.header-compile-button .compile-button',
				) as HTMLButtonElement;
				if (latexCompileButton) {
					latexCompileButton.click();
				}
			}

			if (isTypstCompiling) {
				const typstCompileButton = document.querySelector(
					'.header-typst-compile-button .compile-button',
				) as HTMLButtonElement;
				if (typstCompileButton) {
					typstCompileButton.click();
				}
			}
		};

		const handleTypstCompile = () => {
			if (isTypstCompiling) return;

			clickWhenReady(['.header-typst-compile-button .compile-button']);
		};

		document.addEventListener('trigger-compile', handleCompile);
		document.addEventListener('trigger-compile-clean', handleCompileClean);
		document.addEventListener(
			'trigger-stop-compilation',
			handleStopCompilation,
		);
		document.addEventListener('trigger-typst-compile', handleTypstCompile);

		return () => {
			document.removeEventListener('trigger-compile', handleCompile);
			document.removeEventListener('trigger-compile-clean', handleCompileClean);
			document.removeEventListener(
				'trigger-stop-compilation',
				handleStopCompilation,
			);
			document.removeEventListener('trigger-typst-compile', handleTypstCompile);
		};
	}, [isCompiling, isTypstCompiling, projectType]);

	useEffect(() => {
		if (!hasDoc || !activeTypesetterProvider) return;

		const timer = setTimeout(() => {
			if (activeTypesetterProvider.id === 'internal:latex') {
				triggerAutoCompile();
				return;
			}

			if (activeTypesetterProvider.id === 'internal:typst') {
				triggerTypstAutoCompile();
				return;
			}

			if (
				activeTypesetterProvider.source === 'chelys' &&
				externalAutoCompileOnOpen
			) {
				const key = `${fileStoreService.getCurrentProjectId() ?? ''}:${activeTypesetterProvider.id}`;
				if (externalAutoCompiledRef.current === key) return;
				externalAutoCompiledRef.current = key;
				document.dispatchEvent(new CustomEvent('trigger-compile'));
			}
		}, 1000);

		return () => clearTimeout(timer);
	}, [
		hasDoc,
		activeTypesetterProvider,
		externalAutoCompileOnOpen,
		triggerAutoCompile,
		triggerTypstAutoCompile,
	]);

	useEffect(() => {
		if (doc) {
			const projectMetadata = sessionStorage.getItem('projectMetadata');
			if (projectMetadata) {
				const parsedMetadata = JSON.parse(projectMetadata);
				changeDoc((d) => {
					d.projectMetadata = {
						name: parsedMetadata.name || 'Untitled Project',
						description: parsedMetadata.description || '',
						type: parsedMetadata.type || 'latex',
						compilerId: parsedMetadata.compilerId,
						mainFile: parsedMetadata.mainFile,
						latexEngine: parsedMetadata.latexEngine,
						typstEngine: parsedMetadata.typstEngine,
						typstOutputFormat: parsedMetadata.typstOutputFormat,
					};
					sessionStorage.removeItem('projectMetadata');
				});
			}
		}
	}, [doc, changeDoc]);

	useEffect(() => {
		if (doc?.projectMetadata) {
			persistProjectMetadata(doc.projectMetadata);
		}
	}, [doc?.projectMetadata, persistProjectMetadata]);

	useEffect(() => {
		if (targetDocId) return;
		if (targetFilePath) return;
		if (doc?.currentDocId === undefined) return;

		setLocalDocId(doc.currentDocId);
	}, [doc?.currentDocId, targetDocId, targetFilePath]);

	useEffect(() => {
		if (!doc?.documents) return;
		if (!targetDocId) return;

		const targetDoc = doc.documents.find((d) => d.id === targetDocId);
		if (targetDoc) {
			handleSelectDocument(targetDocId);
		}
	}, [doc, targetDocId, handleSelectDocument]);

	useEffect(() => {
		const checkLinkedFile = async () => {
			if (localDocId && doc?.documents) {
				try {
					const allFiles = await fileStoreService.getAllFiles(
						false,
						false,
						false,
					);
					const linkedFile = allFiles.find(
						(file) => file.documentId === localDocId,
					);

					if (linkedFile) {
						setLinkedFileInfo({
							fileName: linkedFile.name,
							filePath: linkedFile.path,
							fileId: linkedFile.id,
						});
					} else {
						setLinkedFileInfo(null);
					}
				} catch (error) {
					moduleLog.error('Error checking for linked file:', error);
					setLinkedFileInfo(null);
				}
			} else {
				setLinkedFileInfo(null);
			}
		};

		checkLinkedFile();
	}, [localDocId, doc?.documents]);

	const CompileButtons = () => {
		if (!projectTypeKnown) return null;

		const latexButtons = [
			<LaTeXCompileButton
				key='latex'
				dropdownKey={'latex-header-dropdown'}
				className='header-compile-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				onNavigateToLinkedFile={handleNavigateToLinkedFile}
				onExpandLatexOutput={handleExpandLatexOutput}
				linkedFileInfo={linkedFileInfo}
				shouldNavigateOnCompile={true}
				useSharedSettings={true}
				showLabel={true}
			/>,

			<LaTeXExportButton
				key='latex-export'
				className='output-export-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				linkedFileInfo={linkedFileInfo}
				useSharedSettings={true}
			/>,
		];

		const typstButtons = [
			<TypstCompileButton
				key='typst'
				dropdownKey={'typst-header-dropdown'}
				className='header-typst-compile-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				onNavigateToLinkedFile={handleNavigateToLinkedFile}
				onExpandTypstOutput={handleExpandTypstOutput}
				linkedFileInfo={linkedFileInfo}
				shouldNavigateOnCompile={true}
				useSharedSettings={true}
			/>,

			<TypstExportButton
				key='typst-export'
				className='output-export-button'
				selectedDocId={localDocId}
				documents={doc?.documents}
				linkedFileInfo={linkedFileInfo}
				useSharedSettings={true}
			/>,
		];

		if (activeTypesetterProvider?.source === 'chelys') {
			return (
				<>
					<ExternalCompileButton
						provider={activeTypesetterProvider}
						className='header-compile-button'
						selectedDocId={localDocId}
						onNavigateToLinkedFile={handleNavigateToLinkedFile}
						onExpandExternalOutput={handleExpandExternalOutput}
						linkedFileInfo={linkedFileInfo}
						shouldNavigateOnCompile={true}
						useSharedSettings={true}
					/>
					<ExternalExportButton
						provider={activeTypesetterProvider}
						className='output-export-button'
						linkedFileInfo={linkedFileInfo}
					/>
				</>
			);
		}

		if (projectType === 'typst') {
			return (
				<>
					{typstButtons[0]}
					{typstButtons[1]}
				</>
			);
		}

		if (projectType === 'latex') {
			return (
				<>
					{latexButtons[0]}
					{latexButtons[1]}
				</>
			);
		}

		return null;
	};

	if (!isConnected && !doc) {
		return (
			<div className='app-container'>
				<div className='ui-loading-state' data-fill='true'>
					<div className='loading-spinner' />
					<p>{t('Connecting to project...')}</p>
				</div>
			</div>
		);
	}

	return (
		<div className='app-container'>
			<ServiceStatusBanner />
			<QuotaBanner />
			{isGuest && (
				<GuestUpgradeBanner
					onOpenUpgradeModal={() => setShowGuestUpgradeModal(true)}
				/>
			)}
			<header data-role='editor'>
				<div className='header-left ui-actions'>
					<EditorMenu
						onBackToProjects={onBackToProjects}
						onRenameProject={() => setIsEditingMetadata(true)}
						onDownloadPdf={() =>
							document.dispatchEvent(
								new CustomEvent('trigger-pdf-download', {
									detail: { fileName: `${projectName}.pdf` },
								}),
							)
						}
						onExportProject={() =>
							document.dispatchEvent(
								new CustomEvent('trigger-project-export'),
							)
						}
						onOpenSettings={() => setShowSettings(true)}
						onOpenShortcuts={() => setShowKeyboardShortcuts(true)}
						onOpenBackup={() => setShowAccountExportModal(true)}
						onOpenProfile={() => {
							setProfileTab('account');
							setShowProfileModal(true);
						}}
						onOpenGitSync={() =>
							document.dispatchEvent(
								new CustomEvent('papertex-open-git-remote'),
							)
						}
						onOpenDropbox={() => setShowDropboxModal(true)}
					/>
					<div
						className='project-title-container'
						onClick={() => setIsEditingMetadata(true)}
					>
						<div className='project-title-header'>
							<h3 className='project-title'>{projectName}</h3>
							<button
								type='button'
								className='ui-icon-button'
								data-variant='subtle'
								data-size='sm'
								title={t('Edit Project Details')}
								onClick={(e) => {
									e.stopPropagation();
									setIsEditingMetadata(true);
								}}
							>
								<EditIcon />
							</button>
						</div>
					</div>
				</div>
				<div className='header-right ui-actions' ref={headerRightRef}>
					<EditorViewToggle />
					<CompileButtons />
					<ShareProjectButton
						className='header-share-button'
						onOpenShareModal={() => setShowShareModal(true)}
					/>
					{assistantEnabled && (
						<button
							type='button'
							className={`button ${showAssistant ? 'primary' : 'secondary'}`.trim()}
							title={t('AI Assistant')}
							aria-pressed={showAssistant}
							onClick={() => toggleAssistant()}
						>
							<SparklesIcon />
							<span>{t('AI')}</span>
						</button>
					)}
				</div>
			</header>

			<div className='papertex-workspace'>
				{doc?.documents && (
					<FileDocumentController
						documents={doc?.documents || []}
						selectedDocId={localDocId}
						onSelectDocument={handleSelectDocument}
						onCreateDocument={handleCreateDocument}
						onRenameDocument={handleRenameDocument}
						onUpdateContent={handleUpdateContent}
						content={selectedDocument?.content || ''}
						docUrl={docUrl}
						targetDocId={targetDocId}
						targetFilePath={targetFilePath}
					/>
				)}
				{assistantEnabled && showAssistant && (
					<AssistantPanel onClose={() => toggleAssistant(false)} />
				)}
			</div>

			<footer>
				<div className='footer-status ui-actions'>
					<div className='project-type-badge ui-badge' data-variant='label'>
						{t('Typesetter: ')}{' '}
						<TypesetterInfo
							type={projectType}
							provider={activeTypesetterProvider}
						/>
					</div>

					<WorkspaceStatusIndicator />
				</div>

				<FooterLinks
					onShowPrivacy={() => {
						pushHash('privacy-policy');
						setShowPrivacy(true);
					}}
					onShowShortcuts={() => setShowKeyboardShortcuts(true)}
				/>

			</footer>

			<SettingsModal
				isOpen={showSettings}
				onClose={() => setShowSettings(false)}
			/>

			<KeyboardShortcutsModal
				isOpen={showKeyboardShortcuts}
				onClose={() => setShowKeyboardShortcuts(false)}
			/>

			<PrivacyModal
				isOpen={showPrivacy}
				onClose={() => {
					setShowPrivacy(false);
					if (window.location.hash === '#privacy-policy') {
						history.back();
					}
				}}
			/>

			<Modal
				isOpen={isEditingMetadata}
				onClose={() => setIsEditingMetadata(false)}
				title={t('Edit Project Details')}
			>
				<ProjectForm
					project={{
						id: docUrl,
						name: projectName,
						description: projectDescription,
						type: projectType || 'latex',
						compilerId: projectCompilerId,
						docUrl: docUrl,
						createdAt: 0,
						updatedAt: 0,
						ownerId: user?.id || '',
						tags: [],
						isFavorite: false,
					}}
					onSubmit={handleUpdateProjectMetadata}
					onCancel={() => setIsEditingMetadata(false)}
					isSubmitting={isSubmitting}
					simpleMode={true}
				/>
			</Modal>
			<DropboxSyncModal
				isOpen={showDropboxModal}
				onClose={() => setShowDropboxModal(false)}
				projectId={storageProjectId}
				projectName={projectName}
			/>

			<ShareProjectModal
				isOpen={showShareModal}
				onClose={() => setShowShareModal(false)}
				projectId={storageProjectId}
				projectName={projectName}
			/>

			{!isGuest && (
				<>
					<ProfileSettingsModal
						isOpen={showProfileModal}
						onClose={() => setShowProfileModal(false)}
						initialTab={profileTab}
					/>

					<ExportAccountModal
						isOpen={showAccountExportModal}
						onClose={() => setShowAccountExportModal(false)}
					/>

					<DeleteAccountModal
						isOpen={isDeleteAccountModalOpen}
						onClose={() => setIsDeleteAccountModalOpen(false)}
						onAccountDeleted={handleAccountDeleted}
						onOpenExport={() => setShowAccountExportModal(true)}
					/>
				</>
			)}
			{isGuest && (
				<GuestUpgradeModal
					isOpen={showGuestUpgradeModal}
					onClose={() => setShowGuestUpgradeModal(false)}
					onUpgradeSuccess={handleGuestUpgradeSuccess}
				/>
			)}
			{!isGuest && (
				<BackupModal
					isOpen={showAutoBackupModal}
					onClose={() => setShowAutoBackupModal(false)}
					status={status}
					activities={activities}
					onRequestAccess={requestAccess}
					onSynchronize={synchronize}
					onExportToFileSystem={synchronize}
					onImportChanges={importChanges}
					onDisconnect={disconnect}
					onClearActivity={clearActivity}
					onClearAllActivities={clearAllActivities}
					onChangeDirectory={changeDirectory}
					currentProjectId={sessionStorage.getItem('currentProjectId')}
					isInEditor={true}
				/>
			)}
			<ToastContainer />
		</div>
	);
};

const EditorApp: React.FC<EditorAppProps> = (props) => {
	if (!isValidYjsUrl(props.docUrl)) {
		return (
			<div className='app-container'>
				<div className='ui-message' data-tone='error'>
					<p>{t('Invalid project URL.')}</p>
					<button
						type='button'
						className='button primary'
						onClick={props.onBackToProjects}
					>
						{t('Back to Projects')}
					</button>
				</div>
			</div>
		);
	}
	return (
		<CollabProvider docUrl={props.docUrl} collectionName='yjs_metadata'>
			<ChatProvider docUrl={props.docUrl}>
				<FileTreeProvider docUrl={props.docUrl}>
					<FileSyncProvider docUrl={props.docUrl}>
						<LaTeXProvider>
							<TypstProvider>
								<ExternalTypesetterProvider>
									<SourceMapProvider>
										<ContentFormatterProvider>
											<SharedToolsProvider docUrl={props.docUrl}>
												<EditorAppView {...props} />
											</SharedToolsProvider>
										</ContentFormatterProvider>
									</SourceMapProvider>
								</ExternalTypesetterProvider>
							</TypstProvider>
						</LaTeXProvider>
					</FileSyncProvider>
				</FileTreeProvider>
			</ChatProvider>
		</CollabProvider>
	);
};

export default EditorApp;
