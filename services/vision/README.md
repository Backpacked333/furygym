# The camera box

A small program that runs on a computer in the gym. It watches the gym's cameras, follows members
who agreed to it, counts what they do, and sends the website one short note per set: exercise,
reps, start and end time, and weight where it could read it. The member sees those notes in the
app and confirms or corrects them.

How the whole feature works, the privacy rules, what to buy and how to test it in the gym:
[docs/vision.md](../../docs/vision.md).

## What it keeps and what leaves it

- **Video** is held in memory one picture at a time and thrown away. There is no code here that
  writes a picture to disk or uploads one.
- **People who have not agreed** are found (the box cannot avoid seeing them) and then ignored: no
  joints kept, nothing counted, nothing sent. The only thing noted is which marked place they are
  standing in, for as long as they stand there, so a scan can find the right person.
- **The box never learns who anyone is.** The website gives it a visit number, not a name.
- **What leaves:** the notes described above, about linked visits only. If the optional second
  opinion is switched on, also a few small face-blurred stills per uncertain set (see below).
- If the website cannot be reached for a minute, the box stops following everyone, because it could
  no longer be told that a member has withdrawn.

## Try it without a camera

```bash
python3 -m venv .venv
```

```bash
.venv/bin/pip install -e ".[dev]"
```

```bash
.venv/bin/python -m pytest -q
```

To watch a pretend visit arrive in the app: switch cameras on in the console (Cameras), add a box
and copy its key, have a member agree in the app, scan them in at Check-in, then within a minute:

```bash
HYROX_BOX_KEY=hvb_... .venv/bin/python -m hyrox_vision simulate --url http://localhost:3000 --realtime
```

## Try the counting on a video of yourself

```bash
.venv/bin/pip install -e ".[models]"
```

```bash
.venv/bin/python -m hyrox_vision analyze squats.mp4
```

It prints the sets it found for the most visible person and sends nothing anywhere. The first run
downloads the pose models (about 100 MB).

## Run it in the gym

```bash
cp config.example.yaml config.yaml
```

Fill it in (cameras, and the outline of each place on each camera), then:

```bash
HYROX_BOX_KEY=hvb_... .venv/bin/python -m hyrox_vision check config.yaml
```

```bash
HYROX_BOX_KEY=hvb_... .venv/bin/python -m hyrox_vision run config.yaml
```

The key is read from the `HYROX_BOX_KEY` variable and refused if written in the config. Camera
passwords can be given the same way (`${NAME}` in a camera's address).

## Models and their licences

Everything here may be used in a commercial product. That ruled out some better-known choices.

| Job | Used | Licence | Not used, and why |
|---|---|---|---|
| Finding people | YOLOX, through `rtmlib` | Apache-2.0 | Ultralytics YOLO: AGPL-3.0 |
| Joints | RTMPose, 17 body points | Apache-2.0 | Whole-body models trained on research-only pictures |
| Following | Written here (`tracker.py`) | this repository's | BoxMOT: AGPL-3.0 |
| Face, optional | OpenCV YuNet and SFace | Apache-2.0 | InsightFace's models: research only |
| Second opinion, optional | Claude, through Anthropic's SDK | commercial API | |

The two face files are not downloaded automatically. Get `face_detection_yunet_2023mar.onnx` and
`face_recognition_sface_2021dec.onnx` from OpenCV's model zoo (github.com/opencv/opencv_zoo) and
point `face.detector` and `face.recogniser` at them.

## The optional second opinion

Off by default. When on, and the box is unsure which movement a set was, it sends eight small
stills of that member (cropped to them, head pixelated) to Claude with a closed question: which of
these movements is it, or "cannot determine". The answer only raises or lowers how sure the box
says it is. It is never asked to count, to read weight, or who anyone is: the research found
language models unreliable at the first two, and the third is not allowed.

This is the one place pictures leave the building, so:

- the config refuses to turn it on until you set `verify.wording_says_stills_are_sent: true`, and
  you should set that only once the wording members agree to says so;
- the default model, `claude-opus-5-6`, requires the provider's 30-day data retention, so the
  wording should say stills may be kept by the provider for up to 30 days;
- install it with `.venv/bin/pip install -e ".[verify]"` and set `ANTHROPIC_API_KEY` in the box's
  environment.

## What has been proven, and what has not

Proven, by tests that run on every change:

- Counting, set splitting, rest timing and movement recognition on made-up stick figures, from
  several camera angles, speeds and frame rates, with noisy and hidden joints.
- Linking: a scan links exactly one person; two people at the desk link nobody; nothing is sent
  about anyone not linked; a visit ended on the website is dropped silently.
- The wire: retries, restarts and resends cannot duplicate a set; a removed key stops the box.
- One browser test goes the whole way round, with the box's real code and a stick figure.

Tried by hand, not by a test that runs on every change:

- The real pose models on a drawn, filled-in mannequin doing five squats. The box counted five, and
  said it was not sure of the count (0.35), which is the right answer for a cartoon.
- The real pose models on real people: the public preview video of the M3GYM research dataset, four
  fixed cameras in a small gym, about four seconds of each. In the one frame checked by eye, every
  person in view was found in all four views (4 to 7 per view, 100 to 290 pixels tall), in about
  half a second per picture on a CPU. One view faces a wall mirror, and three of its seven "people"
  were reflections. That is why a camera can now be told where its mirrors are (`mirrors:` in the
  config): with the glass outlined, the same view gave the four real people. Four seconds is too
  short to count anything, so this says nothing yet about reps on real people. No footage from it
  is kept in this repository.

**Not proven, and only a pilot in the gym can prove it:**

- Accuracy on real people in a real gym: occlusion by racks and other people, odd angles, and
  mirrors beyond the one view tried above.
- Following one person for an hour in a busy class, and hand-over between real cameras.
- Reading plates. Tested on drawn pictures only.
- The face match on real faces.
- The second opinion against the real API (the request is checked against a stand-in).
- Speed: how many cameras one computer keeps up with.
- Olympic lifts, carries, rowing, skiing and running are not recognised yet. Rowers and ski ergs
  are better read from the machine's own monitor than from a camera.
