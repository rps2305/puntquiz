<template>
  <main class="wrap stack">
    <div class="row"><h1 class="grow">Mijn quizzen</h1><label class="btn ghost" style="cursor: pointer">Quiz importeren (JSON)<input type="file" accept=".json,application/json" class="sr-only" @change="importQuiz" /></label><NuxtLink class="btn" to="/quizzes/new">Nieuwe quiz</NuxtLink></div>
    <p v-if="err" class="err">{{ err }}</p>
    <p v-if="list && !list.length" class="muted">Nog geen quizzen. Maak je eerste quiz!</p>
    <div v-for="q in list" :key="q.id" class="card row">
      <div class="grow">
        <h3 style="margin: 0">{{ q.title }}</h3>
        <span class="pill">{{ statusLabel[q.status] ?? q.status }}</span>
        <span class="pill">{{ q.mode === 'TEAM' ? 'Teamquiz' : 'Individueel' }}</span>
        <span class="pill">{{ q.questionCount }} vragen</span>
        <span v-if="q.status !== 'DRAFT'" class="pill gold mono">{{ q.joinCode }}</span>
        <p class="muted" style="margin: 6px 0 0; font-size: .85rem">
          Aangemaakt <time :datetime="q.createdAt">{{ when(q.createdAt) }}</time><template v-if="q.editedAt"> · Gewijzigd <time :datetime="q.editedAt">{{ when(q.editedAt) }}</time></template>
        </p>
      </div>
      <NuxtLink v-if="q.questionCount" class="btn ghost" :to="`/print/${q.id}`" title="Antwoordformulieren vooraf printen">Printen</NuxtLink>
      <NuxtLink v-if="q.status === 'DRAFT' || q.status === 'SCHEDULED'" class="btn ghost" :to="`/quizzes/${q.id}`">Bewerken</NuxtLink>
      <NuxtLink v-if="q.status === 'SCHEDULED' || q.status === 'LIVE'" class="btn" :to="`/host/${q.id}`">Presenteren</NuxtLink>
      <NuxtLink v-if="q.status === 'FINISHED'" class="btn ghost" :to="`/host/${q.id}`">Uitslag</NuxtLink>
      <button v-if="q.status !== 'LIVE'" class="ghost" :disabled="busy" :aria-label="`Quiz ${q.title} verwijderen`" @click="remove(q)">Verwijderen</button>
    </div>
  </main>
</template>
<script setup lang="ts">
import type { QuizListItemDto } from '@puntquiz/contracts'
const { user, loaded } = useAuth()
const list = ref<QuizListItemDto[] | null>(null)
const err = ref('')
const statusLabel: Record<string, string> = { DRAFT: 'Concept', SCHEDULED: 'Gepubliceerd', LIVE: 'Live', FINISHED: 'Afgelopen', ARCHIVED: 'Gearchiveerd' }
async function load() {
  if (!user.value || user.value.isGuest) return navigateTo('/login?next=/quizzes')
  try { list.value = await api('/quizzes') } catch (e: any) { err.value = e.message }
}
const busy = ref(false)
const when = (iso: string) => new Date(iso).toLocaleString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
async function remove(q: QuizListItemDto) {
  const played = q.status === 'FINISHED' ? ' De uitslag en alle antwoorden verdwijnen ook.' : ''
  if (!confirm(`"${q.title}" (code ${q.joinCode}) verwijderen?${played} Dit kan niet ongedaan worden gemaakt.`)) return
  busy.value = true; err.value = ''
  try { await api(`/quizzes/${q.id}`, { method: 'DELETE' }); await load() } catch (e: any) { err.value = e.message } finally { busy.value = false }
}
async function importQuiz(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const q = await api('/quizzes/import', { method: 'POST', body: JSON.parse(await file.text()) })
    await navigateTo(`/quizzes/${q.id}`)
  } catch (er: any) { err.value = er.message }
}
watch(loaded, (v) => v && load(), { immediate: true })
</script>
