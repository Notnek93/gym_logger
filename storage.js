(function () {
  "use strict";

  const KEYS = {
    profile: "ironlog.profile",
    sessions: "ironlog.sessions",
    active: "ironlog.activeSession",
    routines: "ironlog.customRoutines",
    weighIns: "ironlog.weighIns"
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
      weight: Number(profile.weight),
      bodyFat: Number(profile.bodyFat)
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized.birthDate) || !Number.isFinite(Date.parse(normalized.birthDate + "T00:00:00")) ||
        calculateAge(normalized.birthDate) < 10 || calculateAge(normalized.birthDate) > 100 ||
        !Number.isFinite(normalized.weight) || normalized.weight <= 0 ||
        !Number.isFinite(normalized.bodyFat) || normalized.bodyFat < 1 || normalized.bodyFat > 70) {
      throw new Error("Enter a valid birthday, body weight, and body fat percentage.");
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
    if (!profile) throw new Error("Save your profile before logging a weigh-in.");
    const numericWeight = Number(weight);
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) throw new Error("Enter a valid body weight.");
    const weighIns = getWeighIns();
    const entry = {
      date: date,
      weight: numericWeight,
      unit: profile.weightUnit,
      loggedAt: Date.now()
    };
    const existing = weighIns.findIndex(function (item) { return item.date === date; });
    if (existing >= 0) weighIns[existing] = entry;
    else weighIns.push(entry);
    weighIns.sort(function (a, b) { return a.date.localeCompare(b.date); });
    profile.weight = numericWeight;
    write(KEYS.weighIns, weighIns);
    write(KEYS.profile, profile);
    return entry;
  }

  function getSessions() {
    return read(KEYS.sessions, []);
  }

  function saveSession(session) {
    const sessions = getSessions();
    const index = sessions.findIndex(function (entry) { return entry.id === session.id; });
    if (index >= 0) sessions[index] = session;
    else sessions.push(session);
    sessions.sort(function (a, b) { return a.startedAt - b.startedAt; });
    write(KEYS.sessions, sessions);
    remove(KEYS.active);
  }

  function getActiveSession() {
    return read(KEYS.active, null);
  }

  function saveActiveSession(session) {
    session.updatedAt = Date.now();
    write(KEYS.active, session);
  }

  function discardActiveSession() {
    remove(KEYS.active);
  }

  function getCustomRoutines() {
    return read(KEYS.routines, []);
  }

  function saveCustomRoutine(routine) {
    const validIds = window.EXERCISE_BY_ID || {};
    if (!routine || !routine.name || !Array.isArray(routine.items) ||
        routine.items.some(function (item) {
          return !item || !validIds[item.id] || !Number.isFinite(Number(item.sets)) || Number(item.sets) < 1;
        })) {
      throw new Error("The custom routine contains an invalid exercise.");
    }
    const routines = getCustomRoutines();
    const existing = routines.findIndex(function (entry) { return entry.id === routine.id; });
    if (existing >= 0) routines[existing] = routine;
    else routines.push(routine);
    write(KEYS.routines, routines);
    return routines;
  }

  function getLastTopSet(exerciseId, variant) {
    const sessions = getSessions().slice().reverse();
    for (let sessionIndex = 0; sessionIndex < sessions.length; sessionIndex += 1) {
      const session = sessions[sessionIndex];
      for (let exerciseIndex = session.exercises.length - 1; exerciseIndex >= 0; exerciseIndex -= 1) {
        const exercise = session.exercises[exerciseIndex];
        if (exercise.id !== exerciseId || exercise.variant !== variant) continue;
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
      session.exercises.forEach(function (exercise) {
        if (exercise.id !== exerciseId || exercise.variant !== variant) return;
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

  function weightInKg(profile) {
    if (!profile) return 70;
    return profile.weightUnit === "lbs" ? Number(profile.weight) * 0.45359237 : Number(profile.weight);
  }

  function estimateCalories(session, profile, now) {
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
        const end = set.startedAt ? (set.endedAt || (session.phase === "active-set" && set.startedAt ? now : 0)) : 0;
        const minutes = end > set.startedAt ? (end - set.startedAt) / 60000 : 0;
        if (set.kind === "Warm-up") warmupMinutes += minutes;
        else {
          workingMinutes += minutes;
          if (compound) compoundMinutes += minutes;
        }
        if (set.restStartedAt) {
          const restEnd = set.restEndedAt || (session.phase === "rest" && session.restEndsAt ? Math.min(now, set.restStartedAt + set.restPlannedSeconds * 1000) : set.restStartedAt);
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
      weighIns: getWeighIns()
    }, null, 2);
  }

  function importBackup(text) {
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
    const profile = data.profile ? normalizeProfile(data.profile) : null;
    const validIds = window.EXERCISE_BY_ID || {};
    const routinesValid = data.customRoutines.every(function (routine) {
      return routine && typeof routine.id === "string" && typeof routine.name === "string" &&
        Array.isArray(routine.items) && routine.items.every(function (item) {
          const id = item && (item.id === "core" ? "cable-crunch" :
            item.id === "neck" ? "neck-up-down" : item.id);
          return id && validIds[id] && Number.isFinite(Number(item.sets)) && Number(item.sets) >= 1;
        });
    });
    if (!routinesValid) throw new Error("The backup contains an invalid custom routine.");

    const previous = {
      profile: localStorage.getItem(KEYS.profile),
      sessions: localStorage.getItem(KEYS.sessions),
      routines: localStorage.getItem(KEYS.routines),
      weighIns: localStorage.getItem(KEYS.weighIns),
      active: localStorage.getItem(KEYS.active)
    };
    try {
      if (profile) write(KEYS.profile, profile);
      else remove(KEYS.profile);
      write(KEYS.sessions, data.sessions);
      write(KEYS.routines, data.customRoutines);
      write(KEYS.weighIns, data.weighIns || []);
      if (data.activeSession) write(KEYS.active, data.activeSession);
      else remove(KEYS.active);
    } catch (error) {
      Object.keys(previous).forEach(function (key) {
        const value = previous[key];
        if (value === null) remove(KEYS[key]);
        else localStorage.setItem(KEYS[key], value);
      });
      throw error;
    }
    return Object.assign({}, data, { version: 2, profile: profile });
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
    getActiveSession: getActiveSession,
    saveActiveSession: saveActiveSession,
    discardActiveSession: discardActiveSession,
    getCustomRoutines: getCustomRoutines,
    saveCustomRoutine: saveCustomRoutine,
    getLastTopSet: getLastTopSet,
    getPersonalBest: getPersonalBest,
    isPersonalRecord: isPersonalRecord,
    estimateCalories: estimateCalories,
    exportBackup: exportBackup,
    importBackup: importBackup
  };
}());
