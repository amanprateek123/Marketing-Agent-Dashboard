'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, MessageCircle, Send, X } from 'lucide-react'
import { PlainErrorNote, plainFailure } from '@/components/campaign/PlainErrorNote'
import { serverMessage } from '@/components/performance-marketeer/shared'
import { askComparison } from '@/lib/api'
import { errorDetail } from '@/lib/plain-language'
import { SideBadge } from './CompareTable'

const STARTERS = [
  'Which campaign should I put more money into?',
  'Why is one getting cheaper clicks than the other?',
  'Which ads should I turn off?',
]

interface ComparisonChatProps {
  tenantId: string
  idA: string
  idB: string
  nameA: string
  nameB: string
}

/** Mount inside something keyed on both ids: a new pick then starts a new chat and drops any late answer. */
export function ComparisonChat({ tenantId, idA, idB, nameA, nameB }: ComparisonChatProps) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const launcher = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) box.current?.focus()
  }, [open])

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [open, turns, busy, error])

  function close() {
    setOpen(false)
    launcher.current?.focus()
  }

  async function send(text: string) {
    const question = text.trim()
    if (!question || busy) return
    setInput('')
    setError('')
    setBusy(true)
    setTurns([...turns, { role: 'user', content: question }])
    try {
      const { answer } = await askComparison(tenantId, { campaignIds: [idA, idB], question, history: turns })
      setTurns([...turns, { role: 'user', content: question }, { role: 'assistant', content: answer }])
    } catch (err) {
      // Hand the question back so it can be sent again.
      setTurns(turns)
      setInput(question)
      setError(plainFailure(
        errorDetail(err).startsWith('503')
          ? "The AI isn't available right now. Try again in a few minutes."
          : "We couldn't get an answer. Try again.",
        serverMessage(err),
      ))
    } finally {
      setBusy(false)
    }
  }

  // Portalled so no page container can clip it or change what it is fixed to.
  return createPortal(
    <div data-portal className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section
          role="dialog"
          aria-label="Ask about these two campaigns"
          className="card flex h-[560px] max-h-[calc(100dvh-7rem)] w-[calc(100vw-2rem)] flex-col overflow-hidden sm:w-[400px]"
          style={{ background: 'var(--surface)', boxShadow: '0 16px 48px rgba(15, 23, 42, 0.22)' }}
          onKeyDown={(e) => { if (e.key === 'Escape') close() }}
        >
          <header className="flex items-start gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--hairline-light)' }}>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Ask about these campaigns</h2>
              {([['A', nameA], ['B', nameB]] as const).map(([side, name]) => (
                <p key={side} className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-3)' }}>
                  <SideBadge side={side} />
                  <span className="truncate" title={name}>{name}</span>
                </p>
              ))}
            </div>
            <button type="button" className="btn btn-ghost shrink-0" style={{ padding: 8 }} onClick={close} aria-label="Close chat">
              <X size={14} aria-hidden="true" />
            </button>
          </header>

          <div ref={log} role="log" aria-busy={busy} tabIndex={0} aria-label="Conversation" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {turns.length === 0 && !busy && (
              <div className="flex flex-col items-start gap-2">
                <p style={{ color: 'var(--ink-2)' }}>Ask me anything about these two campaigns, their ad sets or their ads.</p>
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => { void send(s); box.current?.focus() }}
                    className="rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--accent-bg)]"
                    style={{ border: '1px solid var(--hairline)', color: 'var(--ink-2)' }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <p
                  className="min-w-0 max-w-[88%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 leading-relaxed"
                  style={
                    t.role === 'user'
                      ? { background: 'var(--accent)', color: '#fff' }
                      : { background: 'var(--surface-warm)', color: 'var(--ink-2)', border: '1px solid var(--hairline-light)' }
                  }
                >
                  <span className="sr-only">{t.role === 'user' ? 'You: ' : 'Answer: '}</span>
                  {t.content}
                </p>
              </div>
            ))}
            {busy && (
              <p className="flex items-center gap-2" style={{ color: 'var(--ink-3)' }}>
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                Reading both campaigns…
              </p>
            )}
            {error && <PlainErrorNote error={error} />}
          </div>

          <form
            className="flex items-end gap-2 p-3"
            style={{ borderTop: '1px solid var(--hairline-light)' }}
            onSubmit={(e) => { e.preventDefault(); void send(input) }}
          >
            <textarea
              ref={box}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send(input)
                }
              }}
              rows={2}
              maxLength={1000}
              placeholder="Ask a question…"
              aria-label="Your question"
              className="input flex-1 resize-none"
            />
            <button type="submit" className="btn btn-primary shrink-0" disabled={busy || !input.trim()} aria-label="Send question">
              <Send size={14} aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
      <button
        ref={launcher}
        type="button"
        className="btn btn-primary btn-lg"
        style={{ borderRadius: 999 }}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {open ? <X size={18} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
        {open ? 'Close' : 'Ask AI'}
      </button>
    </div>,
    document.body,
  )
}
