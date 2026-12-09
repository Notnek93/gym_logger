(function () {
  "use strict";

  const variants = function (calisthenics, freeWeight, machine) {
    return {
      "Calisthenics": calisthenics,
      "Free Weight": freeWeight,
      "Machine": machine
    };
  };

  const exercise = function (id, name, groups, type, movementVariants, guide, options) {
    return Object.assign({
      id: id,
      name: name,
      groups: groups,
      type: type,
      variants: movementVariants,
      image: null,
      guide: guide,
      aliases: [],
      hidden: false
    }, options || {});
  };

  const exercises = [
    exercise("incline-press", "Incline Press", ["Chest", "Shoulders"], "compound",
      variants("Incline / Pike Push-Up", "Incline DB / BB Press", "Incline Chest Press Machine"),
      "Set the bench at a low incline; keep shoulder blades down and press through a stable path.",
      { aliases: ["Incline Bench Press", "Incline Dumbbell Press"], unilateral: variants("Single-Arm Pike Press", "Single-Arm Incline DB Press", "Single-Arm Incline Chest Press") }),
    exercise("flat-bench-press", "Flat Bench Press", ["Chest", "Triceps"], "compound",
      variants("Push-Up", "Flat BB / DB Bench Press", "Seated Chest Press Machine"),
      "Plant feet, brace the upper back, and lower with wrists stacked over elbows.",
      { unilateral: variants("Single-Arm Push-Up Regression", "Single-Arm DB Bench Press", "Single-Arm Chest Press") }),
    exercise("high-to-low-fly", "High-to-Low Fly", ["Chest"], "isolation",
      variants("Decline Push-Up / Dip", "Dumbbell Fly", "High-to-Low Cable Fly / Pec Deck"),
      "Keep a soft elbow angle and bring the hands together without rolling the shoulders forward.",
      { aliases: ["Cable Chest Fly (High-to-Low)", "Cable Fly High to Low"], unilateral: variants("Single-Arm Decline Press", "Single-Arm DB Fly", "Single-Arm High-to-Low Cable Fly") }),
    exercise("tricep-extension", "Tricep Overhead", ["Triceps"], "isolation",
      variants("Overhead Bodyweight Extension", "Overhead DB / EZ-Bar Extension", "Cable Overhead Triceps Extension"),
      "Keep ribs down and upper arms fixed while the elbows extend.",
      { aliases: ["Tricep Overhead", "Overhead Triceps Extension"], unilateral: variants("Single-Arm Bodyweight Extension", "Single-Arm Overhead DB Extension", "Single-Arm Cable Overhead Extension") }),
    exercise("tricep-pushdown", "Tricep Pushdown", ["Triceps"], "isolation",
      variants("Diamond Push-Up", "DB Triceps Kickback", "Cable Tricep Pushdown"),
      "Pin the elbows near the ribs and finish with straight wrists and full extension.",
      { aliases: ["Cable Triceps Pushdown", "Cable Tricep Pushdown", "Triceps Pushdown"], unilateral: variants("One-Arm Diamond Push-Up Regression", "Single-Arm DB Kickback", "Single-Arm Cable Pushdown") }),
    exercise("lat-pulldown", "Lat Pulldown", ["Back", "Biceps"], "compound",
      variants("Pull-Up / Chin-Up", "Dumbbell Pullover / Row", "Lat Pulldown Machine"),
      "Drive elbows toward the hips and keep the chest tall without swinging.",
      { unilateral: variants("Single-Arm Pull-Up Regression", "Single-Arm DB Row", "Single-Arm Lat Pulldown") }),
    exercise("seated-row", "Cable / Seated Row", ["Back", "Biceps"], "compound",
      variants("Inverted Row", "Bent-Over / Chest-Supported DB / BB Row", "Seated Cable Row"),
      "Brace the torso, reach the handles forward, then pull without shrugging.",
      { aliases: ["Cable Row", "Seated Row"], unilateral: variants("Single-Arm Inverted Row", "Single-Arm DB Row", "Single-Arm Cable Row") }),
    exercise("lat-pullover", "Nautilus Pullover / Pulldown", ["Back"], "isolation",
      variants("Straight-Arm Plank Reach", "Dumbbell Pullover", "Nautilus Pullover / Straight-Arm Cable Pullover"),
      "Cable or machine pullover/pulldown alternative. Keep ribs down and drive the arms from the lats.",
      { aliases: ["Nautilus Pullover", "Nautilus Pulldown", "Cable Pullover", "Pulldown"], unilateral: variants("Single-Arm Plank Reach", "Single-Arm DB Pullover", "Single-Arm Cable Pullover") }),
    exercise("rear-delt-fly", "Isolateral Rear Delt Fly", ["Back", "Shoulders"], "isolation",
      variants("Bodyweight Rear Delt Row", "Bent-Over DB Rear Delt Fly", "Isolateral Rear Delt Cable / Reverse Pec Deck"),
      "Set the shoulder down, keep a soft elbow, and move one arm out without rotation.",
      { unilateral: variants("Single-Arm Rear Delt Row", "Single-Arm Rear Delt Fly", "Single-Arm Rear Delt Cable Fly") }),
    exercise("behind-back-curl", "Behind-Back Curl", ["Biceps"], "isolation",
      variants("Pelican Curl / Chin-Up", "Incline Dumbbell Curl", "Behind-Back Cable Curl"),
      "Keep the upper arm slightly behind the torso and curl without swinging.",
      { unilateral: variants("Single-Arm Pelican Curl", "Single-Arm Incline DB Curl", "Single-Arm Behind-Back Cable Curl") }),
    exercise("preacher-hammer-curl", "Preacher Hammer Curl", ["Biceps"], "isolation",
      variants("Neutral-Grip Inverted Row", "DB Preacher Hammer Curl", "Preacher-Style Cable Hammer Curl"),
      "Use a neutral grip and keep the upper arm supported throughout.",
      { unilateral: variants("Single-Arm Neutral Row", "Single-Arm DB Preacher Hammer Curl", "Single-Arm Preacher Cable Hammer Curl") }),
    exercise("overhead-press", "Overhead Press", ["Shoulders", "Triceps"], "compound",
      variants("Pike Push-Up", "DB / BB Overhead Press", "Shoulder Press Machine"),
      "Stack ribs over pelvis and finish with the weight over the shoulder.",
      { unilateral: variants("Single-Arm Pike Press", "Single-Arm DB Overhead Press", "Single-Arm Shoulder Press") }),
    exercise("lateral-raise", "Lateral Raise", ["Shoulders"], "isolation",
      variants("Side Plank Raise", "Dumbbell Lateral Raise", "Cable / Machine Lateral Raise"),
      "Lead with the elbow slightly below shoulder height and avoid shrugging.",
      { aliases: ["Cable Lateral Raise", "Machine Lateral Raise"], unilateral: variants("Single-Arm Side Plank Raise", "Single-Arm DB Lateral Raise", "Single-Arm Cable Lateral Raise") }),
    exercise("leg-press-squat", "Leg Press / Back Squat", ["Legs"], "compound",
      variants("Bodyweight / Pistol Squat", "Barbell / Dumbbell Squat", "Leg Press / Hack Squat"),
      "Choose a squat or press path that keeps knees tracking comfortably over toes.",
      { aliases: ["Leg Press or Back Squat", "Squat"], unilateral: variants("Pistol Squat / Split Squat", "Bulgarian DB / Barbell Squat", "Single-Leg Leg Press") }),
    exercise("squat", "Leg Press / Back Squat", ["Legs"], "compound",
      variants("Bodyweight / Pistol Squat", "Barbell / Dumbbell Squat", "Leg Press / Hack Squat"),
      "Legacy squat history entry; use the leg-press-squat movement for new sessions.",
      { hidden: true, unilateral: variants("Pistol Squat / Split Squat", "Bulgarian DB / Barbell Squat", "Single-Leg Leg Press") }),
    exercise("romanian-deadlift", "Romanian Deadlift", ["Legs", "Back"], "compound",
      variants("Single-Leg RDL", "Barbell / Dumbbell RDL", "Seated / Lying Leg Curl"),
      "Hinge at the hips, keep the weights close, and stop before the spine rounds.",
      { unilateral: variants("Single-Leg RDL", "Single-Leg DB RDL", "Single-Leg Machine Hamstring Curl") }),
    exercise("deadlift", "Deadlift", ["Legs", "Back"], "compound",
      variants("Hip Hinge / Jefferson Pattern", "Barbell / Dumbbell Deadlift", "Trap-Bar / Machine Deadlift"),
      "Brace before breaking the floor, keep the bar close, and finish by standing tall.",
      { unilateral: variants("Single-Leg Hip Hinge", "Single-Leg DB Deadlift", "Single-Leg Cable Deadlift") }),
    exercise("knee-wall-sit", "Warm-Up: Knee Dominant Wall Sit", ["Legs"], "isolation",
      variants("Wall Sit", "Weighted Wall Sit", "Leg-Press Isometric Hold"),
      "Use as a controlled knee-dominant warm-up; stop before pain and keep knees tracking toes.",
      { aliases: ["Wall Sit"], unilateral: variants("Single-Leg Wall Sit", "Single-Leg Weighted Wall Sit", "Single-Leg Press Isometric") }),
    exercise("bulgarian-split-squat", "Bulgarian Split Squat", ["Legs"], "compound",
      variants("Rear-Foot-Elevated Split Squat", "DB / BB Bulgarian Split Squat", "Smith-Machine Bulgarian Split Squat"),
      "Keep the front foot planted and lower vertically through a comfortable range.",
      { unilateral: variants("Rear-Foot-Elevated Split Squat", "Single-Leg DB Bulgarian Split Squat", "Single-Leg Smith Bulgarian Split Squat") }),
    exercise("eccentric-bridge", "Eccentric Bridge", ["Legs", "Core"], "isolation",
      variants("Feet-Elevated Eccentric Glute Bridge", "Weighted Eccentric Bridge", "Cable Hip Thrust / Glute Drive"),
      "Lift with the glutes and lower slowly for the entire eccentric phase.",
      { unilateral: variants("Single-Leg Eccentric Bridge", "Single-Leg Weighted Bridge", "Single-Leg Cable Glute Bridge") }),
    exercise("standing-clamshell", "Standing Clamshell", ["Legs"], "isolation",
      variants("Standing Bodyweight Clamshell", "Standing DB / Plate Adduction Hold", "Standing Cable Hip Abduction / Clamshell"),
      "Keep pelvis stacked and move the knee away without rotating the trunk.",
      { unilateral: variants("Single-Leg Clamshell", "Single-Leg Loaded Clamshell", "Single-Leg Cable Hip Abduction") }),
    exercise("active-copenhagen-plank", "Active Copenhagen Plank", ["Legs", "Core"], "isolation",
      variants("Short-Lever Copenhagen Plank", "Weighted Copenhagen Plank", "Cable-Assisted Copenhagen Plank"),
      "Stack ribs and pelvis, press the top leg into support, and keep the lower hip lifted.",
      { unilateral: variants("Short-Lever Copenhagen", "Weighted Copenhagen", "Cable-Assisted Copenhagen") }),
    exercise("knee-bent-calf-raise", "Knee Bent Calf Raise", ["Legs"], "isolation",
      variants("Seated Bodyweight Calf Raise", "Seated DB / BB Calf Raise", "Seated Calf Raise Machine"),
      "Keep knees bent and pause at both the stretch and contraction.",
      { unilateral: variants("Single-Leg Seated Calf Raise", "Single-Leg DB Calf Raise", "Single-Leg Seated Machine Calf Raise") }),
    exercise("eccentric-calf-raise", "Eccentric Calf Raise", ["Legs"], "isolation",
      variants("Single-Leg Eccentric Bodyweight Calf Raise", "Eccentric DB / BB Calf Raise", "Standing Calf Raise Machine Eccentric"),
      "Rise under control, shift to the working side, and lower slowly without bouncing.",
      { unilateral: variants("Single-Leg Bodyweight Eccentric", "Single-Leg DB Eccentric", "Single-Leg Machine Eccentric") }),
    exercise("leg-extension", "Leg Extension", ["Legs"], "isolation",
      variants("Sissy Squat", "Dumbbell Step-Up", "Leg Extension Machine"),
      "Use a pain-free range and squeeze the quads at extension.",
      { hidden: true, unilateral: variants("Single-Leg Sissy Squat", "Single-Leg DB Step-Up", "Single-Leg Extension Machine") }),
    exercise("calf-raise", "Calf Raise", ["Legs"], "isolation",
      variants("Single-Leg Bodyweight Calf Raise", "Standing DB / BB Calf Raise", "Seated / Standing Calf Raise Machine"),
      "Keep the lower leg stable and pause at full stretch and contraction.",
      { hidden: true, unilateral: variants("Single-Leg Bodyweight Calf Raise", "Single-Leg DB Calf Raise", "Single-Leg Machine Calf Raise") }),
    exercise("katana", "Katana", ["Chest", "Shoulders"], "isolation",
      variants("One-Arm Cross-Body Push", "Dumbbell Katana Raise", "Cross-Body Cable Katana"),
      "Legacy katana history entry; not part of main routines.",
      { hidden: true }),
    exercise("cable-crunch", "Cable Crunch", ["Core"], "isolation",
      variants("Ab Crunch / Hollow Body Hold", "Weighted Crunch / Ab Wheel", "Kneeling Cable Crunch"),
      "Round the rib cage toward the pelvis without pulling primarily with the hips."),
    exercise("cable-twists", "Cable Twists", ["Core"], "isolation",
      variants("Russian Twist / Bicycle Crunch", "Dumbbell / Plate Russian Twist", "Standing Cable Twist / Pallof Press"),
      "Brace the trunk and rotate from a controlled thoracic position.",
      { unilateral: variants("Single-Side Bodyweight Twist", "Single-Arm DB Rotation", "Single-Arm Cable Twist / Pallof Press") }),
    exercise("cable-oblique-pulls", "Cable Oblique Pulls (Box)", ["Core"], "isolation",
      variants("Side Plank Hip Dip", "Dumbbell Side Bend", "Box-Stance Upward Cable Oblique Pull"),
      "Use a box stance and pull diagonally while resisting trunk rotation.",
      { unilateral: variants("Single-Side Plank Dip", "Single-Arm DB Side Bend", "Single-Arm Box Cable Oblique Pull") }),
    exercise("neck-up-down", "Neck Up-and-Downs", ["Neck"], "isolation",
      variants("Bodyweight Nod / Chin Tuck & Extension", "Plate Neck Flexion / Extension", "4-Way Neck Machine (Flexion / Extension)"),
      "Move slowly through flexion and extension without forced end ranges."),
    exercise("neck-side-to-side", "Neck Side-to-Sides", ["Neck"], "isolation",
      variants("Bodyweight Ear-to-Shoulder Lateral Tilt", "Plate / Dumbbell Lateral Neck Raise", "4-Way Neck Machine (Lateral Flexion)"),
      "Keep shoulders relaxed and move ear toward shoulder slowly.",
      { unilateral: variants("Single-Side Neck Tilt", "Single-Side Plate Neck Raise", "Single-Side 4-Way Machine") })
  ];

  const item = function (id, sets, variant, reps, rest) {
    return { id: id, sets: sets || 2, variant: variant || "Free Weight", reps: reps || 8, rest: rest || 150, image: null, guide: "" };
  };

  const routines = [
    {
      id: "push", name: "Push",
      items: [
        item("incline-press", 2, "Free Weight"), item("flat-bench-press", 2, "Free Weight"),
        item("high-to-low-fly", 2, "Machine"), item("lateral-raise", 2, "Machine"),
        item("tricep-extension", 2, "Machine"), item("tricep-pushdown", 2, "Machine")
      ]
    },
    {
      id: "pull", name: "Pull",
      items: [
        item("lat-pulldown", 2, "Machine"), item("seated-row", 2, "Machine"),
        item("lat-pullover", 2, "Machine"), item("rear-delt-fly", 2, "Machine"),
        item("behind-back-curl", 2, "Machine"), item("preacher-hammer-curl", 2, "Machine")
      ]
    },
    {
      id: "legs", name: "Legs",
      items: [
        item("knee-wall-sit", 2), item("leg-press-squat", 2, "Machine"),
        item("deadlift", 2), item("bulgarian-split-squat", 2),
        item("eccentric-bridge", 2), item("standing-clamshell", 2),
        item("active-copenhagen-plank", 2), item("knee-bent-calf-raise", 2),
        item("eccentric-calf-raise", 2)
      ]
    },
    {
      id: "full-body", name: "Full Body",
      items: [
        item("incline-press", 2, "Free Weight"),
        item("lat-pulldown", 2, "Machine"),
        item("high-to-low-fly", 1, "Machine"),
        item("rear-delt-fly", 1, "Machine"),
        item("behind-back-curl", 1, "Machine"),
        item("tricep-pushdown", 1, "Machine"),
        item("leg-press-squat", 2, "Machine"),
        item("romanian-deadlift", 2, "Free Weight")
      ]
    }
  ];

  const legacyIdMap = { "squat": "leg-press-squat" };
  const addonGroups = [
    { id: "core", name: "Core", items: ["cable-crunch", "cable-twists", "cable-oblique-pulls"] },
    { id: "neck", name: "Neck", items: ["neck-up-down", "neck-side-to-side"] }
  ];

  window.EXERCISE_CATALOG = exercises;
  window.EXERCISE_GROUPS = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Core", "Neck"];
  window.BUILTIN_ROUTINES = routines;
  window.ADDON_GROUPS = addonGroups;
  window.LEGACY_EXERCISE_IDS = legacyIdMap;
  window.EXERCISE_BY_ID = exercises.reduce(function (map, movement) {
    map[movement.id] = movement;
    return map;
  }, {});
}());
