import { useMemo, useState } from 'react';
import type { DiagramSpec, RenderOptions } from '../shared/schema.ts';
import { renderDiagram } from '../shared/svgEngine.ts';
import { DiagramViewport } from './components/DiagramViewport.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import { PromptPanel } from './components/PromptPanel.tsx';
import { TopBar } from './components/TopBar.tsx';
import { downloadPngFile, downloadSvgFile } from './utils/exportImage.ts';

export default function App() {
  const [prompt, setPrompt] = useState('');
  const [sketchDataUrl, setSketchDataUrl] = useState<string | null>(null);
  const [diagramSpec, setDiagramSpec] = useState<DiagramSpec | null>(null);
  const [renderOptions, setRenderOptions] = useState<RenderOptions>({
    showGrid: false,
    showAxes: false,
    showLabels: false,
    showMeasurements: false,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const rendered = useMemo(
    () => (diagramSpec ? renderDiagram(diagramSpec, renderOptions) : null),
    [diagramSpec, renderOptions]
  );

  const handleGenerate = async () => {
    const trimmed = prompt.trim();
    if (!trimmed && !sketchDataUrl) {
      setErrorMessage('자연어 설명을 입력하거나 스케치 캔버스에 도형을 그려 주세요.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const endpoint = sketchDataUrl ? '/api/generate-from-sketch' : '/api/generate';
      const body = sketchDataUrl
        ? { image: sketchDataUrl, prompt: trimmed, options: renderOptions }
        : { prompt: trimmed, options: renderOptions };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = await response.json();
      if (!response.ok) {
        const clarifications: string[] = Array.isArray(payload?.clarifications)
          ? payload.clarifications.filter((item: unknown): item is string => typeof item === 'string')
          : [];
        setErrorMessage(
          clarifications.length > 0
            ? clarifications.join(' ')
            : payload?.error || '도형 생성 요청을 처리하지 못했습니다.'
        );
        return;
      }

      const nextSpec = payload.json as DiagramSpec;
      setDiagramSpec(nextSpec);
    } catch {
      setErrorMessage('서버와 연결할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleOption = (
    key: 'showGrid' | 'showAxes' | 'showLabels' | 'showMeasurements'
  ) => {
    setRenderOptions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleDownloadSvg = () => {
    if (!rendered || !diagramSpec) return;
    const safeName = (diagramSpec.title || 'math-diagram')
      .replace(/[^\w가-힣-]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadSvgFile(rendered.svg, `${safeName || 'math-diagram'}.svg`);
  };

  const handleDownloadPng = async () => {
    if (!rendered || !diagramSpec) return;
    setIsExporting(true);
    setErrorMessage(null);
    try {
      const safeName = (diagramSpec.title || 'math-diagram')
        .replace(/[^\w가-힣-]+/g, '-')
        .replace(/^-|-$/g, '');
      await downloadPngFile(rendered.svg, `${safeName || 'math-diagram'}.png`, 2);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'PNG 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        onDownloadPng={handleDownloadPng}
        hasDiagram={Boolean(rendered)}
        isExporting={isExporting}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
        <PromptPanel
          prompt={prompt}
          onPromptChange={(val) => {
            setPrompt(val);
            if (errorMessage) setErrorMessage(null);
          }}
          sketchDataUrl={sketchDataUrl}
          onSketchChange={(dataUrl) => {
            setSketchDataUrl(dataUrl);
            if (errorMessage) setErrorMessage(null);
          }}
          onGenerate={handleGenerate}
          isLoading={isLoading}
          errorMessage={errorMessage}
        />

        <DiagramViewport
          spec={diagramSpec}
          svgMarkup={rendered ? rendered.svg : null}
          renderOptions={renderOptions}
          onToggleOption={handleToggleOption}
          onDownloadSvg={handleDownloadSvg}
          isLoading={isLoading}
        />

        <InspectorPanel
          spec={diagramSpec}
          metrics={rendered ? rendered.metrics : []}
          svgMarkup={rendered ? rendered.svg : null}
        />
      </main>
    </div>
  );
}
