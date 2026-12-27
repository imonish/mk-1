import { useEffect, useState } from 'react'

// Mermaid is a big library, so we only load it the first time a diagram
// appears (a "dynamic import"). After that the loaded copy is reused.
let mermaidPromise = null
function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'dark',
        securityLevel: 'strict', // treat the model's diagram text as untrusted
        suppressErrorRendering: true, // we show our own fallback instead
      })
      return mermaid
    })
  }
  return mermaidPromise
}

// Every diagram needs a unique HTML id.
let diagramCount = 0

// Draws a Mermaid diagram. If the code is invalid, shows the raw code instead.
export default function MermaidDiagram({ code }) {
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false // set if the component goes away before drawing finishes
    const id = `mermaid-diagram-${++diagramCount}`

    setSvg('')
    setFailed(false)

    async function draw() {
      try {
        const mermaid = await loadMermaid()
        await mermaid.parse(code) // throws if the diagram has a syntax error
        const result = await mermaid.render(id, code)
        if (!cancelled) setSvg(result.svg)
      } catch (err) {
        console.warn('Mermaid could not render this diagram, showing the code instead.', err)
        document.getElementById(`d${id}`)?.remove() // tidy up Mermaid's temporary element
        if (!cancelled) setFailed(true)
      }
    }

    draw()
    return () => {
      cancelled = true
    }
  }, [code])

  if (failed) {
    return (
      <div className="code-block">
        <div className="code-lang">mermaid · couldn't draw this diagram, showing the code</div>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    )
  }

  if (!svg) {
    return <div className="mermaid-diagram loading">Drawing diagram…</div>
  }

  // Mermaid gives us an SVG string; we insert it as HTML.
  return <div className="mermaid-diagram" dangerouslySetInnerHTML={{ __html: svg }} />
}
