# Camera tracking

Cameras in the gym note what a member does (exercise, reps, the start and end of each set, rest,
and weight where it can be read) so they do not have to type it in. The member confirms or
corrects what the cameras noted before any of it becomes a workout log.

**Status: built, and unverified where it matters.** Everything up to the camera is tested. Nothing
here has seen a real camera or a real person. Section 7 is how that gets measured.

**Before any camera is switched on:** the gym's state has not been named. The consent wording in
the console is a draft for a lawyer. Counsel for that state must approve it first.

## 1. How it works

```
 Cameras ──► Box in the gym (services/vision)          video stays in memory, never stored or sent
               │  one note per set: visit number, place, exercise, reps, times, weight
               ▼
        Website /api/vision/*  ──►  Database: kept for that member only, deleted after 14 days
               ▲                          │
 Front desk scan: "follow whoever         ▼
 is on the mark, as visit 4f2a…"    iPhone app: "Seen by the cameras" fills the log form;
                                    the member confirms. Apple Watch heart rate is added
                                    on the phone and not stored.
```

1. **A member agrees** in the app (Profile, Camera tracking), by typing their name under wording
   the gym publishes. It is separate from the liability waiver and nobody has to agree to train.
2. **A scan at the front desk starts a visit.** The box is told a visit number and to look at the
   front-desk mark. It is never told a name.
3. **The box follows that person**, counts reps from the positions of their joints, and splits
   them into sets. Someone who has not agreed produces nothing: no joints kept, nothing counted,
   nothing sent.
4. **If it loses them**, it stops, and says so. The member taps "I'm at Rack 1" in the app to be
   picked up again. If two people are in that place, it picks nobody rather than guess.
5. **After the workout** the app offers what was noted. Each number filled in by a camera is
   marked and can be changed. Nothing is saved until the member saves it.

What the member sees beside each set: rest before it, and, if they wear an Apple Watch with a
workout running, average and peak heart rate and how far it fell in the rest. Heart rate is read
on the phone from Apple Health and is not sent to the gym. WHOOP is left out: its terms do not
allow this use.

## 2. What to expect from it

| | Expectation | Why |
|---|---|---|
| Who is where, time at each station, Hyrox splits, work and rest | Reliable | It is geometry: feet inside a marked patch of floor |
| Reps for barbell and bodyweight movements, seen from the side | Good | Joints move a long way and repeat |
| Which exercise | Good in a class, weaker in open gym | The box knows today's workout and picks from it. On its own it says "squat", not "front squat" |
| Weight on the bar | Hard | Only colour-coded plates, seen side-on. Otherwise the app suggests last time's weight |
| Dumbbells, kettlebells, sleds | Not read | The member types it, or the place has a fixed weight (a Hyrox sled lane) |
| One person followed for an hour in a full class | The hardest part | Hence the scan to start and the tap to be found again |
| Rowers, ski ergs | Time only | The machine's own monitor knows the distance far better than a camera. Reading it is the next step, not built |
| Cleans, snatches, carries, running | Not recognised yet | |

The research behind these, with sources and accuracy figures: [research/vision-models-for-gym-tracking.md](research/vision-models-for-gym-tracking.md).
Its main finding shaped the design: today's AI language models are good at saying what a clip
shows and poor at counting reps, timing them or reading plates. So small specialist models on the
box do the measuring, a language model is at most a second opinion on an uncertain set, and the
member has the last word.

## 3. Privacy rules the code enforces

- **Consent first, on its own, in writing.** No visit can start for a member who has not agreed.
  Under 18s cannot agree. The wording and its version are kept with each agreement.
- **A face photo is a second, separate agreement**, and optional. It is biometric information,
  with its own laws in several states. The photo is stored encrypted and used only to find a
  member again at a spot close to a camera. Leave its wording unpublished to not offer it at all.
- **No video is stored or uploaded.** The box holds one picture at a time in memory.
- **Only the member sees what the cameras noted.** Coaches and owners cannot read it. It becomes
  visible to the gym only as part of a workout log the member chose to save.
- **It is deleted** after the number of days set in the console (14 by default), used or not.
- **Taking the agreement back** stops the box within seconds and deletes the notes and the photo.
  An admin can do the same for a member from their page.
- **The box holds a key, not a login.** Only a fingerprint of the key is stored. Removing the box
  in the console cuts it off at once.
- **Published.** While cameras are on, the wording in force is shown on the public privacy page.

Not something code can enforce: signs at the entrance; no camera with any view into changing
rooms, toilets or showers; a camera network members' phones cannot reach.

## 4. Setting it up

1. **Console, Cameras:** have counsel approve the wording, publish it, add each place (front desk,
   racks, lanes), add a box and copy its key (shown once), then switch camera tracking on.
