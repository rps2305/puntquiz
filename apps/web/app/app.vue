<template>
  <div class="app">
    <header v-if="!bare" class="topbar">
      <NuxtLink to="/" class="brand"><img src="/icons/icon-48.png" alt="" />PuntQuiz</NuxtLink>
      <span class="grow" />
      <NuxtLink v-if="user?.canHost" to="/quizzes">Mijn quizzen</NuxtLink>
      <NuxtLink v-if="user?.canHost" to="/bank">Vragenbank</NuxtLink>
      <NuxtLink v-if="user && !user.isGuest && !user.canHost" to="/presentator">Presentator worden</NuxtLink>
      <NuxtLink v-if="user?.isAdmin" to="/admin">Beheer</NuxtLink>
      <NuxtLink to="/about">Over</NuxtLink>
      <ThemeToggle />
      <button v-if="user" class="ghost small" @click="signOut">Uitloggen</button>
    </header>
    <NuxtPage />
    <SiteFooter v-if="!bare" />
  </div>
</template>

<script setup lang="ts">
const { user, fetchMe, logout } = useAuth()
// The big screen fills the whole page.
const route = useRoute()
const bare = computed(() => route.path.startsWith('/beamer/'))
onMounted(fetchMe)
async function signOut() {
  await logout()
  await navigateTo('/')
}
</script>
