import React, { useRef, useState } from 'react';
import { Bot, ImagePlus, Send, Settings2, Sparkles, Square, X } from 'lucide-react';
import type { DocMode, ImageAttachment, PublicModel } from '../types';

interface PromptComposerProps {
  docName: string;
  mode: DocMode;
  models: PublicModel[];
  selectedProviderId: number | null;
  includeCurrentSource: boolean;
  autoPolish: boolean;
  isGenerating: boolean;
  isAdmin: boolean;
  onSelectProvider: (id: number) => void;
  onToggleIncludeCurrentSource: (val: boolean) => void;
  onToggleAutoPolish: (val: boolean) => void;
  onSendPrompt: (prompt: string, images: ImageAttachment[]) => void;
  onStop: () => void;
  onOpenAdmin: () => void;
}

const MAX_IMAGES = 4;
const MAX_EDGE_PX = 1600;

async function readAndCompressImage(file: File): Promise<ImageAttachment> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`读取图片 ${file.name} 失败`));
    reader.readAsDataURL(file);
  });

  // Resize large images via Canvas so uploads stay snappy while keeping diagram text crisp
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片解码失败'));
      el.src = rawDataUrl;
    });

    const maxDim = Math.max(img.width, img.height);
    if (maxDim <= MAX_EDGE_PX && file.size <= 1.5 * 1024 * 1024) {
      return {
        id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name || 'image.png',
        dataUrl: rawDataUrl,
      };
    }

    const scale = maxDim > MAX_EDGE_PX ? MAX_EDGE_PX / maxDim : 1;
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const compressed = canvas.toDataURL('image/jpeg', 0.86);
      return {
        id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name || 'image.jpg',
        dataUrl: compressed,
      };
    }
  } catch {
    // Fall back to original dataUrl if canvas fails
  }

  return {
    id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name || 'image.png',
    dataUrl: rawDataUrl,
  };
}

