import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import type { ComputedShapeMetric, DiagramSpec } from '../../shared/schema.ts';

interface InspectorPanelProps {
  spec: DiagramSpec | null;
  metrics: ComputedShapeMetric[];
  svgMarkup: string | null;
}

type InspectorTab = 'objects' | 'json' | 'svg';

export function InspectorPanel({ spec, metrics, svgMarkup }: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('objects');
  const [copiedKey, setCopiedKey] = useState<'json' | 'svg' | null>(null);

  const formattedJson = spec ? JSON.stringify(spec, null, 2) : '';
  const hasData = Boolean(spec && svgMarkup);

  const handleCopy = async (text: string, key: 'json' | 'svg') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  return (
    <section
      aria-label="도형 구조 및 코드 검사기"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'objects'}
            onClick={() => setActiveTab('objects')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'objects'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            도형 구조
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'json'}
            onClick={() => setActiveTab('json')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'json'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            JSON 명세
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'svg'}
            onClick={() => setActiveTab('svg')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'svg'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SVG 코드
          </button>
        </div>

        {activeTab !== 'objects' && hasData && (
          <button
            type="button"
            onClick={() =>
              handleCopy(
                activeTab === 'json' ? formattedJson : svgMarkup ?? '',
                activeTab === 'json' ? 'json' : 'svg'
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedKey === activeTab ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>복사됨</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>복사</span>
              </>
            )}
          </button>
        )}
      </div>

      {!hasData ? (
        <p className="text-xs text-slate-500 py-3">
          도형을 생성하면 도형 구조, JSON 명세, SVG 코드가 여기에 표시됩니다.
        </p>
      ) : (
        <>
          {activeTab === 'objects' && (
            <div className="divide-y divide-slate-100">
              {metrics.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.label}</span>
                    <span className="text-xs font-mono text-slate-500">{item.shape}</span>
                  </div>
                  <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                    {item.details}
                  </p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'json' && (
            <pre className="bg-slate-900 text-slate-100 rounded-lg p-3.5 text-xs font-mono leading-relaxed overflow-auto max-h-72">
              <code>{formattedJson}</code>
            </pre>
          )}

          {activeTab === 'svg' && (
            <pre className="bg-slate-900 text-slate-100 rounded-lg p-3.5 text-xs font-mono leading-relaxed overflow-auto max-h-72">
              <code>{svgMarkup}</code>
            </pre>
          )}
        </>
      )}
    </section>
  );
}
