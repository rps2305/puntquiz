<template>
  <main class="wrap stack">
    <div class="card prose">
      <h1>Over PuntQuiz</h1>
      <p>PuntQuiz is een live pubquiz-platform met één uitgangspunt: <strong>elke speler telt, ook in een team</strong>. <NuxtLink to="/info/over-ons">Lees meer over ons</NuxtLink>.</p>
      <p class="muted">Versie <span class="mono">{{ version }}</span></p>
    </div>
    <div class="card prose">
      <h2>Hulp</h2>
      <ul>
        <li><NuxtLink to="/info/spelregels">Spelregels — hoe werkt PuntQuiz? (spelers)</NuxtLink></li>
        <li><NuxtLink to="/info/presentator">Handleiding presentator</NuxtLink></li>
        <li><NuxtLink to="/info/quizmaster">Handleiding quizmaster</NuxtLink></li>
      </ul>
      <p class="muted">Een fout in een vraag melden of andere hulp nodig? Mail naar ronald.punt@mac.com.</p>
    </div>
    <div class="card prose">
      <h2>Juridisch</h2>
      <ul>
        <li><NuxtLink to="/info/privacy">Privacybeleid</NuxtLink></li>
        <li><NuxtLink to="/info/disclaimer">Disclaimer</NuxtLink></li>
        <li><NuxtLink to="/info/ai-verklaring">AI-verklaring</NuxtLink></li>
      </ul>
    </div>
    <div class="card prose">
      <h2>Wat is nieuw</h2>
      <p><strong>0.4.3</strong> (15 december 2026)</p>
      <ul>
        <li><strong>Chat:</strong> berichten van spelers staan nu met hun avatar in de chat, bij de speler en bij de presentator.</li>
      </ul>
      <p><strong>0.4.2</strong> (15 december 2026)</p>
      <ul>
        <li><strong>Spelregels:</strong> uitleg over avatars, met screenshots van het kiezen en wisselen van je dier.</li>
      </ul>
      <p><strong>0.4.1</strong> (15 december 2026)</p>
      <ul>
        <li><strong>Verbeterd:</strong> vanaf één netwerk kunnen nu 30 mensen per minuut aanmelden of inloggen (was 20), zodat een volle zaal niet hoeft te wachten.</li>
      </ul>
      <p><strong>0.4.0</strong> (15 december 2026)</p>
      <ul>
        <li><strong>Avatars:</strong> kies je eigen dier uit de set "Lelijke Dieren" als je meedoet. In de lobby kun je hem nog wisselen. Je avatar staat bij je naam in de lobby, op de ranglijst en op het grote scherm, en wordt onthouden voor de volgende quiz.</li>
      </ul>
      <p><strong>0.3.0</strong> (14 december 2026)</p>
      <ul>
        <li><strong>Beamerscherm:</strong> een apart scherm voor de zaal met de quizcode, de vragen, de klok en de stand. Antwoorden verschijnen pas bij de onthulling.</li>
        <li><strong>Chat met de presentator:</strong> spelers kunnen tijdens de quiz een bericht sturen en krijgen persoonlijk antwoord.</li>
        <li><strong>Vragenbank:</strong> één gedeelde vragenbank voor alle presentatoren, waarin je afbeeldingen, geluid en video direct kunt bekijken.</li>
        <li><strong>Mijn quizzen:</strong> je ziet wanneer een quiz is gemaakt en voor het laatst gewijzigd, en je kunt quizzen verwijderen.</li>
        <li><strong>Presenteren:</strong> een overzicht van alle vragen met hun media, en na de laatste vraag van een ronde is "Onthul ronde" de hoofdknop. Nieuwe presentatoren vragen eerst toestemming aan de beheerder.</li>
        <li><strong>Quizzen maken:</strong> kies precies welk fragment van een YouTube-video je laat zien. Een vraag is standaard 1 punt waard.</li>
        <li><strong>Meespelen:</strong> een weggevallen verbinding wordt sneller opgemerkt, en bij "Meerdere juist" kun je ook je laatste vinkje weghalen.</li>
        <li><strong>Verbeterd:</strong> een goed antwoord op een open vraag telt voor jou ook als je team iets anders koos, de waarschuwing bij te kleine teams is terug en alle meldingen zijn in het Nederlands.</li>
        <li><strong>Privacy:</strong> het <NuxtLink to="/info/privacy">privacybeleid</NuxtLink> beschrijft nu ook de chatberichten en de bezoekersstatistieken zonder cookies.</li>
      </ul>
      <p><strong>0.2.0</strong> — Inloggen via PuntQuiz-account (met tweestapsverificatie voor staf), vragenbank met import en export, en een icoon-schakelaar voor licht/donker.</p>
      <p><strong>0.1.0</strong> — Eerste speelbare versie: individuele quiz en teamquiz (meerderheidsstemming), presentatorbediening, live ranglijst, pauze/onderbreking en het bufferen van antwoorden bij verbindingsverlies.</p>
    </div>
  </main>
</template>
<script setup lang="ts">
const version = useRuntimeConfig().public.appVersion
</script>
