import {
  Axis3d,
  FileCode2,
  Grid3x3,
  Maximize2,
  Ruler,
  Shapes,
  Tag,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useState } from 'react';
import type { DiagramSpec, RenderOptions } from '../../shared/schema.ts';

interface DiagramViewportProps {
  spec: DiagramSpec | null;
  svgMarkup: string | null;
  renderOptions: RenderOptions;
  onToggleOption: (key: 'showGrid' | 'showAxes' | 'showLabels' | 'showMeasurements') => void;
  onDownloadSvg: () => void;
  isLoading: boolean;
}

export function DiagramViewport({
  spec,
  svgMarkup,
  renderOptions,
  onToggleOption,
  onDownloadSvg,
  isLoading,
}: DiagramViewportProps) {
  const [zoom, setZoom] = useState(1);

  const handleZoomIn = () => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))));
  const handleZoomReset = () => setZoom(1);

  return (
    <section
      aria-label="수학 도형 그림 영역"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 tracking-tight truncate">
            {spec ? spec.title || '생성된 수학 도형' : '도형 미리보기'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
            {spec
              ? spec.summary || '입력한 자연어 요청을 바탕으로 생성된 수학 도형입니다.'
              : '자연어 도형 요청을 입력하고 도형 생성 버튼을 누르면 그림이 표시됩니다.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadSvg}
          disabled={!svgMarkup}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>SVG 저장</span>
        </button>
      </div>

      {/* Viewport Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!svgMarkup}
            aria-pressed={Boolean(renderOptions.showGrid)}
            onClick={() => onToggleOption('showGrid')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              renderOptions.showGrid
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>격자</span>
          </button>

          <button
            type="button"
            disabled={!svgMarkup}
            aria-pressed={Boolean(renderOptions.showAxes)}
            onClick={() => onToggleOption('showAxes')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              renderOptions.showAxes
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Axis3d className="w-3.5 h-3.5" aria-hidden="true" />
            <span>좌표축</span>
          </button>

          <button
            type="button"
            disabled={!svgMarkup}
            aria-pressed={Boolean(renderOptions.showLabels)}
            onClick={() => onToggleOption('showLabels')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              renderOptions.showLabels
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>꼭짓점 라벨</span>
          </button>

          <button
            type="button"
            disabled={!svgMarkup}
            aria-pressed={Boolean(renderOptions.showMeasurements)}
            onClick={() => onToggleOption('showMeasurements')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              renderOptions.showMeasurements
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
            <span>치수 표기</span>
          </button>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            disabled={!svgMarkup}
            onClick={handleZoomOut}
            aria-label="축소"
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="px-2 text-xs font-mono tabular-nums text-slate-700 min-w-[3.2rem] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={!svgMarkup}
            onClick={handleZoomIn}
            aria-label="확대"
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!svgMarkup}
            onClick={handleZoomReset}
            aria-label="배율 초기화"
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* SVG Drafting Stage */}
      <div className="relative min-h-[380px] sm:min-h-[460px] drafting-mat rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center p-4 sm:p-6">
        {svgMarkup ? (
          <div
            data-testid="svg-preview"
            className="w-full max-w-[740px] aspect-[4/3] bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden transition-transform duration-150"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div
            data-testid="svg-empty"
            className="w-full max-w-[740px] aspect-[4/3] bg-white rounded-lg border border-dashed border-slate-300 flex flex-col items-center justify-center text-center px-6 py-10 gap-2.5"
          >
            <Shapes className="w-8 h-8 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-600">
              아직 생성된 도형이 없습니다
            </p>
            <p className="text-xs text-slate-400">
              위의 자연어 도형 요청 입력창에 원하는 도형을 설명하고 생성해 보세요.
            </p>
          </div>
        )}

        {isLoading && (
          <div
            aria-live="polite"
            className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2"
          >
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-medium text-slate-800">
              AI가 도형 관계를 해석하고 SVG를 생성하는 중입니다...
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
