<template>
  <div>
    <p v-if="!data || !data.gradedQuestions" class="muted">Nog geen uitslagen onthuld.</p>
    <template v-else>
      <h3>{{ data.mode === 'TEAM' ? 'Teamranglijst' : 'Ranglijst' }}</h3>
      <p v-if="topTied" class="info">Gedeelde eerste plaats — shout-out!</p>
      <table class="board">
        <tbody>
          <tr v-for="r in data.rows" :key="r.id" :class="{ mine: r.isMine }">
            <td class="rank">{{ r.rank }}<span v-if="r.tied" title="Gedeeld">=</span></td>
            <td>
              <span class="who">
                <Avatar v-if="r.avatar !== undefined" :id="r.avatar" :seed="r.id" :size="avatarSize" />
                <span v-else-if="r.members?.length" class="stack-faces" aria-hidden="true"><Avatar v-for="(m, i) in r.members.slice(0, 5)" :key="i" :id="m" :seed="r.id + i" :size="Math.round(avatarSize * 0.7)" /></span>
                <span>{{ r.name }}<span v-if="r.isMine" class="sr-only"> (jij)</span></span>
              </span>
            </td>
            <td class="score">{{ fmt(r.score) }}</td>
          </tr>
        </tbody>
      </table>
      <template v-if="data.mode === 'TEAM' && !teamsOnly">
        <h3 style="margin-top: 1rem">Persoonlijke scores</h3>
        <table class="board">
          <tbody>
            <tr v-for="r in data.personal" :key="r.id" :class="{ mine: r.isMine && personalMine }">
              <td class="rank">{{ r.rank }}</td>
              <td><span class="who"><Avatar :id="r.avatar" :seed="r.id" :size="avatarSize" /><span>{{ r.name }}</span></span></td>
              <td class="score">{{ fmt(r.score) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </div>
</template>
<script setup lang="ts">
import type { StandingsDto } from '@puntquiz/contracts'
const props = withDefaults(defineProps<{ data: StandingsDto | null; teamsOnly?: boolean; avatarSize?: number }>(), { teamsOnly: false, avatarSize: 40 })
const topTied = computed(() => (props.data?.rows.filter((r) => r.rank === 1).length ?? 0) > 1)
const personalMine = true
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
</script>
<style scoped>
.who { display: inline-flex; align-items: center; gap: 10px; }
.stack-faces { display: inline-flex; }
.stack-faces > * + * { margin-left: -10px; }
.stack-faces :deep(.avatar) { box-shadow: 0 0 0 2px var(--surface); }
</style>
