import { Download } from 'lucide-react';

interface TopBarProps {
  onDownloadPng: () => void;
  hasDiagram: boolean;
  isExporting: boolean;
}

export function TopBar({
  onDownloadPng,
  hasDiagram,
  isExporting,
}: TopBarProps) {
  return (
    <header className="bg-white border-b border-slate-200 px-6 py-3.5">
      <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
        <a
          href="/"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          SVG_HowLearn
        </a>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onDownloadPng}
            disabled={!hasDiagram || isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 active:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isExporting ? '저장 중...' : 'PNG 다운로드'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
