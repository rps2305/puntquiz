<template>
  <main class="beamer">
    <p v-if="err || (error && !view)" class="err" role="alert">{{ err || error }}</p>
    <template v-if="view">
      <header class="strip">
        <strong class="title">{{ view.quiz.title }}</strong>
        <span v-if="!connected" class="pill">Verbinding herstellen…</span>
        <span v-if="live.phase !== 'LOBBY' && live.phase !== 'FINISHED'" class="pill mono">{{ origin }} · {{ view.quiz.joinCode }}</span>
        <button class="ghost small" @click="toggleFull">{{ full ? 'Volledig scherm uit' : 'Volledig scherm' }}</button>
      </header>

      <!-- LOBBY -->
      <section v-if="live.phase === 'LOBBY'" class="lobby">
        <div class="join">
          <p class="lead">Doe mee op <strong>{{ origin }}</strong> met code</p>
          <div class="joincode mono">{{ view.quiz.joinCode }}</div>
          <img v-if="qr" :src="qr" alt="QR-code om mee te doen" />
        </div>
        <div class="who">
          <h2>{{ view.participants }} {{ view.participants === 1 ? 'speler doet' : 'spelers doen' }} mee</h2>
          <ul v-if="view.quiz.mode === 'TEAM'" class="teams">
            <li v-for="t in view.teams" :key="t.id">
              <strong>{{ t.name }}</strong>
              <span class="faces"><span v-for="m in t.members" :key="m.participationId" class="face"><Avatar :id="m.avatar" :seed="m.participationId" :size="avatarPx" /><span class="muted">{{ m.name }}</span></span></span>
            </li>
          </ul>
          <ul v-else class="faces">
            <li v-for="p in view.players" :key="p.participationId" class="face"><Avatar :id="p.avatar" :seed="p.participationId" :size="avatarPx" /><span>{{ p.name }}</span></li>
          </ul>
        </div>
      </section>

      <section v-else-if="live.phase === 'BREAK'" class="center"><h1>Pauze</h1><p class="lead">Straks gaan we verder</p></section>
      <section v-else-if="live.phase === 'PAUSED'" class="center"><h1>Even gepauzeerd</h1></section>
      <section v-else-if="live.phase === 'GRADING'" class="center"><h1>Beoordelen</h1><p class="lead">Kijk op je telefoon: is het antwoord van een ander goed of fout?</p></section>

      <!-- STANDINGS: on request of the presenter, and at the end -->
      <section v-else-if="live.phase === 'FINISHED' || (live.showStandings && live.phase !== 'QUESTION_OPEN')" class="stand">
        <h1>{{ live.phase === 'FINISHED' ? 'Eindstand' : 'Tussenstand' }}</h1>
        <Standings :data="standings" :teams-only="live.phase !== 'FINISHED'" :avatar-size="56" />
      </section>

      <!-- REVEAL of one question: the options with the right one marked -->
      <section v-else-if="one" class="question">
        <h1>{{ one.question.text }}</h1>
        <div class="body" :class="{ split: one.question.media?.length && one.question.options.length }">
          <QuestionMedia :items="one.question.media ?? []" />
          <div v-if="one.question.options.length" class="options">
            <div v-for="o in one.question.options" :key="o.id" class="option" :class="{ correct: one.question.correct?.includes(o.id) }">
              <span class="mark">{{ one.question.correct?.includes(o.id) ? '✓' : '' }}</span><span class="grow">{{ o.text }}</span><span class="mono muted">{{ one.histogram[o.id] ?? 0 }}×</span>
            </div>
          </div>
          <p v-else class="answer">{{ answerText(one.question) }}</p>
        </div>
        <p v-if="one.question.explanation" class="lead">{{ one.question.explanation }}</p>
      </section>

      <!-- REVEAL of a round: every question with its answer in words -->
      <section v-else-if="view.revealed.length" class="round">
        <h1>Antwoorden</h1>
        <ol>
          <li v-for="r in view.revealed" :key="r.question.id"><span>{{ r.question.text }}</span><strong class="answer">{{ answerText(r.question) }}</strong></li>
        </ol>
      </section>

      <!-- QUESTION: never an answer here, the server does not even send it -->
      <section v-else-if="view.question" class="question">
        <div class="strip">
          <span class="pill">Ronde {{ live.roundIndex + 1 }}: {{ view.quiz.rounds[live.roundIndex]?.title }} · vraag {{ view.question.number }}</span>
          <span class="grow" />
          <span v-if="live.phase === 'QUESTION_OPEN'" class="clock" :class="{ low: remainingMs < 6000 }" role="timer">{{ fmtTime(remainingMs) }}</span>
          <span v-else class="pill gold">Gesloten</span>
        </div>
        <h1>{{ view.question.text }}</h1>
        <div class="body" :class="{ split: view.question.media?.length && view.question.options.length }">
          <QuestionMedia :items="view.question.media ?? []" />
          <div v-if="view.question.options.length" class="options">
            <div v-for="(o, i) in view.question.options" :key="o.id" class="option"><span class="mark">{{ 'ABCDEFGHIJ'[i] }}</span>{{ o.text }}</div>
          </div>
        </div>
        <p v-if="view.question.type === 'MULTI'" class="lead">Meerdere antwoorden mogelijk</p>
        <p v-else-if="view.question.type === 'OPEN'" class="lead">Typ je antwoord op je telefoon</p>
        <p v-else-if="view.question.type === 'MUSIC'" class="lead">Welke artiest en welke titel?</p>
        <p v-if="live.skipped?.includes(view.question.id)" class="info">Deze vraag is overgeslagen en telt niet mee.</p>
        <p class="muted progress">{{ view.answered ?? 0 }} van {{ view.participants }} geantwoord</p>
      </section>

      <p v-if="openPictures.length" class="info">Nog in te vullen op je telefoon: {{ openPictures.join(', ') }}</p>
    </template>
  </main>
