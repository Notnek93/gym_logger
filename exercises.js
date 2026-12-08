(function () {
  "use strict";

  const DEFAULT_SETS = 2;

  const variants = function (calisthenics, freeWeight, machine) {
    return {
      "Calisthenics": calisthenics,
      "Free Weight": freeWeight,
      "Machine": machine
    };
  };

  // image: null or a relative path (e.g. "img/incline-press.jpg"); guide: short form/setup cue.
  const exercises = [
    {
      id: "incline-press", name: "Incline Press", groups: ["Chest", "Shoulders"],
      type: "compound", image: null,
      guide: "Bench at about 30°. Shoulder blades back and down, lower to upper chest, press up and slightly back.",
      aliases: ["Incline Bench Press", "Incline Dumbbell Press"],
      variants: variants("Incline / Pike Push-Up", "Incline DB / BB Press", "Incline Chest Press Machine")
    },
    {
      id: "flat-bench-press", name: "Flat Bench Press", groups: ["Chest", "Triceps"],
      type: "compound", image: null,
      guide: "Feet planted, shoulder blades pinched. Lower to mid-chest with forearms vertical, press to lockout.",
      variants: variants("Push-Up", "Flat BB / DB Bench Press", "Seated Chest Press Machine")
    },
    {
      id: "high-to-low-fly", name: "High-to-Low Fly", groups: ["Chest"],
      type: "isolation", image: null, defaultVariant: "Machine",
      guide: "Cables set high. Slight elbow bend, sweep hands down and together toward the lower chest.",
      aliases: ["Cable Chest Fly (High-to-Low)", "Cable Fly High to Low"],
      variants: variants("Decline Push-Up / Dip", "Dumbbell Fly", "High-to-Low Cable Fly / Pec Deck")
    },
    {
      id: "lateral-raise", name: "Lateral Raise", groups: ["Shoulders"],
      type: "isolation", image: null,
      guide: "Soft elbows, lead with the elbows to shoulder height, control the way down. No swinging.",
      aliases: ["Cable Lateral Raise", "Machine Lateral Raise"],
      variants: variants("Side Plank Raise", "Dumbbell Lateral Raise", "Cable / Machine Lateral Raise")
    },
    {
      id: "tricep-extension", name: "Tricep Extension (Overhead)", groups: ["Triceps"],
      type: "isolation", image: null, defaultVariant: "Machine",
      guide: "Elbows point forward and stay close to the head. Lower behind the head for a deep stretch, extend fully.",
      aliases: ["Overhead Triceps Extension", "Overhead Tricep Extension", "Tricep Pushdown / Extension"],
      variants: variants("Diamond Push-Up / Bench Dip", "Overhead DB / EZ-Bar Extension", "Overhead Cable Extension")
    },
    {
      id: "tricep-pushdown", name: "Tricep Pushdown", groups: ["Triceps"],
      type: "isolation", image: null, defaultVariant: "Machine",
      guide: "Elbows pinned to your sides. Push the handle down to full lockout, return slowly to 90°.",
      aliases: ["Cable Triceps Pushdown", "Cable Tricep Pushdown", "Triceps Pushdown"],
      variants: variants("Close-Grip Push-Up / Bench Dip", "Banded / DB Pushdown", "Cable Tricep Pushdown")
    },
    {
      id: "overhead-press", name: "Overhead Press", groups: ["Shoulders", "Triceps"],
      type: "compound", image: null,
      guide: "Ribs down, glutes tight. Press straight overhead, head through at the top.",
      variants: variants("Pike Push-Up", "DB / BB Overhead Press", "Shoulder Press Machine")
    },
    {
      id: "katana", name: "Katana", groups: ["Triceps", "Shoulders"],
      type: "isolation", image: null, defaultVariant: "Machine",
      guide: "Cable from low, drive the handle up and across your body in a diagonal arc.",
      aliases: ["Tricep Katana Pull", "Triceps Katana Pull", "Katana Cable Fly", "Cable Katana", "Katana Press"],
      variants: variants("One-Arm Cross-Body Push", "Dumbbell Katana Raise", "Cross-Body Cable Katana")
    },
    {
      id: "lat-pulldown", name: "Lat Pulldown", groups: ["Back", "Biceps"],
      type: "compound", image: null,
      guide: "Lean back slightly, chest up. Pull the bar to the upper chest by driving elbows down.",
      variants: variants("Pull-Up / Chin-Up", "Dumbbell Pullover / Row", "Lat Pulldown Machine")
    },
    {
      id: "seated-row", name: "Cable / Seated Row", groups: ["Back", "Biceps"],
      type: "compound", image: null,
      guide: "Tall chest, neutral spine. Row to the lower ribs, squeeze shoulder blades, no torso swing.",
      variants: variants("Inverted Row", "Bent-Over / Chest-Supported DB / BB Row", "Seated Cable Row")
    },
    {
      id: "lat-pullover", name: "Nautilus Pullover / Pulldown", groups: ["Back"],
      type: "isolation", image: null,
      guide: "Nautilus pullover/pulldown machine: drive with the elbows and feel the lats. Alternative: cable or machine pullover/pulldown with straight arms.",
      aliases: ["Lat Pullover", "Nautilus Pullover", "Nautilus Pulldown", "Cable Pullover", "Machine Pullover"],
      variants: variants("Straight-Arm Plank", "Dumbbell Pullover", "Nautilus Pullover / Pulldown (or Cable / Machine alternative)")
    },
    {
      id: "rear-delt-fly", name: "Isolateral Rear Delt Fly", groups: ["Back", "Shoulders"],
      type: "isolation", image: null,
      guide: "Chest supported, slight elbow bend. Sweep arms out and back, squeeze rear delts.",
      variants: variants("Bodyweight Rear Delt Row", "Bent-Over DB Rear Delt Fly", "Isolateral Rear Delt Cable / Reverse Pec Deck")
    },
    {
      id: "behind-back-curl", name: "Behind-Back Curl", groups: ["Biceps"],
      type: "isolation", image: null,
      guide: "Arms slightly behind the torso for a deep biceps stretch. Curl without moving the shoulders.",
      variants: variants("Pelican Curl / Chin-Up", "Incline Dumbbell Curl", "Behind-Back Cable Curl")
    },
    {
      id: "preacher-hammer-curl", name: "Preacher Hammer Curl", groups: ["Biceps"],
      type: "isolation", image: null,
      guide: "Upper arms flat on the pad, neutral grip. Curl up, lower fully under control.",
      variants: variants("Neutral-Grip Inverted Row", "DB Preacher Hammer Curl", "Preacher-Style Cable Hammer Curl")
    },
    {
      id: "wall-sit", name: "Warm-Up: Knee Dominant Wall Sit", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Warm-up hold. Back flat on the wall, knees at 90° over the ankles. Hold, then rest.",
      aliases: ["Wall Sit", "Knee Dominant Wall Sit"],
      variants: variants("Wall Sit / Single-Leg Wall Sit", "Weighted Wall Sit (DB on lap)", "Leg Extension Machine Isometric Hold")
    },
    {
      id: "leg-press-back-squat", name: "Leg Press or Back Squat", groups: ["Legs"],
      type: "compound", image: null,
      guide: "Brace the core, hit full controlled depth, drive through the whole foot. Choose leg press or back squat.",
      aliases: ["Leg Press", "Back Squat"],
      variants: variants("Bodyweight / Pistol Squat", "Barbell Back Squat", "Leg Press Machine")
    },
    {
      id: "deadlift", name: "Deadlift", groups: ["Legs", "Back"],
      type: "compound", image: null,
      guide: "Bar over mid-foot, flat back, push the floor away and lock out hips and knees together.",
      variants: variants("Single-Leg Hip Hinge", "Barbell / Trap-Bar Deadlift", "Smith Machine / Deadlift Machine")
    },
    {
      id: "bulgarian-split-squat", name: "Bulgarian Split Squat", groups: ["Legs"],
      type: "compound", image: null,
      guide: "Rear foot on a bench, torso slightly forward, drop straight down, drive through the front heel.",
      variants: variants("Bodyweight Bulgarian Split Squat", "DB / BB Bulgarian Split Squat", "Smith Machine Bulgarian Split Squat")
    },
    {
      id: "eccentric-bridge", name: "Eccentric Bridge", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Lift with both legs, lower slowly (3–5 s) and keep the glutes tight throughout.",
      aliases: ["Eccentric Glute Bridge", "Hip Thrust"],
      variants: variants("Slow-Lowering Glute Bridge / Single-Leg Bridge", "Barbell / DB Hip Thrust (slow lowering)", "Hip Thrust / Glute Bridge Machine")
    },
    {
      id: "standing-clamshell", name: "Standing Clamshell", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Hips and knees slightly bent, feet together; open the knee outward against resistance without rotating the pelvis.",
      variants: variants("Standing Banded Clamshell", "Ankle-Weight / Band Standing Clamshell", "Standing Cable Hip Abduction / Abductor Machine")
    },
    {
      id: "copenhagen-plank", name: "Active Copenhagen Plank", groups: ["Legs", "Core"],
      type: "isolation", image: null,
      guide: "Side plank with top leg on a bench; lift the hips and actively squeeze the inner thigh. Shorten the lever if needed.",
      aliases: ["Copenhagen Plank"],
      variants: variants("Copenhagen Plank", "Weighted Copenhagen Plank", "Hip Adduction Machine")
    },
    {
      id: "knee-bent-calf-raise", name: "Knee Bent Calf Raise", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Keep the knees bent to target the soleus. Full stretch at the bottom, pause at the top.",
      variants: variants("Bent-Knee Bodyweight Calf Raise", "Seated DB Calf Raise", "Seated Calf Raise Machine")
    },
    {
      id: "eccentric-calf-raise", name: "Eccentric Calf Raise", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Rise with two legs, lower slowly with one leg (3–5 s) to a full stretch.",
      variants: variants("Two-Up One-Down Bodyweight Calf Raise", "Standing DB / BB Eccentric Calf Raise", "Standing Calf Raise Machine (slow lowering)")
    },
    {
      id: "squat", name: "Squat", groups: ["Legs"],
      type: "compound", image: null,
      guide: "Brace, sit between the hips, knees track over toes, drive up through the whole foot.",
      variants: variants("Bodyweight / Pistol Squat", "Barbell / Dumbbell Squat", "Leg Press / Hack Squat")
    },
    {
      id: "romanian-deadlift", name: "Romanian Deadlift", groups: ["Legs", "Back"],
      type: "compound", image: null,
      guide: "Soft knees, push the hips back with a flat back until the hamstrings stretch, then drive hips forward.",
      variants: variants("Single-Leg RDL", "Barbell / Dumbbell RDL", "Seated / Lying Leg Curl")
    },
    {
      id: "leg-extension", name: "Leg Extension", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Pad on the lower shin, extend fully and squeeze the quads, lower under control.",
      variants: variants("Sissy Squat", "Dumbbell Step-Up", "Leg Extension Machine")
    },
    {
      id: "calf-raise", name: "Calf Raise", groups: ["Legs"],
      type: "isolation", image: null,
      guide: "Full stretch at the bottom, rise high onto the toes, pause at the top.",
      variants: variants("Single-Leg Bodyweight Calf Raise", "Standing DB / BB Calf Raise", "Seated / Standing Calf Raise Machine")
    },
    {
      id: "cable-crunch", name: "Cable Crunch", groups: ["Core"],
      type: "isolation", image: null,
      guide: "Kneel facing the stack, hips fixed; curl the ribs toward the pelvis, not just the elbows to the knees.",
      variants: variants("Ab Crunch / Hollow Body Hold", "Weighted Crunch / Ab Wheel", "Kneeling Cable Crunch")
    },
    {
      id: "cable-twists", name: "Cable Twists", groups: ["Core"],
      type: "isolation", image: null,
      guide: "Rotate through the torso with arms extended; hips stay square.",
      variants: variants("Russian Twist / Bicycle Crunch", "Dumbbell / Plate Russian Twist", "Standing Cable Twist / Pallof Press")
    },
    {
      id: "cable-oblique-pulls", name: "Cable Oblique Pulls (Box)", groups: ["Core"],
      type: "isolation", image: null,
      guide: "Stand on a box with the cable low; pull diagonally upward by side-bending through the obliques.",
      variants: variants("Side Plank Hip Dip", "Dumbbell Side Bend", "Box-Stance Upward Cable Oblique Pull")
    },
    {
      id: "neck-up-down", name: "Neck Up-and-Downs", groups: ["Neck"],
      type: "isolation", image: null,
      guide: "Slow, controlled flexion and extension through a comfortable range; light resistance.",
      variants: variants("Bodyweight Nod / Chin Tuck & Extension", "Plate Neck Flexion / Extension", "4-Way Neck Machine (Flexion / Extension)")
    },
    {
      id: "neck-side-to-side", name: "Neck Side-to-Sides", groups: ["Neck"],
      type: "isolation", image: null,
      guide: "Slow lateral tilt ear toward shoulder; keep shoulders down and use light resistance.",
      variants: variants("Bodyweight Ear-to-Shoulder Lateral Tilt", "Plate / Dumbbell Lateral Neck Raise", "4-Way Neck Machine (Lateral Flexion)")
    }
  ];

  const item = function (id, variant, sets) {
    return { id: id, sets: sets || DEFAULT_SETS, variant: variant || "Free Weight" };
  };

  const routines = [
    {
      id: "push", name: "Push",
      items: [
        item("incline-press"), item("flat-bench-press"), item("high-to-low-fly", "Machine"),
        item("lateral-raise", "Machine"), item("tricep-extension", "Machine"),
        item("tricep-pushdown", "Machine")
      ]
    },
    {
      id: "pull", name: "Pull",
      items: [
        item("lat-pulldown", "Machine"), item("seated-row", "Machine"), item("lat-pullover", "Machine"),
        item("rear-delt-fly", "Machine"), item("behind-back-curl", "Machine"),
        item("preacher-hammer-curl", "Machine")
      ]
    },
    {
      id: "legs", name: "Legs",
      items: [
        item("wall-sit", "Calisthenics"), item("leg-press-back-squat"), item("deadlift"),
        item("bulgarian-split-squat"), item("eccentric-bridge"), item("standing-clamshell"),
        item("copenhagen-plank", "Calisthenics"), item("knee-bent-calf-raise"),
        item("eccentric-calf-raise")
      ]
    },
    {
      id: "upper", name: "Upper",
      items: [
        item("flat-bench-press"), item("incline-press"), item("seated-row"),
        item("lat-pulldown"), item("overhead-press"), item("behind-back-curl"),
        item("tricep-pushdown")
      ]
    },
    {
      id: "full-body", name: "Full Body",
      items: [
        item("leg-press-back-squat"), item("flat-bench-press"), item("seated-row"),
        item("deadlift"), item("overhead-press"), item("knee-bent-calf-raise")
      ]
    }
  ];

  // Optional extras appended to any workout; never offered as main routine presets.
  const sideAddons = [
    { id: "core", name: "Core", items: ["cable-crunch", "cable-twists", "cable-oblique-pulls"] },
    { id: "neck", name: "Neck", items: ["neck-up-down", "neck-side-to-side"] }
  ];

  // 8-week run program. Durations are in seconds; "pace" is the displayed target.
  const mmss = function (text) {
    const parts = text.split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
  };
  const speedWeeks = [
    { reps: 4, dist: "400m", pace: "1:37–1:40/lap", secs: mmss("1:40"), rest: 90 },
    { reps: 6, dist: "400m", pace: "1:37–1:40/lap", secs: mmss("1:40"), rest: 90 },
    { reps: 4, dist: "800m", pace: "3:15–3:20", secs: mmss("3:20"), rest: 120 },
    { reps: 3, dist: "1000m", pace: "3:30", secs: mmss("3:30"), rest: 180 },
    { reps: 2, dist: "1 mile", pace: "6:45", secs: mmss("6:45"), rest: 180 },
    { reps: 3, dist: "1 mile", pace: "6:45", secs: mmss("6:45"), rest: 180 },
    { reps: 1, dist: "1 mile", pace: "6:30", secs: mmss("6:30"), rest: 240,
      then: { reps: 2, dist: "400m", pace: "1:30–1:35", secs: mmss("1:35"), rest: 90 } },
    { reps: 1, dist: "1 mile", pace: "6:30", secs: mmss("6:30"), rest: 240,
      then: { reps: 4, dist: "400m", pace: "1:30–1:35", secs: mmss("1:35"), rest: 90 } }
  ];
  const longMinutes = [30, 30, 35, 35, 40, 40, 40, 40];

  function seg(phase, label, seconds, note) {
    return { phase: phase, label: label, seconds: seconds, note: note || "" };
  }

  function repBlock(segments, block) {
    for (let rep = 1; rep <= block.reps; rep += 1) {
      segments.push(seg("run", block.dist + " (" + rep + "/" + block.reps + ")", block.secs, "Target " + block.pace));
      segments.push(seg("rest", "Rest", block.rest, block.rest >= 120 ? Math.round(block.rest / 60) + " min rest" : block.rest + "s rest"));
    }
  }

  function buildRun(week, day) {
    const index = Math.max(1, Math.min(8, Number(week))) - 1;
    const segments = [];
    if (day === 1) {
      const plan = speedWeeks[index];
      segments.push(seg("walk", "Warm-Up", 300, "Easy jog / walk"));
      repBlock(segments, plan);
      if (plan.then) repBlock(segments, plan.then);
      segments.pop(); // no rest after the final rep; cool-down follows
      segments.push(seg("walk", "Cool-Down", 300, "Easy walk"));
      return segments;
    }
    const total = longMinutes[index] * 60;
    if (index >= 4 && index <= 5) {
      segments.push(seg("walk", "Easy / Steady Run", total - 60, "10:00–10:30/mile"));
      segments.push(seg("run", "Last Minute", 60, "~8:30/mile pace"));
    } else if (index >= 6) {
      segments.push(seg("walk", "Easy / Steady Run", total, "10:00–10:30/mile"));
      for (let stride = 1; stride <= 4; stride += 1) {
        segments.push(seg("rest", "Recover", 40, "Walk it out"));
        segments.push(seg("stride", "Fast Stride " + stride + "/4", 20, "Fast but relaxed"));
      }
    } else {
      segments.push(seg("walk", "Easy / Steady Run", total, "10:00–10:30/mile"));
    }
    segments.push(seg("walk", "Cool-Down", 180, "Easy walk"));
    return segments;
  }

  function describeRun(week, day) {
    const index = Math.max(1, Math.min(8, Number(week))) - 1;
    if (day === 1) {
      const plan = speedWeeks[index];
      const text = function (block) {
        return block.reps + " × " + block.dist + " @ " + block.pace + ", " +
          (block.rest >= 120 ? block.rest / 60 + " min" : block.rest + "s") + " rest";
      };
      return text(plan) + (plan.then ? " → then " + text(plan.then) : "");
    }
    let text = longMinutes[index] + " min easy / steady @ 10:00–10:30/mile";
    if (index >= 4 && index <= 5) text += ", last minute ~8:30 pace";
    if (index >= 6) text += " + 4 × 20s fast strides";
    return text;
  }

  window.DEFAULT_SETS = DEFAULT_SETS;
  window.EXERCISE_CATALOG = exercises;
  window.EXERCISE_GROUPS = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Core", "Neck"];
  window.BUILTIN_ROUTINES = routines;
  window.SIDE_ADDONS = sideAddons;
  window.RUN_PROGRAM = {
    weeks: 8,
    days: [{ id: 1, name: "Day 1 · Speed" }, { id: 2, name: "Day 2 · Long Run" }],
    bpmRange: { min: 170, max: 178, default: 174, walk: 110 },
    build: buildRun,
    describe: describeRun
  };
  window.EXERCISE_BY_ID = exercises.reduce(function (map, exercise) {
    map[exercise.id] = exercise;
    return map;
  }, {});
}());
