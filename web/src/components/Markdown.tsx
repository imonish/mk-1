// Renders AI answers: markdown + tables + highlighted code + mermaid diagrams.
import { isValidElement, memo, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import CodeBlock from './CodeBlock';
import Mermaid from './Mermaid';

// Turn highlighted React children back into plain text (needed for the copy button).
function plainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return '';
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={{
          // Block code arrives as <pre><code class="language-x">. We take over the <pre>.
          pre({ children }) {
            const child = Array.isArray(children) ? children[0] : children;
            if (!isValidElement<{ className?: string; children?: ReactNode }>(child)) return <pre>{children}</pre>;
            const lang = /language-([\w-]+)/.exec(child.props.className ?? '')?.[1];
            const raw = plainText(child.props.children).replace(/\n$/, '');
            if (lang === 'mermaid') return <Mermaid code={raw} />;
            return <CodeBlock code={raw} lang={lang}>{child.props.children}</CodeBlock>;
          },
          table: ({ children }) => <div className="table-wrap"><table>{children}</table></div>,
          a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export default memo(Markdown);
