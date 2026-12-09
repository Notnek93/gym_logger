(function () {
  "use strict";

  const $ = function (id) { return document.getElementById(id); };
  const storage = window.IronStorage;
  const catalog = window.EXERCISE_CATALOG;
  const exerciseById = window.EXERCISE_BY_ID;

  const RUN_PROGRAM = [
    [
      { day1: ["4x400m", "~1:37–1:40 / 400m", 90], day2: "3 miles easy/conversational · 10:00–10:30/mile" },
      { day1: ["6x400m", "~1:37–1:40 / 400m", 90], day2: "3 miles easy/conversational · 10:00–10:30/mile" },
      { day1: ["4x800m", "3:15–3:20 / 800m", 120], day2: "3.5 miles easy/steady · 10:00–10:30/mile" },
      { day1: ["3x1000m", "3:30 / 1000m", 180], day2: "3.5 miles easy/steady · 10:00–10:30/mile" },
      { day1: ["2x1 mile", "6:45 pace", 180], day2: "4 miles easy · last minute target ~8:30 pace" },
      { day1: ["3x1 mile", "6:45 pace", 180], day2: "4 miles easy · last minute target ~8:30 pace" },
      { day1: ["1 mile + 2x400m", "1 mile 6:30 · 400m 1:30–1:35 · 4 min rest", 240], day2: "2.5 miles easy + 4x20-second fast strides" },
      { day1: ["1 mile + 4x400m", "1 mile 6:30 · 400m 1:30–1:35 · 4 min rest", 240], day2: "2.5 miles easy + 4x20-second fast strides" }
    ]
  ][0];

  const state = {
    view: "home",
    calendarDate: new Date(),
    filters: new Set(),
    selected: [],
    selectedRoutineId: null,
    selectedRoutineName: "",
    defaultSets: 2,
    defaultReps: 8,
    defaultRest: 150,
    weighedToday: false,
    isoLateral: false,
    exerciseSearch: "",
    session: null,
    timerId: null,
    wakeLock: null,
    audioContext: null,
    bluetoothDevice: null,
    heartCharacteristic: null,
    lastBpmAtRestStart: null,
    profileHeightUnit: "imperial",
    profileWeightUnit: "lbs",
    profileWeightKg: null,
    confirmResolver: null,
    undoAction: null,
    summaryItems: [],
    editor: null,
    inputInvalid: false,
    runPulseTimer: null,
    runMuted: false,
    cadenceBpm: 174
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

  function currentWeightUnit() {
    const profile = storage.getProfile();
    return profile && profile.weightUnit === "kg" ? "kg" : "lb";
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
    if (toastMatches(message)) return;
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(function () { toast.classList.remove("show"); }, 2600);
  }

  function toastMatches(message) {
    const toast = $("toast");
    return Boolean(toast) && toast.classList.contains("show") && toast.textContent === message;
  }

  function clearFeedback() {
    clearTimeout(showToast.timeout);
    $("toast").classList.remove("show");
    $("toast").textContent = "";
    $("globalNotice").classList.add("hidden");
    $("settingsStatus").classList.add("hidden");
    $("dropIncomplete").classList.add("hidden");
    if ($("setValidation")) $("setValidation").classList.add("hidden");
  }

  function showFeedback(message, type) {
    const settingsOpen = $("settingsDialog") && $("settingsDialog").open;
    $("globalNotice").classList.add("hidden");
    if (settingsOpen) {
      $("settingsStatus").textContent = message;
      $("settingsStatus").className = "inline-message" + (type === "error" ? " error" : "");
    } else {
      showToast(message);
    }
  }

  function offerUndo(message, action) {
    document.querySelectorAll("dialog[open]").forEach(function (dialog) {
      if (dialog.id !== "confirmDialog") dialog.close();
    });
    state.undoAction = action;
    $("undoMessage").textContent = message;
    $("undoToast").classList.remove("hidden");
    clearTimeout(offerUndo.timeout);
    offerUndo.timeout = setTimeout(function () {
      state.undoAction = null;
      $("undoToast").classList.add("hidden");
    }, 10000);
  }

  function safely(action, message) {
    try {
      return action();
    } catch (error) {
      console.error(error);
      showFeedback(error.message || message || "Something went wrong.", "error");
      return null;
    }
  }

  function confirmAction(message, title, confirmLabel, dangerous, cancelLabel) {
    if (state.confirmResolver) state.confirmResolver(false);
    $("confirmTitle").textContent = title || "Confirm action";
    $("confirmMessage").textContent = message;
    $("confirmAccept").textContent = confirmLabel || "Confirm";
    $("confirmCancel").textContent = cancelLabel || "Cancel";
    $("confirmAccept").className = dangerous === false ? "primary-button" : "danger-button";
    return new Promise(function (resolve) {
      state.confirmResolver = resolve;
      $("confirmDialog").showModal();
    });
  }

  function resolveConfirmation(value) {
    const resolve = state.confirmResolver;
    state.confirmResolver = null;
    if ($("confirmDialog").open) $("confirmDialog").close();
    if (resolve) resolve(value);
  }

  function setView(name) {
    clearFeedback();
    if (name !== "run" && state.session && state.session.type === "run") stopCadence();
    state.view = name;
    document.querySelectorAll(".view").forEach(function (view) {
      view.classList.toggle("active", view.id === name + "View");
    });
    $("homeFooter").classList.toggle("hidden", name !== "home");
    $("workoutToday").textContent = state.session
      ? (state.session.type === "run" ? "Resume Run" : "Resume Workout")
      : "Workout Today";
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
    state.profileHeightUnit = heightUnit;
    state.profileWeightUnit = weightUnit;
    const storedWeight = profile && profile.weight != null ? Number(profile.weight) : NaN;
    state.profileWeightKg = Number.isFinite(storedWeight) && storedWeight > 0
      ? (weightUnit === "lbs" ? storedWeight / 2.2046226218 : storedWeight)
      : null;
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

  function convertHeightUnit(nextUnit) {
    if (nextUnit === state.profileHeightUnit) return updateProfileUnits();
    if (nextUnit === "metric") {
      const hasImperial = $("heightFeet").value !== "" || $("heightInches").value !== "";
      const feet = Number($("heightFeet").value || 0);
      const inches = Number($("heightInches").value || 0);
      if (hasImperial && Number.isFinite(feet) && Number.isFinite(inches)) {
        $("heightCm").value = Math.round((feet * 12 + inches) * 2.54 * 10) / 10;
      }
    } else {
      const cm = Number($("heightCm").value);
      if (Number.isFinite(cm) && cm > 0) {
        const totalInches = cm / 2.54;
        const feet = Math.floor(totalInches / 12);
        $("heightFeet").value = feet;
        $("heightInches").value = Math.round((totalInches - feet * 12) * 10) / 10;
      }
    }
    state.profileHeightUnit = nextUnit;
    updateProfileUnits();
  }

  function convertWeightUnit(nextUnit) {
    if (nextUnit === state.profileWeightUnit) return;
    if (Number.isFinite(state.profileWeightKg) && state.profileWeightKg > 0) {
      const converted = nextUnit === "kg" ? state.profileWeightKg : state.profileWeightKg * 2.2046226218;
      const precision = nextUnit === "kg" ? 1 : 1;
      $("profileWeight").value = converted.toFixed(precision);
    }
    state.profileWeightUnit = nextUnit;
  }

  function syncProfileWeightCanonical() {
    const weight = Number($("profileWeight").value);
    state.profileWeightKg = Number.isFinite(weight) && weight > 0
      ? (state.profileWeightUnit === "lbs" ? weight / 2.2046226218 : weight)
      : null;
  }

  function saveProfile(event) {
    event.preventDefault();
    if (!$("profileForm").reportValidity()) return;
    const isFirstProfile = !storage.getProfile();
    const heightUnit = document.querySelector('input[name="heightUnit"]:checked').value;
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
      showFeedback("Profile saved locally.");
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

  function runStep(kind, label, target, durationSeconds) {
    return {
      kind: kind,
      label: label,
      target: target,
      durationSeconds: durationSeconds == null ? null : Number(durationSeconds),
      startedAt: null,
      endedAt: null
    };
  }

  function expandRunRepeats(count, distance, target, durationSeconds, restSeconds) {
    const steps = [];
    for (let index = 0; index < count; index += 1) {
      steps.push(runStep(distance.toLowerCase().includes("stride") ? "Run / Interval / Stride" : "Run / Interval",
        distance + " · " + (index + 1) + " of " + count, target, durationSeconds));
      if (index < count - 1 && restSeconds > 0) {
        steps.push(runStep("Rest / Stop", "Recovery " + (index + 1) + " of " + (count - 1),
          formatClock(restSeconds * 1000) + " planned", restSeconds));
      }
    }
    return steps;
  }

  function buildRunSteps(week, day) {
    const program = RUN_PROGRAM[week - 1];
    if (!program) return [];
    if (day === 2) {
      if (week <= 4) {
        return [runStep("Walk / Easy", "Easy run", program.day2, null)];
      }
      if (week <= 6) {
        return [
          runStep("Walk / Easy", "Easy run", program.day2, null),
          runStep("Run / Interval / Stride", "Final-minute pace", "~8:30 pace", 60)
        ];
      }
      return [
        runStep("Walk / Easy", "2.5-mile easy run", "Conversational pace", null)
      ].concat(expandRunRepeats(4, "20-second stride", "Fast and relaxed", 20, 40));
    }
    const repeatCounts = [4, 6, 4, 3, 2, 3, null, null];
    const distances = ["400m", "400m", "800m", "1000m", "1 Mile", "1 Mile"];
    const durations = [99, 99, 198, 210, 405, 405];
    if (week <= 6) {
      return expandRunRepeats(repeatCounts[week - 1], distances[week - 1], program.day1[1],
        durations[week - 1], program.day1[2]);
    }
    const strideCount = week === 7 ? 2 : 4;
    return [
      runStep("Run / Interval", "1 mile · goal repeat", "6:30 goal pace", 390),
      runStep("Rest / Stop", "4-minute recovery", "Then 400m repeats", 240)
    ].concat(expandRunRepeats(strideCount, "400m", "1:30–1:35 / lap", 93, 0));
  }

  function renderRunPreview() {
    const week = Number($("runWeek").value || 1);
    const day = Number($("runDay").value || 1);
    const steps = buildRunSteps(week, day);
    $("runPlanPreview").innerHTML = '<h3>Week ' + week + ' · Day ' + day +
      (day === 1 ? " · Speed" : " · Long Run") + '</h3><ol>' +
      steps.map(function (step) {
        return '<li><strong>' + escapeHtml(step.label) + '</strong><span>' +
          escapeHtml(step.target) + '</span></li>';
      }).join("") + '</ol>';
  }

  function renderCalendar() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    const today = dateKey(new Date());
    const sessions = storage.getSessions();
    const runsByDate = storage.getRuns().reduce(function (map, run) {
      const key = run.date || dateKey(new Date(run.startedAt));
      (map[key] || (map[key] = [])).push(run);
      return map;
    }, {});
    const sessionsByDate = sessions.reduce(function (map, session) {
      const key = dateKey(new Date(session.startedAt));
      (map[key] || (map[key] = [])).push(session);
      return map;
    }, {});
    const isCurrentMonth = year === new Date().getFullYear() && month === new Date().getMonth();
    $("calendarHeading").textContent = isCurrentMonth ? "This Month" : first.toLocaleDateString(undefined, { month: "long" });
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
      if (sessionsByDate[key] || runsByDate[key]) {
        button.classList.add("logged");
        if (runsByDate[key] && !sessionsByDate[key]) button.classList.add("run-logged");
        button.addEventListener("click", function () {
          if (sessionsByDate[key]) openSummary(sessionsByDate[key], day);
          else showToast(runsByDate[key].map(function (run) {
            return run.name + " · " + formatClock(Number(run.durationSeconds || 0) * 1000) +
              (run.completed ? "" : " (partial)");
          }).join(" | "));
        });
        button.setAttribute("aria-label", button.getAttribute("aria-label") + ", workout logged");
      } else {
        button.disabled = true;
      }
      grid.appendChild(button);
    }
    const monthSessions = sessionsForMonth();
    const monthRuns = storage.getRuns().filter(function (run) {
      const date = new Date(run.startedAt);
      return date.getFullYear() === year && date.getMonth() === month;
    });
    $("monthWorkouts").textContent = monthSessions.length + monthRuns.length;
    $("monthSets").textContent = monthSessions.reduce(function (sum, session) {
      return sum + (session.exercises || []).reduce(function (exerciseSum, exercise) {
        return exerciseSum + exercise.sets.filter(function (set) { return set.startedAt && set.endedAt; }).length;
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
    const runButton = document.createElement("button");
    runButton.type = "button";
    runButton.className = "pill run-pill";
    runButton.textContent = "Run · 8 Week";
    runButton.addEventListener("click", function () {
      renderRunPreview();
      $("runDialog").showModal();
    });
    container.appendChild(runButton);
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
    $("defaultReps").value = state.defaultReps;
    $("defaultRest").value = state.defaultRest;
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
        renderSideAddOns();
      });
      filterContainer.appendChild(button);
    });
    renderBuilderExercises();
    renderSideAddOns();
  }

  function applyIsoLateralMode(enabled) {
    state.isoLateral = Boolean(enabled);
    state.selected.forEach(function (item) {
      const definition = exerciseById[item.id];
      item.isIsolateral = state.isoLateral && Boolean(definition && definition.unilateral);
      item.variantLabel = definition && item.isIsolateral
        ? definition.unilateral[item.variant] || definition.variants[item.variant]
        : definition && definition.variants[item.variant] || item.variant;
    });
    $("isoOff").classList.toggle("active", !state.isoLateral);
    $("isoOn").classList.toggle("active", state.isoLateral);
    renderBuilderExercises();
    renderSideAddOns();
  }

  function selectedItem(id) {
    return state.selected.find(function (item) { return item.id === id; });
  }

  function routineItemWithMetadata(item) {
    const definition = exerciseById[item.id];
    if (!definition) return item;
    return Object.assign({
      image: definition.image || null,
      guide: definition.guide || "",
      isIsolateral: Boolean(state.isoLateral && definition.unilateral)
    }, item);
  }

  function renderSideAddOns() {
    const container = $("sideAddOns");
    container.replaceChildren();
    window.ADDON_GROUPS.forEach(function (group) {
      const enabled = group.items.every(function (id) { return Boolean(selectedItem(id)); });
      const panel = document.createElement("section");
      panel.className = "addon-card" + (enabled ? " selected" : "");
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "pill" + (enabled ? " active" : "");
      toggle.textContent = (enabled ? "✓ " : "+ ") + group.name;
      toggle.addEventListener("click", function () {
        if (enabled) {
          state.selected = state.selected.filter(function (item) { return !group.items.includes(item.id); });
        } else {
          group.items.forEach(function (id) {
            if (!selectedItem(id)) state.selected.push(routineItemWithMetadata({
              id: id, variant: "Machine", sets: 2, reps: state.defaultReps, rest: state.defaultRest
            }));
          });
        }
        renderSideAddOns();
        renderBuilderExercises();
      });
      panel.appendChild(toggle);
      group.items.forEach(function (id) {
        const definition = exerciseById[id];
        const item = selectedItem(id);
        const row = document.createElement("div");
        row.className = "addon-row";
        row.innerHTML = '<span><strong>' + escapeHtml(definition.name) + '</strong><small>' +
          escapeHtml(definition.variants.Machine) + '</small></span><span class="set-quick">' +
          '<button type="button" data-addon-step="-1" aria-label="Remove one ' + escapeHtml(definition.name) + ' set">−</button>' +
          '<strong>' + (item ? item.sets : 2) + '</strong>' +
          '<button type="button" data-addon-step="1" aria-label="Add one ' + escapeHtml(definition.name) + ' set">+</button></span>';
        row.querySelectorAll("[data-addon-step]").forEach(function (button) {
          button.addEventListener("click", function () {
            let current = selectedItem(id);
            if (!current) {
              current = routineItemWithMetadata({
                id: id, variant: "Machine", sets: 2, reps: state.defaultReps, rest: state.defaultRest
              });
              state.selected.push(current);
            }
            current.sets = Math.max(1, Math.min(10, Number(current.sets) + Number(button.dataset.addonStep)));
            renderSideAddOns();
            renderBuilderExercises();
          });
        });
        panel.appendChild(row);
      });
      container.appendChild(panel);
    });
  }

  function renderBuilderExercises() {
    const exercises = catalog.filter(function (exercise) {
      if (exercise.hidden) return false;
      if (exercise.groups.some(function (group) { return group === "Core" || group === "Neck"; })) return false;
      const matchesGroup = state.filters.size === 0 ||
        exercise.groups.some(function (group) { return state.filters.has(group); });
      const search = state.exerciseSearch.trim().toLowerCase();
      const matchesSearch = !search || exercise.name.toLowerCase().includes(search) ||
        (exercise.aliases || []).some(function (alias) { return alias.toLowerCase().includes(search); }) ||
        exercise.groups.some(function (group) { return group.toLowerCase().includes(search); }) ||
        Object.values(exercise.variants).some(function (variant) { return variant.toLowerCase().includes(search); });
      return matchesGroup && matchesSearch;
    });
    $("exercisePicker").replaceChildren();
    $("exerciseEmpty").classList.toggle("hidden", exercises.length !== 0);
    exercises.forEach(function (exercise) {
      const cableSearch = state.exerciseSearch.toLowerCase().includes("cable");
      const chosen = selectedItem(exercise.id) || {
        id: exercise.id, variant: cableSearch ? "Machine" : "Free Weight", sets: state.defaultSets,
        reps: state.defaultReps, rest: state.defaultRest
      };
      const displayedVariants = state.isoLateral && exercise.unilateral
        ? exercise.unilateral : exercise.variants;
      const previous = storage.getLastTopSet(exercise.id, chosen.variant);
      const card = document.createElement("article");
      card.className = "exercise-choice" + (selectedItem(exercise.id) ? " selected" : "");
      card.innerHTML =
        '<div class="exercise-choice-top"><div><h3>' + escapeHtml(exercise.name) +
        '</h3><p>' + escapeHtml(exercise.groups.join(" · ")) + '</p><p class="previous-copy">' +
        (previous ? "Previous: " + escapeHtml(previous.weight) + " " + currentWeightUnit() + " × " +
          escapeHtml(previous.reps) + " reps" : "No previous performance") +
        '</p></div><button type="button" class="check-button" aria-label="Select ' +
        escapeHtml(exercise.name) + '">' + (selectedItem(exercise.id) ? "✓" : "+") +
        '</button></div><div class="exercise-controls"><select aria-label="Variant for ' +
        escapeHtml(exercise.name) + '">' + Object.keys(exercise.variants).map(function (variant) {
          return '<option value="' + escapeHtml(variant) + '"' + (variant === chosen.variant ? " selected" : "") +
            '>' + escapeHtml(displayedVariants[variant] || exercise.variants[variant]) + '</option>';
        }).join("") + '</select><button type="button" class="quick-step" data-card-step="-1" aria-label="Remove one set">−</button>' +
        '<input type="number" min="1" max="10" step="1" value="' +
        Number(chosen.sets || 2) + '" aria-label="Number of sets"><button type="button" class="quick-step" data-card-step="1" aria-label="Add one set">+</button>' +
        '<input type="number" min="1" max="100" step="1" value="' +
        Number(chosen.reps || state.defaultReps) + '" aria-label="Default reps"><select class="rest-select" aria-label="Rest time">' +
        [120, 135, 150, 165, 180].map(function (seconds) {
          return '<option value="' + seconds + '"' + (Number(chosen.rest || state.defaultRest) === seconds ? " selected" : "") + ">" +
            formatClock(seconds * 1000) + '</option>';
        }).join("") + '</select></div>';
      const check = card.querySelector(".check-button");
      check.classList.toggle("selected", Boolean(selectedItem(exercise.id)));
      check.addEventListener("click", function () {
        const current = selectedItem(exercise.id);
        if (current) state.selected = state.selected.filter(function (item) { return item.id !== exercise.id; });
        else state.selected.push(routineItemWithMetadata({
          id: exercise.id,
          variant: card.querySelector("select").value,
          sets: Math.max(1, Number(card.querySelector('input[aria-label="Number of sets"]').value) || state.defaultSets),
          reps: Math.max(1, Number(card.querySelector('input[aria-label="Default reps"]').value) || state.defaultReps),
          rest: Number(card.querySelector(".rest-select").value) || state.defaultRest
        }));
        renderBuilderExercises();
      });
      card.querySelectorAll("[data-card-step]").forEach(function (button) {
        button.addEventListener("click", function () {
          const input = card.querySelector('input[aria-label="Number of sets"]');
          input.value = Math.max(1, Math.min(10, Number(input.value) + Number(button.dataset.cardStep)));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        });
      });
      card.querySelector("select").addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.variant = event.target.value;
        renderBuilderExercises();
      });
      card.querySelector('input[aria-label="Number of sets"]').addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.sets = Math.max(1, Math.min(10, Number(event.target.value) || 2));
        else event.target.value = Math.max(1, Math.min(10, Number(event.target.value) || 2));
      });
      card.querySelector('input[aria-label="Default reps"]').addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.reps = Math.max(1, Math.min(100, Number(event.target.value) || state.defaultReps));
      });
      card.querySelector(".rest-select").addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.rest = Math.max(120, Math.min(180, Number(event.target.value) || state.defaultRest));
      });
      $("exercisePicker").appendChild(card);
    });
    const setCount = state.selected.reduce(function (sum, item) { return sum + item.sets; }, 0);
    $("selectedCount").textContent = setCount + " " + (setCount === 1 ? "set" : "sets") + " · " +
      state.selected.length + " " + (state.selected.length === 1 ? "exercise" : "exercises");
  }

  function loadRoutine(routine) {
    state.selected = routine.items.map(function (item) {
      const migratedId = item.id === "core" ? "cable-crunch" :
        item.id === "neck" ? "neck-up-down" :
        window.LEGACY_EXERCISE_IDS && window.LEGACY_EXERCISE_IDS[item.id] || item.id;
      const definition = exerciseById[migratedId];
      if (!definition) throw new Error("Routine contains an unavailable exercise: " + item.id);
      const variant = definition.variants[item.variant] ? item.variant : "Free Weight";
      return routineItemWithMetadata({
        id: migratedId,
        variant: variant,
        sets: Number(item.sets || state.defaultSets),
        reps: Number(item.reps || state.defaultReps),
        rest: Number(item.rest || state.defaultRest),
        image: item.image != null ? item.image : definition.image,
        guide: item.guide || definition.guide || ""
      });
    });
    state.selectedRoutineId = routine.id;
    state.selectedRoutineName = routine.name;
    applyIsoLateralMode(state.isoLateral);
  }

  function openBuilder() {
    if (state.session) {
      beginRunner();
      return;
    }
    state.selected = [];
    state.selectedRoutineId = null;
    state.selectedRoutineName = "";
    state.defaultSets = 2;
    state.defaultReps = 8;
    state.defaultRest = 150;
    state.weighedToday = false;
    state.isoLateral = false;
    $("isoOff").classList.add("active");
    $("isoOn").classList.remove("active");
    state.filters.clear();
    $("weighedNo").classList.add("active");
    $("weighedYes").classList.remove("active");
    $("todayWeightWrap").classList.add("hidden");
    const profile = storage.getProfile();
    const weighIn = storage.getWeighIn(dateKey(new Date()));
    $("todayWeightInput").value = weighIn ? weighIn.weight : (profile && profile.weight != null ? profile.weight : "");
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
      restSeconds: state.defaultRest,
      restEndsAt: null,
      exercises: state.selected.map(function (item) {
        const definition = exerciseById[item.id];
        const previous = storage.getLastTopSet(item.id, item.variant);
        return {
          id: item.id,
          variant: item.variant,
          variantLabel: item.variantLabel || (item.isIsolateral && definition && definition.unilateral
            ? definition.unilateral[item.variant] || definition.variants[item.variant]
            : definition && definition.variants[item.variant] || item.variant),
          isIsolateral: Boolean(item.isIsolateral),
          image: item.image != null ? item.image : definition && definition.image || null,
          guide: item.guide || definition && definition.guide || "",
          restSeconds: Number(item.rest || state.defaultRest),
          sets: Array.from({ length: Math.max(1, Number(item.sets)) }, function (_, index) {
            return {
              number: index + 1,
              kind: item.id === "knee-wall-sit" ? "Warm-up" : "Working",
              weight: previous ? Number(previous.weight || 0) : 0,
              reps: previous ? Number(previous.reps || item.reps || state.defaultReps) : Number(item.reps || state.defaultReps),
              startedAt: null,
              endedAt: null,
              restStartedAt: null,
              restEndedAt: null,
              restPlannedSeconds: Number(item.rest || state.defaultRest),
              rpe: null,
              rir: null,
              notes: "",
              allowZero: false,
              pr: false
            };
          })
        };
      }),
      notes: "",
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
    if (state.session && state.session.type === "run") {
      beginRunRunner();
      return;
    }
    setView("runner");
    acquireWakeLock();
    $("connectHr").disabled = !navigator.bluetooth;
    $("connectHr").classList.toggle("hidden", !navigator.bluetooth);
    $("manualPeakWrap").classList.toggle("hidden", Boolean(state.heartCharacteristic));
    $("bluetoothHint").classList.toggle("hidden", Boolean(navigator.bluetooth));
    renderRunner();
    if (state.session && state.session.heartRate) {
      $("manualPeak").value = state.session.heartRate.manualPeak || "";
    }
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 250);
    tick();
  }

  function startRun(event) {
    event.preventDefault();
    const week = Number($("runWeek").value);
    const day = Number($("runDay").value);
    const steps = buildRunSteps(week, day);
    if (!steps.length) return showToast("Choose a valid run week and day.");
    state.session = {
      id: uid("run-"),
      type: "run",
      name: "Run · Week " + week + " · Day " + day,
      week: week,
      day: day,
      startedAt: Date.now(),
      endedAt: null,
      currentStepIndex: 0,
      phase: "ready",
      steps: steps,
      estimatedCalories: 0,
      notes: "",
      heartRate: { samples: [], average: null, peak: null, recoveries: [] }
    };
    const runSettings = storage.getRunSettings();
    state.cadenceBpm = runSettings.bpm;
    state.runMuted = runSettings.muted;
    $("cadenceBpm").value = String(runSettings.bpm);
    $("cadenceReadout").textContent = runSettings.bpm + " BPM";
    $("cadenceMute").textContent = state.runMuted ? "Unmute Cadence" : "Mute Cadence";
    persistSession();
    $("runDialog").close();
    beginRunRunner();
  }

  function beginRunRunner() {
    setView("run");
    acquireWakeLock();
    $("runConnectHr").disabled = !navigator.bluetooth;
    $("runConnectHr").classList.toggle("hidden", !navigator.bluetooth);
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 250);
    renderRunRunner();
    if (state.session.phase === "active") startCadenceForStep(currentRunStep());
    tick();
  }

  function currentRunStep() {
    if (!state.session || state.session.type !== "run") return null;
    return state.session.steps[state.session.currentStepIndex] || null;
  }

  function renderRunRunner() {
    if (!state.session || state.session.type !== "run") return;
    const step = currentRunStep();
    if (!step || state.session.phase === "complete") {
      $("runHeading").textContent = "Run Complete";
      $("runTarget").textContent = "Save this run to update the calendar.";
      $("runAction").textContent = "ALL PHASES COMPLETE";
      $("runAction").disabled = true;
      stopCadence();
      return;
    }
    $("runHeading").textContent = step.label;
    $("runTarget").textContent = step.target || "Tap end phase when complete.";
    $("runPhase").textContent = step.kind;
    $("runStepCount").textContent = "Step " + (state.session.currentStepIndex + 1) + " of " + state.session.steps.length;
    $("runAction").disabled = false;
    $("runAction").textContent = state.session.phase === "active"
      ? (step.durationSeconds ? "END PHASE" : "FINISH PHASE")
      : state.session.phase === "paused" ? "RESUME PHASE" : "START PHASE";
    $("runPrevious").disabled = state.session.currentStepIndex === 0;
    $("runSkip").textContent = step.kind === "Rest / Stop" ? "Stop Rest" : "Next / Skip";
    updateRunHrUi();
  }

  async function runAction() {
    if (!state.session || state.session.type !== "run") return;
    const step = currentRunStep();
    if (!step || state.session.phase === "complete") return;
    if (state.session.phase === "active") {
      completeRunStep();
    } else if (state.session.phase === "paused") {
      const pausedFor = Math.max(0, Date.now() - Number(state.session.pausedAt || Date.now()));
      state.session.phase = "active";
      state.session.activeAt += pausedFor;
      if (state.session.stepEndsAt) state.session.stepEndsAt += pausedFor;
      if (step.startedAt) step.startedAt += pausedFor;
      delete state.session.pausedAt;
      startCadenceForStep(step);
    } else {
      unlockAudio();
      const now = Date.now();
      step.startedAt = now;
      state.session.activeAt = now;
      state.session.phase = "active";
      state.session.stepEndsAt = step.durationSeconds ? now + step.durationSeconds * 1000 : null;
      startCadenceForStep(step);
    }
    persistSession();
    renderRunRunner();
  }

  function pauseRun() {
    if (!state.session || state.session.type !== "run" || state.session.phase !== "active") return;
    state.session.phase = "paused";
    state.session.pausedAt = Date.now();
    stopCadence();
    persistSession();
    renderRunRunner();
  }

  function completeRunStep() {
    const step = currentRunStep();
    if (step) step.endedAt = Date.now();
    stopCadence();
    if (state.session.currentStepIndex + 1 < state.session.steps.length) {
      state.session.currentStepIndex += 1;
      state.session.phase = "ready";
      state.session.stepEndsAt = null;
    } else {
      state.session.phase = "complete";
      state.session.completedAt = Date.now();
      state.session.endedAt = Date.now();
    }
    persistSession();
    renderRunRunner();
  }

  function skipRunStep(backward) {
    if (!state.session || state.session.type !== "run") return;
    if (backward) {
      state.session.currentStepIndex = Math.max(0, state.session.currentStepIndex - 1);
      state.session.phase = "ready";
      state.session.stepEndsAt = null;
      stopCadence();
    } else {
      completeRunStep();
    }
    persistSession();
    renderRunRunner();
  }

  function tickRun() {
    const session = state.session;
    if (!session || session.type !== "run") return;
    const now = Date.now();
    $("runElapsed").textContent = session.phase === "paused" ? "PAUSED" : formatClock(
      Number(session.endedAt || session.completedAt || now) - session.startedAt);
    const step = currentRunStep();
    if (!step) return;
    const elapsed = step.startedAt ? now - step.startedAt : 0;
    if (session.stepEndsAt && session.phase === "active") {
      $("runPhaseTimer").textContent = formatClock(Math.max(0, session.stepEndsAt - now));
      if (now >= session.stepEndsAt) completeRunStep();
    } else {
      $("runPhaseTimer").textContent = formatClock(Math.max(0, elapsed));
    }
    updateRunHrUi();
  }

  function cadenceForStep(step) {
    if (!step || step.kind === "Rest / Stop") return 0;
    if (step.kind === "Walk / Easy") return 110;
    return state.cadenceBpm;
  }

  function pulseOnce() {
    if (!state.audioContext || state.audioContext.state !== "running" || state.runMuted) return;
    try {
      const oscillator = state.audioContext.createOscillator();
      const gain = state.audioContext.createGain();
      oscillator.frequency.value = 900;
      gain.gain.setValueAtTime(0.0001, state.audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.16, state.audioContext.currentTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, state.audioContext.currentTime + 0.07);
      oscillator.connect(gain).connect(state.audioContext.destination);
      oscillator.start();
      oscillator.stop(state.audioContext.currentTime + 0.075);
    } catch (error) {
      console.info("Cadence pulse failed:", error.message);
    }
  }

  async function startCadenceForStep(step) {
    stopCadence();
    const bpm = cadenceForStep(step);
    if (!bpm || state.runMuted) {
      $("cadenceStatus").textContent = step && step.kind === "Rest / Stop"
        ? "Cadence is silent during Rest / Stop."
        : "Cadence muted.";
      return;
    }
    $("cadenceStatus").textContent = bpm + " BPM cadence · " + step.kind;
    unlockAudio();
    pulseOnce();
    state.runPulseTimer = setInterval(pulseOnce, 60000 / bpm);
  }

  function stopCadence() {
    if (state.runPulseTimer) clearInterval(state.runPulseTimer);
    state.runPulseTimer = null;
  }

  function toggleCadenceMute() {
    state.runMuted = !state.runMuted;
    $("cadenceMute").textContent = state.runMuted ? "Unmute Cadence" : "Mute Cadence";
    $("cadenceMute").setAttribute("aria-pressed", state.runMuted ? "true" : "false");
    storage.saveRunSettings({ bpm: state.cadenceBpm, muted: state.runMuted });
    const step = currentRunStep();
    if (state.session && state.session.type === "run" && state.session.phase === "active") {
      if (state.runMuted) stopCadence();
      else startCadenceForStep(step);
    }
  }

  function updateRunHrUi() {
    const bpm = currentBpm();
    const zone = hrZone(bpm);
    $("runLiveBpm").innerHTML = (bpm || "--") + " <small>BPM</small>";
    $("runHrZone").textContent = zone.label;
    $("runHrZone").className = zone.number ? "zone-" + zone.number : "";
    $("runPeakBpm").textContent = state.session && state.session.heartRate.peak || "--";
  }

  async function saveRunSession() {
    if (!state.session || state.session.type !== "run") return;
    if (!await confirmAction("End and save this run, then return to the calendar?",
      "End & Save run", "Save Run", false)) return;
    const current = currentRunStep();
    if (current && current.startedAt && !current.endedAt) current.endedAt =
      state.session.pausedAt ? Number(state.session.pausedAt) : Date.now();
    state.session.endedAt = state.session.completedAt || Date.now();
    state.session.phase = "saved";
    const samples = state.session.heartRate.samples.map(function (sample) { return sample.bpm; });
    state.session.heartRate.average = samples.length
      ? Math.round(samples.reduce(function (a, b) { return a + b; }, 0) / samples.length) : null;
    state.session.estimatedCalories = 0;
    stopCadence();
    storage.saveSession(state.session);
    state.session = null;
    clearInterval(state.timerId);
    state.timerId = null;
    releaseWakeLock();
    renderCalendar();
    setView("home");
    showFeedback("Run saved. Today's calendar is updated.");
  }

  async function discardRunSession() {
    if (!state.session || state.session.type !== "run" ||
        !await confirmAction("Discard this run? You can undo for 10 seconds.",
          "Discard run", "Discard Run")) return;
    const discarded = JSON.parse(JSON.stringify(state.session));
    stopCadence();
    storage.discardActiveSession();
    state.session = null;
    clearInterval(state.timerId);
    state.timerId = null;
    releaseWakeLock();
    setView("home");
    offerUndo("Run discarded", function () {
      state.session = discarded;
      persistSession();
      setView("home");
      showToast("Run restored.");
    });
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
    let copy = previous ? "Previous: " + previous.weight + " " + currentWeightUnit() + " × " +
      previous.reps + " reps" : "No prior history for this variant";
    if (isPr) copy += ' <span class="pr-badge">PR</span>';
    $("previousSet").innerHTML = copy;
    set.pr = Boolean(isPr);
  }

  function renderRunner() {
    if (!state.session) return;
    $("dropIncomplete").classList.add("hidden");
    if (state.session.phase === "complete") {
      renderComplete();
      updateHrUi();
      updateCalories();
      return;
    }
    const exercise = currentExercise();
    const set = currentSet();
    if (!exercise || !set) {
      renderComplete();
      return;
    }
    const definition = exerciseById[exercise.id];
    const isActive = state.session.phase === "active-set";
    const isRest = state.session.phase === "rest";
    const isPaused = state.session.phase === "paused";
    const complete = state.session.phase === "complete";
    $("runnerExercise").textContent = definition ? definition.name : exercise.id;
    state.inputInvalid = false;
    [$("setWeight"), $("setReps"), $("setRpe"), $("setRir")].forEach(function (input) {
      input.setAttribute("aria-invalid", "false");
    });
    $("runnerVariantName").textContent = exercise.variantLabel ||
      (definition ? definition.variants[exercise.variant] : exercise.variant);
    $("runnerGuide").textContent = exercise.guide || definition && definition.guide || "";
    $("runnerModality").textContent = exercise.variant;
    $("runnerProgress").textContent = "Exercise " + (state.session.currentExerciseIndex + 1) + " of " + state.session.exercises.length;
    $("setCounter").textContent = complete ? "Workout complete" :
      (isRest ? "Rest after Set " + set.number + " of " + exercise.sets.length :
        "Set " + (set ? set.number : 1) + " of " + exercise.sets.length);
    $("setWeight").value = set ? Number(set.weight || 0) : 0;
    $("setReps").value = set ? Number(set.reps || 0) : 0;
    $("setRpe").value = set && set.rpe != null ? set.rpe : "";
    $("setRir").value = set && set.rir != null ? set.rir : "";
    $("setNotes").value = set && set.notes ? set.notes : "";
    $("allowZeroSet").checked = Boolean(set && set.allowZero);
    updateZeroConfirmation(set);
    document.querySelectorAll(".segment").forEach(function (button) {
      button.classList.toggle("active", Boolean(set) && button.dataset.kind === set.kind);
      button.disabled = isActive || isRest || complete;
    });
    $("setEntry").classList.remove("hidden");
    $("restPanel").classList.toggle("hidden", !isRest);
    $("activeTimer").classList.toggle("hidden", isRest || complete);
    $("activeTimer").textContent = isActive && set && set.startedAt ? formatClock(Date.now() - set.startedAt) : "00:00";
    const action = $("setAction");
    action.classList.toggle("end", isActive);
    action.disabled = complete || isRest;
    const setNumber = set ? set.number : 1;
    let actionLabel = "START SET " + setNumber + " OF " + exercise.sets.length;
    if (complete) actionLabel = "ALL SETS COMPLETE";
    else if (isPaused) actionLabel = "RESUME WORKOUT";
    else if (isActive) actionLabel = "END SET " + setNumber + " OF " + exercise.sets.length;
    else if (isRest) actionLabel = "RESTING · SKIP OR WAIT";
    action.textContent = actionLabel;
    $("pauseWorkout").textContent = isPaused ? "Resume" : "Pause";
    $("pauseWorkout").disabled = complete;
    $("addSet").disabled = isRest || isActive;
    $("addSet").title = isRest || isActive ? "Finish the current set/rest before adding a set." : "Add another set";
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
    $("pauseWorkout").disabled = true;
    $("pauseWorkout").textContent = "Pause";
    $("addSet").disabled = false;
    $("manageSets").disabled = false;
    $("allowZeroWrap").classList.add("hidden");
  }

  function setAction() {
    if (!state.session || state.session.phase === "complete") return;
    const set = currentSet();
    if (!set) return;
    if (state.session.phase === "paused") {
      resumeWorkout();
    } else if (state.session.phase === "active-set") {
      endCurrentSet();
    } else if (state.session.phase === "rest") {
      finishRest(true);
    } else {
      startCurrentSet();
    }
  }

  function startCurrentSet() {
    const set = currentSet();
    if (!set || !validateSetValues(set)) return;
    set.startedAt = Date.now();
    if (state.session.baseCompletedAt && !state.session.reopenedAt) {
      state.session.reopenedAt = Date.now();
    }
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
    if (!validateSetValues(set)) return;
    set.endedAt = Date.now();
    set.restStartedAt = Date.now();
    state.session.restSeconds = Number(currentExercise().restSeconds || state.defaultRest);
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
      const source = currentSet();
      state.session.currentSetIndex += 1;
      carrySetValues(source, currentSet());
    } else if (state.session.currentExerciseIndex + 1 < state.session.exercises.length) {
      state.session.currentExerciseIndex += 1;
      state.session.currentSetIndex = 0;
    } else {
      state.session.phase = "complete";
    }
    if (state.session.phase === "complete") {
      state.session.completedAt = state.session.reopenedAt
        ? Number(state.session.baseCompletedAt || state.session.completedAt || Date.now()) +
          (Date.now() - Number(state.session.reopenedAt))
        : Date.now();
      delete state.session.reopenedAt;
      delete state.session.baseCompletedAt;
    }
    if (!skipped) chime();
    persistSession();
    renderRunner();
    tick();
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
    const weight = $("setWeight").value === "" ? 0 : Number($("setWeight").value);
    const reps = $("setReps").value === "" ? 0 : Number($("setReps").value);
    const rpe = $("setRpe").value === "" ? null : Number($("setRpe").value);
    const rir = $("setRir").value === "" ? null : Number($("setRir").value);
    const weightValid = Number.isFinite(weight) && weight >= 0 && weight <= 2000;
    const repsValid = Number.isFinite(reps) && reps >= 1 && reps <= 200;
    const rpeValid = rpe === null || (rpe >= 1 && rpe <= 10);
    const rirValid = rir === null || (rir >= 0 && rir <= 10);
    state.inputInvalid = !weightValid ? "Weight must be between 0 and 2,000." :
      !repsValid ? "Reps must be between 1 and 200." :
      !rpeValid ? "RPE must be between 1 and 10." :
      !rirValid ? "RIR must be between 0 and 10." : false;
    $("setWeight").setAttribute("aria-invalid", weightValid ? "false" : "true");
    $("setReps").setAttribute("aria-invalid", repsValid ? "false" : "true");
    $("setRpe").setAttribute("aria-invalid", rpeValid ? "false" : "true");
    $("setRir").setAttribute("aria-invalid", rirValid ? "false" : "true");
    if (!state.inputInvalid) {
      set.weight = weight;
      set.reps = Math.round(reps);
      set.rpe = rpe;
      set.rir = rir;
      set.allowZero = $("allowZeroSet").checked;
    }
    set.notes = $("setNotes").value.slice(0, 500);
    updateZeroConfirmation(set);
    if (state.inputInvalid) {
      $("setValidation").textContent = state.inputInvalid;
      $("setValidation").classList.remove("hidden");
    } else {
      validateSetValues(set, false);
    }
    renderPrevious(currentExercise(), set);
    persistSession();
  }

  function carrySetValues(source, target) {
    if (!source || !target) return;
    ["weight", "reps"].forEach(function (key) {
      if (source[key] != null) target[key] = source[key];
    });
    target.allowZero = false;
  }

  function updateZeroConfirmation(set) {
    const needsConfirmation = Boolean(set && Number(set.weight) === 0);
    $("allowZeroWrap").classList.toggle("hidden", !needsConfirmation);
    if (!needsConfirmation) $("allowZeroSet").checked = false;
  }

  function validateSetValues(set, confirmZeros) {
    if (!set) return false;
    if (state.inputInvalid) {
      $("setValidation").textContent = state.inputInvalid;
      $("setValidation").classList.remove("hidden");
      return false;
    }
    const weight = Number(set.weight);
    const reps = Number(set.reps);
    let message = "";
    if (!Number.isFinite(weight) || weight < 0 || weight > 2000) {
      message = "Weight must be between 0 and 2,000.";
    } else if (!Number.isFinite(reps) || reps < 1 || reps > 200) {
      message = "Reps must be between 1 and 200.";
    } else if (set.rpe != null && (Number(set.rpe) < 1 || Number(set.rpe) > 10)) {
      message = "RPE must be between 1 and 10.";
    } else if (set.rir != null && (Number(set.rir) < 0 || Number(set.rir) > 10)) {
      message = "RIR must be between 0 and 10.";
    } else if (reps === 0) {
      message = "Reps cannot be zero. Enter at least 1 rep.";
      $("setReps").setAttribute("aria-invalid", "true");
    } else if (weight === 0 && !set.allowZero) {
      message = "Weight is zero. Tick the zero-load confirmation shown above if this is intentional.";
      $("setWeight").setAttribute("aria-invalid", "true");
    }
    $("setValidation").textContent = message;
    $("setValidation").classList.toggle("hidden", !message);
    const allowedZero = weight === 0 && reps > 0 && set.allowZero &&
      weight <= 2000 && reps <= 200 &&
      (set.rpe == null || (Number(set.rpe) >= 1 && Number(set.rpe) <= 10)) &&
      (set.rir == null || (Number(set.rir) >= 0 && Number(set.rir) <= 10));
    return !message || allowedZero;
  }

  function pauseWorkout() {
    if (!state.session || state.session.phase === "complete" || state.session.phase === "saved") return;
    if (state.session.phase === "paused") return resumeWorkout();
    state.session.resumePhase = state.session.phase;
    state.session.pausedAt = Date.now();
    state.session.pausedExerciseIndex = state.session.currentExerciseIndex;
    state.session.pausedSetIndex = state.session.currentSetIndex;
    state.session.phase = "paused";
    releaseWakeLock();
    persistSession();
    renderRunner();
  }

  function resumeWorkout() {
    if (!state.session || state.session.phase !== "paused") return;
    const pausedFor = Math.max(0, Date.now() - Number(state.session.pausedAt || Date.now()));
    state.session.phase = state.session.resumePhase || "ready";
    if (Number.isInteger(state.session.pausedExerciseIndex)) {
      state.session.currentExerciseIndex = state.session.pausedExerciseIndex;
    }
    if (Number.isInteger(state.session.pausedSetIndex)) {
      state.session.currentSetIndex = state.session.pausedSetIndex;
    }
    delete state.session.resumePhase;
    delete state.session.pausedAt;
    delete state.session.pausedExerciseIndex;
    delete state.session.pausedSetIndex;
    if (state.session.phase === "rest" && state.session.restEndsAt) state.session.restEndsAt += pausedFor;
    if (state.session.phase === "active-set" && currentSet() && currentSet().startedAt) currentSet().startedAt += pausedFor;
    persistSession();
    acquireWakeLock();
    renderRunner();
  }

  function tick() {
    if (!state.session) return;
    if (state.session.type === "run") {
      tickRun();
      return;
    }
    const now = Date.now();
    $("sessionTimer").textContent = state.session.phase === "paused"
      ? "PAUSED"
      : formatClock(sessionElapsedEnd(state.session, now) - state.session.startedAt);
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

  function sessionElapsedEnd(session, now) {
    if (session.endedAt) return Number(session.endedAt);
    if (session.completedAt && session.reopenedAt) {
      const currentEnd = session.phase === "paused" && session.pausedAt
        ? Number(session.pausedAt)
        : Number(now);
      return Number(session.baseCompletedAt || session.completedAt) +
        Math.max(0, currentEnd - Number(session.reopenedAt));
    }
    if (session.completedAt) return Number(session.completedAt);
    if (session.phase === "paused" && session.pausedAt) return Number(session.pausedAt);
    if (session.phase === "complete") {
      return session.exercises.reduce(function (latest, exercise) {
        return exercise.sets.reduce(function (setLatest, set) {
          return Math.max(setLatest, Number(set.restEndedAt || 0), Number(set.endedAt || 0));
        }, latest);
      }, Number(session.startedAt || now));
    }
    return Number(now);
  }

  function saveWorkout() {
    if (!state.session) return;
    const issues = findWorkoutIssues();
    if (issues.length) {
      focusWorkoutIssue(issues[0]);
      $("setValidation").classList.remove("hidden");
      $("dropIncomplete").classList.remove("hidden");
      showToast("Review " + issues[0].exerciseName + ", set " + issues[0].setNumber + ".");
      return false;
    }
    if ((state.session.phase === "active-set" ||
        (state.session.phase === "paused" && state.session.resumePhase === "active-set")) && currentSet()) {
      const set = currentSet();
      if (!set.endedAt) set.endedAt = Number(state.session.pausedAt || Date.now());
    }
    if ((state.session.phase === "rest" ||
        (state.session.phase === "paused" && state.session.resumePhase === "rest")) &&
        currentSet() && !currentSet().restEndedAt) {
      currentSet().restEndedAt = Number(state.session.pausedAt || Date.now());
    }
    state.session.endedAt = sessionElapsedEnd(state.session, Date.now());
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
      showFeedback("Workout saved. Today's calendar is updated.");
    });
    return true;
  }

  function getSetIssue(set) {
    const weight = Number(set.weight);
    const reps = Number(set.reps);
    if (!set.startedAt || !set.endedAt) return { field: "setAction", label: "completion", message: "Set was started but not completed, or is still pending." };
    if (!Number.isFinite(weight) || weight < 0 || weight > 2000) return { field: "setWeight", label: "weight", message: "Weight must be between 0 and 2,000." };
    if (!Number.isFinite(reps) || reps < 1 || reps > 200) return { field: "setReps", label: "reps", message: "Reps must be between 1 and 200; zero reps cannot be logged." };
    if (weight === 0 && set.allowZero !== true) return { field: "allowZeroSet", label: "zero-load confirmation", message: "Confirm the intentional zero-load/bodyweight set." };
    if (set.rpe != null && (Number(set.rpe) < 1 || Number(set.rpe) > 10)) return { field: "setRpe", label: "RPE", message: "RPE must be between 1 and 10." };
    if (set.rir != null && (Number(set.rir) < 0 || Number(set.rir) > 10)) return { field: "setRir", label: "RIR", message: "RIR must be between 0 and 10." };
    return null;
  }

  function findWorkoutIssues() {
    const issues = [];
    state.session.exercises.forEach(function (exercise, exerciseIndex) {
      exercise.sets.forEach(function (set, setIndex) {
        const issue = getSetIssue(set);
        if (issue) issues.push(Object.assign(issue, {
          exerciseIndex: exerciseIndex,
          setIndex: setIndex,
          exerciseName: (exerciseById[exercise.id] || { name: exercise.id }).name,
          setNumber: set.number
        }));
      });
    });
    if (state.inputInvalid && !issues.length) {
      const exercise = currentExercise();
      const set = currentSet();
      issues.push({
        field: state.inputInvalid.toLowerCase().startsWith("weight") ? "setWeight" :
          state.inputInvalid.toLowerCase().startsWith("reps") ? "setReps" :
          state.inputInvalid.toLowerCase().startsWith("rpe") ? "setRpe" : "setRir",
        label: "input",
        message: state.inputInvalid,
        exerciseIndex: state.session.currentExerciseIndex,
        setIndex: state.session.currentSetIndex,
        exerciseName: exercise ? (exerciseById[exercise.id] || { name: exercise.id }).name : "Exercise",
        setNumber: set ? set.number : 1
      });
    }
    return issues;
  }

  function focusWorkoutIssue(issue) {
    const preserveCurrentInput = Boolean(state.inputInvalid) &&
      issue.exerciseIndex === state.session.currentExerciseIndex &&
      issue.setIndex === state.session.currentSetIndex;
    const draft = preserveCurrentInput ? {
      weight: $("setWeight").value,
      reps: $("setReps").value,
      rpe: $("setRpe").value,
      rir: $("setRir").value
    } : null;
    state.session.currentExerciseIndex = issue.exerciseIndex;
    state.session.currentSetIndex = issue.setIndex;
    if (state.session.completedAt) state.session.baseCompletedAt = Number(state.session.completedAt);
    state.session.phase = "ready";
    renderRunner();
    if (draft) {
      $("setWeight").value = draft.weight;
      $("setReps").value = draft.reps;
      $("setRpe").value = draft.rpe;
      $("setRir").value = draft.rir;
      state.inputInvalid = issue.message;
    }
    const field = $(issue.field);
    if (field) {
      field.scrollIntoView({ behavior: "smooth", block: "center" });
      field.focus({ preventScroll: true });
      field.setAttribute("aria-invalid", "true");
    }
    $("setValidation").textContent = issue.exerciseName + " — Set " + issue.setNumber +
      " " + issue.label + ": " + issue.message;
    $("setValidation").classList.remove("hidden");
  }

  async function dropIncompleteAndSave() {
    if (!state.session ||
        !await confirmAction("Remove every pending or invalid set, then save the completed sets?",
          "Drop incomplete sets", "Drop & Save Workout")) return;
    state.session.exercises = state.session.exercises.map(function (exercise) {
      exercise.sets = exercise.sets.filter(function (set) { return !getSetIssue(set); });
      renumberSets(exercise);
      return exercise;
    }).filter(function (exercise) { return exercise.sets.length; });
    if (!state.session.exercises.length) return showFeedback("No completed sets remain to save.", "error");
    state.session.phase = "complete";
    state.session.completedAt = Math.max(Number(state.session.completedAt || 0), sessionElapsedEnd(state.session, Date.now()));
    state.session.currentExerciseIndex = Math.max(0, state.session.exercises.length - 1);
    state.session.currentSetIndex = Math.max(0, state.session.exercises[state.session.currentExerciseIndex].sets.length - 1);
    persistSession();
    saveWorkout();
  }

  async function discardWorkout() {
    if (!state.session ||
        !await confirmAction("Discard this entire workout? You can undo for 10 seconds.", "Discard workout", "Discard Workout")) return;
    const discarded = JSON.parse(JSON.stringify(state.session));
    storage.discardActiveSession();
    state.session = null;
    clearInterval(state.timerId);
    state.timerId = null;
    releaseWakeLock();
    setView("home");
    renderCalendar();
    showFeedback("Workout discarded.");
    offerUndo("Workout discarded", function () {
      state.session = discarded;
      persistSession();
      setView("home");
      showFeedback("Workout restored.");
    });
  }

  function addSet() {
    const exercise = currentExercise();
    if (!exercise || state.session.phase === "rest" || state.session.phase === "active-set") return;
    const previous = exercise.sets[exercise.sets.length - 1];
    const added = {
      number: exercise.sets.length + 1,
      kind: previous ? previous.kind : "Working",
      weight: previous ? Number(previous.weight || 0) : 0,
      reps: previous ? Number(previous.reps || 8) : 8,
      startedAt: null,
      endedAt: null,
      restStartedAt: null,
      restEndedAt: null,
      restPlannedSeconds: Number(exercise.restSeconds || state.defaultRest),
      rpe: null,
      rir: null,
      notes: "",
      allowZero: false,
      addedAfterComplete: state.session.phase === "complete",
      pr: false
    };
    exercise.sets.push(added);
    if (state.session.phase === "complete") {
      state.session.phase = "ready";
      state.session.baseCompletedAt = Number(state.session.completedAt);
      delete state.session.reopenedAt;
      state.session.currentSetIndex = exercise.sets.length - 1;
    }
    persistSession();
    renderRunner();
    showFeedback("Set " + added.number + " added.");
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
    const age = profile ? storage.calculateAge(profile.birthDate) : 0;
    if (!profile || !bpm || !age) return { number: null, label: "—" };
    const max = 220 - age;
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
    if (state.session && state.session.type === "run") updateRunHrUi();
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
      $("runConnectHr").textContent = "Connected · " + (device.name || "HR Strap");
      $("manualPeakWrap").classList.add("hidden");
      $("bluetoothHint").classList.add("hidden");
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
    $("runConnectHr").textContent = "Reconnect HR (BLE)";
    $("manualPeakWrap").classList.remove("hidden");
    $("bluetoothHint").classList.toggle("hidden", Boolean(navigator.bluetooth));
    showToast("Heart-rate sensor disconnected. You can reconnect.");
  }

  function openSummary(items, date) {
    if (items.length && items.some(function (item) { return item.type === "run"; })) {
      openRunSummary(items, date);
      return;
    }
    state.summaryItems = items;
    const title = items.length > 1 ? items.length + " Workouts" : items[0].name;
    $("summaryDate").textContent = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    $("summaryTitle").textContent = title;
    const totalDuration = items.reduce(function (sum, entry) {
      const startedAt = Number(entry.startedAt || 0);
      const endedAt = sessionElapsedEnd(entry, Date.now());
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
    $("summaryMetrics").insertAdjacentHTML("beforeend",
      '<div class="summary-metric calorie-note"><span>Calorie basis</span><strong>Lean mass + timed MET set/rest estimate; HR is not included.</strong></div>');
    $("summaryWorkoutNotes").value = items.length === 1 ? (items[0].notes || "") : "";
    $("summaryWorkoutNotes").disabled = items.length !== 1;
    $("editCurrentSummary").classList.toggle("hidden", items.length !== 1);
    $("editCurrentSummary").textContent = items.length === 1 && items[0] === state.session
      ? "Return to Workout"
      : "Edit Workout Details";
    $("deleteCurrentSummary").classList.toggle("hidden", items.length !== 1 || items[0] === state.session);
    $("summaryExercises").innerHTML = items.map(function (entry, sessionIndex) {
      return '<div class="summary-session-title"><strong>' + escapeHtml(entry.name || "Workout") +
        '</strong><span class="muted">' + escapeHtml(new Date(entry.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })) +
        '</span></div>' + entry.exercises.map(function (exercise, exerciseIndex) {
        const definition = exerciseById[exercise.id];
        return '<section class="summary-exercise"><h3>' + escapeHtml(definition ? definition.name : exercise.id) +
          '</h3><p class="muted">' + escapeHtml(exercise.variantLabel ||
            (definition && definition.variants[exercise.variant]) || exercise.variant) +
          (exercise.isIsolateral ? ' · Iso-lateral' : '') + '</p><p class="form-hint">' +
          escapeHtml(exercise.guide || (definition && definition.guide) || "") +
          '</p><button type="button" class="compact-button" data-add-session="' +
          sessionIndex + '" data-add-exercise="' + exerciseIndex + '">+ Add Set</button><div class="summary-set-list">' +
          exercise.sets.map(function (set, setIndex) {
            return '<div class="summary-set' + (set.kind === "Warm-up" ? " warmup" : "") +
              '"><span>' + escapeHtml(set.kind) + ' · Set ' + set.number +
              (set.endedAt ? '' : ' · not completed') + '</span><strong>' +
              escapeHtml(set.weight) + ' ' + currentWeightUnit() + ' × ' +
              escapeHtml(set.reps) + ' reps' +
              (set.rpe != null ? ' · RPE ' + escapeHtml(set.rpe) : "") +
              (set.rir != null ? ' · ' + escapeHtml(set.rir) + ' RIR' : "") +
              (set.pr ? ' <span class="pr-badge">PR</span>' : "") +
              '</strong><span class="summary-set-actions"><button type="button" class="compact-button" data-edit-session="' +
              sessionIndex + '" data-edit-exercise="' + exerciseIndex + '" data-edit-set="' + setIndex +
              '">Edit</button></span>' + (set.notes ? '<span class="muted">' + escapeHtml(set.notes) + '</span>' : "") + '</div>';
          }).join("") + '</div></section>';
      }).join("");
    }).join("");
    $("summaryExercises").querySelectorAll("[data-edit-set]").forEach(function (button) {
      button.addEventListener("click", function () {
        openSetEditor(state.summaryItems[Number(button.dataset.editSession)],
          Number(button.dataset.editExercise), Number(button.dataset.editSet),
          state.summaryItems[Number(button.dataset.editSession)] !== state.session);
      });
    });
    $("summaryExercises").querySelectorAll("[data-add-session]").forEach(function (button) {
      button.addEventListener("click", function () {
        addSetToSession(state.summaryItems[Number(button.dataset.addSession)],
          Number(button.dataset.addExercise), state.summaryItems[Number(button.dataset.addSession)] !== state.session);
      });
    });
    if (!$("summaryDialog").open) $("summaryDialog").showModal();
  }

  function openRunSummary(items, date) {
    state.summaryItems = items;
    $("summaryDate").textContent = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    $("summaryTitle").textContent = items.length > 1 ? items.length + " Runs" : items[0].name;
    const totalDuration = items.reduce(function (sum, session) {
      return sum + Math.max(0, Number(session.endedAt || session.completedAt || Date.now()) - Number(session.startedAt));
    }, 0);
    const peak = items.reduce(function (best, session) {
      return Math.max(best, Number(session.heartRate && session.heartRate.peak || 0));
    }, 0);
    const averages = items.filter(function (session) { return session.heartRate && session.heartRate.average; })
      .map(function (session) { return session.heartRate.average; });
    $("summaryMetrics").innerHTML =
      '<div class="summary-metric"><span>Duration</span><strong>' + formatClock(totalDuration) + '</strong></div>' +
      '<div class="summary-metric"><span>Peak / Avg BPM</span><strong>' + (peak || "—") + ' / ' +
      (averages.length ? Math.round(averages.reduce(function (a, b) { return a + b; }, 0) / averages.length) : "—") +
      '</strong></div>';
    $("summaryExercises").innerHTML = items.map(function (session) {
      if (session.type !== "run") {
        return '<section class="summary-exercise"><h3>' + escapeHtml(session.name || "Workout") +
          '</h3><p class="muted">' + session.exercises.length + ' ' +
          (session.exercises.length === 1 ? "exercise" : "exercises") + '</p></section>';
      }
      return '<section class="summary-exercise"><h3>Week ' + session.week + ' · Day ' + session.day +
        '</h3><div class="summary-set-list">' + session.steps.map(function (step) {
          const duration = step.startedAt && step.endedAt ? formatClock(step.endedAt - step.startedAt) : "not completed";
          return '<div class="summary-set"><span>' + escapeHtml(step.kind) + ' · ' +
            escapeHtml(step.label) + '</span><strong>' + escapeHtml(duration) + '</strong></div>';
        }).join("") + '</div></section>';
    }).join("");
    $("summaryWorkoutNotes").value = items.length === 1 ? items[0].notes || "" : "";
    $("summaryWorkoutNotes").disabled = items.length !== 1;
    $("editCurrentSummary").classList.add("hidden");
    $("deleteCurrentSummary").classList.toggle("hidden", items.length !== 1 || items[0] === state.session);
    if (!$("summaryDialog").open) $("summaryDialog").showModal();
  }

  function openSetEditor(session, exerciseIndex, setIndex, saved) {
    const exercise = session && session.exercises && session.exercises[exerciseIndex];
    const set = exercise && exercise.sets && exercise.sets[setIndex];
    if (!set) return;
    state.editor = {
      session: session,
      exerciseIndex: exerciseIndex,
      setIndex: setIndex,
      saved: Boolean(saved)
    };
    $("setEditorContext").textContent = (exerciseById[exercise.id] || { name: exercise.id }).name;
    $("setEditorTitle").textContent = "Set " + set.number;
    $("editSetWeight").value = Number(set.weight || 0);
    $("editSetReps").value = Number(set.reps || 0);
    $("editSetRpe").value = set.rpe == null ? "" : set.rpe;
    $("editSetRir").value = set.rir == null ? "" : set.rir;
    $("editSetKind").value = set.kind || "Working";
    $("editSetNotes").value = set.notes || "";
    $("editSetAllowZero").checked = Boolean(set.allowZero);
    $("setEditorError").classList.add("hidden");
    $("setEditorDialog").showModal();
  }

  function toDateTimeLocal(timestamp) {
    const date = new Date(timestamp);
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(timestamp - offset).toISOString().slice(0, 16);
  }

  function openWorkoutEditor() {
    if (state.summaryItems.length !== 1) return;
    const session = state.summaryItems[0];
    if (session === state.session) {
      $("summaryDialog").close();
      beginRunner();
      return;
    }
    $("editWorkoutName").value = session.name || "Workout Today";
    $("editWorkoutStarted").value = toDateTimeLocal(session.startedAt);
    $("editWorkoutEnded").value = toDateTimeLocal(session.endedAt || session.completedAt || Date.now());
    $("editWorkoutNotes").value = session.notes || "";
    $("workoutEditorError").classList.add("hidden");
    state.editor = { session: session, saved: true, workout: true };
    $("workoutEditorDialog").showModal();
  }

  function saveWorkoutDetails(event) {
    event.preventDefault();
    if (!$("workoutEditorForm").reportValidity() || !state.editor || !state.editor.workout) return;
    const startedAt = new Date($("editWorkoutStarted").value).getTime();
    const endedAt = new Date($("editWorkoutEnded").value).getTime();
    if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) {
      $("workoutEditorError").textContent = "End time must be after start time.";
      $("workoutEditorError").classList.remove("hidden");
      return;
    }
    const session = state.editor.session;
    const previous = JSON.parse(JSON.stringify(session));
    session.name = $("editWorkoutName").value.trim();
    session.startedAt = startedAt;
    session.endedAt = endedAt;
    session.notes = $("editWorkoutNotes").value.trim().slice(0, 2000);
    storage.saveSession(session, false);
    $("workoutEditorDialog").close();
    renderCalendar();
    openSummary([session], new Date(session.startedAt));
    showFeedback("Workout details updated.");
    offerUndo("Workout details updated", function () {
      storage.saveSession(previous, false);
      renderCalendar();
      showFeedback("Workout details restored.");
    });
  }

  function addSetToSession(session, exerciseIndex, saved) {
    const exercise = session && session.exercises && session.exercises[exerciseIndex];
    if (!exercise) return;
    const previous = exercise.sets[exercise.sets.length - 1];
    const added = {
      number: exercise.sets.length + 1,
      kind: previous ? previous.kind : "Working",
      weight: previous ? Number(previous.weight || 0) : 0,
      reps: previous ? Number(previous.reps || 0) : 0,
      startedAt: saved ? session.startedAt : null,
      endedAt: saved ? (session.endedAt || Date.now()) : null,
      restStartedAt: null,
      restEndedAt: null,
      restPlannedSeconds: session.restSeconds || 150,
      rpe: null,
      rir: null,
      notes: "",
      allowZero: false,
      addedAfterComplete: session.phase === "complete",
      pr: false
    };
    exercise.sets.push(added);
    if (!saved && session === state.session) {
      state.session.currentExerciseIndex = exerciseIndex;
      state.session.currentSetIndex = exercise.sets.length - 1;
      if (state.session.phase === "complete") {
        state.session.baseCompletedAt = Number(state.session.completedAt || Date.now());
        state.session.phase = "ready";
        delete state.session.reopenedAt;
      }
    }
    persistEditedSession(session, saved);
    openSetEditor(session, exerciseIndex, exercise.sets.length - 1, saved);
    openSummary(state.summaryItems, new Date(session.startedAt));
    showFeedback("Set added. Edit its values now.");
    const removedIndex = exercise.sets.length - 1;
    offerUndo("Set added", function () {
      exercise.sets.splice(removedIndex, 1);
      renumberSets(exercise);
      persistEditedSession(session, saved);
    });
  }

  function saveEditedSet(event) {
    event.preventDefault();
    if (!$("setEditorForm").reportValidity()) return;
    if (!state.editor) return;
    const editor = state.editor;
    const set = editor.session.exercises[editor.exerciseIndex].sets[editor.setIndex];
    const previous = JSON.parse(JSON.stringify(set));
    const updated = {
      weight: Number($("editSetWeight").value),
      reps: Number($("editSetReps").value),
      rpe: $("editSetRpe").value === "" ? null : Number($("editSetRpe").value),
      rir: $("editSetRir").value === "" ? null : Number($("editSetRir").value),
      kind: $("editSetKind").value,
      notes: $("editSetNotes").value.trim().slice(0, 500),
      allowZero: $("editSetAllowZero").checked
    };
    if (!Number.isFinite(updated.weight) || updated.weight < 0 || updated.weight > 2000 ||
        !Number.isFinite(updated.reps) || updated.reps < 0 || updated.reps > 200 ||
        ((updated.weight === 0 || updated.reps === 0) && !updated.allowZero)) {
      $("setEditorError").textContent = "Use valid values and confirm intentional zero-load/bodyweight sets.";
      $("setEditorError").classList.remove("hidden");
      return;
    }
    Object.assign(set, updated);
    persistEditedSession(editor.session, editor.saved);
    $("setEditorDialog").close();
    if (state.session === editor.session) renderRunner();
    if ($("summaryDialog").open) openSummary(state.summaryItems, new Date(editor.session.startedAt));
    showFeedback("Set updated.");
    offerUndo("Set updated", function () {
      Object.assign(set, previous);
      persistEditedSession(editor.session, editor.saved);
      if (state.view === "runner") renderRunner();
    });
  }

  async function deleteEditedSet() {
    if (!state.editor ||
        !await confirmAction("Delete this set? You can undo for 10 seconds.", "Delete set", "Delete Set")) return;
    const editor = state.editor;
    const exercise = editor.session.exercises[editor.exerciseIndex];
    if (exercise.sets.length <= 1) {
      $("setEditorError").textContent = "Each exercise must keep at least one set.";
      $("setEditorError").classList.remove("hidden");
      return;
    }
    const deletedWasCurrent = !editor.saved && editor.session === state.session &&
      editor.exerciseIndex === state.session.currentExerciseIndex &&
      editor.setIndex === state.session.currentSetIndex;
    const removed = exercise.sets.splice(editor.setIndex, 1)[0];
    renumberSets(exercise);
    if (!editor.saved && editor.session === state.session &&
        editor.exerciseIndex === state.session.currentExerciseIndex) {
      if (editor.setIndex < state.session.currentSetIndex) state.session.currentSetIndex -= 1;
      state.session.currentSetIndex = Math.max(0, Math.min(state.session.currentSetIndex, exercise.sets.length - 1));
      if (state.session.phase === "paused") {
        state.session.pausedExerciseIndex = state.session.currentExerciseIndex;
        state.session.pausedSetIndex = state.session.currentSetIndex;
      }
      if (deletedWasCurrent && (state.session.phase === "rest" || state.session.phase === "active-set" || state.session.phase === "paused")) {
          state.session.phase = "ready";
        state.session.restEndsAt = null;
        delete state.session.resumePhase;
        delete state.session.pausedAt;
      }
    }
      if (editor.session && editor.session.phase === "paused" &&
          !["ready", "active-set", "rest"].includes(editor.session.resumePhase)) {
        editor.session.resumePhase = "ready";
      }
    persistEditedSession(editor.session, editor.saved);
    if (removed.addedAfterComplete && editor.session === state.session &&
        !exercise.sets.some(function (set) { return set.addedAfterComplete && !set.endedAt; })) {
      state.session.phase = "complete";
      state.session.completedAt = Number(state.session.baseCompletedAt || state.session.completedAt || Date.now());
      delete state.session.baseCompletedAt;
      delete state.session.reopenedAt;
      state.session.currentExerciseIndex = state.session.exercises.length - 1;
      state.session.currentSetIndex = Math.max(0,
        state.session.exercises[state.session.currentExerciseIndex].sets.length - 1);
      persistSession();
      renderRunner();
    }
    $("setEditorDialog").close();
    if ($("summaryDialog").open) openSummary(state.summaryItems, new Date(editor.session.startedAt));
    showFeedback("Set deleted.");
    offerUndo("Set deleted", function () {
      exercise.sets.splice(editor.setIndex, 0, removed);
      renumberSets(exercise);
      persistEditedSession(editor.session, editor.saved);
      if (removed.addedAfterComplete && editor.session === state.session) {
        state.session.phase = "ready";
        state.session.baseCompletedAt = Number(state.session.completedAt || state.session.baseCompletedAt || Date.now());
        delete state.session.reopenedAt;
      }
      if (state.view === "runner") renderRunner();
    });
  }

  function renumberSets(exercise) {
    exercise.sets.forEach(function (set, index) { set.number = index + 1; });
  }

  function persistEditedSession(session, saved) {
    if (saved) storage.saveSession(session, false);
    else persistSession();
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
          return {
            id: item.id, variant: item.variant, sets: item.sets,
            reps: item.reps || state.defaultReps, rest: item.rest || state.defaultRest,
            image: item.image != null ? item.image : exerciseById[item.id] && exerciseById[item.id].image || null,
            guide: item.guide || exerciseById[item.id] && exerciseById[item.id].guide || ""
          };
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
    $("deleteRoutine").disabled = !select.value;
    $("moveRoutineUp").disabled = !select.value;
    $("moveRoutineDown").disabled = !select.value;
  }

  async function deleteRoutine() {
    const id = $("existingRoutineSelect").value;
    if (!id || !await confirmAction("Delete this custom routine? Saved workouts will not change.",
      "Delete routine", "Delete Routine")) return;
    const removed = storage.deleteCustomRoutine(id);
    if (state.selectedRoutineId === id) {
      state.selectedRoutineId = null;
      state.selectedRoutineName = "";
      state.selected = [];
    }
    $("routineDialog").close();
    showAllRoutines(null);
    renderBuilderExercises();
    showFeedback("Custom routine deleted.");
    offerUndo("Custom routine deleted", function () {
      if (removed) storage.saveCustomRoutine(removed);
      showAllRoutines(removed && removed.id);
      showFeedback("Custom routine restored.");
    });
  }

  function moveRoutine(direction) {
    const id = $("existingRoutineSelect").value;
    if (!id) return;
    storage.reorderCustomRoutine(id, direction);
    populateCustomRoutineSelect();
    $("existingRoutineSelect").value = id;
    showAllRoutines(id);
    showFeedback(direction < 0 ? "Routine moved up." : "Routine moved down.");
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
    showFeedback("Backup exported successfully.");
  }

  async function importBackup(text) {
    if (!text.trim()) return showFeedback("Choose a JSON file or paste backup JSON.", "error");
    let validated;
    try {
      validated = storage.validateBackup(text);
    } catch (error) {
      return showFeedback("Import failed: " + error.message, "error");
    }
    if (state.session) return showFeedback("Backup is valid. Finish or discard the active workout before importing it.", "error");
    const mode = document.querySelector('input[name="importMode"]:checked').value;
    const preview = validated.data;
    const message = mode === "merge"
      ? "Merge " + ((preview.sessions && preview.sessions.length) || 0) + " workouts into your local data?"
      : "Replace all local profile, workout, weigh-in, and routine data with this backup?";
    if (!await confirmAction(message, mode === "merge" ? "Merge backup" : "Replace local data",
      mode === "merge" ? "Merge Backup" : "Replace Data")) return;
    safely(function () {
      const imported = storage.importBackup(text, mode);
      $("importText").value = "";
      renderCalendar();
      showFeedback("Backup imported successfully in " + imported.mode + " mode.");
    });
  }

  function renderHistory() {
    const sessions = storage.getSessions().concat(storage.getRuns().map(function (run) {
      return {
        id: run.id,
        type: "legacy-run",
        name: run.name || "Run",
        startedAt: run.startedAt,
        endedAt: run.endedAt || Number(run.startedAt) + Number(run.durationSeconds || 0) * 1000,
        exercises: [],
        estimatedCalories: 0
      };
    })).sort(function (a, b) { return b.startedAt - a.startedAt; });
    $("historyList").innerHTML = sessions.length ? sessions.map(function (session) {
      const sets = (session.exercises || []).reduce(function (total, exercise) {
        return total + exercise.sets.filter(function (set) { return set.endedAt; }).length;
      }, 0);
      return '<article class="history-card" data-history-id="' + escapeHtml(session.id) +
        '"><div><h3>' + escapeHtml(session.name || "Workout") + '</h3><p>' +
        escapeHtml(new Date(session.startedAt).toLocaleDateString()) + ' · ' +
        (session.type === "run" ? formatClock(Number(session.endedAt || 0) - Number(session.startedAt || 0)) + ' run' :
          sets + ' ' + (sets === 1 ? "set" : "sets") + ' · ~' + Number(session.estimatedCalories || 0) + ' kcal') +
        '</p></div>' +
        '<button type="button" class="compact-button">Open &amp; Edit</button></article>';
    }).join("") : '<p class="muted">No logged workouts yet.</p>';
    $("historyList").querySelectorAll("[data-history-id]").forEach(function (card) {
      card.querySelector("button").addEventListener("click", function () {
        const session = storage.getSessions().find(function (item) { return item.id === card.dataset.historyId; });
        const legacyRun = storage.getRuns().find(function (item) { return item.id === card.dataset.historyId; });
        $("historyDialog").close();
        if (session) openSummary([session], new Date(session.startedAt));
        else if (legacyRun) showToast(legacyRun.name + " · " +
          formatClock(Number(legacyRun.durationSeconds || 0) * 1000));
      });
    });
  }

  function renderProgress() {
    const progress = storage.getProgress().sort(function (a, b) {
      return a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant);
    });
    $("progressList").innerHTML = progress.length ? progress.map(function (item) {
      return '<article class="progress-card"><div><h3>' + escapeHtml(item.name) +
        '</h3><p>' + escapeHtml(item.variant) + ' · ' +
        escapeHtml(new Date(item.date).toLocaleDateString()) +         '</p></div><strong>' +
        escapeHtml(item.weight) + ' ' + escapeHtml(currentWeightUnit()) + ' × ' +
        escapeHtml(item.reps) + ' reps</strong></article>';
    }).join("") : '<p class="muted">Complete a working set to start tracking PRs.</p>';
  }

  async function deleteCurrentSummary() {
    if (state.summaryItems.length !== 1) return;
    const session = state.summaryItems[0];
    if (!await confirmAction("Delete this logged workout? You can undo for 10 seconds.",
      "Delete workout", "Delete Workout")) return;
    const removed = storage.deleteSession(session.id);
    $("summaryDialog").close();
    renderCalendar();
    showFeedback("Workout deleted.");
    offerUndo("Workout deleted", function () {
      if (removed) storage.saveSession(removed, false);
      renderCalendar();
      showFeedback("Workout restored.");
    });
  }

  function bindEvents() {
    $("homeButton").addEventListener("click", function () {
      if (state.session) persistSession();
      setView("home");
      renderCalendar();
    });
    $("runnerCalendar").addEventListener("click", function () {
      persistSession();
      setView("home");
      showFeedback("Workout remains active. Tap Resume Workout when ready.");
    });
    $("historyButton").addEventListener("click", function () { renderHistory(); $("historyDialog").showModal(); });
    $("progressButton").addEventListener("click", function () { renderProgress(); $("progressDialog").showModal(); });
    $("settingsButton").addEventListener("click", function () { $("settingsDialog").showModal(); });
    $("editProfile").addEventListener("click", function () {
      $("settingsDialog").close();
      openProfile();
    });
    $("workoutToday").addEventListener("click", openBuilder);
    $("cancelBuilder").addEventListener("click", function () { setView("home"); });
    $("startWorkout").addEventListener("click", startWorkout);
    $("runWeek").addEventListener("change", renderRunPreview);
    $("runDay").addEventListener("change", renderRunPreview);
    $("runForm").addEventListener("submit", startRun);
    $("runAction").addEventListener("click", runAction);
    $("runPrevious").addEventListener("click", function () { skipRunStep(true); });
    $("runSkip").addEventListener("click", function () { skipRunStep(false); });
    $("runStop").addEventListener("click", function () {
      if (!state.session || state.session.type !== "run") return;
      if (state.session.phase === "active") pauseRun();
      else if (state.session.phase === "paused") runAction();
    });
    $("runCalendar").addEventListener("click", function () {
      persistSession();
      stopCadence();
      setView("home");
      showToast("Run remains saved. Tap Resume Run when ready.");
    });
    $("cadenceMute").addEventListener("click", toggleCadenceMute);
    $("cadenceBpm").addEventListener("input", function () {
      state.cadenceBpm = Math.max(170, Math.min(178, Number(this.value)));
      $("cadenceReadout").textContent = state.cadenceBpm + " BPM";
      storage.saveRunSettings({ bpm: state.cadenceBpm, muted: state.runMuted });
      if (state.session && state.session.type === "run" && state.session.phase === "active" &&
          currentRunStep() && currentRunStep().kind !== "Walk / Easy") startCadenceForStep(currentRunStep());
    });
    $("runConnectHr").addEventListener("click", connectHr);
    $("saveRun").addEventListener("click", saveRunSession);
    $("runDiscard").addEventListener("click", discardRunSession);
    $("exerciseSearch").addEventListener("input", function () {
      state.exerciseSearch = this.value;
      renderBuilderExercises();
    });
    $("defaultSets").addEventListener("change", function () {
      state.defaultSets = Math.max(1, Math.min(10, Number(this.value) || 2));
      this.value = state.defaultSets;
      state.selected.forEach(function (item) { item.sets = state.defaultSets; });
      renderBuilderExercises();
    });
    $("defaultReps").addEventListener("change", function () {
      state.defaultReps = Math.max(1, Math.min(100, Number(this.value) || 8));
      this.value = state.defaultReps;
      state.selected.forEach(function (item) { item.reps = state.defaultReps; });
      renderBuilderExercises();
    });
    $("defaultRest").addEventListener("change", function () {
      state.defaultRest = Math.max(120, Math.min(180, Number(this.value) || 150));
      this.value = state.defaultRest;
      state.selected.forEach(function (item) { item.rest = state.defaultRest; });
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
    $("isoOff").addEventListener("click", function () { applyIsoLateralMode(false); });
    $("isoOn").addEventListener("click", function () { applyIsoLateralMode(true); });
    $("previousMonth").addEventListener("click", function () {
      state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() - 1, 1);
      renderCalendar();
    });
    $("nextMonth").addEventListener("click", function () {
      state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() + 1, 1);
      renderCalendar();
    });
    $("setAction").addEventListener("click", setAction);
    $("saveWorkout").addEventListener("click", async function () {
      if (await confirmAction("End and save this workout, then return to the calendar?",
        "End & Save workout", "Save Workout", false)) saveWorkout();
    });
    $("dropIncomplete").addEventListener("click", dropIncompleteAndSave);
    $("pauseWorkout").addEventListener("click", pauseWorkout);
    $("addSet").addEventListener("click", addSet);
    $("manageSets").addEventListener("click", function () {
      if (state.session) openSummary([state.session], new Date(state.session.startedAt));
    });
    $("discardWorkout").addEventListener("click", discardWorkout);
    $("runnerProfile").addEventListener("click", openProfile);
    $("restMinus").addEventListener("click", function () { adjustRest(-15); });
    $("restPlus").addEventListener("click", function () { adjustRest(15); });
    $("skipRest").addEventListener("click", function () { finishRest(true); });
    $("setWeight").addEventListener("input", setInputChanged);
    $("setReps").addEventListener("input", setInputChanged);
    $("setRpe").addEventListener("input", setInputChanged);
    $("setRir").addEventListener("input", setInputChanged);
    $("setNotes").addEventListener("input", setInputChanged);
    $("allowZeroSet").addEventListener("change", setInputChanged);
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
      state.session.heartRate.manualPeak = bpm || null;
      updateHrUi();
      persistSession();
    });
    $("profileForm").addEventListener("submit", saveProfile);
    document.querySelectorAll('input[name="heightUnit"]').forEach(function (radio) {
      radio.addEventListener("change", function () { convertHeightUnit(this.value); });
    });
    document.querySelectorAll('input[name="weightUnit"]').forEach(function (radio) {
      radio.addEventListener("change", function () { convertWeightUnit(this.value); });
    });
    $("profileWeight").addEventListener("input", syncProfileWeightCanonical);
    $("confirmCancel").addEventListener("click", function () { resolveConfirmation(false); });
    $("confirmClose").addEventListener("click", function () { resolveConfirmation(false); });
    $("confirmAccept").addEventListener("click", function () { resolveConfirmation(true); });
    $("confirmDialog").addEventListener("cancel", function (event) {
      event.preventDefault();
      resolveConfirmation(false);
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
      $("deleteRoutine").disabled = !routine;
      $("moveRoutineUp").disabled = !routine;
      $("moveRoutineDown").disabled = !routine;
    });
    $("deleteRoutine").addEventListener("click", deleteRoutine);
    $("moveRoutineUp").addEventListener("click", function () { moveRoutine(-1); });
    $("moveRoutineDown").addEventListener("click", function () { moveRoutine(1); });
    $("routineForm").addEventListener("submit", saveCustomRoutine);
    $("setEditorForm").addEventListener("submit", saveEditedSet);
    $("deleteSet").addEventListener("click", deleteEditedSet);
    $("undoAction").addEventListener("click", function () {
      if (state.undoAction) state.undoAction();
      state.undoAction = null;
      $("undoToast").classList.add("hidden");
    });
    function saveSummaryNotes(event) {
      const field = event.target;
      if (state.summaryItems.length !== 1) return;
      const session = state.summaryItems[0];
      session.notes = field.value.trim().slice(0, 2000);
      if (field.value !== field.value.trim()) field.value = session.notes;
      persistEditedSession(session, session !== state.session);
    }
    $("summaryWorkoutNotes").addEventListener("change", saveSummaryNotes);
    $("summaryWorkoutNotes").addEventListener("input", function () {
      if (state.summaryItems.length !== 1) return;
      const session = state.summaryItems[0];
      session.notes = this.value.slice(0, 2000);
      persistEditedSession(session, session !== state.session);
    });
    $("editCurrentSummary").addEventListener("click", openWorkoutEditor);
    $("workoutEditorForm").addEventListener("submit", saveWorkoutDetails);
    $("deleteCurrentSummary").addEventListener("click", deleteCurrentSummary);
    $("exportBackup").addEventListener("click", downloadBackup);
    $("importPasted").addEventListener("click", function () { importBackup($("importText").value); });
    $("importFile").addEventListener("change", function (event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener("load", function () { importBackup(String(reader.result)); });
      reader.addEventListener("error", function () { showFeedback("Could not read that backup file.", "error"); });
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

  async function checkRecovery() {
    const active = storage.getActiveSession();
    if (!active) return;
    const started = new Date(active.startedAt).toLocaleString();
    if (await confirmAction("Resume the unfinished workout started " + started + "?\nChoose Not now to leave it recoverable on the calendar.",
      "Unfinished workout", "Resume Workout", false, "Not now")) {
      state.session = active;
      if (!state.session.heartRate) state.session.heartRate = { samples: [], average: null, peak: null, recoveries: [] };
      if (state.session.phase === "complete" && !state.session.completedAt) {
        state.session.completedAt = sessionElapsedEnd(state.session, Date.now());
        persistSession();
      }
      if (state.session.phase === "rest" && Date.now() >= Number(state.session.restEndsAt || 0)) {
        setView("runner");
        finishRest(false);
      }
      beginRunner();
    } else {
      state.session = active;
      setView("home");
      showToast("Workout stays saved. Tap Resume Workout when ready.");
    }
  }

  function beginRunnerWith(active) {
    state.session = active;
    beginRunner();
  }

  function init() {
    bindEvents();
    renderCalendar();
    $("appVersion").textContent = "IronLog 2.0.0 · cache v10";
    if (!navigator.bluetooth) {
      $("connectHr").classList.add("hidden");
      $("bluetoothHint").classList.remove("hidden");
      $("manualPeakWrap").classList.remove("hidden");
    }
    checkRecovery();
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        let hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener("controllerchange", function () {
          if (hadController) showFeedback("App updated — reload for the latest version.");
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
