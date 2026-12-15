# Stroboscope Meditáció – Terv

## Cél
Mobilra optimalizált, fullscreen PWA: VR-szerű (50/50) nézetben két kör alakú fény stimulálja a bal/jobb szemet. Meditációs session: felkészülés → fölfutás → tartás → lecsengés → stop.

## Tech döntések
- **Vanilla HTML/CSS/JS** – nincs build lépés
- **PWA**: `manifest.webmanifest` + service worker, telepíthető, fullscreen
- **GitHub Pages**: `main` branch root → élő app
- Zene: későbbi iteráció (most kihagyva)

## Képernyők / állapotok
1. **Settings** – profilok, paraméterek, Start
2. **Countdown** (5 / 10 / 15 s) – telefon szem elé
3. **Session** – fekete háttér, két kör, fullscreen
4. **Vége** – tap → vissza settings; fullscreen kilépés

## Session idővonal
```
[countdown] → [ramp-up] → [hold @ target Hz] → [ramp-down → ~1 Hz] → stop
```
- Session total: **5 / 10 / 20 / 30 perc** (max 30)
- Ramp-up / ramp-down: konfigurálható (pl. 30–60 s)
- Frekvencia: **1–40 Hz** (fölfutás/lecsengés **0.2 Hz**-től)
- Duty cycle: villanás vs sötét arány (5–90% on)
- Session: **1 / 5 / 10 / 20 / 30** perc
- Ramp: 0–180 s, **5 s** lépésközzel
- Mód: **szinkron** | **alternáló**
- UI nyelve: **angol**

## UI – Settings
- Előre definiált profilok (1 gomb = start-kész)
- **Egyéni** profil: utolsó beállítások `localStorage`-ban
- Beállítások: Hz, duty, mód, session hossz, ramp-up, ramp-down, countdown
- Start → countdown → fullscreen session

## Vizuál (session)
- Teljes fekete háttér
- Bal / jobb fél: középen egy-egy **kör** (nem a teljes fél képernyő)
- Villanás: fehér (vagy nagyon világos) kör
- Érintés a session végén / közben → kilépés settingsbe (biztonsági stop)

## Profiltervezet (v1)
| Profil        | Hz  | Mód        | Duty | Session | Ramp |
|---------------|-----|------------|------|---------|------|
| Nyugalom      | 8   | szinkron   | 30%  | 10 perc | 60s  |
| Fókusz        | 12  | alternáló  | 40%  | 10 perc | 45s  |
| Mély          | 6   | szinkron   | 25%  | 20 perc | 90s  |
| Egyéni        | *utolsó mentett*               |         |      |

## Deploy
1. Statikus fájlok: `docs/` (GitHub Pages source: `main` /docs)
2. Opcionális Actions workflow: `.github/workflows/pages.yml`
3. URL: `https://fodori.github.io/stroboscope-test-1/`

## Feltételezések (kérdés nélkül tovább)
- UI nyelve: **magyar**
- Villanás színe: **fehér** (később bővíthető)
- Kör méret: képernyő magasság ~35%-a (állítható CSS-ben)
- Session közben bárhol tap = biztonsági leállítás
- Epilepszia / egészségügyi figyelmeztetés: rövid disclaimer a settingsen (nem jogi tanács)

## Iterációk
1. **Most**: settings + session + ramp + PWA + Pages
2. **Később**: zene / hang, szín, finomabb profilok
