# CLAUDE.md

<!-- Følger reglerne i https://github.com/Thyxo/Thyxo (AGENTS.md og guides/). -->

**Vægtløs**: brugeren indlæser et screenshot af sin hjemmeskærm med ensfarvet baggrund; appen fjerner baggrunden, skærer ikonerne ud og lader dem svæve/falde efter telefonens retning og bevægelse. Dansk UI. Se README.md.

Basis og fælles regler: https://github.com/Thyxo/Thyxo (guides/webapps.md).

## Byg og udgiv

- Statisk, ingen build. Lokalt: `python3 -m http.server 8000`. Push til `main` udgiver på Vercel. **Bump cache-navnet i `sw.js` ved ændringer.** Vercel skriver `version.json` (commit-sha) i build; appen genindlæser selv, når den ændrer sig (ved opstart, forgrund og hvert 5. min).

## Arkitektur

- `segment.js`: statuslinjen (øverste 6 %) springes over. Dominerende farve → maske på et celle-grid → dilatation → sammenhængende klumper → ét canvas pr. ikon med blød alfa. Brede flader (docken) skæres igen med deres egen farve.
- `physics.js`: cirkler med dæmpet rotation (`spin`-faktor + blid opretning), vægge, kollisioner, "home"-fjeder der lægger ikonerne tilbage.
- `app.js`: indlæsning, demo, devicemotion → tyngde + inerti + rystelse, træk/kast, hemmelig menu, viewport-fix.

## Hemmelig styring

- Menu: 5 tryk øverst til højre inden for 2,5 sek. "Vis zone (øvelse)" viser hjørnet.

## Nemme at ødelægge

- `DeviceMotionEvent.requestPermission()` skal kaldes fra et tryk (første tryk på scenen, eksempel-knap, menuknap). **Aldrig i filvælgerens click**: på iOS afbryder dialogen filvælgeren.
- Udskæringen må ikke dilatere meget: tætte ikoner + badges smelter ellers sammen til én klump. Testbillede: `default.png`.
- Fortegn på akserne varierer mellem browsere: "Vend retning" i menuen.
- `touch-action: none` kun på `#stage`, aldrig på html/body (menuen skal kunne scrolle).
