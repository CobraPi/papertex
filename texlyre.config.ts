// texlyre.config.ts
import type { TexlyreConfig } from '@/types/texlyre';

// Static, read-only copy of the TeX Live 2026 tree. Its layout mirrors the
// lookup protocol of TeXlyre's TeX Live server (<format>/<filename>), so no
// server is needed for packages that are not part of the preloaded bundle.
const TEXLIVE_STATIC_ENDPOINT = 'https://r2.practicalwebtools.com/papertex/texlive/2026.1.0';

const config: TexlyreConfig = {
    title: 'PaperTeX',
    tagline: 'A LaTeX editor that runs entirely in your browser',
    url: 'https://practicalwebtools.com/craft-apps/papertex/',
    baseUrl: '/craft-apps/papertex/',
    organizationName: 'CobraPi',
    projectName: 'papertex',
    favicon: './favicon.svg',

    airgap: {
        allowedDomains: ['practicalwebtools.com', 'r2.practicalwebtools.com'],
        allowedProtocols: ['https:', 'http:'],
    },

    pwa: {
        enabled: true,
        themeColor: {
            light: '#f8f7f4',
            dark: '#1b1e27',
            fallback: '#1b1e27',
        },
        manifest: './manifest.json',
        startUrl: './',
        backgroundColor: {
            light: '#f8f7f4',
            dark: '#1b1e27',
            fallback: '#1b1e27',
        },
        icons: [
            {
                src: './assets/images/papertex-icon.svg',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'any',
            },
            {
                src: './assets/images/papertex-icon-maskable.svg',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'maskable',
            },
        ],
        display: 'standalone',
    },

    plugins: {
        collaborative_viewers: ['bibtex', 'drawio', 'tikz', 'milkdown'],
        viewers: ['bibtex', 'image', 'media', 'pdf', 'drawio', 'tikz', 'milkdown'],
        renderers: ['pdf', 'canvas'],
        loggers: ['latex_visualizer', 'typst_visualizer'],
        bibliography: ['zotero', 'openalex'], // 'jabref'
        lsp: [],
        backup: ['github', 'gitlab', 'forgejo', 'gitea'],
        themes: ['texlyre_slim', 'texlyre_wide', 'texlyre_compact', 'texlyre_mobile'],
    },

    // Overwrite priority is default < local < mobile for corresponding configs
    userdata: {
        // Bump when a default in forceUpdate.settings changes: a different
        // version from the one stored on a device re-applies those defaults.
        version: '0.1.2',
        forceUpdate: {
            // Settings whose default must win over whatever an earlier visit
            // stored: the zero-server endpoints and engine choice.
            settings: [
                'statusPageUrl',
                'statusJsonUrl',
                'themePlugin',
                'fileSyncNotifications',
                'collabProviderType',
                'collabSignalingServers',
                'offlineForceCollabOffline',
                'fileSyncEnable',
                'fileSyncServerUrl',
                'latexEngine',
                'latexTexliveEndpoint',
                'latexBusytexEndpoint',
                'latexBusytexBundles',
                'latexStoreWorkingDirectory',
                'repositoryProxyUrl',
                'templatesApiUrl',
                'sharePageUrl',
            ],
            properties: ['sidebarWidth:global'],
        },
        default: {
            settings: {
                bibtexViewerAutoTidy: false,
                bibtexViewerTidyOptions: 'standard',
                canvasRendererAnnotations: true,
                canvasRendererEnable: true,
                canvasRendererInitialZoom: '100',
                canvasRendererTextSelection: true,
                // No collaboration server: documents stay in local storage only.
                collabAutoReconnect: false,
                collabAwarenessTimeout: 30,
                collabProviderType: 'webrtc',
                collabSignalingServers: '',
                offlineForceCollabOffline: true,
                editorAutoSaveDelay: 1000,
                editorAutoSaveEnable: true,
                editorFontFamily: 'monospace',
                editorFontSize: 'lg',
                editorShowLineNumbers: true,
                editorSpellCheck: true,
                editorSyntaxHighlighting: true,
                editorThemeHighlights: 'auto',
                // No file-transfer server (FilePizza).
                fileSyncAutoInterval: 10,
                fileSyncConflictResolution: 'prefer-latest',
                fileSyncEnable: false,
                fileSyncHoldTimeout: 30,
                fileSyncNotifications: 'all',
                fileSyncRequestTimeout: 60,
                fileSyncServerUrl: '',
                fileSysBackupAutoBackup: false,
                fileSysBackupEnable: true,
                fileTreeFilesystemDragDrop: true,
                fileTreeInternalDragDrop: true,
                imageViewerAutoCenter: true,
                imageViewerEnableFilters: true,
                imageViewerQuality: 'high',
                // BusyTeX engines only; SwiftLaTeX engines need a TeX Live 2020 server.
                latexEngine: 'busytex-pdftex',
                latexAutoCompileOnOpen: true,
                latexDefaultFormat: 'pdf',  // 'canvas-pdf'
                latexStoreCache: true,
                // Keep auxiliary files (aux, bbl, ...) so they can be downloaded.
                latexStoreWorkingDirectory: true,
                latexTexliveEndpoint: '',
                latexBusytexEndpoint: TEXLIVE_STATIC_ENDPOINT,
                // Smallest preloaded bundle; everything else loads on demand.
                latexBusytexBundles: 'basic',
                pdfRendererAnnotations: true,
                pdfRendererEnable: true,
                pdfRendererInitialZoom: '100',
                pdfRendererTextSelection: true,
                pdfViewerAutoScale: true,
                pdfViewerRenderingQuality: 'high',
                repositoryProxyUrl: '',
                latexSourcemapEnable: true,
                // The site page that opens the editor; share links point there.
                sharePageUrl: 'https://practicalwebtools.com/studio/latex-editor',
                statusJsonUrl: '',
                statusPageUrl: '',
                templatesApiUrl: '/craft-apps/papertex/data/templates.json',
                themePlugin: 'texlyre-compact-theme',
                themeVariant: 'system',
                typstAutoCompileOnOpen: false,
                typstDefaultFormat: 'canvas',
                typstSourcemapEnable: true,
            },
            properties: {
                global: {
                    latexOutputCollapsed: false,
                    latexOutputWidth: 700,
                    logVisualizerHeight: 600,
                    logVisualizerCollapsed: false,
                    pdfRendererZoom: 1,
                    pdfRendererScrollView: true,
                    canvasRendererZoom: 1,
                    canvasRendererScrollView: true,
                    sidebarCollapsed: false,
                    sidebarWidth: 262,
                    sourcemapShowFloatingButtons: true,
                    themeToggleLight: 'atom_light',
                    themeToggleDark: 'tomorrow_night_blue',
                    toolbarVisible: true,
                },
            },
            secrets: {},
            records: {},
        },
        mobile: {
            settings: {
                fileSysBackupEnable: false,
                themePlugin: 'texlyre-mobile-theme',
                imageViewerAutoCenter: true,
            },
            properties: {
                global: {
                    projectListViewMode: 'list',
                }
            }
        },
        local: {
            settings: {
                latexBusytexEndpoint: 'http://localhost:8090',
                // Development runs on its own origin, without the site page.
                sharePageUrl: '',
                themeVariant: 'light',
            },
        },
    },
};

export default config;