export const PromptComposer: React.FC<PromptComposerProps> = ({
  docName,
  mode,
  models,
  selectedProviderId,
  includeCurrentSource,
  autoPolish,
  isGenerating,
  isAdmin,
  onSelectProvider,
  onToggleIncludeCurrentSource,
  onToggleAutoPolish,
  onSendPrompt,
  onStop,
  onOpenAdmin,
}) => {
  const [input, setInput] = useState('');
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const hasModels = models.length > 0;
  const activeModelId =
    selectedProviderId && models.some((m) => m.id === selectedProviderId)
      ? selectedProviderId
      : (models.find((m) => m.isDefault)?.id ?? models[0]?.id ?? '');

  const addImageFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (incoming.length === 0) return;

    const remaining = Math.max(0, MAX_IMAGES - images.length);
    if (remaining === 0) {
      alert(`单次最多附加 ${MAX_IMAGES} 张参考图片`);
      return;
    }

    const toAdd = incoming.slice(0, remaining);
    const results: ImageAttachment[] = [];
    for (const file of toAdd) {
      try {
        results.push(await readAndCompressImage(file));
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
      }
    }
    if (results.length > 0) {
      setImages((prev) => [...prev, ...results].slice(0, MAX_IMAGES));
    }
  };

  const handleSubmit = () => {
    const trimmed = input.trim();
    if ((!trimmed && images.length === 0) || isGenerating || !hasModels) return;
    const sendingImages = images;
    setInput('');
    setImages([]);
    onSendPrompt(trimmed, sendingImages);
  };

  return (
    <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/95 px-3 py-2.5">
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepthRef.current += 1;
          setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepthRef.current -= 1;
          if (dragDepthRef.current <= 0) {
            dragDepthRef.current = 0;
            setIsDragging(false);
          }
        }}
        onDrop={async (e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setIsDragging(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            await addImageFiles(e.dataTransfer.files);
          }
        }}
        className={`relative rounded-2xl border bg-white dark:bg-slate-800/90 shadow-xs transition-colors overflow-hidden ${
          isDragging
            ? 'border-blue-500 ring-2 ring-blue-500/25'
            : 'border-slate-200 dark:border-slate-700 focus-within:border-blue-500 dark:focus-within:border-blue-500'
        }`}
      >
        {/* Drag-over overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-blue-50/90 dark:bg-blue-950/85 border-2 border-dashed border-blue-500 rounded-2xl pointer-events-none">
            <div className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-200">
              <ImagePlus className="w-5 h-5" />
              <span>松开即可添加参考图片（最多 {MAX_IMAGES} 张）</span>
            </div>
          </div>
        )}

        {/* Attached image thumbnails */}
        {images.length > 0 && (
          <div className="px-3.5 pt-2.5 flex flex-wrap gap-2">
            {images.map((img) => (
              <div
                key={img.id}
                className="relative group w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-600 bg-slate-100 dark:bg-slate-900 shrink-0"
                title={img.name}
              >
                <img
                  src={img.dataUrl}
                  alt={img.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setImages((prev) => prev.filter((item) => item.id !== img.id))
                  }
                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                  title="移除图片"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={async (e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            const pastedFiles: File[] = [];
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) pastedFiles.push(file);
              }
            }
            if (pastedFiles.length > 0) {
              e.preventDefault();
              await addImageFiles(pastedFiles);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          rows={4}
          placeholder={
            !hasModels
              ? '管理员尚未配置可用模型，暂无法发送…'
              : includeCurrentSource
                ? `针对「${docName}」描述修改需求，或拖入 / Ctrl+V 粘贴参考图…（Enter 发送）`
                : `针对「${docName}」从零生成${mode === 'markdown' ? ' Markdown 文档' : '拓扑图'}，或拖入参考图…（Enter 发送）`
          }
          className="w-full min-h-[96px] max-h-[200px] resize-y px-3.5 pt-3 pb-2 text-sm leading-relaxed bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
        />

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await addImageFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* Bottom toolbar: Antigravity / Codex style model picker + image attach + send */}
        <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            {/* Model selector */}
            <div className="flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              {hasModels ? (
                <select
                  value={activeModelId}
                  onChange={(e) => onSelectProvider(Number(e.target.value))}
                  disabled={isGenerating}
                  className="text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 px-2 py-1 focus:outline-none focus:border-blue-500 cursor-pointer"
                  title="选择后台已配置的大模型"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.providerName})
                      {m.isDefault ? ' · 默认' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <span>暂无可用模型</span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 hover:bg-amber-200 cursor-pointer"
                    >
                      <Settings2 className="w-3 h-3" />
                      去后台配置
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Attach reference image button */}
            <button
              type="button"
              disabled={isGenerating || images.length >= MAX_IMAGES}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="上传参考图片（也支持直接拖拽或 Ctrl+V 粘贴）"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>参考图{images.length > 0 ? ` (${images.length}/${MAX_IMAGES})` : ''}</span>
            </button>

            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCurrentSource}
                onChange={(e) => onToggleIncludeCurrentSource(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>附带当前源码</span>
            </label>

            {mode === 'dsl' && (
              <label
                className="flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 cursor-pointer select-none font-medium"
                title="生成初稿后自动把渲染成品图与几何体检报告回传给模型，再做一轮视觉审图与排版美化"
              >
                <input
                  type="checkbox"
                  checked={autoPolish}
                  onChange={(e) => onToggleAutoPolish(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <Sparkles className="w-3 h-3" />
                <span>审图自优化</span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[11px] text-slate-400">
              支持拖图 / Ctrl+V 贴图
            </span>
            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-medium cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                停止
              </button>
            ) : (
              <button
                type="button"
                disabled={(!input.trim() && images.length === 0) || !hasModels}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-medium cursor-pointer disabled:cursor-not-allowed shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                发送
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
