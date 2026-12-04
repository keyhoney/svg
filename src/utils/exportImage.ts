export function downloadSvgFile(svgMarkup: string, filename = 'math-diagram.svg'): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPngAtSize(
  svgMarkup: string,
  filename: string,
  width: number,
  height: number,
  background: 'transparent' | 'white' = 'transparent'
): Promise<void> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
  const svgEl = doc.documentElement;

  const exportSvg = svgEl.cloneNode(true) as SVGElement;
  exportSvg.setAttribute('width', String(width));
  exportSvg.setAttribute('height', String(height));

  const serialized = new XMLSerializer().serializeToString(exportSvg);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('SVG 이미지를 PNG로 변환하지 못했습니다.'));
    image.src = svgDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('브라우저 캔버스 컨텍스트를 초기화할 수 없습니다.');
  }

  if (background === 'white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const pngDataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = pngDataUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadPngFile(
  svgMarkup: string,
  filename = 'math-diagram.png',
  scale = 2
): Promise<void> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
  const svgEl = doc.documentElement;

  const viewBox = svgEl.getAttribute('viewBox') || '0 0 800 600';
  const parts = viewBox.split(/[\s,]+/).map(Number);
  const baseWidth = Number.isFinite(parts[2]) && parts[2] > 0 ? parts[2] : 800;
  const baseHeight = Number.isFinite(parts[3]) && parts[3] > 0 ? parts[3] : 600;

  const exportSvg = svgEl.cloneNode(true) as SVGElement;
  exportSvg.setAttribute('width', String(baseWidth * scale));
  exportSvg.setAttribute('height', String(baseHeight * scale));

  const serialized = new XMLSerializer().serializeToString(exportSvg);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('SVG 이미지를 PNG로 변환하지 못했습니다.'));
    image.src = svgDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = baseWidth * scale;
  canvas.height = baseHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('브라우저 캔버스 컨텍스트를 초기화할 수 없습니다.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const pngDataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = pngDataUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
