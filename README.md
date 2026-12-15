# Stroboscope Meditáció

Kísérleti, mobilra optimalizált **PWA** stroboszkóp meditációhoz. A képernyő 50/50-ben van osztva (VR-szerű), bal és jobb oldalon egy-egy **kör alakú** fény villog – szinkron vagy alternáló módban.

## Használat

1. Nyisd meg a GitHub Pages URL-t telefonon (lehetőleg Chrome / Safari).
2. Állíts be profilt vagy egyéni paramétereket → **Start**.
3. A visszaszámláló alatt tedd a telefont a szemed elé (landscape).
4. Session közben érintés = leállítás. Végén érintés = vissza a beállításokhoz.

Részletes terv: [PLAN.md](./PLAN.md)

## Funkciók (v1)

- Frekvencia: 1–40 Hz
- Villanás / sötét arány (duty cycle)
- Szinkron vagy alternáló (L↔R)
- Session: 5 / 10 / 20 / 30 perc
- Fölfutás + lecsengés
- Előre definiált profilok + Egyéni (`localStorage`)
- Countdown indulás előtt
- Fullscreen session + PWA telepítés
- Nincs build lépés (vanilla HTML/CSS/JS)

## Helyi futtatás

A webapp a `docs/` mappában van (GitHub Pages forrás).

```bash
cd docs && python3 -m http.server 8080
```

Majd: `http://localhost:8080`

> Service workerhez ajánlott nem-`file://` origin.

## Deploy

A repo Pages forrása: **`main` branch `/docs` mappa** (és opcionálisan GitHub Actions workflow).

Push a `main`re → frissül: `https://fodori.github.io/stroboscope-test-1/`

Ha a Actions-alapú deployt is szeretnéd: Settings → Pages → Source: **GitHub Actions**.

## Figyelmeztetés

Csak kísérleti jelleggel. Villogó fények epilepsziás érzékenység esetén veszélyesek lehetnek – saját felelősségre.
