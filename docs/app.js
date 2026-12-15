(() => {
  "use strict";

  const STORAGE_KEY = "stroboscope-custom-v1";
  const BASE_HZ = 1;

  const PROFILES = [
    {
      id: "nyugalom",
      name: "Nyugalom",
      meta: "8 Hz · szinkron · 10 perc",
      settings: {
        hz: 8,
        duty: 30,
        mode: "sync",
        durationMin: 10,
        rampUpSec: 60,
        rampDownSec: 60,
        countdownSec: 10,
      },
    },
    {
      id: "fokus",
      name: "Fókusz",
      meta: "12 Hz · alternáló · 10 perc",
      settings: {
        hz: 12,
        duty: 40,
        mode: "alternate",
        durationMin: 10,
        rampUpSec: 45,
        rampDownSec: 45,
        countdownSec: 10,
      },
    },
    {
      id: "mely",
      name: "Mély",
      meta: "6 Hz · szinkron · 20 perc",
      settings: {
        hz: 6,
        duty: 25,
        mode: "sync",
        durationMin: 20,
        rampUpSec: 90,
        rampDownSec: 90,
        countdownSec: 15,
      },
    },
    {
      id: "egyeni",
      name: "Egyéni",
      meta: "Utolsó mentett beállítás",
      settings: null,
    },
  ];

  const defaultSettings = () => ({
    hz: 10,
    duty: 40,
    mode: "sync",
    durationMin: 10,
    rampUpSec: 60,
    rampDownSec: 60,
    countdownSec: 10,
  });

  const $ = (id) => document.getElementById(id);

  const els = {
    settings: $("screen-settings"),
    countdown: $("screen-countdown"),
    session: $("screen-session"),
    done: $("screen-done"),
    profileGrid: $("profile-grid"),
    hz: $("input-hz"),
    duty: $("input-duty"),
    duration: $("input-duration"),
    rampUp: $("input-ramp-up"),
    rampDown: $("input-ramp-down"),
    countdownSelect: $("input-countdown"),
    labelHz: $("label-hz"),
    labelDuty: $("label-duty"),
    labelRampUp: $("label-ramp-up"),
    labelRampDown: $("label-ramp-down"),
    btnStart: $("btn-start"),
    btnInstall: $("btn-install"),
    btnCancelCountdown: $("btn-cancel-countdown"),
    countdownNumber: $("countdown-number"),
    circleLeft: $("circle-left"),
    circleRight: $("circle-right"),
    hud: $("session-hud"),
    hudPhase: $("hud-phase"),
    hudHz: $("hud-hz"),
    hudTime: $("hud-time"),
    tapHint: $("session-tap-hint"),
  };

  let activeProfileId = "egyeni";
  let deferredInstallPrompt = null;
  let countdownTimer = null;
  let wakeLock = null;
  let rafId = null;
  let sessionRunning = false;
  let leftOn = false;
  let rightOn = false;

  /** @type {ReturnType<typeof defaultSettings>} */
  let draft = loadCustom() || defaultSettings();

  function loadCustom() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return { ...defaultSettings(), ...JSON.parse(raw) };
    } catch {
      return null;
    }
  }

  function saveCustom(settings) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }

  function readForm() {
    const modeEl = document.querySelector('input[name="mode"]:checked');
    return {
      hz: Number(els.hz.value),
      duty: Number(els.duty.value),
      mode: modeEl ? modeEl.value : "sync",
      durationMin: Number(els.duration.value),
      rampUpSec: Number(els.rampUp.value),
      rampDownSec: Number(els.rampDown.value),
      countdownSec: Number(els.countdownSelect.value),
    };
  }

  function writeForm(settings) {
    els.hz.value = String(settings.hz);
    els.duty.value = String(settings.duty);
    els.duration.value = String(settings.durationMin);
    els.rampUp.value = String(settings.rampUpSec);
    els.rampDown.value = String(settings.rampDownSec);
    els.countdownSelect.value = String(settings.countdownSec);
    const modeRadio = document.querySelector(
      `input[name="mode"][value="${settings.mode}"]`
    );
    if (modeRadio) modeRadio.checked = true;
    updateLabels();
  }

  function updateLabels() {
    const hz = Number(els.hz.value);
    const duty = Number(els.duty.value);
    const rampUp = Number(els.rampUp.value);
    const rampDown = Number(els.rampDown.value);
    els.labelHz.textContent = `${formatHz(hz)} Hz`;
    els.labelDuty.textContent = `${duty}%`;
    els.labelRampUp.textContent = `${rampUp} s`;
    els.labelRampDown.textContent = `${rampDown} s`;
  }

  function formatHz(hz) {
    return Number.isInteger(hz) ? String(hz) : hz.toFixed(1);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function showScreen(name) {
    els.settings.classList.toggle("hidden", name !== "settings");
    els.countdown.classList.toggle("hidden", name !== "countdown");
    els.session.classList.toggle("hidden", name !== "session");
    els.done.classList.toggle("hidden", name !== "done");
  }

  function renderProfiles() {
    els.profileGrid.innerHTML = "";
    for (const profile of PROFILES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "profile-btn" + (profile.id === activeProfileId ? " active" : "");
      btn.dataset.profileId = profile.id;
      btn.innerHTML = `<span class="name">${profile.name}</span><span class="meta">${profile.meta}</span>`;
      btn.addEventListener("click", () => selectProfile(profile.id));
      els.profileGrid.appendChild(btn);
    }
  }

  function selectProfile(id) {
    activeProfileId = id;
    const profile = PROFILES.find((p) => p.id === id);
    if (!profile) return;
    if (profile.id === "egyeni") {
      draft = loadCustom() || defaultSettings();
    } else {
      draft = { ...profile.settings };
    }
    writeForm(draft);
    renderProfiles();
  }

  function markCustomDirty() {
    activeProfileId = "egyeni";
    renderProfiles();
  }

  async function requestWakeLock() {
    try {
      if ("wakeLock" in navigator) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => {
          wakeLock = null;
        });
      }
    } catch {
      /* ignore – not critical */
    }
  }

  async function releaseWakeLock() {
    try {
      if (wakeLock) await wakeLock.release();
    } catch {
      /* ignore */
    }
    wakeLock = null;
  }

  async function enterFullscreen() {
    const root = document.documentElement;
    try {
      if (!document.fullscreenElement && root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: "hide" });
      } else if (
        !document.webkitFullscreenElement &&
        root.webkitRequestFullscreen
      ) {
        root.webkitRequestFullscreen();
      }
    } catch {
      /* mobile browsers often block – PWA standalone still helps */
    }
  }

  async function exitFullscreen() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (
        document.webkitFullscreenElement &&
        document.webkitExitFullscreen
      ) {
        document.webkitExitFullscreen();
      }
    } catch {
      /* ignore */
    }
  }

  function setCircles(nextLeft, nextRight) {
    if (nextLeft !== leftOn) {
      leftOn = nextLeft;
      els.circleLeft.classList.toggle("on", leftOn);
    }
    if (nextRight !== rightOn) {
      rightOn = nextRight;
      els.circleRight.classList.toggle("on", rightOn);
    }
  }

  function clearCircles() {
    setCircles(false, false);
  }

  /**
   * Hz over time:
   * ramp-up: BASE → target
   * hold: target
   * ramp-down: target → BASE
   */
  function hzAt(elapsedSec, settings) {
    const totalSec = settings.durationMin * 60;
    const up = Math.min(settings.rampUpSec, totalSec / 2);
    const down = Math.min(settings.rampDownSec, totalSec / 2);
    const holdEnd = totalSec - down;
    const target = settings.hz;

    if (elapsedSec < up) {
      if (up <= 0) return target;
      const t = elapsedSec / up;
      return BASE_HZ + (target - BASE_HZ) * t;
    }
    if (elapsedSec < holdEnd) {
      return target;
    }
    if (elapsedSec < totalSec) {
      if (down <= 0) return BASE_HZ;
      const t = (elapsedSec - holdEnd) / down;
      return target + (BASE_HZ - target) * t;
    }
    return BASE_HZ;
  }

  function phaseName(elapsedSec, settings) {
    const totalSec = settings.durationMin * 60;
    const up = Math.min(settings.rampUpSec, totalSec / 2);
    const down = Math.min(settings.rampDownSec, totalSec / 2);
    const holdEnd = totalSec - down;
    if (elapsedSec < up) return "Fölfutás";
    if (elapsedSec < holdEnd) return "Tartás";
    if (elapsedSec < totalSec) return "Lecsengés";
    return "Vége";
  }

  function startSession(settings) {
    sessionRunning = true;
    clearCircles();
    showScreen("session");
    els.hud.classList.remove("dimmed");
    els.tapHint.classList.remove("dimmed");
    enterFullscreen();
    requestWakeLock();

    const totalSec = settings.durationMin * 60;
    const duty = settings.duty / 100;
    const alternate = settings.mode === "alternate";
    const startedAt = performance.now();
    let phase = 0;
    let lastTs = startedAt;
    let hudFrames = 0;

    // Dim HUD after a few seconds so it doesn't distract
    const hudDimTimer = setTimeout(() => {
      els.hud.classList.add("dimmed");
      els.tapHint.classList.add("dimmed");
    }, 4000);

    const tick = (now) => {
      if (!sessionRunning) return;

      const elapsedSec = (now - startedAt) / 1000;
      if (elapsedSec >= totalSec) {
        finishSession();
        return;
      }

      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const hz = hzAt(elapsedSec, settings);
      phase += hz * dt;
      // keep phase bounded
      if (phase > 1e6) phase -= Math.floor(phase);

      const cyclePos = phase - Math.floor(phase);

      if (alternate) {
        // Mindkét szem a cél-Hz-en villan, 180° fáziseltolással.
        const leftFlash = cyclePos < duty;
        const rightPos = (cyclePos + 0.5) % 1;
        const rightFlash = rightPos < duty;
        setCircles(leftFlash, rightFlash);
      } else {
        const flashOn = cyclePos < duty;
        setCircles(flashOn, flashOn);
      }

      hudFrames++;
      if (hudFrames % 8 === 0) {
        els.hudPhase.textContent = phaseName(elapsedSec, settings);
        els.hudHz.textContent = `${formatHz(Math.round(hz * 10) / 10)} Hz`;
        els.hudTime.textContent = formatTime(totalSec - elapsedSec);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    // stash cleanup refs on function
    startSession._hudDimTimer = hudDimTimer;
  }

  function stopEngine() {
    sessionRunning = false;
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (startSession._hudDimTimer) {
      clearTimeout(startSession._hudDimTimer);
      startSession._hudDimTimer = null;
    }
    clearCircles();
    releaseWakeLock();
  }

  function finishSession() {
    stopEngine();
    showScreen("done");
    // Stay black/fullscreen until tap – then exit
  }

  function abortToSettings() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    stopEngine();
    exitFullscreen();
    showScreen("settings");
  }

  function beginCountdown(settings) {
    saveCustom(settings);
    draft = settings;
    activeProfileId = "egyeni";
    renderProfiles();

    let remaining = settings.countdownSec;
    els.countdownNumber.textContent = String(remaining);
    showScreen("countdown");

    countdownTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownTimer);
        countdownTimer = null;
        startSession(settings);
        return;
      }
      els.countdownNumber.textContent = String(remaining);
    }, 1000);
  }

  function onStart() {
    const settings = readForm();
    // Clamp safety: max 30 min already in UI
    if (settings.durationMin > 30) settings.durationMin = 30;
    if (settings.hz < 1) settings.hz = 1;
    if (settings.hz > 40) settings.hz = 40;
    beginCountdown(settings);
  }

  function bindForm() {
    ["hz", "duty", "rampUp", "rampDown"].forEach((key) => {
      els[key].addEventListener("input", () => {
        updateLabels();
        markCustomDirty();
      });
    });
    els.duration.addEventListener("change", markCustomDirty);
    els.countdownSelect.addEventListener("change", markCustomDirty);
    document.querySelectorAll('input[name="mode"]').forEach((el) => {
      el.addEventListener("change", markCustomDirty);
    });
  }

  function bindActions() {
    els.btnStart.addEventListener("click", onStart);
    els.btnCancelCountdown.addEventListener("click", abortToSettings);

    els.session.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      abortToSettings();
    });

    els.done.addEventListener("pointerdown", () => {
      exitFullscreen();
      showScreen("settings");
    });

    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState === "visible" && sessionRunning) {
        await requestWakeLock();
      }
    });

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      els.btnInstall.hidden = false;
    });

    els.btnInstall.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      els.btnInstall.hidden = true;
    });
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        /* offline cache optional */
      });
    });
  }

  function init() {
    writeForm(draft);
    renderProfiles();
    bindForm();
    bindActions();
    registerSW();
    showScreen("settings");
  }

  init();
})();
