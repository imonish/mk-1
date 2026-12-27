import { useEffect, useRef, useState } from 'react'
import { getHealth, streamChat } from './api.js'
import Message from './components/Message.jsx'
import ChatInput from './components/ChatInput.jsx'

// Shown on the empty screen; click one to send it.
const EXAMPLE_PROMPTS = [
  'Explain the difference between a process and a thread, with a short Python example.',
  'Show me the folder structure of a typical FastAPI + React project as a diagram.',
  'Draw a flowchart of a user login process, including the "forgot password" path.',
]

// A simple counter to give every message a unique id (React needs keys for lists).
let nextId = 1

export default function App() {
  // Each message: { id, role: 'user' | 'assistant', content, thinking, error, streaming, stopped }
  const [messages, setMessages] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [model, setModel] = useState('')
  const [backendOffline, setBackendOffline] = useState(false)

  const abortRef = useRef(null) // lets us stop the current request
  const listRef = useRef(null) // the scrollable message list
  const stickToBottom = useRef(true) // auto-scroll only if the user hasn't scrolled up

  // Ask the backend which model it uses (shown in the top bar).
  function refreshHealth() {
    getHealth()
      .then((data) => {
        setModel(data.model)
        setBackendOffline(false)
      })
      .catch(() => setBackendOffline(true))
  }

  useEffect(refreshHealth, [])

  // Keep the newest message in view while the answer streams in.
  useEffect(() => {
    const list = listRef.current
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight
  }, [messages])

  function handleScroll() {
    const list = listRef.current
    stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80
  }

  // Change one message. `getChanges` receives the old message and returns the fields to update.
  function updateMessage(id, getChanges) {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...getChanges(m) } : m)))
  }

  async function sendMessage(text) {
    const content = text.trim()
    if (!content || isLoading) return
    if (!model) refreshHealth() // backend may have started after the page loaded

    const userMessage = { id: nextId++, role: 'user', content }
    const assistantId = nextId++
    const assistantMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: '',
      error: '',
      streaming: true,
      stopped: false,
    }

    // The full conversation goes with every request. We skip empty/failed
    // replies and send only role + content (never the "thinking" text).
    const history = [...messages, userMessage]
      .filter((m) => m.content)
      .map(({ role, content }) => ({ role, content }))

    setMessages((prev) => [...prev, userMessage, assistantMessage])
    setIsLoading(true)
    stickToBottom.current = true

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await streamChat(
        history,
        (event) => {
          if (event.type === 'thinking') {
            updateMessage(assistantId, (m) => ({ thinking: m.thinking + event.content }))
          } else if (event.type === 'answer') {
            updateMessage(assistantId, (m) => ({ content: m.content + event.content }))
          } else if (event.type === 'error') {
            updateMessage(assistantId, () => ({ error: event.content }))
          }
        },
        controller.signal,
      )
    } catch (err) {
      if (err.name === 'AbortError') {
        updateMessage(assistantId, () => ({ stopped: true }))
      } else {
        updateMessage(assistantId, () => ({ error: err.message }))
      }
    } finally {
      updateMessage(assistantId, (m) => ({
        streaming: false,
        error:
          m.error || (!m.content && !m.stopped ? 'The model returned an empty answer.' : ''),
      }))
      // Only reset if a newer request hasn't started in the meantime.
      if (abortRef.current === controller) {
        abortRef.current = null
        setIsLoading(false)
      }
    }
  }

  function stopAnswer() {
    abortRef.current?.abort()
  }

  function clearChat() {
    abortRef.current?.abort()
    abortRef.current = null
    setIsLoading(false)
    setMessages([])
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Nemotron Chat
        </div>
        <div className="model" title={model}>
          {backendOffline ? (
            <span className="offline">Backend offline: start it on port 8000</span>
          ) : (
            model || 'Connecting…'
          )}
        </div>
        <button className="btn ghost" onClick={clearChat} disabled={messages.length === 0}>
          Clear chat
        </button>
      </header>

      <main className="messages" ref={listRef} onScroll={handleScroll}>
        <div className="messages-inner">
          {messages.length === 0 ? (
            <div className="empty">
              <h1>What do you want to test?</h1>
              <p>Ask anything, or try one of these:</p>
              <div className="examples">
                {EXAMPLE_PROMPTS.map((prompt) => (
                  <button key={prompt} className="example" onClick={() => sendMessage(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => <Message key={message.id} message={message} />)
          )}
        </div>
      </main>

      <ChatInput onSend={sendMessage} onStop={stopAnswer} isLoading={isLoading} />
    </div>
  )
}