2. **Website:** set `VISION_PHOTO_KEY` (32 or more random characters) if face photos will be
   offered. Without it the app does not offer the photo.
3. **Box:** follow [services/vision/README.md](../services/vision/README.md): mark each place on
   each camera in `config.yaml`, check it, run it.
4. **Front desk:** a mark on the floor where a member stands for a moment after their scan, in
   view of a camera, with room for one person.

## 5. What to buy for a pilot

Start with two cameras: the front desk and one rack or one Hyrox lane. Prices are from the
research report (late 2026) and move.

| | Cheapest that should work | Better |
|---|---|---|
| Computer | Jetson Orin Nano Super kit, about $400 | Small PC with a 16 GB NVIDIA card, $1,500 to $2,200 |
| Cameras, 2 | Wired PoE with RTSP, about $100 each | Axis or Hanwha, $600 to $1,100 each: reliable shutter control |
| Network, mounts, UPS | $250 to $450 | Same |
| **Total** | **About $900 to $1,200** | **About $1,900 to $2,900** |

A full gym of about ten cameras is roughly $3,200 to $9,900 with consumer cameras. The PC is the
better buy if the pilot is likely to grow: the small Jetson handles about two cameras. Do not buy
Hikvision or Dahua: they are on the FCC's restricted list. Buy one camera and check it allows a
fixed fast shutter before buying more.

Placing a camera:

- Shoulder height or a little above, 30 to 45 degrees off the direction the lifter faces. Not
  overhead: joints hide each other.
- The person should be at least about 250 pixels tall in the picture.
- Fast shutter (1/250 s or faster), which needs good light. A slow shutter smears a moving bar.
- For plates: side-on to the bar, with nothing between.
- For the front desk: one person in view at the mark, facing the camera if face photos are used.
- Mirrors: a wall mirror shows everyone twice and the models cannot tell. Aim cameras away from
  mirrors where possible, and outline every mirror a camera can still see in the box's config
  (`mirrors:`), so anyone standing "inside the glass" is ignored. Never put the front-desk mark
  where a mirror shows it.

## 6. Running costs

The box needs no subscription. The optional second opinion costs per uncertain set, not per hour
of video: on the report's figures a few dollars to low hundreds a month depending on model and
how often the box is unsure. It is off by default and sends face-blurred stills out of the
building, so it needs its own line in the consent wording first.

## 7. The pilot: measuring what nobody has measured

Nothing below has been done. Do it before telling members what to expect.

1. **Counting.** Two or three staff, who agree in writing, each do the gym's ten commonest
   movements for 3 sets of 5, 10 and 20, at the rack the camera watches. Someone counts by hand.
   Record, per movement: sets found, sets missed, sets invented, and reps within one of the truth.
   Aim: 9 sets in 10 found with the right count before offering it to members; movements that
   fall short are left to the member to type.
2. **Following.** Run one normal class with five consenting members. Count how many were still
   linked at the end, how many times each had to tap "I'm at ...", and, the one that matters most,
   whether any set landed in the wrong person's app. That number must be zero.
3. **Plates.** Load the bar twenty different ways and compare. Expect this to need work.
4. **Hyrox stations.** Time ten sled pushes with a stopwatch against the lane's entry and exit.
5. **Face match,** if offered: ten consenting members, each walking up to the desk camera five
   times. Count misses and, far more important, any wrong match.
6. **Language models as counters.** The research found no published counting test of the current
   models. Film the same sets on a phone (staff only) and ask one. If it now counts well, the
   design can lean on it more.

### Footage to try before the pilot

Real multi-camera gym footage that a company may use is rare. What exists is mostly for academic
research only, so ask in writing before using any of it for this product.

- **M3GYM** (University of Queensland and others, CVPR 2025): 8 cameras in a real gym, 82 sessions
  of 40 to 60 minutes, over 50 people, body positions and person IDs labelled. The closest public
  match to this product. Its access form says "Commercial use is strictly prohibited" and asks for
  an academic email, so do not apply through the form as a company: write to the authors and ask
  for a commercial or evaluation licence. Only its short public preview video has been tried here
  (see the box's README).
- **The gym's own staff, filmed with their written agreement**, on the cameras that will be used.
  This is the footage that answers the questions in this section, and it needs nobody's licence.

## 8. Not built

- Reading rower and ski erg monitors.
- Open-gym sets becoming logs with records: a log needs a workout for the day, so sets that match
  none appear in a read-only "Tracked session" list.
- A way to record footage for checking accuracy. The pilot uses a hand count instead, so that no
  video of members is ever stored.
- Coaches seeing live effort. Deliberately left out: heart rate stays on the member's phone.
