import { Eraser, Pen, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface SketchCanvasProps {
  hasSketch: boolean;
  onSketchChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

type DrawTool = 'pen' | 'eraser';

const CANVAS_W = 640;
const CANVAS_H = 380;

export function SketchCanvas({
  hasSketch,
  onSketchChange,
  disabled = false,
}: SketchCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const [tool, setTool] = useState<DrawTool>('pen');
  const [canUndo, setCanUndo] = useState(false);

  const fillWhite = useCallback((ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    fillWhite(ctx);
  }, [fillWhite]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Save snapshot before stroke for undo
    const snap = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
    historyRef.current.push(snap);
    if (historyRef.current.length > 25) {
      historyRef.current.shift();
    }
    setCanUndo(true);

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'pen' ? '#0F172A' : '#FFFFFF';
    ctx.lineWidth = tool === 'pen' ? 3.5 : 22;

    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx || !lastPointRef.current) return;

    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSketchChange(canvas.toDataURL('image/png'));
  };

  const handleUndo = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prev = historyRef.current.pop();
    if (prev) {
      ctx.putImageData(prev, 0, 0);
    }
    const remaining = historyRef.current.length;
    setCanUndo(remaining > 0);
    onSketchChange(remaining > 0 ? canvas.toDataURL('image/png') : null);
  };

  const handleClear = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    fillWhite(ctx);
    historyRef.current = [];
    setCanUndo(false);
    onSketchChange(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900">손그림 스케치 (선택)</span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={tool === 'pen'}
            onClick={() => setTool('pen')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-45 ${
              tool === 'pen'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Pen className="w-3 h-3" aria-hidden="true" />
            <span>펜</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-pressed={tool === 'eraser'}
            onClick={() => setTool('eraser')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-45 ${
              tool === 'eraser'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Eraser className="w-3 h-3" aria-hidden="true" />
            <span>지우개</span>
          </button>

          <button
            type="button"
            disabled={disabled || !canUndo}
            onClick={handleUndo}
            aria-label="스케치 되돌리기"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !hasSketch}
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-600 hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            <span>전체 초기화</span>
          </button>
        </div>
      </div>

      <div className="relative rounded-lg border border-slate-300 bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="sketch-canvas"
          width={CANVAS_W}
          height={CANVAS_H}
          aria-label="손그림 스케치 캔버스"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`w-full aspect-[16/10] block touch-none select-none ${
            tool === 'pen' ? 'cursor-crosshair' : 'cursor-cell'
          }`}
        />

        {!hasSketch && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center">
            <p className="text-xs text-slate-400">
              마우스나 터치로 도형을 대충 그려보세요 (설명 없이 손그림만으로도 생성 가능)
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
