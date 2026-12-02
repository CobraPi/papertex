// src/components/editor/EditorViewToggle.tsx
import type React from 'react';

import { t } from '@/i18n';
import { editorViewService, type EditorView, useEditorView } from '../../services/EditorViewService';
import { EditingViewIcon, ScrollIcon, ViewIcon } from '../common/Icons';

const VIEWS: { id: EditorView; label: string; icon: React.ComponentType }[] = [
	{ id: 'pdf', label: 'PDF only', icon: ViewIcon },
	{ id: 'split', label: 'Editor and PDF', icon: ScrollIcon },
	{ id: 'editor', label: 'Editor only', icon: EditingViewIcon },
];

/**
 * Switches between showing the PDF, the editor, or both (see
 * EditorViewService).
 */
const EditorViewToggle: React.FC = () => {
	const view = useEditorView();

	return (
		<div className='ui-tab-list papertex-view-toggle' aria-label={t('Layout')}>
			{VIEWS.map(({ id, label, icon: Icon }) => (
				<button
					key={id}
					type='button'
					className={`ui-tab${view === id ? ' active' : ''}`}
					title={t(label)}
					aria-label={t(label)}
					aria-pressed={view === id}
					onClick={() => editorViewService.set(id)}
				>
					<Icon />
				</button>
			))}
		</div>
	);
};

export default EditorViewToggle;
