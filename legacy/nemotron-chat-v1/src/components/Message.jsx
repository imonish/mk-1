import { memo } from 'react'
import Markdown from './Markdown.jsx'

// One chat bubble. `memo` means a bubble only re-renders when its own
// message changes, not every time a new token arrives for another message.
function Message({ message }) {
  const { role, content, thinking, error, streaming, stopped } = message

  if (role === 'user') {
    return (
      <div className="row user">
        <div className="bubble user">{content}</div>
      </div>
    )
  }

  const waitingForFirstToken = streaming && !content && !thinking

  return (
    <div className="row assistant">
      <div className="bubble assistant">
        {/* Reasoning tokens, in a grey box that starts collapsed */}
        {thinking && (
          <details className="thinking">
            <summary>
              Thinking…
              {streaming && !content && <span className="live-dot" aria-label="still thinking" />}
            </summary>
            <div className="thinking-text">{thinking}</div>
          </details>
        )}

        {waitingForFirstToken && <LoadingDots />}

        {content && <Markdown text={content} streaming={streaming} />}

        {error && (
          <div className="error-text" role="alert">
            {error}
          </div>
        )}

        {stopped && <div className="note">Stopped.</div>}
      </div>
    </div>
  )
}

function LoadingDots() {
  return (
    <div className="dots" aria-label="Waiting for the model">
      <span />
      <span />
      <span />
    </div>
  )
}

export default memo(Message)
