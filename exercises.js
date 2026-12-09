(function () {
  "use strict";

  const variants = function (calisthenics, freeWeight, machine) {
    return {
      "Calisthenics": calisthenics,
      "Free Weight": freeWeight,
      "Machine": machine
    };
  };

  const exercises = [
    {
      id: "incline-press", name: "Incline Press", groups: ["Chest", "Shoulders"],
      type: "compound",
      aliases: ["Incline Bench Press", "Incline Dumbbell Press"],
      variants: variants("Incline / Pike Push-Up", "Incline DB / BB Press", "Incline Chest Press Machine")
    },
    {
      id: "flat-bench-press", name: "Flat Bench Press", groups: ["Chest", "Triceps"],
      type: "compound",
      variants: variants("Push-Up", "Flat BB / DB Bench Press", "Seated Chest Press Machine")
    },
    {
      id: "high-to-low-fly", name: "High-to-Low Fly", groups: ["Chest"],
      type: "isolation",
      aliases: ["Cable Chest Fly (High-to-Low)", "Cable Fly High to Low"],
      variants: variants("Decline Push-Up / Dip", "Dumbbell Fly", "High-to-Low Cable Fly / Pec Deck")
    },
    {
      id: "lat-pulldown", name: "Lat Pulldown", groups: ["Back", "Biceps"],
      type: "compound",
      variants: variants("Pull-Up / Chin-Up", "Dumbbell Pullover / Row", "Lat Pulldown Machine")
    },
    {
      id: "seated-row", name: "Cable / Seated Row", groups: ["Back", "Biceps"],
      type: "compound",
      variants: variants("Inverted Row", "Bent-Over / Chest-Supported DB / BB Row", "Seated Cable Row")
    },
    {
      id: "lat-pullover", name: "Lat Pullover", groups: ["Back"],
      type: "isolation",
      variants: variants("Straight-Arm Plank", "Dumbbell Pullover", "Straight-Arm Cable Pullover")
    },
    {
      id: "rear-delt-fly", name: "Isolateral Rear Delt Fly", groups: ["Back", "Shoulders"],
      type: "isolation",
      variants: variants("Bodyweight Rear Delt Row", "Bent-Over DB Rear Delt Fly", "Isolateral Rear Delt Cable / Reverse Pec Deck")
    },
    {
      id: "behind-back-curl", name: "Behind-Back Curl", groups: ["Biceps"],
      type: "isolation",
      variants: variants("Pelican Curl / Chin-Up", "Incline Dumbbell Curl", "Behind-Back Cable Curl")
    },
    {
      id: "preacher-hammer-curl", name: "Preacher Hammer Curl", groups: ["Biceps"],
      type: "isolation",
      variants: variants("Neutral-Grip Inverted Row", "DB Preacher Hammer Curl", "Preacher-Style Cable Hammer Curl")
    },
    {
      id: "tricep-extension", name: "Tricep Pushdown / Extension", groups: ["Triceps"],
      type: "isolation",
      aliases: ["Cable Triceps Pushdown", "Cable Tricep Pushdown", "Triceps Pushdown"],
      variants: variants("Diamond Push-Up / Bench Dip", "Overhead DB / EZ-Bar Extension", "Cable Tricep Pushdown")
    },
    {
      id: "overhead-press", name: "Overhead Press", groups: ["Shoulders", "Triceps"],
      type: "compound",
      variants: variants("Pike Push-Up", "DB / BB Overhead Press", "Shoulder Press Machine")
    },
    {
      id: "lateral-raise", name: "Lateral Raise", groups: ["Shoulders"],
      type: "isolation",
      aliases: ["Cable Lateral Raise", "Machine Lateral Raise"],
      variants: variants("Side Plank Raise", "Dumbbell Lateral Raise", "Cable / Machine Lateral Raise")
    },
    {
      id: "katana", name: "Katana", groups: ["Chest", "Shoulders"],
      type: "isolation",
      aliases: ["Katana Cable Fly", "Cable Katana", "Katana Press"],
      variants: variants("One-Arm Cross-Body Push", "Dumbbell Katana Raise", "Cross-Body Cable Katana")
    },
    {
      id: "squat", name: "Squat", groups: ["Legs"],
      type: "compound",
      variants: variants("Bodyweight / Pistol Squat", "Barbell / Dumbbell Squat", "Leg Press / Hack Squat")
    },
    {
      id: "romanian-deadlift", name: "Romanian Deadlift", groups: ["Legs", "Back"],
      type: "compound",
      variants: variants("Single-Leg RDL", "Barbell / Dumbbell RDL", "Seated / Lying Leg Curl")
    },
    {
      id: "leg-extension", name: "Leg Extension", groups: ["Legs"],
      type: "isolation",
      variants: variants("Sissy Squat", "Dumbbell Step-Up", "Leg Extension Machine")
    },
    {
      id: "calf-raise", name: "Calf Raise", groups: ["Legs"],
      type: "isolation",
      variants: variants("Single-Leg Bodyweight Calf Raise", "Standing DB / BB Calf Raise", "Seated / Standing Calf Raise Machine")
    },
    {
      id: "cable-crunch", name: "Cable Crunch", groups: ["Core"],
      type: "isolation",
      variants: variants("Ab Crunch / Hollow Body Hold", "Weighted Crunch / Ab Wheel", "Kneeling Cable Crunch")
    },
    {
      id: "cable-twists", name: "Cable Twists", groups: ["Core"],
      type: "isolation",
      variants: variants("Russian Twist / Bicycle Crunch", "Dumbbell / Plate Russian Twist", "Standing Cable Twist / Pallof Press")
    },
    {
      id: "cable-oblique-pulls", name: "Cable Oblique Pulls (Box)", groups: ["Core"],
      type: "isolation",
      variants: variants("Side Plank Hip Dip", "Dumbbell Side Bend", "Box-Stance Upward Cable Oblique Pull")
    },
    {
      id: "neck-up-down", name: "Neck Up-and-Downs", groups: ["Neck"],
      type: "isolation",
      variants: variants("Bodyweight Nod / Chin Tuck & Extension", "Plate Neck Flexion / Extension", "4-Way Neck Machine (Flexion / Extension)")
    },
    {
      id: "neck-side-to-side", name: "Neck Side-to-Sides", groups: ["Neck"],
      type: "isolation",
      variants: variants("Bodyweight Ear-to-Shoulder Lateral Tilt", "Plate / Dumbbell Lateral Neck Raise", "4-Way Neck Machine (Lateral Flexion)")
    }
  ];

  const item = function (id, sets, variant) {
    return { id: id, sets: sets, variant: variant || "Free Weight" };
  };

  const routines = [
    {
      id: "push", name: "Push",
      items: [
        item("incline-press", 3, "Free Weight"), item("flat-bench-press", 3, "Free Weight"),
        item("high-to-low-fly", 3, "Machine"), item("overhead-press", 3, "Machine"),
        item("lateral-raise", 3, "Machine"), item("tricep-extension", 3, "Machine"),
        item("katana", 3, "Machine")
      ]
    },
    {
      id: "pull", name: "Pull",
      items: [
        item("lat-pulldown", 3), item("seated-row", 3), item("lat-pullover", 3),
        item("rear-delt-fly", 3), item("preacher-hammer-curl", 3), item("behind-back-curl", 3)
      ]
    },
    {
      id: "legs", name: "Legs",
      items: [
        item("squat", 4), item("romanian-deadlift", 4), item("leg-extension", 3),
        item("calf-raise", 4), item("cable-crunch", 3)
      ]
    },
    {
      id: "upper", name: "Upper",
      items: [
        item("flat-bench-press", 3), item("incline-press", 3), item("seated-row", 3),
        item("lat-pulldown", 3), item("overhead-press", 3), item("behind-back-curl", 3),
        item("tricep-extension", 3)
      ]
    },
    {
      id: "full-body", name: "Full Body",
      items: [
        item("squat", 3), item("flat-bench-press", 3), item("seated-row", 3),
        item("romanian-deadlift", 3), item("overhead-press", 3), item("cable-crunch", 3),
        item("calf-raise", 3), item("neck-up-down", 2), item("neck-side-to-side", 2)
      ]
    }
  ];

  window.EXERCISE_CATALOG = exercises;
  window.EXERCISE_GROUPS = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Core", "Neck"];
  window.BUILTIN_ROUTINES = routines;
  window.EXERCISE_BY_ID = exercises.reduce(function (map, exercise) {
    map[exercise.id] = exercise;
    return map;
  }, {});
}());
