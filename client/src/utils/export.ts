import type { ThemeMode } from 'md-topo';

export function sanitizeFilename(name: string, fallback = 'md-topo'): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || fallback;
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand copy for plain HTTP deployments
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  ta.style.pointerEvents = 'none';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export function downloadSvgString(svg: string, filenameBase: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameBase}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function parseSvgDimensions(svg: string): { width: number; height: number } {
  const wMatch = svg.match(/\bwidth="(\d+(?:\.\d+)?)"/);
  const hMatch = svg.match(/\bheight="(\d+(?:\.\d+)?)"/);
  if (wMatch && hMatch) {
    return { width: Number(wMatch[1]), height: Number(hMatch[1]) };
  }
  const vbMatch = svg.match(/\bviewBox="[^"]*?\s(\d+(?:\.\d+)?)\s(\d+(?:\.\d+)?)"/);
  if (vbMatch) {
    return { width: Number(vbMatch[1]), height: Number(vbMatch[2]) };
  }
  return { width: 1200, height: 800 };
}

export async function svgToPngDataUrl(
  svg: string,
  theme: ThemeMode,
  maxEdge = 1400
): Promise<string> {
  const { width, height } = parseSvgDimensions(svg);
  const maxDim = Math.max(width, height, 1);
  const scale = maxDim > maxEdge ? maxEdge / maxDim : Math.min(2, maxEdge / maxDim);
  const cw = Math.max(1, Math.round(width * scale));
  const ch = Math.max(1, Math.round(height * scale));

  const svgWithXmlns = svg.includes('xmlns=')
    ? svg
    : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgWithXmlns)}`;

  const img = new Image();
  img.decoding = 'async';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('SVG 渲染为图片失败'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D');
  }

  ctx.fillStyle = theme === 'dark' ? '#0f172a' : '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function downloadPngFromSvg(
  svg: string,
  filenameBase: string,
  theme: ThemeMode
): Promise<void> {
  const { width, height } = parseSvgDimensions(svg);
  const maxDim = Math.max(width, height);
  const scale = maxDim > 4096 ? Math.max(1, 8192 / maxDim) : 2;
  const cw = Math.round(width * scale);
  const ch = Math.round(height * scale);

  const svgWithXmlns = svg.includes('xmlns=')
    ? svg
    : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgWithXmlns)}`;

  const img = new Image();
  img.decoding = 'async';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('SVG 渲染为图片失败'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D 导出');
  }

  ctx.fillStyle = theme === 'dark' ? '#0f172a' : '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('生成 PNG 数据失败');
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameBase}.png`;
  a.click();
  URL.revokeObjectURL(url);
}
