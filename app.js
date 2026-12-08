(function () {
  "use strict";

  const $ = function (id) { return document.getElementById(id); };
  const storage = window.IronStorage;
  const catalog = window.EXERCISE_CATALOG;
  const exerciseById = window.EXERCISE_BY_ID;

  const state = {
    view: "home",
    calendarDate: new Date(),
    filters: new Set(),
    selected: [],
    selectedRoutineId: null,
    selectedRoutineName: "",
    defaultSets: 3,
    weighedToday: false,
    session: null,
    timerId: null,
    wakeLock: null,
    audioContext: null,
    bluetoothDevice: null,
    heartCharacteristic: null,
    lastBpmAtRestStart: null
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function formatClock(milliseconds) {
    const seconds = Math.max(0, Math.floor(milliseconds / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    const remainder = seconds % 60;
    return (hours ? String(hours).padStart(2, "0") + ":" : "") +
      String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(function () { toast.classList.remove("show"); }, 2600);
  }

  function safely(action, message) {
    try {
      return action();
    } catch (error) {
      console.error(error);
      showToast(error.message || message || "Something went wrong.");
      return null;
    }
  }

  function setView(name) {
    state.view = name;
    document.querySelectorAll(".view").forEach(function (view) {
      view.classList.toggle("active", view.id === name + "View");
    });
    $("homeFooter").classList.toggle("hidden", name !== "home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openProfile() {
    const profile = storage.getProfile();
    $("profileBirthDate").value = profile ? profile.birthDate : "";
    $("profileBirthDate").max = dateKey(new Date());
    $("profileBodyFat").value = profile ? profile.bodyFat : "";
    $("profileWeight").value = profile ? profile.weight : "";
    const heightUnit = profile ? profile.heightUnit : "imperial";
    const weightUnit = profile ? profile.weightUnit : "lbs";
    document.querySelector('input[name="heightUnit"][value="' + heightUnit + '"]').checked = true;
    document.querySelector('input[name="weightUnit"][value="' + weightUnit + '"]').checked = true;
    $("heightFeet").value = profile ? profile.heightFeet : "";
    $("heightInches").value = profile ? profile.heightInches : "";
    $("heightCm").value = profile ? profile.heightCm : "";
    updateProfileUnits();
    if (!$("profileDialog").open) $("profileDialog").showModal();
  }

  function updateProfileUnits() {
    const unit = document.querySelector('input[name="heightUnit"]:checked').value;
    const isImperial = unit === "imperial";
    $("heightImperial").classList.toggle("hidden", !isImperial);
    $("heightMetric").classList.toggle("hidden", isImperial);
    $("heightFeet").disabled = !isImperial;
    $("heightInches").disabled = !isImperial;
    $("heightCm").disabled = isImperial;
  }

  function saveProfile(event) {
    event.preventDefault();
    if (!$("profileForm").reportValidity()) return;
    const isFirstProfile = !storage.getProfile();
    const heightUnit = document.querySelector('input[name="heightUnit"]:checked').value;
    if ((heightUnit === "imperial" && (!$("heightFeet").value || !$("heightInches").value)) ||
        (heightUnit === "metric" && !$("heightCm").value)) {
      showToast("Enter your height.");
      return;
    }
    safely(function () {
      storage.saveProfile({
        birthDate: $("profileBirthDate").value,
        bodyFat: $("profileBodyFat").value,
        weight: $("profileWeight").value,
        heightUnit: heightUnit,
        heightFeet: $("heightFeet").value,
        heightInches: $("heightInches").value,
        heightCm: $("heightCm").value,
        weightUnit: document.querySelector('input[name="weightUnit"]:checked').value
      });
      $("profileDialog").close();
      showToast("Profile saved locally.");
      renderCalendar();
      if (isFirstProfile && storage.getActiveSession()) checkRecovery();
    });
  }

  function sessionsForMonth() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    return storage.getSessions().filter(function (session) {
      const date = new Date(session.startedAt);
      return date.getFullYear() === year && date.getMonth() === month;
    });
  }

  function renderCalendar() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    const today = dateKey(new Date());
    const sessions = storage.getSessions();
    const sessionsByDate = sessions.reduce(function (map, session) {
      const key = dateKey(new Date(session.startedAt));
      (map[key] || (map[key] = [])).push(session);
      return map;
    }, {});
    $("monthLabel").textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const grid = $("calendarGrid");
    grid.replaceChildren();
    for (let index = 0; index < 42; index += 1) {
      const day = new Date(start);
      day.setDate(start.getDate() + index);
      const key = dateKey(day);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "calendar-day";
      button.textContent = day.getDate();
      button.setAttribute("aria-label", day.toLocaleDateString(undefined, { dateStyle: "long" }));
      if (day.getMonth() !== month) button.classList.add("other-month");
      if (key === today) button.classList.add("today");
      if (sessionsByDate[key]) {
        button.classList.add("logged");
        button.addEventListener("click", function () { openSummary(sessionsByDate[key], day); });
        button.setAttribute("aria-label", button.getAttribute("aria-label") + ", workout logged");
      } else {
        button.disabled = true;
      }
      grid.appendChild(button);
    }
    const monthSessions = sessionsForMonth();
    $("monthWorkouts").textContent = monthSessions.length;
    $("monthSets").textContent = monthSessions.reduce(function (sum, session) {
      return sum + session.exercises.reduce(function (exerciseSum, exercise) {
        return exerciseSum + exercise.sets.filter(function (set) { return set.endedAt; }).length;
      }, 0);
    }, 0);
    $("monthCalories").textContent = monthSessions.reduce(function (sum, session) {
      return sum + Number(session.estimatedCalories || 0);
    }, 0).toLocaleString();
  }

  function showAllRoutines(activeId) {
    const routines = window.BUILTIN_ROUTINES.concat(storage.getCustomRoutines());
    const container = $("routinePills");
    container.replaceChildren();
    routines.forEach(function (routine) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pill" + (routine.id === activeId ? " active" : "");
      button.textContent = routine.name;
      button.addEventListener("click", function () {
        loadRoutine(routine);
        showAllRoutines(routine.id);
      });
      container.appendChild(button);
    });
  }

  function renderBuilder() {
    showAllRoutines(state.selectedRoutineId);
    $("defaultSets").value = state.defaultSets;
    const filterContainer = $("muscleFilters");
    filterContainer.replaceChildren();
    window.EXERCISE_GROUPS.forEach(function (group) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "muscle-pill" + (state.filters.has(group) ? " active" : "");
      button.textContent = group;
      button.addEventListener("click", function () {
        if (state.filters.has(group)) state.filters.delete(group);
        else state.filters.add(group);
        button.classList.toggle("active", state.filters.has(group));
        renderBuilderExercises();
      });
      filterContainer.appendChild(button);
    });
    renderBuilderExercises();
  }

  function selectedItem(id) {
    return state.selected.find(function (item) { return item.id === id; });
  }

  function renderBuilderExercises() {
    const exercises = catalog.filter(function (exercise) {
      return state.filters.size === 0 || exercise.groups.some(function (group) { return state.filters.has(group); });
    });
    $("exercisePicker").replaceChildren();
    exercises.forEach(function (exercise) {
      const chosen = selectedItem(exercise.id) || { id: exercise.id, variant: "Free Weight", sets: state.defaultSets };
      const card = document.createElement("article");
      card.className = "exercise-choice" + (selectedItem(exercise.id) ? " selected" : "");
      card.innerHTML =
        '<div class="exercise-choice-top"><div><h3>' + escapeHtml(exercise.name) +
        '</h3><p>' + escapeHtml(exercise.groups.join(" · ")) +
        '</p></div><button type="button" class="check-button" aria-label="Select ' +
        escapeHtml(exercise.name) + '">' + (selectedItem(exercise.id) ? "✓" : "+") +
        '</button></div><div class="exercise-controls"><select aria-label="Variant for ' +
        escapeHtml(exercise.name) + '">' + Object.keys(exercise.variants).map(function (variant) {
          return '<option value="' + escapeHtml(variant) + '"' + (variant === chosen.variant ? " selected" : "") +
            '>' + escapeHtml(exercise.variants[variant]) + '</option>';
        }).join("") + '</select><input type="number" min="1" max="10" step="1" value="' +
        Number(chosen.sets || 3) + '" aria-label="Number of sets"></div>';
      const check = card.querySelector(".check-button");
      check.classList.toggle("selected", Boolean(selectedItem(exercise.id)));
      check.addEventListener("click", function () {
        const current = selectedItem(exercise.id);
        if (current) state.selected = state.selected.filter(function (item) { return item.id !== exercise.id; });
        else state.selected.push({
          id: exercise.id,
          variant: card.querySelector("select").value,
          sets: Math.max(1, Number(card.querySelector("input").value) || state.defaultSets)
        });
        renderBuilderExercises();
      });
      card.querySelector("select").addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.variant = event.target.value;
      });
      card.querySelector("input").addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.sets = Math.max(1, Math.min(10, Number(event.target.value) || 3));
      });
      $("exercisePicker").appendChild(card);
    });
    $("selectedCount").textContent = state.selected.reduce(function (sum, item) { return sum + item.sets; }, 0) + " sets · " + state.selected.length + " exercises";
  }

  function loadRoutine(routine) {
    state.selected = routine.items.map(function (item) {
      const migratedId = item.id === "core" ? "cable-crunch" : (item.id === "neck" ? "neck-up-down" : item.id);
      const definition = exerciseById[migratedId];
      if (!definition) throw new Error("Routine contains an unavailable exercise: " + item.id);
      const variant = definition.variants[item.variant] ? item.variant : "Free Weight";
      return { id: migratedId, variant: variant, sets: Number(item.sets || state.defaultSets) };
    });
    state.selectedRoutineId = routine.id;
    state.selectedRoutineName = routine.name;
    renderBuilderExercises();
  }

  function openBuilder() {
    if (!storage.getProfile()) {
      openProfile();
      return;
    }
    state.selected = [];
    state.selectedRoutineId = null;
    state.selectedRoutineName = "";
    state.defaultSets = 3;
    state.weighedToday = false;
    state.filters.clear();
    $("weighedNo").classList.add("active");
    $("weighedYes").classList.remove("active");
    $("todayWeightWrap").classList.add("hidden");
    const profile = storage.getProfile();
    const weighIn = storage.getWeighIn(dateKey(new Date()));
    $("todayWeightInput").value = weighIn ? weighIn.weight : profile.weight;
    renderBuilder();
    setView("builder");
  }

  function startWorkout() {
    if (!state.selected.length) {
      showToast("Choose at least one exercise.");
      return;
    }
    if (state.weighedToday) {
      const logged = safely(function () {
        return storage.logWeighIn(dateKey(new Date()), $("todayWeightInput").value);
      });
      if (!logged) return;
    }
    const now = Date.now();
    state.session = {
      id: uid("session-"),
      name: state.selectedRoutineName || "Workout Today",
      startedAt: now,
      endedAt: null,
      currentExerciseIndex: 0,
      currentSetIndex: 0,
      phase: "ready",
      restSeconds: 150,
      restEndsAt: null,
      exercises: state.selected.map(function (item) {
        const previous = storage.getLastTopSet(item.id, item.variant);
        return {
          id: item.id,
          variant: item.variant,
          sets: Array.from({ length: Math.max(1, Number(item.sets)) }, function (_, index) {
            return {
              number: index + 1,
              kind: "Working",
              weight: previous ? Number(previous.weight || 0) : 0,
              reps: previous ? Number(previous.reps || 8) : 8,
              startedAt: null,
              endedAt: null,
              restStartedAt: null,
              restEndedAt: null,
              restPlannedSeconds: 150,
              pr: false
            };
          })
        };
      }),
      heartRate: { samples: [], average: null, peak: null, recoveries: [] }
    };
    persistSession();
    beginRunner();
  }

  function currentExercise() {
    if (!state.session || !Array.isArray(state.session.exercises)) return null;
    return state.session.exercises[state.session.currentExerciseIndex] || null;
  }

  function currentSet() {
    const exercise = currentExercise();
    return exercise && Array.isArray(exercise.sets)
      ? exercise.sets[state.session.currentSetIndex] || null
      : null;
  }

  function persistSession() {
    if (state.session) safely(function () { storage.saveActiveSession(state.session); });
  }

  function beginRunner() {
    setView("runner");
    acquireWakeLock();
    $("connectHr").disabled = !navigator.bluetooth;
    $("connectHr").classList.toggle("hidden", !navigator.bluetooth);
    $("manualPeakWrap").classList.toggle("hidden", Boolean(state.heartCharacteristic));
    renderRunner();
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 250);
    tick();
  }

  async function acquireWakeLock() {
    if (!state.session || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", function () { state.wakeLock = null; });
    } catch (error) {
      console.info("Screen wake lock unavailable:", error.message);
    }
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      state.wakeLock.release().catch(function () {});
      state.wakeLock = null;
    }
  }

  async function unlockAudio() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!state.audioContext) state.audioContext = new AudioContextClass();
      if (state.audioContext.state === "suspended") await state.audioContext.resume();
    } catch (error) {
      console.info("Audio unlock failed:", error.message);
    }
  }

  async function chime() {
    await unlockAudio();
    if (!state.audioContext || state.audioContext.state !== "running") return;
    try {
      [0, 0.18].forEach(function (delay, index) {
        const oscillator = state.audioContext.createOscillator();
        const gain = state.audioContext.createGain();
        const start = state.audioContext.currentTime + delay;
        oscillator.frequency.value = index ? 880 : 660;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
        oscillator.connect(gain).connect(state.audioContext.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.31);
      });
    } catch (error) {
      console.info("Rest chime failed:", error.message);
    }
  }

  function renderPrevious(exercise, set) {
    if (!exercise || !set) {
      $("previousSet").textContent = "";
      return;
    }
    const previous = storage.getLastTopSet(exercise.id, exercise.variant);
    const isPr = set.kind === "Working" && set.endedAt &&
      storage.isPersonalRecord(exercise.id, exercise.variant, set.weight, set.reps);
    let copy = previous ? "Previous: " + previous.weight + " × " + previous.reps + " reps" : "No prior history for this variant";
    if (isPr) copy += ' <span class="pr-badge">PR</span>';
    $("previousSet").innerHTML = copy;
    set.pr = Boolean(isPr);
  }

  function renderRunner() {
    if (!state.session) return;
    const exercise = currentExercise();
    const set = currentSet();
    if (!exercise || !set) {
      renderComplete();
      return;
    }
    const definition = exerciseById[exercise.id];
    const isActive = state.session.phase === "active-set";
    const isRest = state.session.phase === "rest";
    const complete = state.session.phase === "complete";
    $("runnerExercise").textContent = definition ? definition.name : exercise.id;
    $("runnerVariantName").textContent = definition ? definition.variants[exercise.variant] : "";
    $("runnerModality").textContent = exercise.variant;
    $("runnerProgress").textContent = "Exercise " + (state.session.currentExerciseIndex + 1) + " of " + state.session.exercises.length;
    $("setCounter").textContent = complete ? "Workout complete" : "Set " + (set ? set.number : 1) + " of " + exercise.sets.length;
    $("setWeight").value = set ? Number(set.weight || 0) : 0;
    $("setReps").value = set ? Number(set.reps || 0) : 0;
    document.querySelectorAll(".segment").forEach(function (button) {
      button.classList.toggle("active", Boolean(set) && button.dataset.kind === set.kind);
      button.disabled = isActive || isRest || complete;
    });
    $("setEntry").classList.toggle("hidden", !isRest);
    $("restPanel").classList.toggle("hidden", !isRest);
    $("activeTimer").classList.toggle("hidden", isRest || complete);
    $("activeTimer").textContent = isActive && set && set.startedAt ? formatClock(Date.now() - set.startedAt) : "00:00";
    const action = $("setAction");
    action.classList.toggle("end", isActive);
    action.disabled = complete;
    const setNumber = set ? set.number : 1;
    let actionLabel = "START SET " + setNumber + " OF " + exercise.sets.length;
    if (complete) actionLabel = "ALL SETS COMPLETE";
    else if (isActive) actionLabel = "END SET " + setNumber + " OF " + exercise.sets.length;
    else if (isRest) {
      if (setNumber < exercise.sets.length) {
        actionLabel = "START SET " + (setNumber + 1) + " OF " + exercise.sets.length;
      } else {
        const nextExercise = state.session.exercises[state.session.currentExerciseIndex + 1];
        actionLabel = nextExercise && Array.isArray(nextExercise.sets)
          ? "NEXT: START SET 1 OF " + nextExercise.sets.length
          : "FINISH SETS";
      }
    }
    action.textContent = actionLabel;
    renderPrevious(exercise, set);
    updateHrUi();
  }

  function renderComplete() {
    $("runnerExercise").textContent = "Workout Complete";
    $("runnerVariantName").textContent = "Save your session to update the calendar.";
    $("runnerProgress").textContent = "All exercises finished";
    $("setCounter").textContent = "Ready to save";
    $("setAction").textContent = "ALL SETS COMPLETE";
    $("setAction").disabled = true;
    $("setEntry").classList.add("hidden");
    $("restPanel").classList.add("hidden");
    $("activeTimer").classList.add("hidden");
    $("previousSet").textContent = "";
  }

  function setAction() {
    if (!state.session || state.session.phase === "complete") return;
    const set = currentSet();
    if (!set) return;
    if (state.session.phase === "active-set") {
      endCurrentSet();
    } else if (state.session.phase === "rest") {
      finishRest(true);
    } else {
      startCurrentSet();
    }
  }

  function startCurrentSet() {
    const set = currentSet();
    if (!set) return;
    set.startedAt = Date.now();
    set.endedAt = null;
    state.session.phase = "active-set";
    state.session.restEndsAt = null;
    persistSession();
    acquireWakeLock();
    renderRunner();
  }

  function endCurrentSet() {
    const set = currentSet();
    if (!set || !set.startedAt) return;
    set.endedAt = Date.now();
    set.restStartedAt = Date.now();
    set.restPlannedSeconds = state.session.restSeconds;
    set.restEndedAt = null;
    state.session.phase = "rest";
    state.session.restEndsAt = Date.now() + state.session.restSeconds * 1000;
    state.lastBpmAtRestStart = currentBpm();
    state.session.heartRate.recoveries.push({
      startedAt: set.restStartedAt,
      baseline: state.lastBpmAtRestStart,
      recoveryAt60: null,
      drop: null
    });
    unlockAudio();
    persistSession();
    renderRunner();
    updateCalories();
  }

  function finishRest(skipped) {
    if (!state.session || state.session.phase !== "rest") return;
    const set = currentSet();
    if (set) set.restEndedAt = Date.now();
    state.session.phase = "ready";
    state.session.restEndsAt = null;
    const exercise = currentExercise();
    if (!exercise || !Array.isArray(exercise.sets) || !set) {
      state.session.phase = "complete";
    } else if (state.session.currentSetIndex + 1 < exercise.sets.length) {
      state.session.currentSetIndex += 1;
    } else if (state.session.currentExerciseIndex + 1 < state.session.exercises.length) {
      state.session.currentExerciseIndex += 1;
      state.session.currentSetIndex = 0;
    } else {
      state.session.phase = "complete";
    }
    if (!skipped) chime();
    persistSession();
    renderRunner();
  }

  function adjustRest(deltaSeconds) {
    if (!state.session || state.session.phase !== "rest") return;
    const set = currentSet();
    const previous = Number(state.session.restSeconds || 150);
    const updated = Math.max(120, Math.min(180, previous + deltaSeconds));
    const difference = updated - previous;
    state.session.restSeconds = updated;
    if (set) set.restPlannedSeconds = Math.max(120, Number(set.restPlannedSeconds || previous) + difference);
    state.session.restEndsAt += difference * 1000;
    persistSession();
    tick();
  }

  function updateSetInput(inputId, delta) {
    const input = $(inputId);
    const value = Math.max(0, (Number(input.value) || 0) + Number(delta));
    input.value = Number.isInteger(value) ? value : Math.round(value * 100) / 100;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function setInputChanged() {
    const set = currentSet();
    if (!set) return;
    set.weight = Math.max(0, Number($("setWeight").value) || 0);
    set.reps = Math.max(0, Math.round(Number($("setReps").value) || 0));
    renderPrevious(currentExercise(), set);
    persistSession();
  }

  function tick() {
    if (!state.session) return;
    const now = Date.now();
    $("sessionTimer").textContent = formatClock(now - state.session.startedAt);
    const set = currentSet();
    if (state.session.phase === "active-set" && set && set.startedAt) {
      $("activeTimer").textContent = formatClock(now - set.startedAt);
    } else if (state.session.phase === "rest") {
      const remaining = Math.max(0, Number(state.session.restEndsAt || now) - now);
      $("restTimer").textContent = formatClock(remaining);
      updateRecovery(now);
      if (remaining === 0) finishRest(false);
    }
    updateCalories();
  }

  function updateCalories() {
    if (!state.session) return;
    const calories = storage.estimateCalories(state.session, storage.getProfile(), Date.now());
    state.session.estimatedCalories = calories;
    $("liveCalories").textContent = "~" + calories + " kcal burned";
  }

  function saveWorkout() {
    if (!state.session) return;
    if (state.session.phase === "active-set" && currentSet()) {
      const set = currentSet();
      if (!set.endedAt) set.endedAt = Date.now();
    }
    if (state.session.phase === "rest" && currentSet() && !currentSet().restEndedAt) {
      currentSet().restEndedAt = Date.now();
    }
    state.session.endedAt = Date.now();
    state.session.phase = "saved";
    const heartRate = state.session.heartRate;
    const samples = heartRate.samples.map(function (sample) { return sample.bpm; });
    heartRate.average = samples.length ? Math.round(samples.reduce(function (a, b) { return a + b; }, 0) / samples.length) : null;
    heartRate.peak = samples.length ? Math.max.apply(null, samples) : Number(heartRate.peak || 0) || null;
    heartRate.recoveryDrop = heartRate.recoveries.reduce(function (best, recovery) {
      return recovery.drop === null ? best : Math.max(best, Number(recovery.drop));
    }, 0) || null;
    state.session.estimatedCalories = storage.estimateCalories(state.session, storage.getProfile(), Date.now());
    state.session.exercises.forEach(function (exercise) {
      exercise.sets.forEach(function (set) {
        if (set.endedAt && set.kind === "Working") {
          set.pr = storage.isPersonalRecord(exercise.id, exercise.variant, set.weight, set.reps);
        }
      });
    });
    safely(function () {
      storage.saveSession(state.session);
      state.session = null;
      clearInterval(state.timerId);
      state.timerId = null;
      releaseWakeLock();
      renderCalendar();
      setView("home");
      showToast("Workout saved.");
    });
  }

  function currentBpm() {
    const samples = state.session && state.session.heartRate.samples;
    return samples && samples.length ? samples[samples.length - 1].bpm : null;
  }

  function updateRecovery(now) {
    if (!state.session || state.session.phase !== "rest") return;
    const latest = state.session.heartRate.recoveries[state.session.heartRate.recoveries.length - 1];
    const set = currentSet();
    if (!latest || latest.recoveryAt60 !== null || !set || !set.restStartedAt ||
        now - set.restStartedAt < 60000 || !latest.baseline) return;
    const bpm = currentBpm();
    if (bpm !== null) {
      latest.recoveryAt60 = bpm;
      latest.drop = latest.baseline - bpm;
      persistSession();
    }
  }

  function hrZone(bpm) {
    const profile = storage.getProfile();
    if (!profile || !bpm) return { number: null, label: "—" };
    const max = 220 - storage.calculateAge(profile.birthDate);
    const percent = bpm / max * 100;
    let number = 1;
    if (percent >= 90) number = 5;
    else if (percent >= 80) number = 4;
    else if (percent >= 70) number = 3;
    else if (percent >= 60) number = 2;
    return { number: number, label: "Z" + number + " · " + Math.round(percent) + "%" };
  }

  function updateHrUi() {
    const bpm = currentBpm();
    const zone = hrZone(bpm);
    $("liveBpm").innerHTML = (bpm || "--") + " <small>BPM</small>";
    $("hrZone").textContent = zone.label;
    $("hrZone").className = zone.number ? "zone-" + zone.number : "";
    const sessionPeak = state.session && state.session.heartRate.peak;
    $("peakBpm").textContent = sessionPeak || "--";
    const recovery = state.session && state.session.heartRate.recoveries.slice(-1)[0];
    if (state.session && state.session.phase === "rest" && recovery && recovery.drop !== null) {
      $("recoveryCopy").textContent = "60s recovery: " + (recovery.drop >= 0 ? "−" : "+") +
        Math.abs(recovery.drop) + " BPM";
    } else if (state.session && state.session.phase === "rest") {
      $("recoveryCopy").textContent = state.lastBpmAtRestStart ? "Measuring 60-second recovery…" : "Live HR needed to measure recovery";
    }
  }

  async function connectHr() {
    if (!navigator.bluetooth) return;
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ services: ["heart_rate"] }]
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService("heart_rate");
      const characteristic = await service.getCharacteristic("heart_rate_measurement");
      if (state.heartCharacteristic) {
        try { await state.heartCharacteristic.stopNotifications(); } catch (ignore) {}
      }
      state.bluetoothDevice = device;
      state.heartCharacteristic = characteristic;
      device.addEventListener("gattserverdisconnected", onHrDisconnected);
      characteristic.addEventListener("characteristicvaluechanged", onHeartRateValue);
      await characteristic.startNotifications();
      $("connectHr").textContent = "Connected · " + (device.name || "HR Strap");
      $("manualPeakWrap").classList.add("hidden");
      showToast("Heart-rate sensor connected.");
    } catch (error) {
      console.warn("Bluetooth connection failed", error);
      showToast(error.name === "NotFoundError" ? "No heart-rate sensor selected." : "Could not connect to the heart-rate sensor.");
    }
  }

  function onHeartRateValue(event) {
    const value = event.target.value;
    if (!value || value.byteLength < 2 || !state.session) return;
    const flags = value.getUint8(0);
    const bpm = flags & 0x01 ? value.getUint16(1, true) : value.getUint8(1);
    if (!Number.isFinite(bpm) || bpm < 20 || bpm > 250) return;
    state.session.heartRate.samples.push({ at: Date.now(), bpm: bpm });
    state.session.heartRate.peak = Math.max(Number(state.session.heartRate.peak || 0), bpm);
    updateHrUi();
    persistSession();
  }

  function onHrDisconnected() {
    state.heartCharacteristic = null;
    $("connectHr").textContent = "Reconnect HR (BLE)";
    $("manualPeakWrap").classList.remove("hidden");
    showToast("Heart-rate sensor disconnected. You can reconnect.");
  }

  function openSummary(items, date) {
    const title = items.length > 1 ? items.length + " Workouts" : items[0].name;
    $("summaryDate").textContent = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    $("summaryTitle").textContent = title;
    const totalDuration = items.reduce(function (sum, entry) {
      const startedAt = Number(entry.startedAt || 0);
      const endedAt = Number(entry.endedAt || entry.startedAt || 0);
      return sum + Math.max(0, endedAt - startedAt);
    }, 0);
    const totalCalories = items.reduce(function (sum, entry) { return sum + Number(entry.estimatedCalories || 0); }, 0);
    const peak = items.reduce(function (best, entry) { return Math.max(best, Number(entry.heartRate && entry.heartRate.peak || 0)); }, 0);
    const samples = items.flatMap(function (entry) {
      return (entry.heartRate && entry.heartRate.average) ? [entry.heartRate.average] : [];
    });
    const average = samples.length ? Math.round(samples.reduce(function (a, b) { return a + b; }, 0) / samples.length) : 0;
    const recoveries = items.flatMap(function (entry) {
      return entry.heartRate && entry.heartRate.recoveries ? entry.heartRate.recoveries.filter(function (item) { return item.drop !== null; }) : [];
    });
    const recovery = recoveries.length ? Math.round(recoveries.reduce(function (a, b) { return a + b.drop; }, 0) / recoveries.length) : null;
    const weighIn = storage.getWeighIn(dateKey(new Date(items[items.length - 1].startedAt)));
    const metrics = [
      ["Duration", formatClock(totalDuration)],
      ["Peak / Avg BPM", (peak || "—") + " / " + (average || "—")],
      ["1-min HR recovery", recovery === null ? "—" : (recovery > 0 ? "−" : "+") + Math.abs(recovery) + " BPM"],
      ["Estimated burn", "~" + totalCalories + " kcal"],
      ["Weigh-in", weighIn ? Number(weighIn.weight).toLocaleString() + " " + weighIn.unit : "Not logged"]
    ];
    $("summaryMetrics").innerHTML = metrics.map(function (metric) {
      return '<div class="summary-metric"><span>' + escapeHtml(metric[0]) + '</span><strong>' +
        escapeHtml(metric[1]) + '</strong></div>';
    }).join("");
    $("summaryExercises").innerHTML = items.map(function (entry) {
      return entry.exercises.map(function (exercise) {
        const definition = exerciseById[exercise.id];
        const sets = exercise.sets.filter(function (set) { return set.endedAt; });
        return '<section class="summary-exercise"><h3>' + escapeHtml(definition ? definition.name : exercise.id) +
          '</h3><p class="muted">' + escapeHtml(exercise.variant) + '</p><div class="summary-set-list">' +
          sets.map(function (set) {
            return '<div class="summary-set' + (set.kind === "Warm-up" ? " warmup" : "") +
              '"><span>' + escapeHtml(set.kind) + ' · Set ' + set.number + '</span><strong>' +
              escapeHtml(set.weight) + ' × ' + escapeHtml(set.reps) + ' reps' +
              (set.pr ? ' <span class="pr-badge">PR</span>' : "") + '</strong></div>';
          }).join("") + '</div></section>';
      }).join("");
    }).join("");
    $("summaryDialog").showModal();
  }

  function saveCustomRoutine(event) {
    event.preventDefault();
    if (!$("routineForm").reportValidity()) return;
    if (!state.selected.length) {
      showToast("Choose exercises before saving a routine.");
      return;
    }
    safely(function () {
      const existingId = $("existingRoutineSelect").value;
      const routine = {
        id: existingId || uid("routine-"),
        name: $("routineName").value.trim(),
        items: state.selected.map(function (item) {
          return { id: item.id, variant: item.variant, sets: item.sets };
        })
      };
      storage.saveCustomRoutine(routine);
      state.selectedRoutineId = routine.id;
      state.selectedRoutineName = routine.name;
      $("routineDialog").close();
      showAllRoutines(routine.id);
      showToast(existingId ? "Custom routine updated." : "Custom routine saved.");
    });
  }

  function populateCustomRoutineSelect() {
    const select = $("existingRoutineSelect");
    select.replaceChildren();
    const newOption = document.createElement("option");
    newOption.value = "";
    newOption.textContent = "New custom routine";
    select.appendChild(newOption);
    storage.getCustomRoutines().forEach(function (routine) {
      const option = document.createElement("option");
      option.value = routine.id;
      option.textContent = routine.name;
      select.appendChild(option);
    });
    const selectedIsCustom = storage.getCustomRoutines().some(function (routine) {
      return routine.id === state.selectedRoutineId;
    });
    select.value = selectedIsCustom ? state.selectedRoutineId : "";
    $("routineName").value = selectedIsCustom ? state.selectedRoutineName : "";
  }

  function downloadBackup() {
    const blob = new Blob([storage.exportBackup()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ironlog-backup-" + dateKey(new Date()) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast("Backup exported.");
  }

  function importBackup(text) {
    if (!text.trim()) return showToast("Choose a file or paste backup JSON.");
    if (!window.confirm("Importing replaces local profile, workout history, and routines. Continue?")) return;
    safely(function () {
      storage.importBackup(text);
      $("importText").value = "";
      $("settingsDialog").close();
      renderCalendar();
      showToast("Backup imported.");
    });
  }

  function bindEvents() {
    $("homeButton").addEventListener("click", function () {
      if (!state.session || window.confirm("Leave this screen? Your active workout will remain recoverable.")) {
        if (state.session) persistSession();
        setView("home");
        renderCalendar();
      }
    });
    $("settingsButton").addEventListener("click", function () { $("settingsDialog").showModal(); });
    $("editProfile").addEventListener("click", function () {
      $("settingsDialog").close();
      openProfile();
    });
    $("workoutToday").addEventListener("click", openBuilder);
    $("cancelBuilder").addEventListener("click", function () { setView("home"); });
    $("startWorkout").addEventListener("click", startWorkout);
    $("defaultSets").addEventListener("change", function () {
      state.defaultSets = Math.max(1, Math.min(10, Number(this.value) || 3));
      this.value = state.defaultSets;
      state.selected.forEach(function (item) { item.sets = state.defaultSets; });
      renderBuilderExercises();
    });
    $("weighedNo").addEventListener("click", function () {
      state.weighedToday = false;
      $("weighedNo").classList.add("active");
      $("weighedYes").classList.remove("active");
      $("todayWeightWrap").classList.add("hidden");
    });
    $("weighedYes").addEventListener("click", function () {
      state.weighedToday = true;
      $("weighedYes").classList.add("active");
      $("weighedNo").classList.remove("active");
      $("todayWeightWrap").classList.remove("hidden");
      $("todayWeightInput").focus();
    });
    $("previousMonth").addEventListener("click", function () {
      state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() - 1, 1);
      renderCalendar();
    });
    $("nextMonth").addEventListener("click", function () {
      state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() + 1, 1);
      renderCalendar();
    });
    $("setAction").addEventListener("click", setAction);
    $("saveWorkout").addEventListener("click", function () {
      if (window.confirm("End and save this workout?")) saveWorkout();
    });
    $("restMinus").addEventListener("click", function () { adjustRest(-15); });
    $("restPlus").addEventListener("click", function () { adjustRest(15); });
    $("skipRest").addEventListener("click", function () { finishRest(true); });
    $("setWeight").addEventListener("input", setInputChanged);
    $("setReps").addEventListener("input", setInputChanged);
    document.querySelectorAll("[data-step-target]").forEach(function (button) {
      button.addEventListener("click", function () {
        updateSetInput(button.dataset.stepTarget === "weight" ? "setWeight" : "setReps", button.dataset.step);
      });
    });
    document.querySelectorAll(".segment").forEach(function (button) {
      button.addEventListener("click", function () {
        const set = currentSet();
        if (!set || state.session.phase !== "ready") return;
        set.kind = button.dataset.kind;
        persistSession();
        renderRunner();
      });
    });
    $("connectHr").addEventListener("click", connectHr);
    $("manualPeak").addEventListener("input", function () {
      if (!state.session) return;
      const bpm = Math.max(0, Math.min(250, Number(this.value) || 0));
      state.session.heartRate.peak = bpm || null;
      updateHrUi();
      persistSession();
    });
    $("profileForm").addEventListener("submit", saveProfile);
    document.querySelectorAll('input[name="heightUnit"]').forEach(function (radio) {
      radio.addEventListener("change", updateProfileUnits);
    });
    document.querySelectorAll("[data-close]").forEach(function (button) {
      button.addEventListener("click", function () { $(button.dataset.close).close(); });
    });
    $("saveRoutine").addEventListener("click", function () {
      if (!state.selected.length) return showToast("Choose exercises first.");
      populateCustomRoutineSelect();
      $("routineDialog").showModal();
    });
    $("existingRoutineSelect").addEventListener("change", function () {
      const routine = storage.getCustomRoutines().find(function (item) {
        return item.id === $("existingRoutineSelect").value;
      });
      $("routineName").value = routine ? routine.name : "";
    });
    $("routineForm").addEventListener("submit", saveCustomRoutine);
    $("exportBackup").addEventListener("click", downloadBackup);
    $("importPasted").addEventListener("click", function () { importBackup($("importText").value); });
    $("importFile").addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener("load", function () { importBackup(String(reader.result)); });
      reader.addEventListener("error", function () { showToast("Could not read that backup file."); });
      reader.readAsText(file);
      event.target.value = "";
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && state.session) {
        acquireWakeLock();
        tick();
        if (state.session.phase === "rest" && Date.now() >= state.session.restEndsAt) finishRest(false);
      }
    });
    window.addEventListener("beforeunload", function () {
      if (state.session) persistSession();
    });
  }

  function checkRecovery() {
    const active = storage.getActiveSession();
    if (!active) return;
    const started = new Date(active.startedAt).toLocaleString();
    if (window.confirm("Resume the unfinished workout started " + started + "?")) {
      state.session = active;
      if (!state.session.heartRate) state.session.heartRate = { samples: [], average: null, peak: null, recoveries: [] };
      if (state.session.phase === "rest" && Date.now() >= Number(state.session.restEndsAt || 0)) {
        setView("runner");
        finishRest(false);
      }
      beginRunner();
    } else if (window.confirm("Discard the unfinished workout?")) {
      storage.discardActiveSession();
      showToast("Unfinished workout discarded.");
    } else {
      beginRunnerWith(active);
    }
  }

  function beginRunnerWith(active) {
    state.session = active;
    beginRunner();
  }

  function init() {
    bindEvents();
    renderCalendar();
    if (!navigator.bluetooth) {
      $("connectHr").classList.add("hidden");
      $("manualPeakWrap").classList.remove("hidden");
    }
    if (!storage.getProfile()) {
      setTimeout(openProfile, 200);
    } else {
      checkRecovery();
    }
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        let hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener("controllerchange", function () {
          if (hadController) showToast("App updated — reload for the latest version.");
          else hadController = true;
        });
        navigator.serviceWorker.register("./sw.js").then(function (registration) {
          if (registration.waiting) showToast("App update ready — reload when convenient.");
        }).catch(function (error) {
          console.warn("Service worker registration failed:", error);
        });
      });
    }
  }

  init();
}());
