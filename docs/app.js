(() => {
  "use strict";

  const APP_VERSION = "0.14.2";
  const STORAGE_KEY = "stroboscope-custom-v1";
  const EYE_GAP_KEY = "stroboscope-eye-gap-v1";
  const EYE_GAP_DEFAULT = 50;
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
        edge: "sharp",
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
        edge: "sharp",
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
        edge: "sharp",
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
    edge: "sharp",
  });

  const $ = (id) => document.getElementById(id);

  const els = {
    settings: $("screen-settings"),
    countdown: $("screen-countdown"),
    session: $("screen-session"),
    calibrate: $("screen-calibrate"),
    done: $("screen-done"),
    eyeGap: $("input-eye-gap"),
    labelEyeGap: $("label-eye-gap"),
    btnEyeSpacing: $("btn-eye-spacing"),
    btnCalibrateDone: $("btn-calibrate-done"),
    btnExit: $("btn-exit"),
    btnShare: $("btn-share"),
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
  let beatTimer = null;
  let altTimer = null;
  let sessionRunning = false;
  /** @type {Record<string, number | null>} */
  const offTimers = { left: null, right: null };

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
      edge: document.querySelector('input[name="edge"]:checked')?.value === "fade"
        ? "fade"
        : "sharp",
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
    const edgeRadio = document.querySelector(
      `input[name="edge"][value="${settings.edge === "fade" ? "fade" : "sharp"}"]`
    );
    if (edgeRadio) edgeRadio.checked = true;
    updateLabels();
    syncEdgeControls();
  }

  function syncEdgeControls() {
    const fade =
      document.querySelector('input[name="edge"]:checked')?.value === "fade";
    els.duty.disabled = fade;
    const field = $("field-duty");
    if (field) field.classList.toggle("is-disabled", fade);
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
    els.calibrate.classList.toggle("hidden", name !== "calibrate");
    els.done.classList.toggle("hidden", name !== "done");
  }

  function clampEyeGap(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return EYE_GAP_DEFAULT;
    return Math.min(72, Math.max(28, n));
  }

  function loadEyeGap() {
    try {
      const raw = localStorage.getItem(EYE_GAP_KEY);
      if (raw == null) return EYE_GAP_DEFAULT;
      return clampEyeGap(raw);
    } catch {
      return EYE_GAP_DEFAULT;
    }
  }

  function applyEyeGap(gap) {
    const value = clampEyeGap(gap);
    document.documentElement.style.setProperty("--eye-gap", String(value));
    if (els.eyeGap) els.eyeGap.value = String(value);
    if (els.labelEyeGap) els.labelEyeGap.textContent = String(value);
    return value;
  }

  function saveEyeGap(gap) {
    const value = applyEyeGap(gap);
    localStorage.setItem(EYE_GAP_KEY, String(value));
    return value;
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

  function clearOffTimer(key) {
    if (offTimers[key] != null) {
      clearTimeout(offTimers[key]);
      offTimers[key] = null;
    }
  }

  function clearCircles() {
    clearOffTimer("left");
    clearOffTimer("right");
    els.session.classList.remove("edge-fade");
    els.session.style.removeProperty("--fade-ms");
    els.circleLeft.style.removeProperty("--fade-ms");
    els.circleRight.style.removeProperty("--fade-ms");
    els.circleLeft.classList.remove("on");
    els.circleRight.classList.remove("on");
  }

  /** Hard white for onMs, then hard black. No fade. One off-timer per eye. */
  function flashEye(key, el, onMs) {
    clearOffTimer(key);
    el.classList.add("on");
    offTimers[key] = setTimeout(() => {
      offTimers[key] = null;
      el.classList.remove("on");
    }, onMs);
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

  /**
   * One timer chain. Each beat schedules exactly one next beat after period.
   * No catch-up burst (no double flash), no dropped beat (chain always continues).
   * A few ms of timer lateness is fine. Hard on/off only.
   * Sync: both eyes every period. Alternate: L then R every half period
   * (each eye still flashes at the selected Hz).
   */
  function startSession(settings) {
    sessionRunning = true;
    if (beatTimer != null) {
      clearTimeout(beatTimer);
      beatTimer = null;
    }
    if (altTimer != null) {
      clearTimeout(altTimer);
      altTimer = null;
    }
    clearCircles();
    showScreen("session");
    els.hud.classList.remove("dimmed");
    els.tapHint.classList.remove("dimmed");
    enterFullscreen();
    requestWakeLock();

    const totalSec = settings.durationMin * 60;

    if (settings.edge === "fade") {
      // One shared clock. Alternate steps are half a period, so the lagging
      // eye cannot catch up when the ramp shortens the interval.
      // Each eye only updates its own CSS duration, one frame before it toggles.
      els.session.classList.add("edge-fade");
      const startedAt = performance.now();
      const alternate = settings.mode === "alternate";
      const eyes = [
        { key: "left", el: els.circleLeft, appliedMs: -1 },
        { key: "right", el: els.circleRight, appliedMs: -1 },
      ];
      let side = 0;

      const hudDimTimer = setTimeout(() => {
        els.hud.classList.add("dimmed");
        els.tapHint.classList.add("dimmed");
      }, 4000);

      const cycle = () => {
        if (!sessionRunning) return;
        const elapsedSec = (performance.now() - startedAt) / 1000;
        if (elapsedSec >= totalSec) {
          finishSession();
          return;
        }
        const hz = Math.max(0.05, hzAt(elapsedSec, settings));
        const fadeMs = Math.max(1, Math.round(500 / hz));
        const stepMs = alternate ? fadeMs : fadeMs * 2;
        const targets = alternate ? [eyes[side]] : eyes;

        const run = () => {
          if (!sessionRunning) return;
          beatTimer = setTimeout(cycle, stepMs);
          for (const eye of targets) flashEye(eye.key, eye.el, fadeMs);
          if (alternate) side ^= 1;
          els.hudPhase.textContent = phaseName(elapsedSec, settings);
          els.hudHz.textContent = `${formatHz(hz)} Hz`;
          els.hudTime.textContent = formatTime(totalSec - elapsedSec);
        };

        let durationChanged = false;
        for (const eye of targets) {
          if (fadeMs !== eye.appliedMs) {
            eye.appliedMs = fadeMs;
            eye.el.style.setProperty("--fade-ms", `${fadeMs}ms`);
            durationChanged = true;
          }
        }
        if (durationChanged) {
          requestAnimationFrame(run);
          return;
        }
        run();
      };

      cycle();
      startSession._hudDimTimer = hudDimTimer;
      return;
    }

    const duty = Math.min(0.9, Math.max(0.05, settings.duty / 100));
    const alternate = settings.mode === "alternate";
    const startedAt = performance.now();
    let altSide = 0;

    const hudDimTimer = setTimeout(() => {
      els.hud.classList.add("dimmed");
      els.tapHint.classList.add("dimmed");
    }, 4000);

    const onBeat = () => {
      if (!sessionRunning) return;

      const now = performance.now();
      const elapsedSec = (now - startedAt) / 1000;
      if (elapsedSec >= totalSec) {
        finishSession();
        return;
      }

      const hz = Math.max(0.05, hzAt(elapsedSec, settings));
      const periodMs = 1000 / hz;
      const stepMs = alternate ? periodMs / 2 : periodMs;
      // On-time shorter than the gap before THIS eye flashes again
      const onMs = Math.max(16, Math.min(periodMs * duty, periodMs - 20));

      // Next beat is armed before the flash so work time is not added to the gap.
      beatTimer = setTimeout(onBeat, stepMs);

      if (alternate) {
        if (altSide === 0) flashEye("left", els.circleLeft, onMs);
        else flashEye("right", els.circleRight, onMs);
        altSide ^= 1;
      } else {
        flashEye("left", els.circleLeft, onMs);
        flashEye("right", els.circleRight, onMs);
      }

      els.hudPhase.textContent = phaseName(elapsedSec, settings);
      els.hudHz.textContent = `${formatHz(hz)} Hz`;
      els.hudTime.textContent = formatTime(totalSec - elapsedSec);
    };

    onBeat();
    startSession._hudDimTimer = hudDimTimer;
  }

  function stopEngine() {
    sessionRunning = false;
    if (beatTimer != null) {
      clearTimeout(beatTimer);
      beatTimer = null;
    }
    if (altTimer != null) {
      clearTimeout(altTimer);
      altTimer = null;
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
    document.querySelectorAll('input[name="mode"], input[name="edge"]').forEach((el) => {
      el.addEventListener("change", () => {
        markCustomDirty();
        syncEdgeControls();
      });
    });
  }

  function bindActions() {
    els.btnStart.addEventListener("click", onStart);
    els.btnShare.addEventListener("click", async () => {
      const url = location.href.split("#")[0];
      const payload = {
        title: "Stroboscope",
        text: "Experimental meditation light stimulus",
        url,
      };
      if (navigator.share) {
        try {
          await navigator.share(payload);
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        els.btnShare.setAttribute("aria-label", "Link copied");
      } catch {
        window.prompt("Copy this link", url);
      }
    });
    els.btnExit.addEventListener("click", () => {
      window.close();
      // Some browsers ignore close() unless the window was script-opened.
      window.open("", "_self");
      window.close();
    });
    els.btnEyeSpacing.addEventListener("click", () => {
      applyEyeGap(loadEyeGap());
      showScreen("calibrate");
    });
    els.btnCalibrateDone.addEventListener("click", () => {
      saveEyeGap(els.eyeGap.value);
      showScreen("settings");
    });
    els.eyeGap.addEventListener("input", () => {
      saveEyeGap(els.eyeGap.value);
    });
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
    const ver = `v${APP_VERSION}`;
    const verEl = $("app-version");
    const verFooter = $("app-version-footer");
    if (verEl) verEl.textContent = ver;
    if (verFooter) verFooter.textContent = APP_VERSION;

    applyEyeGap(loadEyeGap());
    writeForm(draft);
    renderProfiles();
    bindForm();
    bindActions();
    registerSW();
    showScreen("settings");
  }

  init();
})();