</template>
<script setup lang="ts">
import QRCode from 'qrcode'
import type { QuestionDto } from '@puntquiz/contracts'
// Big screen for the projector or TV. Only reads: the presenter keeps control on their own screen.
const id = useRoute().params.id as string
const { user, loaded } = useAuth()
const { view, standings, connected, error, remainingMs, connect } = useLive(() => id, 'screen')
const live = computed(() => view.value!.live)
const one = computed(() => (view.value?.revealed.length === 1 ? view.value.revealed[0]! : null))
const openPictures = computed(() => (live.value.phase === 'FINISHED' ? [] : (view.value?.pictures ?? []).filter((p) => !p.closed).map((p) => p.title)))
const err = ref('')
const qr = ref('')
const origin = ref('')
const full = ref(false)
// Lobby faces shrink as the room fills up, so everyone stays on one screen.
const avatarPx = computed(() => ((view.value?.participants ?? 0) > 40 ? 40 : (view.value?.participants ?? 0) > 16 ? 56 : 72))

function answerText(q: QuestionDto) {
  if (q.type === 'MUSIC') return [q.music?.artist[0], q.music?.title[0]].filter(Boolean).join(' – ') + (q.music?.year ? ` (${q.music.year})` : '')
  return q.type === 'OPEN' ? (q.correct?.join(' / ') ?? '') : q.options.filter((o) => q.correct?.includes(o.id)).map((o) => o.text).join(', ')
}
async function toggleFull() {
  try { await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) } catch { err.value = 'Volledig scherm lukt niet in deze browser. Probeer F11.' }
}
const onFull = () => (full.value = !!document.fullscreenElement)
async function init() {
  if (!user.value || user.value.isGuest) return navigateTo(`/login?next=/beamer/${id}`)
  origin.value = location.host
  document.addEventListener('fullscreenchange', onFull)
  await connect()
  const code = view.value?.quiz.joinCode
  if (code) qr.value = await QRCode.toDataURL(`${location.origin}/play/${code}`, { margin: 1, width: 600 })
}
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFull))
watch(loaded, (v) => v && init(), { immediate: true })
</script>
<style scoped>
/* Readable from the back of the room: sizes follow the screen, with a floor for a laptop window. */
.beamer { min-height: 100vh; padding: clamp(16px, 2.5vw, 56px); display: flex; flex-direction: column; gap: clamp(14px, 2vw, 36px); font-size: clamp(18px, 1.7vw, 34px); }
.beamer h1 { font-size: clamp(2rem, 4vw, 5rem); margin: 0; text-wrap: balance; }
.beamer h2 { font-size: clamp(1.5rem, 2.4vw, 3rem); }
.beamer p { margin: 0; }
.strip { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.title { font-family: var(--font-display); flex: 1; }
.pill { font-size: clamp(.9rem, 1.2vw, 1.6rem); padding: .3em .9em; }
.lead { font-size: 1.15em; color: var(--ink-muted); }
.lead strong { color: var(--ink); }
.center { flex: 1; display: grid; place-content: center; text-align: center; gap: 1rem; }
.lobby { flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: clamp(24px, 4vw, 80px); align-items: center; }
.join { text-align: center; }
.joincode { font-size: clamp(3rem, 8vw, 10rem); font-weight: 600; letter-spacing: .08em; line-height: 1.2; }
.join img { width: min(100%, 38vh); border-radius: var(--r-lg); }
.who ul { list-style: none; margin: 0; padding: 0; }
.who .teams { display: grid; gap: .8em; }
.who .teams > li { display: grid; gap: .3em; }
.faces { display: flex; flex-wrap: wrap; gap: .5em 1.1em; list-style: none; margin: 0; padding: 0; }
.face { display: inline-flex; align-items: center; gap: .45em; font-weight: 600; }
.teams .face { font-size: .85em; }
.question { flex: 1; display: flex; flex-direction: column; gap: clamp(14px, 1.8vw, 32px); justify-content: center; }
.body { display: grid; gap: clamp(14px, 1.8vw, 32px); }
/* Picture next to the options, so both fit on one screen without scrolling. */
@media (min-width: 1000px) {
  .body.split { grid-template-columns: 1fr 1fr; align-items: center; }
  .body.split .options { grid-template-columns: 1fr; }
}
.question :deep(img) { max-height: 52vh !important; }
.question :deep(iframe) { width: min(100%, 82vh) !important; margin: 0 auto; display: block; }
.options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(380px, 40%)), 1fr)); gap: clamp(10px, 1.2vw, 22px); }
.options .option { margin: 0; font-size: 1.15em; padding: .7em 1em; }
.options .mark { width: 1.9em; height: 1.9em; font-size: .8em; }
.option.correct .mark { background: var(--success); border-color: var(--success); color: var(--surface); }
.clock { font-family: var(--font-mono); font-weight: 600; font-size: clamp(2.4rem, 5vw, 6.5rem); line-height: 1; }
.clock.low { color: var(--danger); }
.answer { color: var(--success); font-weight: 800; }
p.answer { font-size: clamp(1.8rem, 3.4vw, 4.5rem); }
.round ol { margin: 1em 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 460px), 1fr)); gap: .9em 2.5em; }
.round li { display: grid; border-bottom: 1px solid var(--border); padding-bottom: .6em; }
.stand { width: 100%; max-width: 1200px; margin: 0 auto; }
.stand :deep(h3) { font-size: 1.2em; margin-top: .8em; }
.stand :deep(td.rank) { font-size: 1.1em; }
</style>
