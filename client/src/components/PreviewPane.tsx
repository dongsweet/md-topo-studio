import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Scan,
  X,
} from 'lucide-react';
import { renderMdTopo, type ThemeMode } from 'md-topo';
import { renderMarkdownWithMdTopo } from 'md-topo/markdown';
import type { DocMode, PortsDisplayMode } from '../types';
import {
  copyTextWithFallback,
  downloadPngFromSvg,
  downloadSvgString,
  sanitizeFilename,
} from '../utils/export';

interface PreviewPaneProps {
  docName: string;
  mode: DocMode;
  source: string;
  theme: ThemeMode;
  portsMode: PortsDisplayMode;
  focusPreview: boolean;
  onToggleFocusPreview: () => void;
  onRenderStateChange: (state: { svg: string; error: string | null }) => void;
}

function parseSvgSize(svg: string): { width: number; height: number } | null {
  const wMatch = svg.match(/\bwidth="(\d+(?:\.\d+)?)"/);
  const hMatch = svg.match(/\bheight="(\d+(?:\.\d+)?)"/);
  if (wMatch && hMatch) {
    return { width: Number(wMatch[1]), height: Number(hMatch[1]) };
  }
  const vbMatch = svg.match(/\bviewBox="[^"]*?\s(\d+(?:\.\d+)?)\s(\d+(?:\.\d+)?)"/);
  if (vbMatch) {
    return { width: Number(vbMatch[1]), height: Number(vbMatch[2]) };
  }
  return null;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  docName,
  mode,
  source,
  theme,
  portsMode,
  focusPreview,
  onToggleFocusPreview,
  onRenderStateChange,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );

  // Lightbox modal for viewing embedded Markdown diagrams at full size
  const [lightboxSvg, setLightboxSvg] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  const viewportRef = useRef<HTMLDivElement>(null);
  const mdContainerRef = useRef<HTMLDivElement>(null);

  const rendered = useMemo(() => {
    const showPortsOption =
      portsMode === 'auto' ? undefined : portsMode === 'show';

    if (mode === 'markdown') {
      const html = renderMarkdownWithMdTopo(source, {
        theme,
        showPorts: showPortsOption,
      });
      return { kind: 'markdown' as const, html, svg: '', error: null };
    }
    try {
      const { svg } = renderMdTopo(source, {
        theme,
        showPorts: showPortsOption,
      });
      return { kind: 'dsl' as const, html: '', svg, error: null };
    } catch (err) {
      return {
        kind: 'dsl' as const,
        html: '',
        svg: '',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [mode, source, theme, portsMode]);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const fitToScreen = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || rendered.kind !== 'dsl' || !rendered.svg) return;
    const dims = parseSvgSize(rendered.svg);
    if (!dims || dims.width <= 0 || dims.height <= 0) return;
    const availW = Math.max(200, vp.clientWidth - 64);
    const availH = Math.max(200, vp.clientHeight - 80);
    const nextZoom = Math.min(2, Math.max(0.25, Math.min(availW / dims.width, availH / dims.height)));
    setZoom(Math.round(nextZoom * 100) / 100);
    setPan({ x: 0, y: 0 });
  }, [rendered]);

  // Reset zoom & pan when switching mode
  useEffect(() => {
    resetView();
  }, [mode, resetView]);

  // Notify parent of DSL SVG / error state
  useEffect(() => {
    if (rendered.kind === 'dsl') {
      onRenderStateChange({ svg: rendered.svg, error: rendered.error });
    }
  }, [rendered, onRenderStateChange]);

  // Enhance embedded ```mdtopo diagrams inside Markdown with Lightbox + Copy/SVG/PNG buttons
  useEffect(() => {
    if (rendered.kind !== 'markdown') return;
    const container = mdContainerRef.current;
    if (!container) return;

    const baseName = sanitizeFilename(docName, 'md-topo-doc');
    const diagrams = container.querySelectorAll<HTMLElement>('.mdtopo-diagram');
    let firstSvg = '';

    diagrams.forEach((box, idx) => {
      const existingBar = box.querySelector('.mdtopo-diagram-actions');
      existingBar?.remove();

      const svgEl = box.querySelector('svg');
      if (!svgEl) return;
      const svgMarkup = svgEl.outerHTML;
      if (!firstSvg) firstSvg = svgMarkup;

      const suffix = diagrams.length > 1 ? `_${idx + 1}` : '';
      const fileBase = `${baseName}${suffix}`;

      const bar = document.createElement('div');
      bar.className = 'mdtopo-diagram-actions';

      const zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'mdtopo-diagram-btn';
      zoomBtn.textContent = '查看大图';
      zoomBtn.onclick = () => {
        setLightboxSvg(svgMarkup);
        setLightboxZoom(1);
      };

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'mdtopo-diagram-btn';
      copyBtn.textContent = '复制 SVG';
      copyBtn.onclick = async () => {
        const ok = await copyTextWithFallback(svgMarkup);
        if (ok) {
          copyBtn.textContent = '已复制 ✓';
          setTimeout(() => {
            copyBtn.textContent = '复制 SVG';
          }, 1200);
        }
      };

      const svgBtn = document.createElement('button');
      svgBtn.type = 'button';
      svgBtn.className = 'mdtopo-diagram-btn';
      svgBtn.textContent = '导出 SVG';
      svgBtn.onclick = () => downloadSvgString(svgMarkup, fileBase);

      const pngBtn = document.createElement('button');
      pngBtn.type = 'button';
      pngBtn.className = 'mdtopo-diagram-btn';
      pngBtn.textContent = '导出 PNG';
      pngBtn.onclick = async () => {
        try {
          await downloadPngFromSvg(svgMarkup, fileBase, theme);
        } catch (err) {
          alert(err instanceof Error ? err.message : String(err));
        }
      };

      bar.appendChild(zoomBtn);
      bar.appendChild(copyBtn);
      bar.appendChild(svgBtn);
      bar.appendChild(pngBtn);
      box.appendChild(bar);
    });

    onRenderStateChange({ svg: firstSvg, error: null });
  }, [rendered, docName, theme, onRenderStateChange]);

  // Close Lightbox on Escape
  useEffect(() => {
    if (!lightboxSvg) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSvg(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSvg]);

  return (
    <section
      className={`flex-1 min-w-0 relative flex flex-col overflow-hidden ${
        theme === 'dark' ? 'bg-slate-950' : 'bg-slate-100'
      }`}
    >
      {/* Top-left floating quick collapse/expand left workbench button */}
      <button
        type="button"
        onClick={onToggleFocusPreview}
        className="absolute left-3.5 top-3.5 z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 shadow-sm cursor-pointer transition-colors"
        title={focusPreview ? '展开左侧编辑与对话区 (Esc)' : '收起左侧，专注看大图'}
      >
        {focusPreview ? (
          <>
            <Minimize2 className="w-3.5 h-3.5" />
            <span>展开左侧</span>
          </>
        ) : (
          <>
            <Maximize2 className="w-3.5 h-3.5" />
            <span>收起左侧看大图</span>
          </>
        )}
      </button>

      {/* Main Canvas Viewport */}
      <div
        ref={viewportRef}
        onWheel={(e) => {
          if (rendered.kind !== 'dsl') return;
          if (e.ctrlKey || e.metaKey || focusPreview) {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.12 : -0.12;
            setZoom((z) =>
              Math.min(3, Math.max(0.25, Math.round((z + delta) * 100) / 100))
            );
          }
        }}
        onPointerDown={(e) => {
          if (rendered.kind !== 'dsl' || e.button !== 0) return;
          setIsPanning(true);
          panStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: pan.x,
            panY: pan.y,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!isPanning || !panStartRef.current) return;
          const dx = e.clientX - panStartRef.current.x;
          const dy = e.clientY - panStartRef.current.y;
          setPan({
            x: panStartRef.current.panX + dx,
            y: panStartRef.current.panY + dy,
          });
        }}
        onPointerUp={(e) => {
          if (!isPanning) return;
          setIsPanning(false);
          panStartRef.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          setIsPanning(false);
          panStartRef.current = null;
        }}
        className={`flex-1 overflow-auto p-6 pt-14 ${
          rendered.kind === 'dsl'
            ? isPanning
              ? 'cursor-grabbing select-none'
              : 'cursor-grab'
            : ''
        }`}
      >
        {rendered.kind === 'markdown' ? (
          <div
            ref={mdContainerRef}
            className="markdown-doc"
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        ) : rendered.svg ? (
          <div className="min-h-full min-w-full flex items-start justify-center">
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'top center',
              }}
              className={isPanning ? '' : 'transition-transform duration-100'}
              dangerouslySetInnerHTML={{ __html: rendered.svg }}
            />
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-slate-400">
            {rendered.error ? '源码存在语法错误，请查看左侧错误提示' : '暂无可渲染内容'}
          </div>
        )}
      </div>

      {/* Bottom-right Zoom & Fit controls for TOPO mode */}
      {mode === 'dsl' && (
        <div className="absolute right-4 bottom-4 z-20 flex items-center gap-1 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur shadow-sm">
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 px-1.5"
            title="按住画布可拖拽平移；Ctrl+滚轮（或大图模式直接滚轮）缩放"
          >
            <Move className="w-3 h-3" />
            拖拽/缩放
          </span>
          <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={fitToScreen}
            className="inline-flex items-center gap-1 px-1.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
            title="自动缩放以完整显示整张拓扑图"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>适应</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100))
            }
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="缩小"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono w-11 text-center text-slate-700 dark:text-slate-200">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(3, Math.round((z + 0.15) * 100) / 100))
            }
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="放大"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="重置为 100% 并居中"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Fullscreen Lightbox modal for Markdown embedded diagrams */}
      {lightboxSvg && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-xs p-5"
          onClick={() => setLightboxSvg(null)}
        >
          <div
            className="flex items-center justify-between pb-3 text-white text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="font-medium">大图预览（滚轮缩放 · Esc 关闭）</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setLightboxZoom((z) => Math.max(0.4, Math.round((z - 0.2) * 100) / 100))
                }
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                -
              </button>
              <span className="font-mono w-12 text-center">
                {Math.round(lightboxZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setLightboxZoom((z) => Math.min(3, Math.round((z + 0.2) * 100) / 100))
                }
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setLightboxZoom(1)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                1:1
              </button>
              <button
                type="button"
                onClick={() => setLightboxSvg(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div
            className="flex-1 overflow-auto rounded-2xl bg-white dark:bg-slate-900 p-6 flex items-start justify-center"
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.15 : -0.15;
              setLightboxZoom((z) =>
                Math.min(3, Math.max(0.4, Math.round((z + delta) * 100) / 100))
              );
            }}
          >
            <div
              style={{
                transform: `scale(${lightboxZoom})`,
                transformOrigin: 'top center',
              }}
              dangerouslySetInnerHTML={{ __html: lightboxSvg }}
            />
          </div>
        </div>
      )}
    </section>
  );
};
