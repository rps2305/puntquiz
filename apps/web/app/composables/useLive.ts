import { io, type Socket } from 'socket.io-client'
import type { HostLiveView, PlayerLiveView, StandingsDto } from '@puntquiz/contracts'

interface Pending {
  questionId: string
  selected: string[]
  answeredAt: number
}

/**
 * Live quiz state. The server is the only source of truth: sockets only say "refetch", the client
 * timer is display-only. Answers are buffered in localStorage while offline and re-sent on reconnect
 * (60s grace period enforced server-side, spec §10/§15).
 */
export function useLive(getId: () => string, role: 'player' | 'host' | 'screen' = 'player') {
  const host = role === 'host'
  const view = ref<(PlayerLiveView & Partial<HostLiveView>) | null>(null)
  const standings = ref<StandingsDto | null>(null)
  const connected = ref(false)
  // Kept apart: a successful refetch clears a connection error, but must not wipe the reason an answer was refused.
  const loadError = ref('')
  const answerError = ref('')
  const error = computed(() => answerError.value || loadError.value)
  const now = ref(Date.now())
  const offset = ref(0)
  const pendingNotice = ref(false)
  /** Bumped when the server says the chat changed: chat components refetch. */
  const chatTick = ref(0)
  let socket: Socket | null = null
  let tick: ReturnType<typeof setInterval> | null = null
  let poll: ReturnType<typeof setInterval> | null = null
  let debounce: ReturnType<typeof setTimeout> | null = null
  let errorTimer: ReturnType<typeof setTimeout> | null = null
  // Order of fetches and saves: a view requested before an answer was saved must not overwrite that answer.
  let seq = 0
  let applied = 0
  const local = new Map<string, { selected: string[]; answeredAt: number; savedAt: number }>()
  const pKey = () => `pq:pending:${getId()}`

  const serverNow = computed(() => now.value + offset.value)
  const remainingMs = computed(() => {
    const l = view.value?.live
    if (!l) return 0
    if (l.phase === 'QUESTION_OPEN' && l.deadline) return Math.max(0, l.deadline - serverNow.value)
    if (l.phase === 'PAUSED') return l.remainingMs ?? 0
    return 0
  })

  // Several answers can be waiting at once (picture sheets have many questions): keep one per question.
  function readPending(): Pending[] {
    try {
      const v = JSON.parse(localStorage.getItem(pKey()) ?? 'null')
      return Array.isArray(v) ? v : v ? [v] : []
    } catch { return [] }
  }
  function writePending(list: Pending[]) {
    try { list.length ? localStorage.setItem(pKey(), JSON.stringify(list)) : localStorage.removeItem(pKey()) } catch {}
    pendingNotice.value = list.length > 0
  }
  const putPending = (p: Pending) => writePending([...readPending().filter((x) => x.questionId !== p.questionId), p])
  // Only drops the pick that was actually sent: a newer one for the same question keeps waiting.
  const isPending = (p: Pending) => readPending().some((x) => x.questionId === p.questionId && x.answeredAt === p.answeredAt)
  const dropPending = (p: Pending) => writePending(readPending().filter((x) => x.questionId !== p.questionId || x.answeredAt !== p.answeredAt))

  function showAnswerError(message: string) {
    answerError.value = message
    if (errorTimer) clearTimeout(errorTimer)
    errorTimer = message ? setTimeout(() => (answerError.value = ''), 8000) : null
  }

  function putAnswer(v: PlayerLiveView, qid: string, selected: string[]) {
    if (qid === v.live.questionId) v.myAnswer = selected
    for (const pic of v.pictures ?? []) if (pic.questions.some((q) => q.id === qid)) pic.answers[qid] = selected
  }

  async function flushPending() {
    for (const p of readPending()) {
      if (!isPending(p)) continue // replaced by a newer pick in the meantime
      try {
        await api(`/live/${getId()}/answer`, { method: 'POST', body: p })
        dropPending(p)
        const l = local.get(p.questionId)
        if (l?.answeredAt === p.answeredAt) l.savedAt = ++seq
      } catch (e: any) {
        if (e.status) { // server answered (e.g. too late): stop retrying and show what it did keep
          dropPending(p)
          if (local.get(p.questionId)?.answeredAt === p.answeredAt) local.delete(p.questionId)
          scheduleRefresh()
        }
      }
    }
  }

  async function refresh() {
    const started = ++seq
    try {
      const v = await api<PlayerLiveView & Partial<HostLiveView>>(`/live/${getId()}${role === 'player' ? '' : `?${role}=1`}`)
      if (started < applied) return // a later request already answered
      applied = started
      offset.value = v.serverNow - Date.now()
      // Picks this response cannot know about yet: still being saved, or saved after we asked.
      for (const p of readPending()) putAnswer(v, p.questionId, p.selected)
      for (const [qid, l] of local) if (l.savedAt > started) putAnswer(v, qid, l.selected)
      view.value = v
      loadError.value = ''
      if (v.live.showStandings || v.live.phase === 'FINISHED' || host) {
        standings.value = await api(`/live/${getId()}/standings`)
      }
      if (role === 'player') void flushPending()
    } catch (e: any) {
      loadError.value = e.message
    }
  }

  function scheduleRefresh() {
    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(refresh, 150)
  }

  // A phone that was locked may have missed everything.
  const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }

  async function connect() {
    await refresh()
    socket = io({ path: '/socket.io', transports: ['websocket', 'polling'], withCredentials: true })
    socket.on('connect', () => {
      connected.value = true
      socket!.emit('quiz:join', { quizId: getId() }, () => refresh())
    })
    socket.on('disconnect', (reason) => {
      connected.value = false
      if (reason !== 'io client disconnect') void refresh() // new requests often still work while the old connection is dead
    })
    socket.on('quiz:changed', scheduleRefresh)
    socket.on('quiz:chat', () => chatTick.value++)
    socket.on('quiz:answered', (m: { answered?: number; presenceChanged?: boolean }) => {
      if (m.presenceChanged) return scheduleRefresh()
      if (view.value && typeof m.answered === 'number') view.value.answered = m.answered
    })
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', onVisible)
    tick = setInterval(() => (now.value = Date.now()), 250)
    // Safety net: slow while the socket works, faster while it is down.
    let quiet = 0
    poll = setInterval(() => {
      quiet += 3
      if (connected.value && quiet < 15) return
      quiet = 0
      void refresh()
    }, 3000)
  }

  function disconnect() {
    socket?.disconnect()
    if (tick) clearInterval(tick)
    if (poll) clearInterval(poll)
    if (errorTimer) clearTimeout(errorTimer)
    window.removeEventListener('online', refresh)
    document.removeEventListener('visibilitychange', onVisible)
  }

  /** Answer the current question, or (with `questionId`) a question on an open picture sheet. */
  async function answer(selected: string[], questionId?: string) {
    const v = view.value
    const qid = questionId ?? v?.question?.id
    if (!v || !qid) return
    const rec: Pending = { questionId: qid, selected, answeredAt: Date.now() + offset.value }
    showAnswerError('')
    putAnswer(v, qid, selected) // optimistic
    const mine = { selected, answeredAt: rec.answeredAt, savedAt: Infinity }
    local.set(qid, mine)
    putPending(rec)
    try {
      await api(`/live/${getId()}/answer`, { method: 'POST', body: rec })
      mine.savedAt = ++seq
      dropPending(rec)
    } catch (e: any) {
      if (e.status) {
        dropPending(rec)
        if (local.get(qid) === mine) local.delete(qid)
        showAnswerError(e.message)
        await refresh()
      } // no status = offline: keep buffered, flushed on reconnect
    }
  }

  async function action(a: string, force = false, round?: number) {
    return api(`/live/${getId()}/action`, { method: 'POST', body: { action: a, force, round } })
  }

  onBeforeUnmount(disconnect)
  return { view, standings, connected, error, remainingMs, serverNow, pendingNotice, chatTick, connect, refresh, answer, action }
}

export function fmtTime(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
