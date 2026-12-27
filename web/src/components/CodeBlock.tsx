// A code block with its language and a copy button. Colours follow the theme.
import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface Props {
  code: string;
  lang?: string;
  note?: string; // small status next to the language, e.g. "drawing diagram"
  children?: ReactNode; // highlighted version of `code`
}

export default function CodeBlock({ code, lang, note, children }: Props) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="codeblock overflow-hidden rounded-xl">
      <div className="code-head flex h-9 items-center justify-between pl-4 pr-1.5 text-xs text-ink-3">
        <span className="font-mono">
          {lang || 'text'}
          {note && <span className="ml-2 font-sans">{note}</span>}
        </span>
        <button type="button" onClick={copy} aria-label="Copy code"
          className="tx flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-raised hover:text-ink">
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3"><code>{children ?? code}</code></pre>
    </div>
  );
}
