// src/components/common/PrivacyModal.tsx
import { t } from '@/i18n';
import { Trans } from 'react-i18next';
import type React from 'react';

import { InfoIcon } from './Icons';
import Modal from './Modal';

interface PrivacyModalProps {
	isOpen: boolean;
	onClose: () => void;
}

const TransLink: React.FC<React.AnchorHTMLAttributes<HTMLAnchorElement>> = ({
	children,
	...props
}) => <a {...props}>{children}</a>;

const PrivacyModal: React.FC<PrivacyModalProps> = ({ isOpen, onClose }) => {
	return (
		<Modal
			isOpen={isOpen}
			onClose={onClose}
			title={t('Privacy Information')}
			icon={InfoIcon}
			size='medium'
		>
				<div className='ui-stack' data-gap='md' data-role='privacy'>
					<h3>{t('PaperTeX Data Practices')}</h3>
					<ul>
						<li>
							<strong>{t('Local Storage:')}</strong>&nbsp;
							{t(
								'Your projects, documents, and settings stay locally in your browser. PaperTeX has no account or collaboration servers.',
							)}
						</li>
						<li>
							<strong>{t('Local Compilation:')}</strong>&nbsp;
							{t(
								'LaTeX compiles inside your browser. Extra TeX Live packages are fetched from a static CDN when needed — your document source is never uploaded.',
							)}
						</li>
						<li>
							<strong>{t('Optional AI Assistant (BYOK):')}</strong>&nbsp;
							{t(
								'Only used when you supply your own API key. Requests go directly to the AI provider you select.',
							)}
						</li>
						<li>
							<strong>{t('Dropbox, GitHub, GitLab, Gitea & Forgejo Sync:')}</strong>&nbsp;
							{t('Only used when you explicitly connect your own account or token')}
						</li>
						<li>
							<strong>{t('Zotero & OpenAlex Integrations:')}</strong>&nbsp;
							{t('Only used when you explicitly enable them')}
						</li>
						<li>
							<Trans
								i18nKey='<strong>DOI Lookup:</strong> When you enable the BibTeX DOI finder, paper titles and authors are sent to the <crossref>Crossref API</crossref> to find matching DOIs'
								components={{
									strong: <strong />,
									crossref: (
										<TransLink
											href='https://www.crossref.org/'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>
					</ul>

					<h3>{t('Your Control')}</h3>
					<p>
						{t(
							'You can export or delete all your data at any time from the menu or Profile settings. Everything is stored locally on your device.',
						)}
					</p>

					<h3>{t('Third-Party Services')}</h3>
					<p>
						{t(
							'When you use optional integrations, data is sent directly from your browser to those APIs:',
						)}
					</p>

					<ul>
						<li>
							<Trans
								i18nKey='<strong>Dropbox API:</strong> When you connect Dropbox to sync a project (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://www.dropbox.com/privacy'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>Crossref API:</strong> Paper titles and authors when using the BibTeX DOI lookup feature (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://www.crossref.org/privacy/'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>GitHub API:</strong> When you enable GitHub integration with your own token (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://docs.github.com/en/site-policy/privacy-policies/github-privacy-statement'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>GitLab API:</strong> When you enable GitLab integration with your own token (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://about.gitlab.com/privacy/'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>Gitea API:</strong> When you enable Gitea integration with your own token (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://docs.gitea.io/en-us/privacy/'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>Forgejo API:</strong> When you enable Forgejo integration with your own token (<privacy>Privacy Policy</privacy>). By default, the API endpoint is set to Codeberg (<codebergPrivacy>Privacy Policy</codebergPrivacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://forgejo.org/privacy-policy/'
											target='_blank'
											rel='noreferrer'
										/>
									),
									codebergPrivacy: (
										<TransLink
											href='https://codeberg.org/Codeberg/org/src/branch/main/PrivacyPolicy.md'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>Zotero API:</strong> When you enable Zotero integration with your own API key (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://www.zotero.org/support/privacy'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>

						<li>
							<Trans
								i18nKey='<strong>OpenAlex API:</strong> Search queries and, if provided, your email (mailto) and API key when using the OpenAlex integration (<privacy>Privacy Policy</privacy>)'
								components={{
									strong: <strong />,
									privacy: (
										<TransLink
											href='https://openalex.org/OpenAlex_privacy_policy.pdf'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</li>
					</ul>

					<p>
						<strong>{t("PaperTeX itself doesn't use any cookies")}</strong>&nbsp;
						{t(
							'- it only uses local browser storage to save your projects on your device.',
						)}
					</p>

					<div className='ui-meta' data-divided='true'>
						<p>
							<Trans
								i18nKey='<strong>Questions?</strong> Read the <sitePrivacy>site privacy policy</sitePrivacy> or <issues>open an issue on GitHub</issues>.'
								components={{
									strong: <strong />,
									sitePrivacy: (
										<TransLink
											href='https://practicalwebtools.com/privacy'
											target='_blank'
											rel='noreferrer'
										/>
									),
									issues: (
										<TransLink
											href='https://github.com/CobraPi/papertex/issues'
											target='_blank'
											rel='noreferrer'
										/>
									),
								}}
							/>
						</p>
					</div>
				</div>
		</Modal>
	);
};

export default PrivacyModal;
