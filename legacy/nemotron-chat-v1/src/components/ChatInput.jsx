import { useEffect, useRef, useState } from 'react'

// The text box + Send/Stop button at the bottom of the screen.
export default function ChatInput({ onSend, onStop, isLoading }) {
  const [text, setText] = useState('')
  const textareaRef = useRef(null)

  // Let the text box grow with its content (CSS caps the height).
  useEffect(() => {
    const el = textareaRef.current
    el.style.height = 'auto'
    const borders = el.offsetHeight - el.clientHeight
    el.style.height = `${el.scrollHeight + borders}px`
  }, [text])

  function submit() {
    if (!text.trim() || isLoading) return
    onSend(text)
    setText('')
  }

  function handleKeyDown(event) {
    // Enter sends, Shift+Enter adds a new line.
    // (isComposing: don't send while typing with an IME, e.g. Chinese/Japanese input.)
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <div className="composer-wrap">
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Send a message"
          aria-label="Message"
          autoFocus
        />
        {isLoading ? (
          <button type="button" className="btn stop" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="btn send" disabled={!text.trim()}>
            Send
          </button>
        )}
      </form>
      <div className="composer-hint">Enter to send · Shift+Enter for a new line</div>
    </div>
  )
}
