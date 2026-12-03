import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { SketchCanvas } from './SketchCanvas.tsx';

interface PromptPanelProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  sketchDataUrl: string | null;
  onSketchChange: (dataUrl: string | null) => void;
  onGenerate: () => void;
  isLoading: boolean;
  errorMessage: string | null;
}

export function PromptPanel({
  prompt,
  onPromptChange,
  sketchDataUrl,
  onSketchChange,
  onGenerate,
  isLoading,
  errorMessage,
}: PromptPanelProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerate();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onGenerate();
    }
  };

  const hasSketch = Boolean(sketchDataUrl);

  return (
    <section
      aria-label="자연어 도형 요청 및 손그림 입력"
      className="bg-white border border-slate-200 rounded-xl p-5"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="geometry-prompt-input"
                className="text-sm font-semibold text-slate-900"
              >
                자연어 도형 요청 (선택)
              </label>
              <span className="text-xs text-slate-500">Ctrl/Cmd + Enter 실행</span>
            </div>

            <textarea
              id="geometry-prompt-input"
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="그릴 수학 도형을 자연어로 입력하세요 (예: 원에 내접하는 정사각형 ABCD를 그려줘). 손그림만 그려도 동작합니다."
              className="flex-1 min-h-[160px] w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-none leading-relaxed"
            />
          </div>

          <SketchCanvas
            hasSketch={hasSketch}
            onSketchChange={onSketchChange}
            disabled={isLoading}
          />
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onPromptChange('')}
            disabled={!prompt || isLoading}
            className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            설명 지우기
          </button>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{hasSketch ? '스케치 분석 및 SVG 생성 중...' : '도형 생성 중...'}</span>
              </>
            ) : (
              <>
                <span>도형 생성</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
