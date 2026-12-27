import { useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import MermaidDiagram from './MermaidDiagram.jsx'

// Renders the assistant's answer as Markdown (headings, lists, tables, code...).
// ```mermaid blocks become real diagrams once the answer has finished streaming.
export default function Markdown({ text, streaming }) {
  // useMemo keeps the same `components` object between renders. Without it,
  // React would see "new" components on every token and redraw diagrams constantly.
  const components = useMemo(
    () => ({
      pre: ({ children }) => <CodeBlock streaming={streaming}>{children}</CodeBlock>,
      a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
    }),
    [streaming],
  )

  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
}

// react-markdown turns a fenced code block into <pre><code className="language-xxx">.
// We take over the <pre> so we can add a language label, or draw Mermaid diagrams.
function CodeBlock({ children, streaming }) {
  const codeElement = Array.isArray(children) ? children[0] : children
  const className = codeElement?.props?.className || ''
  const language = /language-(\S+)/.exec(className)?.[1] || ''
  const code = String(codeElement?.props?.children ?? '').replace(/\n$/, '')

  if (language === 'mermaid') {
    // While the answer is still streaming the diagram code is incomplete,
    // so show the raw code and only draw the diagram at the end.
    if (streaming) {
      return (
        <div className="code-block">
          <div className="code-lang">mermaid · drawing when the answer is complete…</div>
          <pre>
            <code>{code}</code>
          </pre>
        </div>
      )
    }
    return <MermaidDiagram code={code} />
  }

  return (
    <div className="code-block">
      {language && <div className="code-lang">{language}</div>}
      <pre>{children}</pre>
    </div>
  )
}
