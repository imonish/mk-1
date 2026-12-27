// Renders ```mermaid blocks as diagrams in the site's own colours.
// Shows the raw code while the answer is still streaming, and if the diagram is invalid.
// Mermaid is large, so it is only downloaded when the first diagram appears.
import { useEffect, useId, useState } from 'react';
import { useSettings } from '../hooks/useSettings';
import CodeBlock from './CodeBlock';

export default function Mermaid({ code }: { code: string }) {
  const { theme } = useSettings();
  const id = 'mmd' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Wait until the code stops changing (it grows while streaming) before drawing.
    const timer = setTimeout(async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        const css = getComputedStyle(document.documentElement);
        const v = (name: string) => css.getPropertyValue(name).trim();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: v('--font-sans') || 'system-ui',
          themeVariables: {
            fontSize: '14px',
            background: v('--diagram-node'),
            primaryColor: v('--diagram-node'),
            primaryTextColor: v('--ink'),
            primaryBorderColor: v('--diagram-border'),
            secondaryColor: v('--diagram-node'),
            tertiaryColor: v('--diagram-node'),
            lineColor: v('--diagram-line'),
            textColor: v('--ink'),
            edgeLabelBackground: v('--diagram-node'),
            clusterBkg: v('--diagram-node'),
            clusterBorder: v('--diagram-border'),
          },
        });
        const out = await mermaid.render(id, code.trim());
        if (!cancelled) {
          setSvg(out.svg);
          setFailed(false);
        }
      } catch {
        document.getElementById('d' + id)?.remove(); // mermaid leaves an error node behind
        if (!cancelled) setFailed(true);
      }
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, theme, id]);

  if (failed || !svg) return <CodeBlock code={code} lang="mermaid" note={failed ? 'could not draw this diagram' : 'drawing diagram'} />;
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface p-4" role="img" aria-label="Diagram">
      <div className="flex justify-center [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}
