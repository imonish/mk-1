// One chat message, as a row: avatar, name, then the text. The chat list draws a line between rows.
// MK-1's rows also have a "Thought for N seconds" line you can open, and copy / regenerate buttons.
// Pictures show above your text; pictures and videos MK-1 made show with a download button.
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ChevronRight, Copy, Download, RefreshCw } from 'lucide-react';
import type { Media, Message, ModelInfo } from '../api';
import Markdown from './Markdown';
import { AiAvatar, UserAvatar } from './Logo';

const plural = (n: number) => `${n} second${n === 1 ? '' : 's'}`;

// The size to draw a picture or video at (CSS px), keeping its shape. Narrow screens shrink it further.
function fit(m: Media, maxWidth: number, maxHeight: number) {
  if (!m.width || !m.height) return undefined;
  const scale = Math.min(1, maxWidth / m.width, maxHeight / m.height);
  return { width: Math.round(m.width * scale), height: Math.round(m.height * scale) };
}

function MediaView({ m, mine, prompt }: { m: Media; mine: boolean; prompt?: string }) {
  const box = fit(m, mine ? 320 : 512, mine ? 192 : 512);
  if (m.kind === 'video') {
    return (
      <video src={m.url} controls playsInline preload="metadata" width={box?.width} height={box?.height}
        aria-label={prompt ? `Video: ${prompt}` : 'Video MK-1 made'}
        className={`block h-auto max-w-full rounded-xl border border-line bg-black ${box ? '' : 'aspect-video w-full sm:w-[512px]'}`} />
    );
  }
  const alt = mine ? 'Your picture' : prompt ? `Picture: ${prompt}` : 'Picture MK-1 made';
  return (
    <a href={m.url} target="_blank" rel="noreferrer" title="Open full size"
      className="block w-fit max-w-full overflow-hidden rounded-xl border border-line bg-raised">
      <img src={m.url} alt={alt} width={box?.width} height={box?.height} loading="lazy" decoding="async"
        className={`block h-auto max-w-full ${box ? '' : mine ? 'max-h-48' : 'max-h-[512px]'}`} />
    </a>
  );
}

function Thinking({ text, seconds, live, status, made }: { text: string; seconds?: number; live: boolean; status?: string; made?: boolean }) {
  const [open, setOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // Still in the free server's queue: the model hasn't started thinking yet
  const waiting = live && !text && !!status;

  // While MK-1 waits or thinks, count the seconds out loud instead of pulsing.
  // The count starts again when the thinking itself starts.
  useEffect(() => {
    if (!live) return;
    const start = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(id);
  }, [live, waiting]);

  // After thinking ends the server sends the exact time; until then, use our own count.
  // AI Image / AI Video: "Made in N seconds", and the text is the prompt it used.
  const done = plural(seconds ?? Math.max(1, elapsed));
  const label = waiting
    ? (elapsed < 1 ? status : `${status} · ${elapsed}s`)
    : made
      ? (live ? (elapsed < 1 ? 'Creating' : `Creating · ${elapsed}s`) : `Made in ${done}`)
      : live ? (elapsed < 1 ? 'Thinking' : `Thinking for ${plural(elapsed)}`) : `Thought for ${done}`;

  if (made && !text && !live) return <p className="mb-3 text-[13px] text-ink-3">{label}</p>;
  return (
    <div className="mb-3">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="tx -ml-1 flex items-center gap-1 rounded-md px-1 py-0.5 text-[13px] text-ink-3 hover:text-ink-2">
        {label}
        <ChevronRight size={14} className={`tx ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && text && (
        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
          className="mt-2 whitespace-pre-wrap border-l border-line-strong pl-4 text-[13.5px] leading-relaxed text-ink-3">
          {made && <span className="font-medium text-ink-2">Prompt: </span>}
          {text}
        </motion.p>
      )}
    </div>
  );
}

interface Props {
  message: Message;
  userName: string; // shown on your own rows
  streaming?: boolean; // this is the answer currently being written
  isLast?: boolean;
  onRegenerate?: () => void;
  modelName?: string; // answers: the model that wrote it
  kind?: ModelInfo['kind']; // answers: the kind of model that wrote it
}

export default function MessageView({ message, userName, streaming, isLast, onRegenerate, modelName, kind }: Props) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const mine = message.role === 'user';
  const iconBtn = 'tx press grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ink';
  const files = message.attachments ?? [];
  const madeFiles = files.filter((f) => f.kind !== 'upload');
  const made = !mine && (kind === 'image' || kind === 'video' || madeFiles.length > 0);
  const translated = !mine && kind === 'translate'; // shown as plain text, line breaks kept

  return (
    <motion.article initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
      aria-label={mine ? 'Your message' : 'MK-1'} className="group flex gap-3 py-6 sm:gap-4">
      {mine ? <UserAvatar name={userName} /> : <AiAvatar />}
      <div className="min-w-0 flex-1">
        <p className="flex h-7 items-center gap-1.5 text-sm font-medium text-ink">
          {mine ? userName : 'MK-1'}
          {!mine && modelName && <span className="text-xs font-normal text-ink-3">· {modelName}</span>}
        </p>

        {mine ? (
          <>
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {files.map((f) => <MediaView key={f.id} m={f} mine />)}
              </div>
            )}
            {message.content && (
              <p className="mt-1 whitespace-pre-wrap text-[15px] leading-[1.75] text-ink">{message.content}</p>
            )}
          </>
        ) : (
          <div className="mt-1">
            {translated ? (
              streaming && !message.content ? <Thinking text="" live status={message.status} />
                : message.thinking ? <p className="mb-2 text-[13px] text-ink-3">{message.thinking}</p> : null
            ) : (message.thinking || streaming || (made && !message.content)) && (
              <Thinking text={message.thinking ?? ''} seconds={message.thinkSeconds} made={made}
                live={!!streaming && !message.content}
                status={streaming ? message.status : undefined} />
            )}
            {madeFiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {madeFiles.map((f) => <MediaView key={f.id} m={f} mine={false} prompt={message.thinking} />)}
              </div>
            )}
            {message.content && (translated ? (
              <p className={`whitespace-pre-wrap text-[15px] leading-[1.75] text-ink ${streaming ? 'caret' : ''}`}>{message.content}</p>
            ) : (
              <div className={streaming ? 'caret' : ''}>
                <Markdown text={message.content} />
              </div>
            ))}
            {!streaming && (message.content || madeFiles.length > 0) && (
              <div className={`tx mt-2 -ml-1.5 flex gap-0.5 ${isLast ? '' : 'md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100'}`}>
                {madeFiles.map((f) => (
                  <a key={f.id} href={f.url} download aria-label={f.kind === 'video' ? 'Download video' : 'Download picture'}
                    title="Download" className={iconBtn}>
                    <Download size={16} />
                  </a>
                ))}
                {message.content && (
                  <button type="button" onClick={copy} aria-label={copied ? 'Copied' : 'Copy answer'} title="Copy" className={iconBtn}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                )}
                {isLast && onRegenerate && (
                  <button type="button" onClick={onRegenerate} aria-label="Regenerate answer" title="Regenerate" className={iconBtn}>
                    <RefreshCw size={16} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </motion.article>
  );
}
