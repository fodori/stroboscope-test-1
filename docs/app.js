(() => {
  "use strict";

  const STORAGE_KEY = "stroboscope-custom-v1";
  const BASE_HZ = 0.2;

  const PROFILES = [
    {
      id: "calm",
      name: "Calm",
      meta: "8 Hz · sync · 10 min",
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
      id: "focus",
      name: "Focus",
      meta: "12 Hz · alternate · 10 min",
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
      id: "deep",
      name: "Deep",
      meta: "6 Hz · sync · 20 min",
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
      id: "custom",
      name: "Custom",
      meta: "Last saved settings",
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

  let activeProfileId = "custom";
  let deferredInstallPrompt = null;
  let countdownTimer = null;
  let wakeLock = null;
  let rafId = null;
  let sessionRunning = false;
  let lastLeftBright = -1;
  let lastRightBright = -1;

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
    return (Math.round(hz * 10) / 10).toFixed(1);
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
    if (profile.id === "custom") {
      draft = loadCustom() || defaultSettings();
    } else {
      draft = { ...profile.settings };
    }
    writeForm(draft);
    renderProfiles();
  }

  function markCustomDirty() {
    activeProfileId = "custom";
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

  function setBrightness(left, right) {
    // Quantize to ~0.001 to skip redundant style writes
    const l = Math.round(left * 1000) / 1000;
    const r = Math.round(right * 1000) / 1000;
    if (l !== lastLeftBright) {
      lastLeftBright = l;
      els.circleLeft.style.opacity = String(l);
    }
    if (r !== lastRightBright) {
      lastRightBright = r;
      els.circleRight.style.opacity = String(r);
    }
  }

  function clearCircles() {
    setBrightness(0, 0);
  }

  /**
   * Smooth flash envelope: sine arch over the duty window (0→1→0), then black.
   * Fade speed follows frequency automatically (shorter period ⇒ faster fade).
   */
  function pulseBrightness(cyclePos, duty) {
    if (duty <= 0) return 0;
    if (cyclePos >= duty) return 0;
    return Math.sin((cyclePos / duty) * Math.PI);
  }

  function frac(x) {
    return x - Math.floor(x);
  }

  /**
   * Instantaneous Hz schedule:
   * ramp-up: BASE (0.2) → target
   * hold: target
   * ramp-down: target → BASE (0.2)
   */
  function hzAt(elapsedSec, settings) {
    const totalSec = settings.durationMin * 60;
    const up = Math.min(Math.max(0, settings.rampUpSec), totalSec / 2);
    const down = Math.min(Math.max(0, settings.rampDownSec), totalSec / 2);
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

  /**
   * Exact cycle phase from absolute time (analytic integral of hz schedule).
   * Avoids frame-dt drift so hold frequency stays accurate to ≪ 0.1 Hz.
   */
  function phaseCyclesAt(elapsedSec, settings) {
    if (elapsedSec <= 0) return 0;

    const totalSec = settings.durationMin * 60;
    const up = Math.min(Math.max(0, settings.rampUpSec), totalSec / 2);
    const down = Math.min(Math.max(0, settings.rampDownSec), totalSec / 2);
    const holdEnd = totalSec - down;
    const target = settings.hz;
    const base = BASE_HZ;
    const t = Math.min(elapsedSec, totalSec);

    let phase = 0;

    // Ramp up [0, up]: hz = base + (target-base)*τ/up
    if (up > 0) {
      const dt = Math.min(t, up);
      phase += base * dt + ((target - base) * dt * dt) / (2 * up);
    }

    if (t <= up) return phase;

    // Hold [up, holdEnd]: constant target
    {
      const dt = Math.min(t, holdEnd) - up;
      if (dt > 0) phase += target * dt;
    }

    if (t <= holdEnd) return phase;

    // Ramp down [holdEnd, total]: hz = target + (base-target)*τ/down
    {
      const dt = t - holdEnd;
      if (down > 0) {
        phase += target * dt + ((base - target) * dt * dt) / (2 * down);
      } else {
        phase += base * dt;
      }
    }

    return phase;
  }

  function phaseName(elapsedSec, settings) {
    const totalSec = settings.durationMin * 60;
    const up = Math.min(Math.max(0, settings.rampUpSec), totalSec / 2);
    const down = Math.min(Math.max(0, settings.rampDownSec), totalSec / 2);
    const holdEnd = totalSec - down;
    if (elapsedSec < up) return "Ramp up";
    if (elapsedSec < holdEnd) return "Hold";
    if (elapsedSec < totalSec) return "Ramp down";
    return "Done";
  }

  function startSession(settings) {
    sessionRunning = true;
    lastLeftBright = -1;
    lastRightBright = -1;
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
    let lastHudAt = 0;

    const hudDimTimer = setTimeout(() => {
      els.hud.classList.add("dimmed");
      els.tapHint.classList.add("dimmed");
    }, 4000);

    const tick = (now) => {
      if (!sessionRunning) return;

      // Absolute timeline from high-res clock (not cumulative dt)
      const elapsedSec = (now - startedAt) / 1000;
      if (elapsedSec >= totalSec) {
        finishSession();
        return;
      }

      const hz = hzAt(elapsedSec, settings);
      const cyclePos = frac(phaseCyclesAt(elapsedSec, settings));

      if (alternate) {
        setBrightness(
          pulseBrightness(cyclePos, duty),
          pulseBrightness(frac(cyclePos + 0.5), duty)
        );
      } else {
        const b = pulseBrightness(cyclePos, duty);
        setBrightness(b, b);
      }

      if (now - lastHudAt > 200) {
        lastHudAt = now;
        els.hudPhase.textContent = phaseName(elapsedSec, settings);
        els.hudHz.textContent = `${formatHz(hz)} Hz`;
        els.hudTime.textContent = formatTime(totalSec - elapsedSec);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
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
    activeProfileId = "custom";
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
    if (settings.durationMin < 1) settings.durationMin = 1;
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
