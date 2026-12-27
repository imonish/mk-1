// api.js - small helpers for talking to our FastAPI backend.
//
// NOTE: there is NO API key in the frontend. The key lives only in
// backend/.env, and the backend talks to the model on our behalf.

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

/** GET /api/health -> { status: "ok", model: "..." } */
export async function getHealth() {
  const res = await fetch(`${API_BASE}/api/health`)
  if (!res.ok) throw new Error(`Health check failed (HTTP ${res.status})`)
  return res.json()
}

/**
 * POST /api/chat and read the streamed reply (Server-Sent Events).
 *
 * @param messages  the full conversation: [{ role: 'user' | 'assistant', content: '...' }]
 * @param onEvent   called for every event: { type: 'thinking' | 'answer' | 'error' | 'done', content }
 * @param signal    an AbortSignal, so the request can be stopped
 */
export async function streamChat(messages, onEvent, signal) {
  let res
  try {
    res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal,
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err // the user pressed Stop / Clear
    throw new Error(`Cannot reach the backend at ${API_BASE}. Is it running?`)
  }

  if (!res.ok) {
    throw new Error(`The backend returned an error (HTTP ${res.status}).`)
  }

  // Read the response body bit by bit as it arrives.
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      // Each SSE event ends with a blank line ("\n\n"). The last piece may be
      // an incomplete event, so we keep it in the buffer for the next round.
      const events = buffer.split('\n\n')
      buffer = events.pop()

      for (const event of events) {
        for (const line of event.split('\n')) {
          if (line.startsWith('data: ')) {
            onEvent(JSON.parse(line.slice('data: '.length)))
          }
        }
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('The connection to the backend was lost while receiving the answer.')
  }
}
