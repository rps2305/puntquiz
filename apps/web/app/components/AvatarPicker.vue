<template>
  <div class="picker" role="radiogroup" :aria-label="label">
    <button
      v-for="a in AVATARS" :key="a.id" type="button" role="radio" class="pick"
      :class="{ selected: a.id === modelValue }" :aria-checked="a.id === modelValue" :title="a.name" :disabled="disabled"
      @click="emit('update:modelValue', a.id)"
    >
      <Avatar :id="a.id" :size="56" />
      <span class="name">{{ a.name }}</span>
    </button>
  </div>
</template>
<script setup lang="ts">
import { AVATARS } from '@puntquiz/contracts'
withDefaults(defineProps<{ modelValue: string | null; label?: string; disabled?: boolean }>(), { label: 'Kies je avatar', disabled: false })
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()
</script>
<style scoped>
.picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }
.pick {
  flex-direction: column; gap: 4px; min-height: 0; padding: 6px 4px; background: transparent; color: var(--ink); font-weight: 600;
  border-radius: var(--r-md);
}
.pick:hover:not(:disabled) { background: var(--surface-2); }
.pick :deep(.avatar) { box-shadow: 0 0 0 3px transparent; transition: box-shadow .12s; }
.pick.selected :deep(.avatar) { box-shadow: 0 0 0 3px var(--surface), 0 0 0 6px var(--accent-2); }
.pick.selected .name { font-weight: 800; }
.name { font-size: .78rem; line-height: 1.1; }
</style>
