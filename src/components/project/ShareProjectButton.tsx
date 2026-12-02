// src/components/project/ShareProjectButton.tsx
import type React from 'react';

import { t } from '@/i18n';
import { ShareIcon } from '../common/Icons';

interface ShareProjectButtonProps {
	className?: string;
	onOpenShareModal: () => void;
}

/** The header's Share button; it opens ShareProjectModal. */
const ShareProjectButton: React.FC<ShareProjectButtonProps> = ({
	className = '',
	onOpenShareModal,
}) => (
	<button
		type='button'
		className={`button ${className}`.trim()}
		onClick={onOpenShareModal}
		title={t('Share')}
	>
		<ShareIcon />
		<span>{t('Share')}</span>
	</button>
);

export default ShareProjectButton;
