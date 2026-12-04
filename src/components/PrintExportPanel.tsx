import { Download, FileCode2, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { renderPrintDiagram } from '../../shared/printRender.ts';
import type { PrintTargetMm } from '../../shared/printSpec.ts';
import type { DiagramSpec } from '../../shared/schema.ts';

interface PrintExportPanelProps {
  spec: DiagramSpec | null;
  showAxes: boolean;
  isExporting: boolean;
  errorMessage: string | null;
  onExportSvg: (target: PrintTargetMm) => void;
  onExportPng: (target: PrintTargetMm) => void;
}

const TARGETS: PrintTargetMm[] = [80, 64];

export function PrintExportPanel({
  spec,
  showAxes,
  isExporting,
  errorMessage,
  onExportSvg,
  onExportPng,
}: PrintExportPanelProps) {
  const [target, setTarget] = useState<PrintTargetMm>(80);
  const disabled = !spec || isExporting;

  const preview = useMemo(() => {
    if (!spec) return null;
    try {
      return renderPrintDiagram(spec, { targetMm: target, showAxes });
    } catch {
      return null;
    }
  }, [spec, target, showAxes]);

  return (
    <section
      aria-label="인쇄용 내보내기"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <Printer className="w-4 h-4 text-blue-600" aria-hidden="true" />
            인쇄용 내보내기
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            한글(HWP) 편집용 산출물입니다. 문자·숫자·수식 없이 0.4/0.8 pt 검정 선,
            Arrow 3 화살촉, 실제 축 자르기, 600 ppi 투명 PNG를 적용합니다.
          </p>
        </div>

        <div
          role="group"
          aria-label="인쇄 기준 길이"
          className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start shrink-0"
        >
          {TARGETS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={target === value}
              onClick={() => setTarget(value)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                target === value
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {value} mm
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onExportSvg(target)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{target}mm SVG</span>
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={() => onExportPng(target)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isExporting ? '변환 중...' : `${target}mm PNG (600 ppi)`}</span>
            </button>
          </div>

          {preview ? (
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              {preview.widthMm.toFixed(2)} × {preview.heightMm.toFixed(2)} mm · PNG{' '}
              {preview.pngWidth} × {preview.pngHeight} px · 문자 없음
            </p>
          ) : (
            <p className="text-[11px] text-slate-400">
              도형을 생성하면 인쇄용 결과를 미리 확인할 수 있습니다.
            </p>
          )}

          {errorMessage && (
            <p role="alert" className="text-xs text-rose-600">
              {errorMessage}
            </p>
          )}
        </div>

        {preview ? (
          <div
            aria-label="인쇄용 미리보기"
            className="w-full sm:w-[220px] min-h-[150px] rounded-lg border border-dashed border-slate-300 p-2 flex items-center justify-center [&>svg]:block [&>svg]:w-full [&>svg]:h-auto"
            style={{
              backgroundColor: '#ffffff',
              backgroundImage:
                'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
              backgroundSize: '14px 14px',
              backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
            }}
            dangerouslySetInnerHTML={{ __html: preview.svg }}
          />
        ) : (
          <div
            aria-label="인쇄용 미리보기"
            className="w-full sm:w-[220px] min-h-[150px] rounded-lg border border-dashed border-slate-300 p-2 flex items-center justify-center"
          >
            <span className="text-[11px] text-slate-400 text-center px-3">
              인쇄용 미리보기
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
