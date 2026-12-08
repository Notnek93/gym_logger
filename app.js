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
    defaultSets: window.DEFAULT_SETS || 2,
    defaultReps: 8,
    defaultRest: 150,
    addonSets: { core: window.DEFAULT_SETS || 2, neck: window.DEFAULT_SETS || 2 },
    run: null,
    weighedToday: false,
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
    inputInvalid: false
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
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(function () { toast.classList.remove("show"); }, 2600);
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

  function clearNotices() {
    clearTimeout(showToast.timeout);
    clearTimeout(offerUndo.timeout);
    $("toast").classList.remove("show");
    $("undoToast").classList.add("hidden");
    $("globalNotice").classList.add("hidden");
    state.undoAction = null;
  }

  function clearSetValidation() {
    $("setValidation").textContent = "";
    $("setValidation").classList.add("hidden");
    $("dropIncomplete").classList.add("hidden");
    state.inputInvalid = false;
  }

  function offerUndo(message, action) {
    document.querySelectorAll("dialog[open]").forEach(function (dialog) {
      if (dialog.id !== "confirmDialog") dialog.close();
    });
    // The undo bar carries the message, so drop any matching top toast.
    clearTimeout(showToast.timeout);
    $("toast").classList.remove("show");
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
    state.view = name;
    document.querySelectorAll(".view").forEach(function (view) {
      view.classList.toggle("active", view.id === name + "View");
    });
    $("homeFooter").classList.toggle("hidden", name !== "home");
    $("workoutToday").textContent = state.session ? "Resume Workout" : "Workout Today";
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

  function renderCalendar() {
    const year = state.calendarDate.getFullYear();
    const month = state.calendarDate.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    const today = dateKey(new Date());
    const sessions = storage.getSessions();
    const runsByDate = storage.getRuns().reduce(function (map, run) {
      (map[run.date] || (map[run.date] = [])).push(run);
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
        const dayRuns = runsByDate[key] || [];
        if (dayRuns.length) button.classList.add("run-logged");
        button.addEventListener("click", function () {
          if (sessionsByDate[key]) openSummary(sessionsByDate[key], day);
          if (dayRuns.length) {
            showToast(dayRuns.map(function (run) {
              return run.name + " · " + formatClock(run.durationSeconds * 1000) + (run.completed ? "" : " (partial)");
            }).join(" | "));
          }
        });
        button.setAttribute("aria-label", button.getAttribute("aria-label") +
          (sessionsByDate[key] ? ", workout logged" : "") + (dayRuns.length ? ", run logged" : ""));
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
      return sum + session.exercises.reduce(function (exerciseSum, exercise) {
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
    routines.unshift({ id: "run", name: "🏃 Run", isRun: true });
    routines.forEach(function (routine) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "pill" + (routine.isRun ? " run-pill" : "") + (routine.id === activeId ? " active" : "");
      button.textContent = routine.name;
      button.addEventListener("click", function () {
        if (routine.isRun) {
          openRun();
          return;
        }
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
      });
      filterContainer.appendChild(button);
    });
    renderBuilderExercises();
  }

  function selectedItem(id) {
    return state.selected.find(function (item) { return item.id === id; });
  }

  function normalizeText(value) {
    return String(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  const MODALITY_WORDS = ["cable", "machine", "dumbbell", "barbell", "band", "banded", "bodyweight", "smith", "db", "bb"];

  function searchTokens() {
    return normalizeText(state.exerciseSearch).split(" ").filter(Boolean);
  }

  function exerciseMatchesSearch(exercise, tokens) {
    if (!tokens.length) return true;
    const haystack = normalizeText([exercise.name].concat(exercise.aliases || [], exercise.groups,
      Object.keys(exercise.variants).map(function (key) { return exercise.variants[key]; })).join(" "));
    return tokens.every(function (token) { return haystack.includes(token); });
  }

  function defaultVariantFor(exercise) {
    const modality = searchTokens().filter(function (token) { return MODALITY_WORDS.indexOf(token) >= 0; });
    if (modality.length) {
      const match = Object.keys(exercise.variants).find(function (variant) {
        const label = normalizeText(variant + " " + exercise.variants[variant]);
        return modality.some(function (token) { return label.includes(token); });
      });
      if (match) return match;
    }
    return exercise.defaultVariant || "Free Weight";
  }

  function renderBuilderExercises() {
    const tokens = searchTokens();
    const exercises = catalog.filter(function (exercise) {
      const matchesGroup = state.filters.size === 0 ||
        exercise.groups.some(function (group) { return state.filters.has(group); });
      return matchesGroup && exerciseMatchesSearch(exercise, tokens);
    });
    $("exercisePicker").replaceChildren();
    $("exerciseEmpty").classList.toggle("hidden", exercises.length !== 0);
    exercises.forEach(function (exercise) {
      const chosen = selectedItem(exercise.id) || {
        id: exercise.id, variant: defaultVariantFor(exercise), sets: state.defaultSets,
        reps: state.defaultReps, rest: state.defaultRest
      };
      const previous = storage.getLastTopSet(exercise.id, chosen.variant);
      const card = document.createElement("article");
      card.className = "exercise-choice" + (selectedItem(exercise.id) ? " selected" : "");
      card.innerHTML =
        '<div class="exercise-choice-top"><div><h3>' + escapeHtml(exercise.name) +
        '</h3><p>' + escapeHtml(exercise.groups.join(" · ")) + '</p><p class="previous-copy">' +
        (previous ? "Previous: " + escapeHtml(previous.weight) + " " + currentWeightUnit() + " × " +
          escapeHtml(previous.reps) + " reps" : "No previous performance") +
        '</p>' + (exercise.image ? '<img class="exercise-image" loading="lazy" alt="" src="' + escapeHtml(exercise.image) + '">' : "") +
        (exercise.guide ? '<p class="guide-copy">' + escapeHtml(exercise.guide) + '</p>' : "") +
        '</div><button type="button" class="check-button" aria-label="Select ' +
        escapeHtml(exercise.name) + '">' + (selectedItem(exercise.id) ? "✓" : "+") +
        '</button></div><div class="exercise-controls"><select aria-label="Variant for ' +
        escapeHtml(exercise.name) + '">' + Object.keys(exercise.variants).map(function (variant) {
          return '<option value="' + escapeHtml(variant) + '"' + (variant === chosen.variant ? " selected" : "") +
            '>' + escapeHtml(exercise.variants[variant]) + '</option>';
        }).join("") + '</select><div class="set-stepper" role="group" aria-label="Sets for ' + escapeHtml(exercise.name) +
        '"><button type="button" class="step-button" data-set-step="-1" aria-label="Remove a set">−</button>' +
        '<input type="number" min="1" max="10" step="1" value="' +
        Number(chosen.sets || state.defaultSets) + '" aria-label="Number of sets">' +
        '<button type="button" class="step-button" data-set-step="1" aria-label="Add a set">+</button></div>' +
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
        else state.selected.push({
          id: exercise.id,
          variant: card.querySelector("select").value,
          sets: Math.max(1, Number(card.querySelector('input[aria-label="Number of sets"]').value) || state.defaultSets),
          reps: Math.max(1, Number(card.querySelector('input[aria-label="Default reps"]').value) || state.defaultReps),
          rest: Number(card.querySelector(".rest-select").value) || state.defaultRest
        });
        renderBuilderExercises();
      });
      card.querySelector("select").addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.variant = event.target.value;
        renderBuilderExercises();
      });
      card.querySelector('input[aria-label="Number of sets"]').addEventListener("change", function (event) {
        const current = selectedItem(exercise.id);
        if (current) current.sets = Math.max(1, Math.min(10, Number(event.target.value) || state.defaultSets));
        renderBuilderExercises();
      });
      card.querySelectorAll("[data-set-step]").forEach(function (button) {
        button.addEventListener("click", function () {
          const input = card.querySelector('input[aria-label="Number of sets"]');
          const next = Math.max(1, Math.min(10, (Number(input.value) || state.defaultSets) + Number(button.dataset.setStep)));
          input.value = next;
          const current = selectedItem(exercise.id);
          if (current) {
            current.sets = next;
            $("selectedCount").textContent = selectedCountText();
            renderAddons();
          }
        });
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
    $("selectedCount").textContent = selectedCountText();
    renderAddons();
  }

  function selectedCountText() {
    const total = state.selected.reduce(function (sum, item) { return sum + item.sets; }, 0);
    return total + " " + plural(total, "set") + " · " + state.selected.length + " " + plural(state.selected.length, "exercise");
  }

  function plural(count, word) {
    return Number(count) === 1 ? word : word + "s";
  }

  function renderAddons() {
    const container = $("addonGroups");
    container.replaceChildren();
    window.SIDE_ADDONS.forEach(function (group) {
      const active = group.items.every(function (id) { return Boolean(selectedItem(id)); });
      const sets = state.addonSets[group.id];
      const card = document.createElement("article");
      card.className = "addon-card" + (active ? " selected" : "");
      card.innerHTML =
        '<div class="addon-top"><div><h3>' + escapeHtml(group.name) + '</h3><p>' +
        escapeHtml(group.items.map(function (id) { return exerciseById[id].name; }).join(" · ")) +
        '</p></div><button type="button" class="addon-toggle' + (active ? " selected" : "") +
        '" aria-pressed="' + active + '">' + (active ? "Added ✓" : "Add") + '</button></div>' +
        '<div class="set-stepper large" role="group" aria-label="Sets per ' + escapeHtml(group.name) + ' exercise">' +
        '<button type="button" class="step-button" data-addon-step="-1" aria-label="Remove a ' + escapeHtml(group.name) + ' set">−</button>' +
        '<span class="step-value">' + sets + ' ' + plural(sets, "set") + ' each</span>' +
        '<button type="button" class="step-button" data-addon-step="1" aria-label="Add a ' + escapeHtml(group.name) + ' set">+</button></div>';
      card.querySelector(".addon-toggle").addEventListener("click", function () {
        if (active) {
          state.selected = state.selected.filter(function (item) { return group.items.indexOf(item.id) < 0; });
        } else {
          group.items.forEach(function (id) {
            const current = selectedItem(id);
            if (current) current.sets = sets;
            else {
              const definition = exerciseById[id];
              state.selected.push({
                id: id, variant: "Free Weight", sets: sets, reps: state.defaultReps,
                rest: state.defaultRest, image: definition.image || null, guide: definition.guide || null
              });
            }
          });
        }
        renderBuilderExercises();
      });
      card.querySelectorAll("[data-addon-step]").forEach(function (button) {
        button.addEventListener("click", function () {
          state.addonSets[group.id] = Math.max(1, Math.min(10, sets + Number(button.dataset.addonStep)));
          group.items.forEach(function (id) {
            const current = selectedItem(id);
            if (current && active) current.sets = state.addonSets[group.id];
          });
          renderBuilderExercises();
        });
      });
      container.appendChild(card);
    });
  }

  function loadRoutine(routine) {
    state.selected = routine.items.map(function (item) {
      const migratedId = item.id === "core" ? "cable-crunch" : (item.id === "neck" ? "neck-up-down" : item.id);
      const definition = exerciseById[migratedId];
      if (!definition) throw new Error("Routine contains an unavailable exercise: " + item.id);
      const variant = definition.variants[item.variant] ? item.variant : "Free Weight";
      return {
        id: migratedId, variant: variant, sets: Number(item.sets || state.defaultSets),
        reps: Number(item.reps || state.defaultReps), rest: Number(item.rest || state.defaultRest),
        image: item.image || null, guide: item.guide || null
      };
    });
    state.selectedRoutineId = routine.id;
    state.selectedRoutineName = routine.name;
    renderBuilderExercises();
  }

  function openBuilder() {
    if (state.session) {
      beginRunner();
      return;
    }
    state.selected = [];
    state.selectedRoutineId = null;
    state.selectedRoutineName = "";
    state.defaultSets = window.DEFAULT_SETS || 2;
    state.addonSets = { core: state.defaultSets, neck: state.defaultSets };
    state.defaultReps = 8;
    state.defaultRest = 150;
    state.weighedToday = false;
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
    clearNotices();
    clearSetValidation();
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
        const previous = storage.getLastTopSet(item.id, item.variant);
        const definition = exerciseById[item.id] || {};
        return {
          id: item.id,
          variant: item.variant,
          image: item.image || definition.image || null,
          guide: item.guide || definition.guide || null,
          restSeconds: Number(item.rest || state.defaultRest),
          sets: Array.from({ length: Math.max(1, Number(item.sets)) }, function (_, index) {
            return {
              number: index + 1,
              kind: "Working",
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
    setView("runner");
    const heartRate = state.session && state.session.heartRate;
    $("manualPeak").value = heartRate && !heartRate.samples.length && heartRate.peak ? heartRate.peak : "";
    acquireWakeLock();
    $("connectHr").disabled = !navigator.bluetooth;
    $("connectHr").classList.toggle("hidden", !navigator.bluetooth);
    $("manualPeakWrap").classList.toggle("hidden", Boolean(state.heartCharacteristic));
    $("bluetoothHint").classList.toggle("hidden", Boolean(navigator.bluetooth));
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
    $("runnerVariantName").textContent = definition ? definition.variants[exercise.variant] : "";
    const guideText = exercise.guide || (definition && definition.guide) || "";
    $("runnerGuide").textContent = guideText;
    $("runnerGuide").classList.toggle("hidden", !guideText);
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
    $("runnerGuide").classList.add("hidden");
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
    const repsValid = Number.isFinite(reps) && reps >= 0 && reps <= 200;
    const rpeValid = rpe === null || (rpe >= 1 && rpe <= 10);
    const rirValid = rir === null || (rir >= 0 && rir <= 10);
    state.inputInvalid = !weightValid ? "Weight must be between 0 and 2,000." :
      !repsValid ? "Reps must be between 0 and 200." :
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
    const needsConfirmation = Boolean(set && (Number(set.weight) === 0 || Number(set.reps) === 0));
    $("allowZeroWrap").classList.toggle("hidden", !needsConfirmation);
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
    } else if (!Number.isFinite(reps) || reps < 0 || reps > 200) {
      message = "Reps must be between 0 and 200.";
    } else if (set.rpe != null && (Number(set.rpe) < 1 || Number(set.rpe) > 10)) {
      message = "RPE must be between 1 and 10.";
    } else if (set.rir != null && (Number(set.rir) < 0 || Number(set.rir) > 10)) {
      message = "RIR must be between 0 and 10.";
    } else if (reps === 0 && !set.allowZero) {
      message = "Reps are 0. Enter the reps performed, or tick the confirmation if this is intentional.";
      $("setReps").setAttribute("aria-invalid", "true");
    } else if (weight === 0 && !set.allowZero) {
      message = "Weight is 0. Tick the confirmation if this is an intentional bodyweight/zero-load set.";
      $("setWeight").setAttribute("aria-invalid", "true");
    }
    $("setValidation").textContent = message;
    $("setValidation").classList.toggle("hidden", !message);
    const allowedZero = (weight === 0 || reps === 0) && set.allowZero &&
      weight >= 0 && weight <= 2000 && reps >= 0 && reps <= 200 &&
      (set.rpe == null || (Number(set.rpe) >= 1 && Number(set.rpe) <= 10)) &&
      (set.rir == null || (Number(set.rir) >= 0 && Number(set.rir) <= 10));
    return !message || allowedZero;
  }

  function pauseWorkout() {
    if (!state.session || state.session.phase === "complete" || state.session.phase === "saved") return;
    if (state.session.phase === "paused") return resumeWorkout();
    state.session.resumePhase = state.session.phase;
    state.session.pausedAt = Date.now();
    state.session.phase = "paused";
    releaseWakeLock();
    persistSession();
    renderRunner();
  }

  function resumeWorkout() {
    if (!state.session || state.session.phase !== "paused") return;
    const pausedFor = Math.max(0, Date.now() - Number(state.session.pausedAt || Date.now()));
    state.session.phase = state.session.resumePhase || "ready";
    delete state.session.resumePhase;
    delete state.session.pausedAt;
    if (state.session.phase === "rest" && state.session.restEndsAt) state.session.restEndsAt += pausedFor;
    if (state.session.phase === "active-set" && currentSet() && currentSet().startedAt) currentSet().startedAt += pausedFor;
    persistSession();
    acquireWakeLock();
    renderRunner();
  }

  function tick() {
    if (!state.session) return;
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
      clearNotices();
      clearSetValidation();
      showFeedback("Workout saved. Today's calendar is updated.");
    });
    return true;
  }

  function getSetIssue(set) {
    const weight = Number(set.weight);
    const reps = Number(set.reps);
    if (!set.startedAt || !set.endedAt) return { field: "setAction", label: "completion", message: "Set was started but not completed, or is still pending." };
    if (!Number.isFinite(weight) || weight < 0 || weight > 2000) return { field: "setWeight", label: "weight", message: "Weight must be between 0 and 2,000." };
    if (!Number.isFinite(reps) || reps < 0 || reps > 200) return { field: "setReps", label: "reps", message: "Reps must be between 0 and 200." };
    if (reps === 0 && set.allowZero !== true) return { field: "setReps", label: "reps", message: "Reps are 0. Enter the reps performed, or confirm this is intentional." };
    if (weight === 0 && set.allowZero !== true) return { field: "allowZeroSet", label: "weight", message: "Weight is 0. Confirm this is an intentional bodyweight/zero-load set." };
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
    state.session.currentExerciseIndex = issue.exerciseIndex;
    state.session.currentSetIndex = issue.setIndex;
    if (state.session.completedAt) state.session.baseCompletedAt = Number(state.session.completedAt);
    state.session.phase = "ready";
    renderRunner();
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
    clearSetValidation();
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
    $("manualPeakWrap").classList.remove("hidden");
    $("bluetoothHint").classList.toggle("hidden", Boolean(navigator.bluetooth));
    showToast("Heart-rate sensor disconnected. You can reconnect.");
  }

  function openSummary(items, date) {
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
          '</h3><p class="muted">' + escapeHtml(exercise.variant) +
          (definition && definition.variants[exercise.variant] ? ' · ' + escapeHtml(definition.variants[exercise.variant]) : "") +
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
    ["editSetWeight", "editSetReps"].forEach(function (id) { $(id).setAttribute("aria-invalid", "false"); });
    updateEditorZeroConfirmation();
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
    const startField = $("editWorkoutStarted").value;
    const endField = $("editWorkoutEnded").value;
    const session0 = state.editor.session;
    // The datetime-local fields drop seconds; keep exact timestamps unless the user changed them.
    const startedAt = startField === toDateTimeLocal(session0.startedAt)
      ? Number(session0.startedAt) : new Date(startField).getTime();
    const originalEnd = session0.endedAt || session0.completedAt || Date.now();
    const endedAt = endField === toDateTimeLocal(originalEnd)
      ? Number(originalEnd) : new Date(endField).getTime();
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

  function showSetEditorError(message, fieldId) {
    ["editSetWeight", "editSetReps"].forEach(function (id) { $(id).setAttribute("aria-invalid", "false"); });
    $("setEditorError").textContent = message;
    $("setEditorError").classList.remove("hidden");
    const field = $(fieldId);
    if (field && field.type === "number") field.setAttribute("aria-invalid", "true");
    if (field) field.focus();
  }

  function updateEditorZeroConfirmation() {
    const zero = $("editSetWeight").value === "" || Number($("editSetWeight").value) === 0 ||
      $("editSetReps").value === "" || Number($("editSetReps").value) === 0;
    $("editSetAllowZeroWrap").classList.toggle("hidden", !zero);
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
    if (!Number.isFinite(updated.weight) || updated.weight < 0 || updated.weight > 2000) {
      return showSetEditorError("Weight must be between 0 and 2,000.", "editSetWeight");
    }
    if (!Number.isFinite(updated.reps) || updated.reps < 0 || updated.reps > 200) {
      return showSetEditorError("Reps must be between 0 and 200.", "editSetReps");
    }
    if (updated.reps === 0 && !updated.allowZero) {
      return showSetEditorError("Reps are 0. Enter the reps performed, or confirm this is intentional.", "editSetReps");
    }
    if (updated.weight === 0 && !updated.allowZero) {
      return showSetEditorError("Weight is 0. Confirm this is an intentional bodyweight/zero-load set.", "editSetAllowZero");
    }
    Object.assign(set, updated);
    set.pr = set.kind === "Working" && Boolean(set.endedAt) &&
      storage.isPersonalRecord(editor.session.exercises[editor.exerciseIndex].id,
        editor.session.exercises[editor.exerciseIndex].variant, set.weight, set.reps);
    persistEditedSession(editor.session, editor.saved);
    $("setEditorDialog").close();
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
    const controlKeys = ["currentExerciseIndex", "currentSetIndex", "phase", "restEndsAt", "resumePhase",
      "pausedAt", "completedAt", "baseCompletedAt", "reopenedAt"];
    const controlSnapshot = {};
    if (editor.session === state.session) controlKeys.forEach(function (key) { controlSnapshot[key] = state.session[key]; });
    const removed = exercise.sets.splice(editor.setIndex, 1)[0];
    renumberSets(exercise);
    if (!editor.saved && editor.session === state.session &&
        editor.exerciseIndex === state.session.currentExerciseIndex) {
      const deletedFinalSet = deletedWasCurrent && editor.setIndex >= exercise.sets.length;
      if (editor.setIndex < state.session.currentSetIndex) state.session.currentSetIndex -= 1;
      state.session.currentSetIndex = Math.max(0, Math.min(state.session.currentSetIndex, exercise.sets.length - 1));
      if (deletedWasCurrent && (state.session.phase === "rest" || state.session.phase === "active-set" || state.session.phase === "paused")) {
          state.session.phase = "ready";
        state.session.restEndsAt = null;
        delete state.session.resumePhase;
        delete state.session.pausedAt;
      }
      if (deletedFinalSet) {
        if (state.session.currentExerciseIndex + 1 < state.session.exercises.length) {
          state.session.currentExerciseIndex += 1;
          state.session.currentSetIndex = 0;
        } else {
          state.session.phase = "complete";
          state.session.completedAt = Date.now();
        }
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
      if (editor.session === state.session && !editor.saved) {
        controlKeys.forEach(function (key) {
          if (controlSnapshot[key] === undefined) delete state.session[key];
          else state.session[key] = controlSnapshot[key];
        });
        persistSession();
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
            id: item.id, variant: item.variant, sets: item.sets, reps: item.reps || state.defaultReps,
            rest: item.rest || state.defaultRest, image: item.image || null, guide: item.guide || null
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
    const selectionSnapshot = {
      selected: JSON.parse(JSON.stringify(state.selected)),
      id: state.selectedRoutineId,
      name: state.selectedRoutineName
    };
    const wasSelected = state.selectedRoutineId === id;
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
      if (wasSelected && state.view === "builder") {
        state.selected = selectionSnapshot.selected;
        state.selectedRoutineId = selectionSnapshot.id;
        state.selectedRoutineName = selectionSnapshot.name;
        renderBuilderExercises();
      }
      showAllRoutines(state.selectedRoutineId);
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
    const sessions = storage.getSessions().slice().reverse();
    $("historyList").innerHTML = sessions.length ? sessions.map(function (session) {
      const sets = session.exercises.reduce(function (total, exercise) {
        return total + exercise.sets.filter(function (set) { return set.endedAt; }).length;
      }, 0);
      return '<article class="history-card" data-history-id="' + escapeHtml(session.id) +
        '"><div><h3>' + escapeHtml(session.name || "Workout") + '</h3><p>' +
        escapeHtml(new Date(session.startedAt).toLocaleDateString()) + ' · ' + sets +
        ' ' + plural(sets, "set") + ' · ~' + Number(session.estimatedCalories || 0) + ' kcal</p></div>' +
        '<button type="button" class="compact-button">Open &amp; Edit</button></article>';
    }).join("") : '<p class="muted">No logged workouts yet.</p>';
    $("historyList").querySelectorAll("[data-history-id]").forEach(function (card) {
      card.querySelector("button").addEventListener("click", function () {
        const session = storage.getSessions().find(function (item) { return item.id === card.dataset.historyId; });
        $("historyDialog").close();
        if (session) openSummary([session], new Date(session.startedAt));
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

  // ---- Run workout mode ----
  const RUN_PHASES = {
    run: { label: "Run / Interval", audio: "run" },
    stride: { label: "Stride", audio: "run" },
    walk: { label: "Walk / Easy", audio: "walk" },
    rest: { label: "Rest / Stop", audio: "off" }
  };

  const music = {
    timer: null, nextTime: 0, beat: 0, mode: "off", bpm: 174, muted: false,
    master: null, bus: null, noise: null
  };

  function ensureMusicGraph() {
    const ctx = state.audioContext;
    if (!ctx) return false;
    if (!music.master) {
      music.master = ctx.createGain();
      music.master.gain.value = music.muted ? 0 : 0.7;
      music.master.connect(ctx.destination);
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
      music.noise = buffer;
    }
    return true;
  }

  function scheduleBeat(time, beatIndex, walking, interval) {
    const ctx = state.audioContext;
    const accent = beatIndex % 4 === 0;
    const kick = ctx.createOscillator();
    const kickGain = ctx.createGain();
    kick.frequency.setValueAtTime(accent ? 170 : 140, time);
    kick.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    kickGain.gain.setValueAtTime((walking ? 0.5 : 0.95) * (accent ? 1 : 0.8), time);
    kickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
    kick.connect(kickGain).connect(music.bus);
    kick.start(time);
    kick.stop(time + 0.22);
    if (walking) return;
    const hat = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const hatGain = ctx.createGain();
    hat.buffer = music.noise;
    filter.type = "highpass";
    filter.frequency.value = 7000;
    hatGain.gain.setValueAtTime(0.22, time + interval / 2);
    hatGain.gain.exponentialRampToValueAtTime(0.001, time + interval / 2 + 0.05);
    hat.connect(filter).connect(hatGain).connect(music.bus);
    hat.start(time + interval / 2);
  }

  function musicScheduler() {
    const ctx = state.audioContext;
    if (!ctx || music.mode === "off" || !music.bus) return;
    const lookahead = document.visibilityState === "visible" ? 0.25 : 1.5;
    while (music.nextTime < ctx.currentTime + lookahead) {
      const walking = music.mode === "walk";
      const bpm = walking ? window.RUN_PROGRAM.bpmRange.walk : music.bpm;
      const interval = 60 / bpm;
      scheduleBeat(music.nextTime, music.beat, walking, interval);
      music.nextTime += interval;
      music.beat += 1;
    }
  }

  function setMusicMode(mode) {
    if (mode === music.mode) return;
    music.mode = mode;
    clearInterval(music.timer);
    music.timer = null;
    // Dropping the old bus silences any beats already scheduled for the previous phase.
    if (music.bus) { music.bus.disconnect(); music.bus = null; }
    if (mode === "off" || !ensureMusicGraph()) return;
    const ctx = state.audioContext;
    music.bus = ctx.createGain();
    music.bus.connect(music.master);
    music.beat = 0;
    music.nextTime = ctx.currentTime + 0.05;
    music.timer = setInterval(musicScheduler, 25);
    musicScheduler();
  }

  function setMusicMuted(muted) {
    music.muted = muted;
    if (music.master && state.audioContext) {
      music.master.gain.setTargetAtTime(muted ? 0 : 0.7, state.audioContext.currentTime, 0.02);
    }
    $("runMute").textContent = muted ? "Sound muted" : "Sound on";
    $("runMute").setAttribute("aria-pressed", String(muted));
  }

  function runSegments() {
    return window.RUN_PROGRAM.build(Number($("runWeek").value), Number($("runDay").value));
  }

  function renderRunPlan() {
    const run = state.run;
    const segments = run ? run.segments : runSegments();
    $("runDescription").textContent = window.RUN_PROGRAM.describe(Number($("runWeek").value), Number($("runDay").value));
    $("runTotal").textContent = formatClock(segments.reduce(function (sum, item) { return sum + item.seconds; }, 0) * 1000) + " total";
    $("runSteps").innerHTML = segments.map(function (item, index) {
      const status = run && index < run.index ? " done" : (run && index === run.index ? " current" : "");
      return '<li class="run-step ' + item.phase + status + '"><span>' + escapeHtml(item.label) +
        '<small>' + escapeHtml(RUN_PHASES[item.phase].label + (item.note ? " · " + item.note : "")) +
        '</small></span><strong>' + formatClock(item.seconds * 1000) + '</strong></li>';
    }).join("");
  }

  function renderRunCard() {
    const run = state.run;
    const card = $("runCard");
    if (!run) {
      card.dataset.phase = "idle";
      $("runPhase").textContent = "Ready";
      $("runClock").textContent = "00:00";
      $("runSegment").textContent = "Press Start";
      $("runNote").textContent = "";
      $("runNext").textContent = "";
      $("runStart").textContent = "Start";
    } else {
      const current = run.segments[run.index];
      card.dataset.phase = run.running ? current.phase : "paused";
      $("runPhase").textContent = (run.running ? "" : "Paused · ") + RUN_PHASES[current.phase].label;
      $("runSegment").textContent = current.label;
      $("runNote").textContent = current.note;
      const next = run.segments[run.index + 1];
      $("runNext").textContent = next ? "Next: " + next.label + " (" + formatClock(next.seconds * 1000) + ")" : "Last segment";
      $("runStart").textContent = run.running ? "Pause" : "Resume";
    }
    $("runSkip").disabled = !run;
    $("runFinish").disabled = !run;
    $("runWeek").disabled = Boolean(run);
    $("runDay").disabled = Boolean(run);
    renderRunPlan();
  }

  function applyRunAudio() {
    const run = state.run;
    if (!run || !run.running) setMusicMode("off");
    else setMusicMode(RUN_PHASES[run.segments[run.index].phase].audio);
  }

  function beginRunSegment(run) {
    run.endsAt = Date.now() + run.segments[run.index].seconds * 1000;
  }

  async function startOrPauseRun() {
    const run = state.run;
    if (!run) {
      await unlockAudio();
      state.run = {
        segments: runSegments(), index: 0, running: true, startedAt: Date.now(), pausedTotal: 0,
        pausedAt: null, completed: 0, week: Number($("runWeek").value), day: Number($("runDay").value),
        endsAt: 0, remaining: 0, timerId: null
      };
      beginRunSegment(state.run);
      state.run.timerId = setInterval(runTick, 250);
      acquireRunWakeLock();
      chime();
    } else if (run.running) {
      run.running = false;
      run.pausedAt = Date.now();
      run.remaining = Math.max(0, run.endsAt - run.pausedAt);
    } else {
      await unlockAudio();
      run.pausedTotal += Date.now() - run.pausedAt;
      run.pausedAt = null;
      run.endsAt = Date.now() + run.remaining;
      run.running = true;
    }
    applyRunAudio();
    renderRunCard();
    runTick();
  }

  async function acquireRunWakeLock() {
    if (state.wakeLock || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", function () { state.wakeLock = null; });
    } catch (error) {
      console.info("Screen wake lock unavailable:", error.message);
    }
  }

  function runTick() {
    const run = state.run;
    if (!run) return;
    const remaining = run.running ? run.endsAt - Date.now() : run.remaining;
    $("runClock").textContent = formatClock(Math.ceil(remaining / 1000) * 1000);
    if (run.running && remaining <= 0) advanceRun(true);
  }

  function advanceRun(completedSegment) {
    const run = state.run;
    if (completedSegment) run.completed += 1;
    run.index += 1;
    if (run.index >= run.segments.length) {
      finishRun();
      return;
    }
    beginRunSegment(run);
    chime();
    applyRunAudio();
    renderRunCard();
  }

  function endRunSession() {
    const run = state.run;
    if (run) clearInterval(run.timerId);
    state.run = null;
    setMusicMode("off");
    if (!state.session) releaseWakeLock();
    renderRunCard();
  }

  function finishRun() {
    const run = state.run;
    if (!run) return;
    const endedAt = Date.now();
    const pausedExtra = run.running ? 0 : endedAt - (run.pausedAt || endedAt);
    const allDone = run.completed >= run.segments.length;
    const week = run.week;
    const day = run.day;
    const dayName = window.RUN_PROGRAM.days.find(function (item) { return item.id === day; }).name;
    const logged = run.completed > 0;
    const entry = {
      id: uid("run-"),
      date: dateKey(new Date(run.startedAt)),
      startedAt: run.startedAt,
      endedAt: endedAt,
      week: week,
      day: day,
      name: "Week " + week + " · " + dayName,
      description: window.RUN_PROGRAM.describe(week, day),
      durationSeconds: Math.max(0, Math.round((endedAt - run.startedAt - run.pausedTotal - pausedExtra) / 1000)),
      completedSegments: run.completed,
      totalSegments: run.segments.length,
      completed: allDone,
      bpm: music.bpm
    };
    endRunSession();
    if (!logged) {
      showToast("Run ended — nothing completed to log.");
      return;
    }
    if (safely(function () { return storage.saveRun(entry); })) {
      showToast(allDone ? "Run complete and logged!" : "Partial run logged.");
      renderCalendar();
    }
  }

  function setRunBpm(bpm) {
    const range = window.RUN_PROGRAM.bpmRange;
    music.bpm = Math.max(range.min, Math.min(range.max, Math.round(bpm)));
    $("bpmValue").textContent = music.bpm + " BPM";
    safely(function () { storage.saveRunSettings({ bpm: music.bpm, muted: music.muted }); });
  }

  function openRun() {
    if (!$("runWeek").options.length) {
      for (let week = 1; week <= window.RUN_PROGRAM.weeks; week += 1) {
        $("runWeek").add(new Option("Week " + week, week));
      }
      window.RUN_PROGRAM.days.forEach(function (day) { $("runDay").add(new Option(day.name, day.id)); });
      const settings = storage.getRunSettings();
      music.bpm = settings.bpm;
      $("bpmValue").textContent = music.bpm + " BPM";
      setMusicMuted(settings.muted);
    }
    renderRunCard();
    setView("run");
  }

  async function leaveRun() {
    if (state.run && !await confirmAction("A run is in progress. End it without logging?",
      "End run", "End Run", true, "Keep Running")) return;
    endRunSession();
    setView("home");
    renderCalendar();
  }

  function bindRunEvents() {
    $("runBack").addEventListener("click", leaveRun);
    $("runWeek").addEventListener("change", renderRunCard);
    $("runDay").addEventListener("change", renderRunCard);
    $("runStart").addEventListener("click", startOrPauseRun);
    $("runSkip").addEventListener("click", function () { if (state.run) advanceRun(false); });
    $("runFinish").addEventListener("click", finishRun);
    $("bpmMinus").addEventListener("click", function () { setRunBpm(music.bpm - 1); });
    $("bpmPlus").addEventListener("click", function () { setRunBpm(music.bpm + 1); });
    $("runMute").addEventListener("click", function () {
      setMusicMuted(!music.muted);
      safely(function () { storage.saveRunSettings({ bpm: music.bpm, muted: music.muted }); });
    });
  }

  function bindEvents() {
    bindRunEvents();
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
    $("exerciseSearch").addEventListener("input", function () {
      state.exerciseSearch = this.value;
      renderBuilderExercises();
    });
    $("defaultSets").addEventListener("change", function () {
      state.defaultSets = Math.max(1, Math.min(10, Number(this.value) || 3));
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
    $("editSetWeight").addEventListener("input", updateEditorZeroConfirmation);
    $("editSetReps").addEventListener("input", updateEditorZeroConfirmation);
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
    $("appVersion").textContent = "IronLog 1.9.1 · cache v10";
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
