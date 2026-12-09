(function () {
  "use strict";

  const KEYS = {
    profile: "ironlog.profile",
    sessions: "ironlog.sessions",
    active: "ironlog.activeSession",
    routines: "ironlog.customRoutines",
    weighIns: "ironlog.weighIns",
    runs: "ironlog.runs",
    runSettings: "ironlog.runSettings"
  };

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      console.warn("Unable to read local data", key, error);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error("Unable to save local data", key, error);
      throw new Error("Local storage is unavailable or full. Your latest change was not saved.");
    }
  }

  function remove(key) {
    localStorage.removeItem(key);
  }

  function getProfile() {
    const profile = read(KEYS.profile, null);
    if (profile && !profile.birthDate && Number.isFinite(Number(profile.age))) {
      profile.birthDate = (new Date().getFullYear() - Number(profile.age)) + "-01-01";
    }
    return profile;
  }

  function normalizeProfile(profile) {
    const legacyBirthDate = Number.isFinite(Number(profile.age)) && profile.age
      ? (new Date().getFullYear() - Number(profile.age)) + "-01-01"
      : "";
    const normalized = {
      birthDate: String(profile.birthDate || legacyBirthDate || ""),
      heightUnit: profile.heightUnit === "imperial" ? "imperial" : "metric",
      heightFeet: Number(profile.heightFeet || 0),
      heightInches: Number(profile.heightInches || 0),
      heightCm: Number(profile.heightCm || 0),
      weightUnit: profile.weightUnit === "lbs" ? "lbs" : "kg",
      weight: profile.weight === "" || profile.weight == null ? null : Number(profile.weight),
      bodyFat: profile.bodyFat === "" || profile.bodyFat == null ? null : Number(profile.bodyFat)
    };
    const validBirthday = !normalized.birthDate ||
      (/^\d{4}-\d{2}-\d{2}$/.test(normalized.birthDate) &&
        Number.isFinite(Date.parse(normalized.birthDate + "T00:00:00")) &&
        calculateAge(normalized.birthDate) >= 10 && calculateAge(normalized.birthDate) <= 100);
    const validWeight = normalized.weight === null ||
      (Number.isFinite(normalized.weight) && normalized.weight > 0 && normalized.weight <= 700);
    const validBodyFat = normalized.bodyFat === null ||
      (Number.isFinite(normalized.bodyFat) && normalized.bodyFat >= 1 && normalized.bodyFat <= 70);
    if (!validBirthday || !validWeight || !validBodyFat) {
      throw new Error("Enter a valid birthday, body weight, or body fat percentage, or leave them blank.");
    }
    return normalized;
  }

  function saveProfile(profile) {
    const normalized = normalizeProfile(profile);
    write(KEYS.profile, normalized);
    return normalized;
  }

  function calculateAge(birthDate, onDate) {
    if (!birthDate) return 0;
    const birth = new Date(birthDate + "T00:00:00");
    const current = onDate || new Date();
    if (!Number.isFinite(birth.getTime())) return 0;
    let age = current.getFullYear() - birth.getFullYear();
    const birthdayPassed = current.getMonth() > birth.getMonth() ||
      (current.getMonth() === birth.getMonth() && current.getDate() >= birth.getDate());
    if (!birthdayPassed) age -= 1;
    return Math.max(0, age);
  }

  function getWeighIns() {
    return read(KEYS.weighIns, []);
  }

  function getWeighIn(date) {
    return getWeighIns().find(function (entry) { return entry.date === date; }) || null;
  }

  function logWeighIn(date, weight) {
    const profile = getProfile();
    const numericWeight = Number(weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0 || numericWeight > 700) {
      throw new Error("Enter a valid body weight between 1 and 700.");
    }
    const weighIns = getWeighIns();
    const entry = {
      date: date,
      weight: numericWeight,
      unit: profile ? profile.weightUnit : "lbs",
      loggedAt: Date.now()
    };
    const existing = weighIns.findIndex(function (item) { return item.date === date; });
    if (existing >= 0) weighIns[existing] = entry;
    else weighIns.push(entry);
    weighIns.sort(function (a, b) { return a.date.localeCompare(b.date); });
    write(KEYS.weighIns, weighIns);
    if (profile) {
      profile.weight = numericWeight;
      write(KEYS.profile, profile);
    }
    return entry;
  }

  // Keeps optional image/guide on routine and session exercises; falls back to the catalog, then null.
  function withExerciseMeta(entry) {
    if (!entry || typeof entry !== "object") return entry;
    const definition = (window.EXERCISE_BY_ID || {})[entry.id] || {};
    const image = typeof entry.image === "string" && entry.image ? entry.image : (definition.image || null);
    const guide = typeof entry.guide === "string" && entry.guide ? entry.guide : (definition.guide || null);
    return Object.assign({}, entry, { image: image, guide: guide });
  }

  function normalizeSession(session) {
    if (!session || !Array.isArray(session.exercises)) return session;
    return Object.assign({}, session, { exercises: session.exercises.map(withExerciseMeta) });
  }

  function getSessions() {
    return read(KEYS.sessions, []).map(normalizeSession);
  }

  function saveSession(session, clearActive) {
    if (Array.isArray(session.exercises)) {
      session.exercises = session.exercises.map(hydrateExerciseMetadata);
    }
    const sessions = getSessions();
    session = normalizeSession(session);
    const index = sessions.findIndex(function (entry) { return entry.id === session.id; });
    if (index >= 0) sessions[index] = session;
    else sessions.push(session);
    sessions.sort(function (a, b) { return a.startedAt - b.startedAt; });
    write(KEYS.sessions, sessions);
    if (clearActive !== false) remove(KEYS.active);
    return session;
  }

  function deleteSession(id) {
    const sessions = getSessions();
    const removed = sessions.find(function (session) { return session.id === id; });
    write(KEYS.sessions, sessions.filter(function (session) { return session.id !== id; }));
    return removed || null;
  }

  function getActiveSession() {
    return normalizeSession(read(KEYS.active, null));
  }

  function saveActiveSession(session) {
    if (Array.isArray(session.exercises)) {
      session.exercises = session.exercises.map(hydrateExerciseMetadata);
    }
    session.updatedAt = Date.now();
    write(KEYS.active, normalizeSession(session));
  }

  function discardActiveSession() {
    remove(KEYS.active);
  }

  function getCustomRoutines() {
    return read(KEYS.routines, []).map(function (routine) {
      return routine && Array.isArray(routine.items)
        ? Object.assign({}, routine, { items: routine.items.map(withExerciseMeta) })
        : routine;
    });
  }

  function saveCustomRoutine(routine) {
    const validIds = window.EXERCISE_BY_ID || {};
    if (!routine || !routine.name || !Array.isArray(routine.items) ||
        routine.items.some(function (item) {
          return !item || !validIds[item.id] || !validIds[item.id].variants[item.variant] ||
            !Number.isFinite(Number(item.sets)) || Number(item.sets) < 1 ||
            (item.reps != null && (!Number.isFinite(Number(item.reps)) || Number(item.reps) < 1 || Number(item.reps) > 100)) ||
            (item.rest != null && (!Number.isFinite(Number(item.rest)) || Number(item.rest) < 120 || Number(item.rest) > 180));
        })) {
      throw new Error("The custom routine contains an invalid exercise.");
    }
    routine = Object.assign({}, routine, { items: routine.items.map(withExerciseMeta) });
    const routines = getCustomRoutines();
    const existing = routines.findIndex(function (entry) { return entry.id === routine.id; });
    if (existing >= 0) routines[existing] = routine;
    else routines.push(routine);
    write(KEYS.routines, routines);
    return routines;
  }

  function hydrateExerciseMetadata(sessionExercise) {
    const definition = window.EXERCISE_BY_ID && window.EXERCISE_BY_ID[sessionExercise.id];
    return Object.assign({
      image: definition && definition.image || null,
      guide: definition && definition.guide || ""
    }, sessionExercise);
  }

  function deleteCustomRoutine(id) {
    const routines = getCustomRoutines();
    const removed = routines.find(function (routine) { return routine.id === id; });
    write(KEYS.routines, routines.filter(function (routine) { return routine.id !== id; }));
    return removed || null;
  }

  function reorderCustomRoutine(id, direction) {
    const routines = getCustomRoutines();
    const index = routines.findIndex(function (routine) { return routine.id === id; });
    const target = index + Number(direction);
    if (index < 0 || target < 0 || target >= routines.length) return routines;
    const swap = routines[index];
    routines[index] = routines[target];
    routines[target] = swap;
    write(KEYS.routines, routines);
    return routines;
  }

  function getRuns() {
    const runs = read(KEYS.runs, []);
    return Array.isArray(runs) ? runs : [];
  }

  function isValidRun(run) {
    return run && typeof run.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(run.date) &&
      Number.isFinite(Number(run.startedAt));
  }

  function saveRun(run) {
    if (!isValidRun(run)) throw new Error("The run log entry is invalid.");
    const runs = getRuns();
    const index = runs.findIndex(function (entry) { return entry.id === run.id; });
    if (index >= 0) runs[index] = run;
    else runs.push(run);
    runs.sort(function (a, b) { return a.startedAt - b.startedAt; });
    write(KEYS.runs, runs);
    return run;
  }

  function deleteRun(id) {
    const runs = getRuns();
    write(KEYS.runs, runs.filter(function (run) { return run.id !== id; }));
    return runs.find(function (run) { return run.id === id; }) || null;
  }

  function getRunSettings() {
    const settings = read(KEYS.runSettings, {}) || {};
    const bpm = Math.round(Number(settings.bpm));
    return {
      bpm: bpm >= 170 && bpm <= 178 ? bpm : 174,
      muted: Boolean(settings.muted)
    };
  }

  function saveRunSettings(settings) {
    const bpm = Math.round(Number(settings.bpm));
    write(KEYS.runSettings, {
      bpm: bpm >= 170 && bpm <= 178 ? bpm : 174,
      muted: Boolean(settings.muted)
    });
  }

  function getLastTopSet(exerciseId, variant) {
    const sessions = getSessions().slice().reverse();
    for (let sessionIndex = 0; sessionIndex < sessions.length; sessionIndex += 1) {
      const session = sessions[sessionIndex];
      if (session.type === "run" || !Array.isArray(session.exercises)) continue;
      for (let exerciseIndex = session.exercises.length - 1; exerciseIndex >= 0; exerciseIndex -= 1) {
        const exercise = session.exercises[exerciseIndex];
        const mappedId = window.LEGACY_EXERCISE_IDS && window.LEGACY_EXERCISE_IDS[exercise.id] || exercise.id;
        if (mappedId !== exerciseId || exercise.variant !== variant) continue;
        const working = exercise.sets.filter(function (set) {
          return set.kind !== "Warm-up" && Number(set.weight) > 0;
        });
        if (working.length) {
          return working.reduce(function (best, set) {
            if (!best || set.weight > best.weight ||
                (set.weight === best.weight && set.reps > best.reps)) return set;
            return best;
          }, null);
        }

      }
    }
    return null;
  }

  function isPersonalRecord(exerciseId, variant, weight, reps) {
    const prior = getPersonalBest(exerciseId, variant);
    const currentWeight = Number(weight) || 0;
    const currentReps = Number(reps) || 0;
    return Boolean(prior && (currentWeight > Number(prior.weight) ||
      (currentWeight === Number(prior.weight) && currentReps > Number(prior.reps))));
  }

  function getPersonalBest(exerciseId, variant) {
    let best = null;
    getSessions().forEach(function (session) {
      if (session.type === "run" || !Array.isArray(session.exercises)) return;
      session.exercises.forEach(function (exercise) {
        const mappedId = window.LEGACY_EXERCISE_IDS && window.LEGACY_EXERCISE_IDS[exercise.id] || exercise.id;
        if (mappedId !== exerciseId || exercise.variant !== variant) return;
        exercise.sets.forEach(function (set) {
          if (set.kind === "Warm-up" || !set.endedAt) return;
          if (!best || Number(set.weight) > Number(best.weight) ||
              (Number(set.weight) === Number(best.weight) && Number(set.reps) > Number(best.reps))) {
            best = set;
          }
        });
      });
    });
    return best;
  }

  function getProgress() {
    return Object.keys(window.EXERCISE_BY_ID || {}).reduce(function (result, id) {
      const definition = window.EXERCISE_BY_ID[id];
      if (definition.hidden) return result;
      Object.keys(definition.variants).forEach(function (variant) {
        const best = getPersonalBest(id, variant);
        if (best) result.push({
          id: id,
          name: definition.name,
          variant: variant,
          weight: Number(best.weight || 0),
          reps: Number(best.reps || 0),
          date: best.endedAt
        });
      });
      return result;
    }, []);
  }

  function weightInKg(profile) {
    if (!profile) return 70;
    const weight = Number(profile.weight);
    if (!Number.isFinite(weight) || weight <= 0) return 70;
    return profile.weightUnit === "lbs" ? weight * 0.45359237 : weight;
  }

  function estimateCalories(session, profile, now) {
    if (session.type === "run") return Number(session.estimatedCalories || 0);
    const activeProfile = profile || { weight: 70, weightUnit: "kg", bodyFat: 20 };
    const leanKg = weightInKg(activeProfile) * (1 - Number(activeProfile.bodyFat || 20) / 100);
    let workingMinutes = 0;
    let warmupMinutes = 0;
    let recoveryMinutes = 0;
    let compoundMinutes = 0;

    session.exercises.forEach(function (exercise) {
      const definition = window.EXERCISE_BY_ID && window.EXERCISE_BY_ID[exercise.id];
      const compound = definition && definition.type === "compound";
      exercise.sets.forEach(function (set) {
        const activeEnd = session.phase === "active-set" ? now :
          (session.phase === "paused" && session.resumePhase === "active-set" ? Number(session.pausedAt || now) : 0);
        const end = set.startedAt ? (set.endedAt || activeEnd) : 0;
        const minutes = end > set.startedAt ? (end - set.startedAt) / 60000 : 0;
        if (set.kind === "Warm-up") warmupMinutes += minutes;
        else {
          workingMinutes += minutes;
          if (compound) compoundMinutes += minutes;
        }
        if (set.restStartedAt) {
          const restNow = session.phase === "rest" ? Math.min(now, set.restStartedAt + set.restPlannedSeconds * 1000) :
            (session.phase === "paused" && session.resumePhase === "rest" ? Number(session.pausedAt || now) : set.restStartedAt);
          const restEnd = set.restEndedAt || restNow;
          recoveryMinutes += Math.max(0, (restEnd - set.restStartedAt) / 60000);
        }
      });
    });

    const isolationMinutes = Math.max(0, workingMinutes - compoundMinutes);
    const kcal = (
      compoundMinutes * 8.8 +
      isolationMinutes * 6.5 +
      warmupMinutes * 3.8 +
      recoveryMinutes * 2.6
    ) * 3.5 * Math.max(30, leanKg) / 200;
    return Math.max(0, Math.round(kcal));
  }

  function exportBackup() {
    return JSON.stringify({
      app: "IronLog",
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: getProfile(),
      sessions: getSessions(),
      activeSession: getActiveSession(),
      customRoutines: getCustomRoutines(),
      weighIns: getWeighIns(),
      runs: getRuns()
    }, null, 2);
  }

  function validateBackup(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error("The selected backup is not valid JSON.");
    }
    if (!data || data.app !== "IronLog" || (data.version !== 1 && data.version !== 2) ||
        !Array.isArray(data.sessions) ||
        !Array.isArray(data.customRoutines)) {
      throw new Error("This does not look like an IronLog backup.");
    }
    if (data.weighIns && !Array.isArray(data.weighIns)) {
      throw new Error("The backup weigh-in log is invalid.");
    }
    if (data.runs && (!Array.isArray(data.runs) || !data.runs.every(isValidRun))) {
      throw new Error("The backup run log is invalid.");
    }
    if (!data.sessions.every(isValidSession) ||
        (data.activeSession && !isValidSession(data.activeSession)) ||
        (data.weighIns || []).some(function (entry) {
          return !entry || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
            !Number.isFinite(Number(entry.weight)) || Number(entry.weight) <= 0;
        })) {
      throw new Error("The backup contains invalid workout or weigh-in data.");
    }
    const profile = data.profile ? normalizeProfile(data.profile) : null;
    const validIds = window.EXERCISE_BY_ID || {};
    const routinesValid = data.customRoutines.every(function (routine) {
      return routine && typeof routine.id === "string" && typeof routine.name === "string" &&
        Array.isArray(routine.items) && routine.items.every(function (item) {
          const id = item && (item.id === "core" ? "cable-crunch" :
            item.id === "neck" ? "neck-up-down" : item.id);
          return id && validIds[id] && validIds[id].variants[item.variant] &&
            Number.isFinite(Number(item.sets)) && Number(item.sets) >= 1 &&
            (item.reps == null || (Number(item.reps) >= 1 && Number(item.reps) <= 100)) &&
            (item.rest == null || (Number(item.rest) >= 120 && Number(item.rest) <= 180));
        });
    });
    if (!routinesValid) throw new Error("The backup contains an invalid custom routine.");
    return { data: data, profile: profile };
  }

  function importBackup(text, mode) {
    const validated = validateBackup(text);
    const data = validated.data;
    const profile = validated.profile;

    const importMode = mode === "merge" ? "merge" : "replace";
    const merged = {
      profile: profile || getProfile(),
      sessions: mergeBy(data.sessions, getSessions(), "id"),
      routines: mergeBy(data.customRoutines, getCustomRoutines(), "id"),
      weighIns: mergeBy(data.weighIns || [], getWeighIns(), "date"),
      runs: mergeBy(data.runs || [], getRuns(), "id"),
      active: data.activeSession || getActiveSession()
    };
    const payload = importMode === "merge" ? merged : {
      profile: profile,
      sessions: data.sessions,
      routines: data.customRoutines,
      weighIns: data.weighIns || [],
      runs: data.runs || [],
      active: data.activeSession
    };
    const previous = {
      profile: localStorage.getItem(KEYS.profile),
      sessions: localStorage.getItem(KEYS.sessions),
      routines: localStorage.getItem(KEYS.routines),
      weighIns: localStorage.getItem(KEYS.weighIns),
      runs: localStorage.getItem(KEYS.runs),
      active: localStorage.getItem(KEYS.active)
    };
    try {
      if (payload.profile) write(KEYS.profile, payload.profile);
      else remove(KEYS.profile);
      write(KEYS.sessions, payload.sessions);
      write(KEYS.routines, payload.routines);
      write(KEYS.weighIns, payload.weighIns);
      write(KEYS.runs, payload.runs);
      if (payload.active) write(KEYS.active, payload.active);
      else remove(KEYS.active);
    } catch (error) {
      Object.keys(previous).forEach(function (key) {
        const value = previous[key];
        if (value === null) remove(KEYS[key]);
        else localStorage.setItem(KEYS[key], value);
      });
      throw error;
    }
    return Object.assign({}, data, { version: 2, profile: payload.profile, mode: importMode });
  }

  function mergeBy(incoming, existing, key) {
    const merged = new Map();
    existing.forEach(function (item) { merged.set(item[key], item); });
    incoming.forEach(function (item) { merged.set(item[key], item); });
    return Array.from(merged.values());
  }

  function isValidSession(session) {
    return session && typeof session.id === "string" && Number.isFinite(Number(session.startedAt)) &&
      ((session.type === "run" && Array.isArray(session.steps)) ||
      (Array.isArray(session.exercises) && session.exercises.every(function (exercise) {
        return exercise && typeof exercise.id === "string" && typeof exercise.variant === "string" &&
          Array.isArray(exercise.sets) && exercise.sets.every(function (set) {
            return set && Number.isFinite(Number(set.weight)) && Number.isFinite(Number(set.reps));
          });
      })));
  }

  window.IronStorage = {
    getProfile: getProfile,
    saveProfile: saveProfile,
    calculateAge: calculateAge,
    getWeighIns: getWeighIns,
    getWeighIn: getWeighIn,
    logWeighIn: logWeighIn,
    getSessions: getSessions,
    saveSession: saveSession,
    deleteSession: deleteSession,
    getActiveSession: getActiveSession,
    saveActiveSession: saveActiveSession,
    discardActiveSession: discardActiveSession,
    getCustomRoutines: getCustomRoutines,
    saveCustomRoutine: saveCustomRoutine,
    deleteCustomRoutine: deleteCustomRoutine,
    reorderCustomRoutine: reorderCustomRoutine,
    getRuns: getRuns,
    saveRun: saveRun,
    deleteRun: deleteRun,
    getRunSettings: getRunSettings,
    saveRunSettings: saveRunSettings,
    getLastTopSet: getLastTopSet,
    getPersonalBest: getPersonalBest,
    getProgress: getProgress,
    isPersonalRecord: isPersonalRecord,
    estimateCalories: estimateCalories,
    hydrateExerciseMetadata: hydrateExerciseMetadata,
    exportBackup: exportBackup,
    validateBackup: validateBackup,
    importBackup: importBackup
  };
}());
