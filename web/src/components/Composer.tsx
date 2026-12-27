// The message box, shaped like the input card in the recording.
// Auto-growing; Enter sends, Shift+Enter adds a line; Send turns into Stop while MK-1 answers.
// In a chat (not on the landing page) a picture can be added: the button, paste, or drop.
import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import { ArrowUp, ImagePlus, LoaderCircle, Square, X } from 'lucide-react';
import type { ModelInfo, Usage } from '../api';
import { firstPicture, PICTURE_ACCEPT } from '../lib/pictures';
import LanguagePicker from './LanguagePicker';
import ModelPicker from './ModelPicker';

// A picture added to the message being written
export interface ComposerPicture {
  preview: string; // local address of the picture, for the thumbnail
  status: 'uploading' | 'ready' | 'error';
  error?: string;
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop?: () => void;
  generating?: boolean;
  large?: boolean; // taller version for the empty state and the landing page
  usage?: Usage | null; // shows the counter under the box
  showNotice?: boolean; // the "free NVIDIA trial" line
  autoFocus?: boolean;
  models: ModelInfo[]; // the model picker, bottom left
  model: ModelInfo;
  onModelChange: (id: string) => void;
  target?: string; // Translation: the language to translate into
  onTargetChange?: (code: string) => void;
  picture?: ComposerPicture | null;
  onPickPicture?: (file: File) => void; // given = the add-picture button shows
  onRemovePicture?: () => void;
}

// canAdd: the add-picture button is there (not on the landing page)
function placeholder(model: ModelInfo, withPicture: boolean, canAdd: boolean) {
  if (model.kind === 'translate') return withPicture ? 'Send to translate the text in your picture' : 'Type or paste text to translate';
  if (model.kind === 'image') {
    if (withPicture) return 'Say what to change, or send it as it is';
    return canAdd ? 'Describe a picture, or add one to change' : 'Describe a picture to create';
  }
  if (model.kind === 'video') {
    if (withPicture) return 'Say how it should move';
    return canAdd ? 'Describe a video, or add a picture to animate' : 'Describe a video to make';
  }
  if (withPicture) return 'Ask about this picture';
  return model.id === 'coding' ? 'Ask about code, or paste some to fix or test' : 'Ask MK-1 anything';
}

export default function Composer({
  value, onChange, onSend, onStop, generating, large, usage, showNotice = true, autoFocus, models, model, onModelChange,
  target, onTargetChange, picture, onPickPicture, onRemovePicture,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  // Grow with the text, up to a limit
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 220) + 'px';
  }, [value, large]);

  const left = usage ? Math.max(0, usage.limit - usage.used) : null;
  const pictureReady = picture?.status === 'ready';
  // A picture still on its way (or one that failed) holds the message back
  const canSend = (!!value.trim() || pictureReady) && !generating && (!picture || pictureReady);

  // Dropping a picture on the box adds it
  const dropProps = onPickPicture ? {
    onDragOver: (e: ReactDragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: (e: ReactDragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (e: ReactDragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setDragging(false);
      const file = firstPicture(e.dataTransfer.files);
      if (file) onPickPicture(file);
    },
  } : {};

  return (
    <div className="w-full">
      <div {...dropProps}
        className={`glass tx rounded-[20px] shadow-[var(--shadow-md)] focus-within:border-accent/50 ${dragging ? 'border-accent ring-2 ring-accent/30' : ''}`}>
        {picture && (
          <div className="px-3 pt-3 sm:px-4">
            <div className="relative inline-block">
              <img src={picture.preview} alt="Picture to send"
                className={`block h-16 w-16 rounded-xl border border-line object-cover ${picture.status === 'error' ? 'opacity-50' : ''}`} />
              {picture.status === 'uploading' && (
                <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-white">
                  <LoaderCircle size={18} className="animate-spin" aria-hidden />
                </div>
              )}
              <button type="button" onClick={onRemovePicture} aria-label="Remove picture" title="Remove picture"
                className="tx press absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-[var(--shadow-sm)] hover:text-ink">
                <X size={13} strokeWidth={2} />
              </button>
            </div>
            <p className="sr-only" aria-live="polite">
              {picture.status === 'uploading' ? 'Adding your picture' : picture.status === 'ready' ? 'Picture added' : ''}
            </p>
            {picture.status === 'error' && (
              <p role="alert" className="mt-1.5 text-xs leading-snug text-danger">{picture.error}</p>
            )}
          </div>
        )}
        <textarea
          ref={ref}
          value={value}
          rows={large ? 2 : 1}
          autoFocus={autoFocus}
          aria-label="Message MK-1"
          placeholder={placeholder(model, !!picture, !!onPickPicture)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          onPaste={onPickPicture ? (e) => {
            // A copied picture or screenshot (but plain text pastes as text)
            const file = firstPicture(e.clipboardData.files);
            if (file && !e.clipboardData.getData('text/plain')) {
              e.preventDefault();
              onPickPicture(file);
            }
          } : undefined}
          className="block w-full resize-none bg-transparent px-4 pt-3.5 text-base leading-relaxed text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none sm:px-5"
        />
        <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1 sm:px-4">
          <div className="flex min-w-0 items-center gap-0.5">
            {onPickPicture && (
              <>
                <button type="button" onClick={() => fileRef.current?.click()} aria-label="Add a picture" title="Add a picture"
                  className="tx grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink">
                  <ImagePlus size={17} strokeWidth={1.75} />
                </button>
                <input ref={fileRef} type="file" accept={PICTURE_ACCEPT} hidden tabIndex={-1}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = ''; // the same file can be picked again
                    if (file) onPickPicture(file);
                  }} />
              </>
            )}
            <ModelPicker models={models} value={model} onChange={onModelChange} />
            {model.kind === 'translate' && model.languages?.length && onTargetChange ? (
              <LanguagePicker languages={model.languages} value={target ?? 'en'} onChange={onTargetChange} />
            ) : null}
          </div>
          {generating ? (
            <button type="button" onClick={onStop} aria-label="Stop generating"
              className="tx press grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-on-primary hover:opacity-90">
              <Square size={12} fill="currentColor" />
            </button>
          ) : (
            <button type="button" onClick={onSend} disabled={!canSend} aria-label="Send message"
              className={`tx press grid h-8 w-8 shrink-0 place-items-center rounded-full ${canSend ? 'bg-accent text-on-accent hover:opacity-90' : 'bg-line-strong text-on-accent'}`}>
              <ArrowUp size={17} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {showNotice && (
        <p className="mt-3 px-2 text-center text-xs leading-snug text-ink-3">
          MK-1 runs on a free NVIDIA trial API. Chats may be logged. Don't share passwords or private information.
        </p>
      )}
      {usage && (
        <p className="mt-1 text-center text-xs tabular-nums text-ink-3" aria-live="polite">
          <span className={left === 0 ? 'text-danger' : left !== null && left <= 5 ? 'text-warn' : ''}>
            {left} / {usage.limit} messages left today
          </span>{' '}
          · resets at {usage.resetsAt}
        </p>
      )}
    </div>
  );
}
