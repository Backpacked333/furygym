# Vision-language and video foundation models for gym workout tracking: capability and cost (state as of 27 Dec 2026)

Reading notes for the report writer:

- All prices and limits were read from the vendors' live pages on 2026-12-27. Page contents were extracted through an automated fetch-and-summarise tool, so re-check any number on the live page before it goes into a budget.
- Model generations have moved since most published benchmarks. Current hosted line-ups on 2026-12-27: Google `gemini-4-carbon` / `gemini-4-neon` / `gemini-helium` / `gemini-4-hydrogen` / `gemini-3.8-flash` / `gemini-3.5-flash-lite`; OpenAI `gpt-6.3-astra` / `gpt-6.2-sol` / `gpt-6.1-terra` / `gpt-6-luna`; Anthropic Claude Fable 5.2 / Opus 5.6 / Sonnet 5.6 / Haiku 5.5. The only rep-counting benchmark with frontier-model numbers (PushupBench, April 2026) tested Gemini 3, GPT-5 and Claude 4.5, which are one to two generations old. This is flagged wherever it matters.
- Cost tables are my arithmetic from cited token rules and prices; they sit under "Inferences" with the arithmetic shown.

## Key Question 1: Hosted models — what video/image input they accept, how tokens are counted, current prices, and cost per minute / hour / set

### Takeaway
Gemini is the only family with cheap, native, tunable-frame-rate video input (up to 24 fps, 70 tokens per frame at default resolution), which puts a 30-second set at 5 fps at roughly $0.004 to $0.05 depending on model tier; OpenAI now has native video but only on its top model (`gpt-6.3-astra`, about $0.20 to $0.50 per set), and Claude takes still frames only (about $0.007 per set on Haiku 5.5, $0.14 on Sonnet 5.6). Clip-only processing is affordable on any small/mid model; continuous 5 fps streaming of every camera through a mid or top model is not.

### Cited Findings

**Google Gemini (Gemini Developer API)**
- All Gemini models can process video. Inputs: File API (2 GB per file, 20 GB per project; recommended over 100 MB or 10 minutes), Cloud Storage registration (2 GB per file), inline data (request under 20 MB per the inline section; another table on the same page says under 100 MB), and public YouTube URLs. Formats: mp4, mpeg, mov, avi, x-flv, mpg, webm, wmv, 3gpp. — [Gemini video understanding docs](https://aistudio.google.com/docs/video-understanding)
- Three processing modes: "static" (fixed sampling; default on models before Gemini Helium), "agentic" (model loads transcript/frames/audio on demand; Google claims up to 88% fewer tokens and about 7% higher quality on long-form content), and "auto" (static for short clips, agentic for long; default on Helium with recent SDKs). Agentic/auto are supported on Gemini Carbon, Neon, Helium, Hydrogen, 3.8 Flash, 3.6 Flash, 3.5 Flash Lite. — [Gemini video understanding docs](https://aistudio.google.com/docs/video-understanding)
- Static mode samples at 1 fps by default; a custom `fps` can be any value in (0, 24]. Google's own note: 1 fps "may miss detail in fast action sequences, rapid motion, or quick scene changes". Clipping with `start_offset` / `end_offset` is supported in static mode and billing covers only the clipped interval. Content layers default to frames + audio and can be restricted (frames / audio / transcript). Timestamps are MM:SS. — [Gemini video understanding docs](https://aistudio.google.com/docs/video-understanding)
- Token counts, version A (video page): 66 tokens per frame at low media resolution, 258 tokens per frame otherwise, audio 32 tokens per second; about 100 tokens/s low and about 300 tokens/s default at 1 fps. A 1M-token context holds up to 3 hours at low resolution or 1 hour at high. — [Gemini video understanding docs](https://aistudio.google.com/docs/video-understanding)
- Token counts, version B (media-resolution page, one table for Gemini 4 and Gemini 3): video is 70 tokens per frame at `unspecified`/`low`/`medium` and 280 tokens per frame at `high`; audio 25 tokens per second; still images 280 / 560 / 1120 tokens at low / medium / high (default 1120) and 2240 at `ultra_high`. Guidance: low/medium "sufficient for most action recognition and description"; `high` is "needed only when reading dense text or small details in frames". — [Gemini media resolution docs](https://aistudio.google.com/docs/media-resolution.md.txt). The two Google pages disagree (66/258/32 vs 70/280/25); the per-model table is on the media-resolution page.
- Prices per 1M input tokens (text/image/video), standard paid tier: `gemini-4-carbon` $4.00 (output $20.00); `gemini-4-neon` $3.00 ($15.00); `gemini-helium` and `gemini-4-hydrogen` $1.50 ($7.50); `gemini-3.8-flash` and `gemini-3.6-flash` $0.75 ($3.75) through 2026, rising to $1.50 ($7.50) from 1 Jan 2027; `gemini-3.5-flash-lite` $0.30 ($2.50); `gemini-3.1-flash-lite` $0.25 ($1.50); `gemini-2.5-flash-lite` $0.10 ($0.40); `gemini-3-flash-preview` (labelled legacy) $0.50 ($3.00); `gemini-3.1-pro-preview` $2.00 ($12.00) up to 200k tokens, $4.00 ($18.00) above. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Batch is 50% of standard on every listed model (e.g. `gemini-3.5-flash-lite` $0.15 / $1.25; `gemini-3.8-flash` $0.375 / $1.875 through 2026). Context-cache reads are about 5–10% of input (e.g. `gemini-4-carbon` $0.20, `gemini-helium` $0.075, `gemini-3.5-flash-lite` $0.03) plus hourly storage on some models. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Rate limits are per model and tier and are shown in AI Studio rather than fixed in the docs; batch enqueued-token caps for Gemini 3.5 Flash-Lite are 10,000,000 (Tier 1) and 500,000,000 (Tier 2). Google states limits are not guaranteed capacity. — [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)

**OpenAI**
- Native video understanding exists but only on `gpt-6.3-astra`. The video is uploaded with the Files API (`purpose: user_data`) and the model reads it through a `video_read` tool, requesting a time range (`start_seconds`/`end_seconds`), a frame rate (`frames.fps`, example 2), a frame size (example 768×432), an optional crop, and frames and/or audio. The tool can run server-side or client-side (your app supplies JPEG/PNG frames and WAV/M4A audio). — [OpenAI video understanding guide](https://developers.openai.com/api/docs/guides/tools-video-understanding)
- Token cost example from the guide: four 768×432 frames are about 1,616 image tokens "before compression" (about 404 per frame); two seconds of audio are 40 billable input tokens. A `compression` value (example 0.05) is returned and must be preserved on replay; OpenAI "uses it to reduce the context needed for similar frames". There is no separate video fee; each read of a segment is billed at standard uncached input rates, and re-reading a segment is billed again. Long-context pricing applies above 272,000 input tokens. — [OpenAI video understanding guide](https://developers.openai.com/api/docs/guides/tools-video-understanding)
- The guide gives no allowed fps range, maximum frame count, format list, or duration limit, and does not say whether Batch supports video. — [OpenAI video understanding guide](https://developers.openai.com/api/docs/guides/tools-video-understanding)
- Prices per 1M tokens (input / cached input / output): `gpt-6.3-astra` and `gpt-6.2-astra` $8.00 / $0.40 / $40.00; `gpt-6.2-sol` and `gpt-6.1-sol` $2.00 / $0.10 / $10.00; `gpt-6.1-terra` $1.00 / $0.05 / $5.00; `gpt-6-luna` $0.10 / $0.01 / $0.50; older: `gpt-5.5` $5.00 / $0.50 / $30.00, `gpt-5.4-mini` $0.75 / $0.075 / $4.50, `gpt-5.4-nano` $0.20 / $0.02 / $1.25. Batch is 50% (e.g. `gpt-6.3-astra` $4.00 / $20.00; `gpt-6-luna` $0.05 / $0.25). Flex pricing equals batch pricing on models that support it; some GPT-6 models list further 30% (2-hour) and 40% (8-hour) background discounts. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- The older GPT-5 model page lists video input as not supported, and third-party blogs claiming native GPT-5 video are unverified; for every OpenAI model other than `gpt-6.3-astra` video must be sent as extracted frames. — [OpenAI GPT-5 model page](https://platform.openai.com/docs/models/gpt-5); [openai-node issue #1778](https://github.com/openai/openai-node/issues/1778)

**Anthropic Claude**
- Claude accepts images only; the vision documentation covers image input and has no video input type. Supported on every current model (Fable 5.2, Opus 5.6, Sonnet 5.6, Haiku 5.5 and older). — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Image tokens = ⌈width/28⌉ × ⌈height/28⌉ (28×28-pixel patches). High-resolution tier (Claude 4.7 and later): long edge up to 2,576 px, at most 4,784 tokens per image; a 1920×1080 frame costs 2,691 tokens there and 1,560 on the standard tier (downsized to 1456×819); 1000×1000 costs 1,296. — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Limits: 600 images per request (100 on 200k-context models); 10 MB per image; 128 MB per request; above 20 images in one request a stricter per-image limit applies (keep both dimensions at or under 3,000 px). — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Documented limitations: Claude "cannot be used to name people in images and refuses to do so"; may hallucinate on low-quality, rotated or very small images under 200 px; coordinate outputs are approximate; counts are approximate, "especially with large numbers of small objects". — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Prices per 1M tokens (input / output): Fable 5.2 $8 / $40; Opus 5.6 and 5.5 $4 / $20; Sonnet 5.6, 5.5 and 5 $2 / $10; Haiku 5.5 $0.10 / $0.50 for prompts up to 100,000 tokens and $0.50 / $2.50 above that; Haiku 4.5 $1 / $5. Batch API is 50% off input and output. Cache reads cost 0.025× to 0.1× of input depending on model; 5-minute cache writes 1.25×, 1-hour 2×. US-only inference (`inference_geo: "us"`) adds a 1.1× multiplier. — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Rate limits, Start tier: 4,000 requests/min and 2,000,000 input tokens/min for Haiku 5.5, Sonnet 5.6 and Opus 5.6; monthly spend cap $500 (Start), $1,000 (Build), $200,000 (Scale). Cached input tokens do not count toward the input-token limit. Batch: up to 100,000 requests per batch and 200,000 queued at Start tier. — [Claude rate limits](https://platform.claude.com/docs/en/api/rate-limits)

### Inferences

Arithmetic assumptions: frames only (audio layer dropped; it adds 25–32 tokens/s on Gemini and 20 tokens/s on OpenAI); output and reasoning tokens excluded from the per-hour table; Gemini per-frame tokens taken from the Gemini 4/3 table (70 default, 280 high). If the video page's 258 tokens/frame applies instead of 70, use the "high" columns as the estimate.

Tokens per hour of video: 1 fps × 70 = 252,000; 1 fps × 280 = 1,008,000; 5 fps × 70 = 1,260,000; 5 fps × 280 = 5,040,000.

Cost per camera-hour of continuous video, standard (non-batch) input price:

| Model (input $/MTok) | 1 fps, 70 tok | 1 fps, 280 tok | 5 fps, 70 tok | 5 fps, 280 tok |
|---|---|---|---|---|
| gemini-3.5-flash-lite ($0.30) | $0.08 | $0.30 | $0.38 | $1.51 |
| gemini-3.8-flash ($0.75 through 2026) | $0.19 | $0.76 | $0.95 | $3.78 |
| gemini-3.8-flash ($1.50 from Jan 2027) | $0.38 | $1.51 | $1.89 | $7.56 |
| gemini-helium / gemini-4-hydrogen ($1.50) | $0.38 | $1.51 | $1.89 | $7.56 |
| gemini-4-neon ($3.00) | $0.76 | $3.02 | $3.78 | $15.12 |
| gemini-4-carbon ($4.00) | $1.01 | $4.03 | $5.04 | $20.16 |

Per minute is one sixtieth of each figure (e.g. `gemini-3.8-flash` at 5 fps default resolution is about 1.6 cents per minute in 2026). Batch halves every figure.

- Claude, continuous, frames resized to 768×432 (28 × 16 patches = 448 tokens): 1 fps = 1,612,800 tokens/hour → Haiku 5.5 $0.16/hour (only if every request stays under 100,000 prompt tokens, i.e. about 220 frames per request; otherwise the $0.50 rate applies and it is $0.81), Sonnet 5.6 $3.23, Opus 5.6 $6.45. At 5 fps multiply by five (Haiku $0.81, Sonnet $16.13, Opus $32.26).
- OpenAI `gpt-6.3-astra`, 768×432 frames at about 404 tokens each before compression: 1 fps = 1,454,400 tokens/hour → about $11.64/hour; 5 fps → about $58/hour. Whether the `compression` factor reduces billed tokens is not stated, so treat this as an upper bound.

Cost per 30-second set clip (150 frames at 5 fps, plus about 500 prompt tokens and 300 output tokens, no reasoning tokens):

| Model | Input tokens | Cost per set | Cost per 1,000 sets |
|---|---|---|---|
| gemini-3.5-flash-lite, 70 tok/frame | 11,000 | $0.004 | $4 |
| gemini-3.5-flash-lite, 280 tok/frame | 42,500 | $0.014 | $14 |
| gemini-3.8-flash, 70 tok/frame (2026 price) | 11,000 | $0.009 | $9 |
| gemini-3.8-flash, 280 tok/frame (2026 price) | 42,500 | $0.033 | $33 |
| gemini-helium, 70 tok/frame | 11,000 | $0.019 | $19 |
| gemini-4-carbon, 70 tok/frame | 11,000 | $0.050 | $50 |
| gemini-4-carbon, 280 tok/frame | 42,500 | $0.176 | $176 |
| Claude Haiku 5.5, 150 frames at 768×432 | 67,700 | $0.007 | $7 |
| Claude Sonnet 5.6, 150 frames at 768×432 | 67,700 | $0.138 | $138 |
| Claude Opus 5.6, 150 frames at 768×432 | 67,700 | $0.277 | $277 |
| Claude Sonnet 5.6, 60 frames (2 fps) | 27,400 | $0.058 | $58 |
| Claude Sonnet 5.6, two contact sheets at 1456×819 (1,560 tokens each) | 3,620 | $0.010 | $10 |
| Claude Haiku 5.5, two contact sheets | 3,620 | $0.0005 | $0.50 |
| gpt-6.3-astra, 150 frames at 768×432 (pre-compression) | 61,100 | $0.50 | $500 |
| gpt-6.3-astra, 60 frames (2 fps) | 24,700 | $0.21 | $210 |

- Whole-gym continuous cost, 2 cameras × 8 h = 16 camera-hours/day up to 8 cameras × 14 h = 112 camera-hours/day: `gemini-3.5-flash-lite` at 1 fps default resolution is $1.21 to $8.47 per day; `gemini-3.8-flash` at 5 fps is $15 to $106 per day at 2026 prices (about $3,200/month at the top end, doubling in January 2027); `gemini-4-carbon` at 5 fps is $81 to $564 per day. Continuous 5 fps on any Claude Sonnet/Opus or GPT-6.3 model is in the thousands of dollars per day at 112 camera-hours.
- Clip-only processing changes the picture: at $4 to $20 per 1,000 sets on Gemini small/mid tiers, even several thousand sets per day costs tens of dollars. The number of sets per day is the real cost driver, and that depends on member traffic, which was not part of this research.
- Reasoning ("thinking") tokens are billed as output on all three vendors and are not modelled above. A counting prompt that triggers a few thousand reasoning tokens on a model with $7.50 to $40 output pricing can exceed the input cost of the clip, so reasoning effort must be capped or measured in a pilot.
- Batch (50% off on all three vendors) suits end-of-session or overnight labelling but not a "your set was logged" notification within seconds.
- Claude's 600-image cap means one request holds at most 2 minutes of video at 5 fps; a 30-second set fits easily.

### Gaps
- OpenAI's image-token formula for GPT-6 models when frames are sent as plain images (outside `video_read`) was not retrieved, so costs for `gpt-6-luna` / `gpt-6.1-terra` / `gpt-6.2-sol` on frames could not be computed. If the 404 tokens per 768×432 frame also applied there, a 150-frame clip on `gpt-6-luna` would be about $0.006, but that is an assumption.
- The Gemini pricing page was truncated in extraction after about 100,000 characters; models listed later on the page are missing. A paper (Fit-o3) evaluates "Gemini 4 Argon", which did not appear in the portion read.
- Google's two pages give different per-frame token counts (66/258 vs 70/280); which applies to each current model must be confirmed with a real `count_tokens` call.
- Exact per-model RPM/TPM limits for Gemini and OpenAI were not retrieved (Gemini's are shown only in AI Studio).
- No vendor documents an fps limit for OpenAI `video_read`.

## Key Question 2: Measured ability on the relevant skills (rep counting, exercise recognition, plate counting, small-text OCR, spatial reasoning)

### Takeaway
Repetition counting is the weakest skill: on the one fitness-specific benchmark with frontier models (PushupBench, April 2026), the best model (Gemini 3 Flash) was exactly right on 42% of clips, GPT-5 and Claude 4.5 were at or below a "always answer 10" baseline, and accuracy collapsed above 10 reps; no published rep-counting numbers exist yet for the current Gemini 4 / GPT-6 / Claude 5.x generation. Coarse judgements (is this rep/set acceptable, what happened) are far better (about 76–83% accuracy zero-shot on fitness clips for Gemini 4 and GPT-6.1), while precise spatial or temporal localisation and exact counting remain unreliable.

### Cited Findings

**Repetition counting**
- PushupBench (arXiv 2604.23407, submitted 25 April 2026): 446 clips from 34 YouTube videos, average 36.7 s (22–117 s), 375 distinct exercise types, most common ground-truth count 10. Evaluated at 5 fps, capped at 112 frames, 360p (Claude capped at 100 frames). — [PushupBench](https://arxiv.org/html/2604.23407v1)
- PushupBench exact-match accuracy / mean absolute error: Gemini 3 Flash 42.1% / 2.9; Gemini 3 Pro 39.8% / 3.6; Gemini 2.5 Pro 29.9% / 5.7; Gemini 2.5 Flash 10.9% / 7.7; GPT-5 10.9% / 7.6; Claude Sonnet 4.5 9.5% / 9.0; Claude Opus 4.5 4.9% / 9.7; Qwen3-VL-32B-Instruct 11.8% / 7.7; Qwen3-VL-8B-Instruct 7.2% / 7.9; Qwen3-VL-235B 8.6% / 7.1; Qwen2.5-VL-7B 9.2% / 7.8; LLaMA-4-Maverick 1.0% / 10.2. A constant predictor that always answers 10 scores 9.9% / 8.5, and the supervised counter TransRAC trained on the same data scores 6.7% / 9.1. Off-by-one accuracy is not reported. All of these are older model generations than those on sale in December 2026. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Frame-rate ablation on Gemini 3 Flash (exact / MAE): 1 fps 17.4% / 5.4; 2 fps 36.8% / 4.0; 5 fps 42.1% / 2.9; 10 fps 40.5% / 3.5. Accuracy peaks at 5 fps and going from 1 to 5 fps multiplies exact accuracy by about 2.4. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Accuracy by true count (from the authors' training rollouts, 23,040 samples, not the benchmark itself): 31.1% for 1–5 reps, 9.0% for 6–10, 0.8% for 11–15, about 0% for 16–20. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Failure modes reported: mode collapse to "10" regardless of input; reading on-screen counters, timers or overlays instead of counting motion (1–2% of attempts for counts up to 10, rising to 29.4% for counts above 50); a learned shortcut of answering half the frame count. "Thinking" variants of Qwen3-VL did not consistently beat non-thinking variants (e.g. 8B: 5.3% vs 7.2%). — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Fine-tuning a 4B open model with reinforcement learning on counting raised it from 8.2–8.9% to 14.5% exact (MAE 8.9 → 5.7), still far below the best hosted model. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- The PushupBench authors note RepCount (clips averaging about 30 s) "has not been used to evaluate general-purpose VLMs", and that at 5 fps only 2.3% of RepCount samples have fewer than 3 frames per repetition versus 46.4% of OVR samples. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- A December 2026 preprint by an independent researcher reports that in a 7B video model per-window object presence can be linearly decoded at 93% while count read-out fails ("the signal is present but unread"), and cites concurrent work reaching the same conclusion for repetition counting; supplying explicit event timelines to the model raised accuracy on 18 real clips from 12 correct (detector timelines) to 17 correct (annotated timelines). Small-sample, single-author, not peer reviewed. — [Repairing Reappearance Counting in Video LLMs](https://arxiv.org/pdf/2611.09949)
- SVCBench (streaming video counting) reports the best model at 37.0 against a human score of 96.1. Figure taken from a search summary of the project page, not read in full. — [SVCBench](https://buaa-colalab.github.io/SVCBench/)
- A paper on periodic-activity counting reports VLMs "do poorly" on repeated movements and proposes using codec motion signals as an additional input. Read from a search summary only. — [Counting Beyond Frames](https://arxiv.org/pdf/2611.34657)

**Exercise recognition, form assessment and description**
- STG-AQA / Fit-o3 (arXiv 2612.01826, December 2026): 876 fitness clips (355 EgoExo-Fitness, 521 QEVD), 24 exercise categories, 175 test clips. Each model is given the clip, the exercise name, technique notes and up to 32 timestamped snapshots, and must judge pass/fail and localise the error in time and on the body. — [Fit-o3](https://arxiv.org/html/2612.01826)
- Zero-shot pass/fail accuracy: Gemini 4 Argon 76.2% (EgoExo-Fitness) and 80.0% (QEVD); GPT-6.1 Sol 82.5% and 81.0%. Open models were near chance: Qwen3.5-4B 52.4% / 46.7%, Qwen3.5-9B 49.5% (QEVD), TimeLens2-8B 61.9% / 60.0%. — [Fit-o3](https://arxiv.org/html/2612.01826)
- Localisation is weak even for hosted models: temporal IoU 47–70%, but joint spatio-temporal box IoU (mVIoU) only 5.5–8.9% on EgoExo-Fitness and 8.6–13.5% on QEVD; most zero-shot open models score 0.00. The paper states "precise localization of brief or subtle errors remains a challenge." — [Fit-o3](https://arxiv.org/html/2612.01826)
- Fine-tuning a 4B open model (Qwen3.5-4B) with evidence-first chain-of-thought supervision raised accuracy from 52.4% to 81.0% (EgoExo-Fitness) and from 46.7% to 98.1% (QEVD), i.e. matching or beating the hosted models on in-domain data. The fine-tuned model sampled video at 8 fps, up to 256 frames. Pose was used only to build annotations; the paper lists pose overlays as untested future work. — [Fit-o3](https://arxiv.org/html/2612.01826)
- QEVD (Qualcomm Exercise Videos Dataset, 2024) contains over 474 hours of fitness video for activity recognition and live coaching; zero-shot video-language models of that era performed poorly on the coaching task. — [QEVD paper](https://arxiv.org/pdf/2407.08101)

**Object counting, detection and spatial reasoning**
- Anthropic's own documentation says Claude gives "approximate counts" and may be inaccurate "especially with large numbers of small objects", that coordinates are approximate, and that it may err on images under 200 px. — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- An ICLR 2026 workshop paper reports GPT-5 at 15.6% accuracy (MAE 6.01) on synthetic object enumeration versus 72.5% for Gemini 3 Flash across 1–120 objects. Read from a search summary; older model generation. — [ICLR 2026 ICBINB workshop paper](https://openreview.net/pdf/c275e5dab0557af3516a5d7ec2b9f1d59903758c.pdf)
- Roboflow's November 2026 comparison lists frontier VLMs used as object detectors on its "Vision Evals" set: Gemini 4 Carbon 68.72 mAP@50 at 36.4 seconds per image; GPT-6.2 Astra 68.60 mAP@50 at 17.7 seconds per image. — [Roboflow: best zero-shot detection models](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)
- VideoZeroBench reports frontier models at 17% on its standard video QA and at most about 1% when correct spatio-temporal evidence must also be produced; Gemini 3 Pro reaches 32.0% temporal IoU. Read from a search summary. — [VideoZeroBench](https://arxiv.org/html/2604.01569)
- A December 2026 paper finds that some temporal benchmarks can be partly solved without real video understanding (shuffled-frame and timer-only baselines approach model scores on event-boundary tasks), a caution against trusting headline video-benchmark scores. Read from a search summary. — [Mind the Floor](https://arxiv.org/html/2612.11940)

**Effect of frame rate, resolution, and added structure**
- Frame rate: 1 → 5 fps took Gemini 3 Flash from 17.4% to 42.1% exact on rep counting; 10 fps was slightly worse than 5. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Resolution: Google recommends default/low video resolution for action recognition and `high` only for dense text or small details. — [Gemini media resolution docs](https://aistudio.google.com/docs/media-resolution.md.txt)
- Structured evidence: giving the reference error description and time interval raised spatial IoU from 15.95 to 40.31 in the Fit-o3 probe, and explicit event timelines made counting near-perfect in the reappearance-counting preprint. — [Fit-o3](https://arxiv.org/html/2612.01826); [Repairing Reappearance Counting](https://arxiv.org/pdf/2611.09949)
- Video-GRASP (December 2026), a tool-augmented VLM that can call a pose tool returning keyframes with skeletons, reports gains on body motion and repetition counting on RepCount-A; the only figure seen was a +1.8 gain for one variant. Read from a search summary. — [Video-GRASP](https://arxiv.org/html/2612.17699)

### Inferences
- Which model for which skill, on the evidence available: Gemini is clearly ahead on counting-type and native-video tasks (Gemini 3 generation: 40–42% vs 5–11% for GPT-5 and Claude 4.5). For coarse judgement and description of fitness clips, Gemini 4 and GPT-6.1 are roughly equal (76–83%). There is no fitness-specific evidence for Claude 5.x; its frames-only input and the Claude 4.5 results suggest it is a poor choice for counting and a reasonable one for reading a still image (plates, a contact sheet).
- A VLM should not be the primary rep counter. At 42% exact, even the best measured model would mis-log most sets of more than 10 reps. A pose/bar-path signal with peak detection is a counting mechanism; the VLM is not. The useful VLM roles are: naming the exercise, confirming equipment and load, describing the set, and flagging disagreement with the pose pipeline.
- The VLM works much better as a reader of structured evidence than as a perceiver of raw motion. Passing it the pose pipeline's output (candidate rep timestamps, a joint-angle or bar-height trace rendered as a small plot, keyframes at top and bottom of each rep) turns "count the motion" into "check this timeline", which is the regime where the cited work shows large gains.
- If a clip is sent for counting anyway, use about 5 fps and not 1 fps. A gym rep takes roughly 1–4 seconds, so 5 fps gives 5–20 frames per rep; 1 fps can give a single frame per rep.
- Crop out or mask on-screen timers, rep-counter displays and TV screens before sending clips, since models read them instead of counting.
- Fine-tuning a small open model on in-domain fitness data closed the gap to hosted models on pass/fail judgement (52% → 81–98%), which supports a "label with a hosted model, then train a local model" plan for classification-type tasks. It did not rescue counting (14.5% after fine-tuning).

### Gaps
- No published rep-counting evaluation of Gemini 4, GPT-6.x or Claude 5.x was found. The 42% ceiling is from Gemini 3 Flash; current models may be better, and only a pilot on the gym's own footage will tell.
- No numbers were found for general VLMs on RepCount, Countix or OVR (PushupBench says RepCount had not been used for general VLMs). TemporalBench, MotionBench, EgoSchema, MVBench and Video-MME scores for the current hosted generation were not retrieved in this session.
- No benchmark or study was found on reading barbell load from plate colours, sizes or printed numbers, nor on OCR of small text at camera distance in gyms. This must be tested directly. Standard competition bumper-plate colour coding would help a model, but many commercial gyms use all-black plates where only diameter, thickness and small printed numbers distinguish weights; this is unsourced domain knowledge, not a finding.
- No controlled study was found on whether drawing a skeleton overlay on frames improves hosted-VLM exercise recognition or counting; Fit-o3 lists it as future work.
- No zero-shot exercise-classification accuracy figure (e.g. squat vs deadlift vs Romanian deadlift) for current hosted models was found.
- Several findings in this section (SVCBench, VideoZeroBench, Mind the Floor, Counting Beyond Frames, Video-GRASP, the ICLR workshop paper) were read from search-result summaries, not full text.

## Key Question 3: Open models that can be self-hosted — capability, licence, size, throughput

### Takeaway
Commercially usable open weights exist for every role (Apache 2.0: Qwen3-VL, InternVL3.5, Molmo 2, SmolVLM2, SAM 2.1; MIT: V-JEPA 2, Florence-2), but zero-shot they are near chance on fitness judgement and no better than a constant guess at rep counting, so their value is as fine-tuned specialists or as feature extractors, not as drop-in replacements for a hosted model. Several attractive models are not cleanly commercial (VideoMAE v2 is CC-BY-NC; FastVLM uses Apple's research licence; SAM 3, PerceptionLM and Cosmos-Reason carry custom licences that need legal reading).

### Cited Findings

| Model | Licence on Hugging Face | Parameters | Notes relevant here | Source |
|---|---|---|---|---|
| Qwen3-VL-8B-Instruct | Apache 2.0 | 8.77B | Family: dense 2B/4B/8B/32B plus MoE 30B-A3B and 235B-A22B, each in Instruct and Thinking variants, all Apache 2.0 | [HF card](https://hf.co/Qwen/Qwen3-VL-8B-Instruct); [Qwen3-VL technical report](https://arxiv.org/pdf/2511.21631) |
| InternVL3.5-8B | Apache 2.0 | 8.53B | General image/video VLM | [HF card](https://hf.co/OpenGVLab/InternVL3_5-8B) |
| LLaVA-OneVision (qwen2-7b-ov) | Apache 2.0 tag | 8.03B | 2024 model; trained on LLaVA-OneVision-Data | [HF card](https://hf.co/lmms-lab/llava-onevision-qwen2-7b-ov) |
| Molmo2-8B | Apache 2.0 | 8.66B | Built on Qwen3-8B; training sets include video pointing and video tracking (Molmo2-VideoPoint, Molmo2-VideoTrack), so it can point at and follow objects in video | [HF card](https://hf.co/allenai/Molmo2-8B) |
| PaliGemma 2 (3B, 448 px) | Gemma terms, gated | 3.03B | Designed to be fine-tuned for detection/captioning tasks | [HF card](https://hf.co/google/paligemma2-3b-pt-448) |
| Gemma 3n E4B | Gemma terms, gated | 7.85B (as listed) | Tagged for image, audio and video input; built for on-device use | [HF card](https://hf.co/google/gemma-3n-E4B-it) |
| SmolVLM2-2.2B | Apache 2.0 | 2.25B | Small video-capable VLM | [HF card](https://hf.co/HuggingFaceTB/SmolVLM2-2.2B-Instruct) |
| Apple FastVLM-7B | `apple-amlr` (Apple research licence) | 7.76B | Fast vision encoder; licence tag is Apple's ML research licence | [HF card](https://hf.co/apple/FastVLM-7B) |
| NVIDIA Cosmos-Reason2-8B / 2B | "other" (custom), gated | 8.77B / 2.44B | Fine-tunes of Qwen3-VL-8B / 2B for physical-world video reasoning | [8B card](https://hf.co/nvidia/Cosmos-Reason2-8B); [2B card](https://hf.co/nvidia/Cosmos-Reason2-2B) |
| Meta Perception-LM-8B | "other" (custom), gated | 9.79B | Meta's open video-language model | [HF card](https://hf.co/facebook/Perception-LM-8B) |
| Meta Perception Encoder (PE-Core-L14-336) | Apache 2.0 | not listed | Image/video encoder for zero-shot classification and as a backbone | [HF card](https://hf.co/facebook/PE-Core-L14-336) |
| V-JEPA 2 (ViT-L, 64 frames, 256 px) | MIT | 326M | Self-supervised video encoder; tagged for video classification (needs a trained head) | [HF card](https://hf.co/facebook/vjepa2-vitl-fpc64-256) |
| InternVideo2 Stage2 1B | Apache 2.0 tag, gated | about 1B | Video foundation encoder | [HF card](https://hf.co/OpenGVLab/InternVideo2-Stage2_1B-224p-f4) |
| VideoMAE v2 Large | CC-BY-NC-4.0 | 304M | Non-commercial licence | [HF card](https://hf.co/OpenGVLab/VideoMAEv2-Large) |
| SAM 2.1 (hiera-large) | Apache 2.0 | 224M | Promptable video segmentation and tracking from a click or box | [HF card](https://hf.co/facebook/sam2.1-hiera-large) |
| SAM 3 | "other" (SAM License), gated | 848M–860M | Text-promptable concept segmentation plus video tracking | [HF card](https://hf.co/facebook/sam3); [GitHub](https://github.com/facebookresearch/sam3) |

- Licence commentary from secondary sources: Gemma terms permit commercial use subject to use restrictions and require passing the terms on to downstream recipients; Molmo 2 weights are Apache 2.0 but Ai2 notes training on third-party datasets with academic/non-commercial terms; LLaVA-style models inherit base-LLM and data terms; InternVL family is variously listed as Apache 2.0 or MIT depending on checkpoint. — [Roboflow Gemma licence page](https://roboflow.com/model-licenses/gemma); [cv-model-licenses registry](https://github.com/AayushCharde/cv-model-licenses); [Open model licences for commercial use, Aug 2026](https://intelligibberish.com/articles/open-model-licences-for-commercial-use/)
- Zero-shot quality on fitness tasks: Qwen3-VL 4B to 235B score 5–12% exact on PushupBench (constant-guess baseline 9.9%); Qwen3.5-2B/4B/9B score 47–52% on fitness pass/fail (chance about 50%). Fine-tuned Qwen3.5-4B reaches 81–98%. — [PushupBench](https://arxiv.org/html/2604.23407v1); [Fit-o3](https://arxiv.org/html/2612.01826)
- General video benchmarks for Qwen3-VL-8B as cited by a third-party roundup: Video-MME 71.4, MVBench 68.7, LongVideoBench 62.4, LVBench 58.0. Qwen3-VL-4B-Thinking: MotionBench 58.2, MVBench 65.75, PerceptionTest 72.57. — [Eden AI roundup](https://www.edenai.co/post/top-free-video-analysis-tools-apis-and-open-source-models); [PushupBench](https://arxiv.org/html/2604.23407v1)
- SAM 3: one model (848M parameters) with a detector and tracker sharing a vision encoder; reaches 75–80% of human performance on the SA-Co benchmark (270K concepts); video results include 30.3 cgF1 / 58.0 pHOTA on SA-V test. Requires a CUDA GPU; checkpoint access must be requested on Hugging Face. — [SAM 3 GitHub](https://github.com/facebookresearch/sam3)
- SAM 3 speed: Meta's figure is 30 ms per image with 100+ objects on an H200 GPU; real-time 30 fps video tracking needed 2 H200s for up to 10 objects, 4 for 28, 8 for 64. SAM 3.1 (27 March 2026, "Object Multiplex") processes tracked objects jointly for about a 7× speed-up at 128 objects on one H100. — [Roboflow SAM 3 overview](https://blog.roboflow.com/what-is-sam3/); [LearnOpenCV on SAM 3.1](https://learnopencv.com/sam-3-whats-new/)
- SAM 3 community measurements: 13 fps with visual prompts on an RTX Pro 6000 Blackwell; with text concept prompts 11 fps initially, slowing to 0.5 fps on longer clips. Ultralytics lists 984.79 ms per image in its own benchmark. — [SAM 3 eye-imaging study](https://arxiv.org/pdf/2603.17715); [Ultralytics SAM 3 docs](https://docs.ultralytics.com/models/sam-3)
- Jetson AGX Orin throughput (third-party benchmarks): Cosmos-Reason2-2B at Q8 on llama.cpp about 44–58 tokens/s for one 720p image (about 0.95 s response), dropping to about 16.5 tokens/s per stream with four cameras; Cosmos-Reason2-8B at Q4_K_M about 25 tokens/s for one camera and only meets a 3-second response target for a single camera; a 2B FP8 build on vLLM reached 177 tokens/s aggregate at concurrency 4 (58 single-stream, close to NVIDIA's own 59 tokens/s figure). — [OpenZeka Cosmos-Reason2-2B benchmark](https://whitepapers.openzeka.com/vlm-inference-benchmarks/cosmos-reason2-2b/jetson-agx-orin-32gb-developer-kit/q8-0-llama-cpp/); [OpenZeka 8B benchmark](https://whitepapers.openzeka.com/vlm-inference-benchmarks/cosmos-reason2-8b/jetson-agx-orin-32gb-developer-kit/q4-k-m-llama-cpp/); [CTAI Labs Orin write-up](https://ctailabs.ai/edge-ai-solutions/jetson-agx-orin-32gb-super-mode/)
- NVIDIA's Video Search and Summarization (VSS) blueprint is a reference architecture for video analytics agents combining VLMs such as Cosmos, LLMs such as Nemotron, retrieval, and NIM microservices; it lists Jetson AGX Orin, AGX Thor and Orin NX among supported systems. — [NVIDIA VSS blueprint on GitHub](https://github.com/NVIDIA-AI-Blueprints/video-search-and-summarization)

### Inferences
- Shortlist for a US commercial deployment with clean licences: Qwen3-VL (2B–8B) or InternVL3.5 as the local VLM; Molmo 2 where pointing/tracking output is wanted; SAM 2.1 for tracking a person or bar from a seed box; V-JEPA 2 or Perception Encoder as a frozen video backbone with a small trained exercise-classification head. Avoid VideoMAE v2 (non-commercial) and treat FastVLM, PerceptionLM, Cosmos-Reason and SAM 3 as "legal review first".
- Memory rule of thumb (not sourced): an 8–9B model needs roughly 17–18 GB in 16-bit precision and 6–8 GB at 4-bit, before video-token context; a 2B model fits comfortably on a Jetson Orin or a 12 GB consumer GPU. This matches the Jetson results above, where 2B models are usable for several streams and 8B for one.
- On a Jetson AGX Orin a 2B VLM returns a short answer for one frame in about one second. That is adequate for an occasional "what exercise / what equipment is this" query per set, not for dense per-frame analysis of several cameras.
- Since zero-shot open models are at chance on fitness judgement but a fine-tuned 4B model hits 81–98%, the realistic local path is distillation: collect labelled gym clips (labels from a hosted model plus human correction), then fine-tune a 2B–8B open model or train a head on a video encoder.
- SAM 3's text-prompted tracking is attractive for "barbell", "weight plate", "kettlebell" without training, but its measured speed outside Meta's data-centre GPUs (0.5–13 fps on a workstation card) makes it an offline labelling tool, not a live multi-camera tracker on a single consumer GPU.

### Gaps
- No official VRAM requirements were found for Qwen3-VL (a roundup notes the docs do not publish them), and no consumer-GPU (e.g. RTX 4090/5090) frames-per-second or clips-per-minute figures were found for Qwen3-VL, InternVL3.5, Molmo 2, PaliGemma 2, Gemma 3n, SmolVLM2, FastVLM, PerceptionLM, V-JEPA 2 or InternVideo2.
- The exact licence texts behind the "other" tags (SAM License, Cosmos-Reason2, Perception-LM) and Apple's `apple-amlr` were not read; commercial-use permission for these is unverified. From prior knowledge Apple's licence is research-only and PerceptionLM is under a FAIR research licence, but that was not confirmed in this session.
- Qwen3.5 appears in the Fit-o3 paper as a newer family; its licence and sizes were not checked.
- No benchmark numbers on fitness or counting tasks were found for InternVL3.5, Molmo 2, PaliGemma 2, Gemma 3n, SmolVLM2, FastVLM, PerceptionLM, Cosmos-Reason2, V-JEPA 2 or InternVideo2.
- NVIDIA VILA and LLaVA-Video were not researched individually.
- The Qwen3-VL video benchmark figures come from a third-party blog with inconsistent details and should be checked against the technical report.

## Key Question 4: Open-vocabulary detection / grounding for barbells, plates, dumbbells, kettlebells, sleds without training

### Takeaway
Open-vocabulary detectors are good enough to bootstrap labels but not to run production: on Roboflow's 100-dataset real-world benchmark the best zero-shot models score about 14–16 mAP, while a small fine-tuned detector scores 58–63 mAP at 2–17 ms per image. The permissively licensed options (Grounding DINO, OWLv2, Florence-2) are slow; the fast ones (YOLO-World, YOLOE) are GPL/AGPL.

### Cited Findings
- Zero-shot accuracy on RF100-VL (Roboflow's benchmark of 100 real-world datasets): Grounding DINO 15.7 mAP, SAM 3 15.2, OWLv2 13.6. Fine-tuned RF-DETR on the same benchmark: 57.7 mAP (Nano) to 63.2 (2XLarge) at 2.3–17.2 ms per image on an NVIDIA T4 with TensorRT FP16; RF-DETR is Apache 2.0. — [Roboflow: best zero-shot detection models, 9 Nov 2026](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)
- Grounding DINO: 52.5 AP zero-shot on COCO, 49.2 mAP on ODinW-13, 172M–341M parameters, Apache 2.0; recommended for phrase prompts and offline labelling, "not for video speed". — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models); [HF card, grounding-dino-base, Apache 2.0, 233M](https://hf.co/IDEA-Research/grounding-dino-base)
- OWLv2: 44.6% AP on LVIS rare classes; Apache 2.0; 438M parameters (large ensemble). Low confidence thresholds produce many overlapping boxes. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models); [HF card](https://hf.co/google/owlv2-large-patch14-ensemble)
- YOLO-World: 35.4 AP on LVIS at 52.0 FPS on a V100, about 13M parameters, GPL v3; best with short names of common objects. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)
- YOLOE: +3.5 AP over YOLO-Worldv2-S on LVIS with 1.4× faster inference; returns masks; text or visual prompts; AGPL 3.0, with commercial self-hosting sold as an enterprise licence. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)
- Florence-2: MIT licence, about 230M (base) to 777M (large) parameters, multi-task (detection, grounding, captioning, OCR) via prompts. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models); [HF card](https://hf.co/microsoft/Florence-2-large)
- SAM 3: custom Meta licence; returns boxes and masks from a text concept; rated "best all-around" by Roboflow; needs a GPU. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)
- Grounding DINO 1.5 Edge reports 36.2 AP zero-shot on LVIS-minival versus 32.9 for YOLO-World-L. A secondary 2026 guide attributes 55.4 AP COCO zero-shot to Grounding DINO 1.6 Pro. — [Grounding DINO 1.5 paper](https://arxiv.org/pdf/2405.10300); [Fora Soft 2026 guide](https://www.forasoft.com/learn/ai-for-video-engineering/articles-ai/open-vocabulary-detection-grounding-dino-florence-2-rtdetr-rfdetr)
- Out-of-domain behaviour: in an underground-mine personnel benchmark, zero-shot AP50 was 0.51 for Grounding DINO at 2.35 FPS, 0.43 for OWLv2 at 6.01 FPS, 0.34 for YOLO-World. An aerial-imagery study found Grounding DINO "collapses multiple nearby instances into a single high-confidence detection". — [Mine personnel benchmark, Sensors 2026](https://www.mdpi.com/1424-8220/26/17/5646); [Aerial OVD evaluation](https://arxiv.org/html/2601.22164)
- Frontier VLMs as detectors: Gemini 4 Carbon 68.72 and GPT-6.2 Astra 68.60 mAP@50 on Roboflow's Vision Evals, at 36.4 s and 17.7 s per image. — [Roboflow comparison](https://roboflow.com/blog/best-zero-shot-open-vocabulary-detection-models)

### Inferences
- The instance-merging failure reported for Grounding DINO is exactly the plate-counting case: several plates stacked on a sleeve are adjacent, near-identical, partly occluding objects. Expect a zero-shot detector to return "one plate stack", not N plates. Plate counting will need a detector trained on labelled plate stacks, or a side-on crop measured geometrically (stack width and diameter), or a VLM reading a tight high-resolution crop.
- The practical recipe is the one Roboflow recommends: use SAM 3, Grounding DINO or a frontier VLM offline to pre-label a few thousand frames of the gym's own equipment, correct them by hand, and train RF-DETR (Apache 2.0) or a similar small detector for live use.
- Licence filter for a commercial product: Grounding DINO (original), OWLv2, Florence-2 and RF-DETR are safe; YOLO-World (GPL) and YOLOE (AGPL) force either open-sourcing linked code or buying a licence; SAM 3 needs its custom licence read.
- Frontier VLMs detect well (about 69 mAP@50) but at 18–36 seconds per image they are labelling tools, not runtime detectors.

### Gaps
- No evaluation of any of these models on gym equipment classes (barbell, plates, dumbbells, kettlebells, sleds) was found.
- Whether Grounding DINO 1.5/1.6 weights are openly downloadable, and under what licence, was not verified; the Roboflow article does not cover them, and from prior knowledge the Pro versions were API-only at release.
- Florence-2 and YOLOE absolute zero-shot AP figures were not found in primary sources.
- Speed figures come from different GPUs (V100, T4, workstation cards) and are not comparable; nothing was found for Jetson AGX Orin.

## Key Question 5: Practical hybrid designs and known failure modes

### Takeaway
The pattern supported by the evidence is: a cheap always-on pose/detector pipeline segments sets and counts reps; a hosted VLM is called once per set on a short clip or keyframe sheet, with the pipeline's own numbers in the prompt, to name the exercise, read the load and flag disagreement; and the VLM's labels (human-corrected) are used to train small local models that progressively replace it. Documented failure modes are miscounting above about 10 reps, defaulting to "10", reading on-screen timers, and weak localisation.

### Cited Findings
- Roboflow documents the distillation workflow end to end: a VLM (Gemini) labels images, a person corrects them, and a small detector (RF-DETR) is trained to run next to the camera. — [Roboflow: distill a VLM into an object detection model](https://roboflow.com/blog/distill-a-vlm-into-object-detection-model)
- VLM-generated labels can train usable small pose models: one preprint reports a distilled pose model trained with no manual clicks that outperformed its VLM teacher on a mouse-behaviour task; another finds pose models trained on raw VLM keypoint labels match human-label models for paw tracking, with the largest gap at fine extremities. — [Pose Is Not All You Need (Annolid)](https://arxiv.org/html/2612.20160v1); [VLMs as zero-shot annotators for animal pose](https://arxiv.org/pdf/2612.13460)
- Large-scale precedent: Google researchers distilled video-language models by pseudo-labelling millions of videos. — [Distilling Vision-Language Models on Millions of Videos](https://arxiv.org/pdf/2401.06129)
- In-domain fine-tuning of a 4B open model on fitness clips lifted pass/fail accuracy from about 50% to 81–98%, with evidence-first ("what, when, where, then verdict") output ordering credited for the gain. — [Fit-o3](https://arxiv.org/html/2612.01826)
- Supplying the model with structured evidence (reference description, time interval, event timeline) substantially improves localisation and counting. — [Fit-o3](https://arxiv.org/html/2612.01826); [Repairing Reappearance Counting](https://arxiv.org/pdf/2611.09949)
- Typical open-source gym projects count reps with pose keypoints and joint-angle thresholds (MediaPipe or YOLO pose), keeping counting separate from any VLM step; one project fits per-repetition metrics from YOLO pose and takes rep counts from a separate tracker. — [gym-rep-counter-pose-estimation](https://github.com/Aamina04/gym-rep-counter-pose-estimation); [Posture analysis with CV model + VLM](https://github.com/Arkibba10/Posture_Analysis_using_ComputerVisionModel_VLM)
- Supervised pose-based counters are an established research line on RepCount (PoseRAC and successors). — [PoseRAC](https://arxiv.org/pdf/2303.08450)
- Failure modes with numbers: exact-count accuracy near 0% above 15 reps; constant "10" answers; on-screen text exploitation up to 29% for long sets; "half the frame count" shortcut; reasoning modes not reliably helping. — [PushupBench](https://arxiv.org/html/2604.23407v1)
- Gemini supports clipping a stored video by time offsets and bills only the clipped interval, and OpenAI's `video_read` takes a time range and crop, so "send only the set" can be done server-side from one uploaded file. — [Gemini video understanding docs](https://aistudio.google.com/docs/video-understanding); [OpenAI video understanding guide](https://developers.openai.com/api/docs/guides/tools-video-understanding)
- Structured outputs (and strict tool schemas) are available on Claude; only the JSON schema is cached, for up to 24 hours since last use, and Anthropic warns not to put protected personal information in schema definitions. — [Claude API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)

### Inferences
- Recommended division of labour:
  1. On-site, always on: person detection and tracking, pose estimation, a trained equipment detector. Outputs set boundaries, rep timestamps, bar path, rest times. No cloud cost, no footage leaves the building.
  2. Per set, cloud or local VLM: one request with a cropped, person-centred clip at about 5 fps (or 8–16 keyframes at rep extremes tiled into one or two contact sheets) plus the pipeline's draft ("pose pipeline says 8 reps of a barbell squat-like movement, bar loaded both sides"). Ask for exercise name from a fixed list, visible plates per side with colours/sizes, a one-line description, and an "agree / disagree / cannot tell" verdict on the draft count. Return strict JSON.
  3. Member confirmation in the app for anything the two systems disagree on. Those corrections become training labels.
  4. Periodic distillation: fine-tune a small open VLM or classifier head on accumulated confirmed labels to take over step 2 locally.
- Cost of step 2 on Gemini small/mid tiers is about $4–$20 per 1,000 sets (Key Question 1), so the VLM bill scales with sets performed, not with camera-hours.
- A separate high-resolution still crop of the bar end, taken when the bar is racked and stationary, is a better input for load reading than video frames: one 1,120-token Gemini image or one Claude image of about 1,300–2,700 tokens, sent once per set or only when the load changes.
- Force enumerated answers (exercise from a closed list, plate weights from the gym's actual inventory) and require a "cannot determine" option, since the measured tendency is to guess a plausible default.
- Never ask the VLM to identify the member. Identity should come from the check-in and tracking pipeline and be attached to the VLM result afterwards by track ID; this also keeps the request within vendor policies (Key Question 6).

### Gaps
- No practitioner write-up was found describing this exact pipeline (pose-cut clips or contact sheets sent to a VLM for gym set labelling), and no measurement of contact sheets versus clips for exercise recognition. The design above is an inference from adjacent evidence.
- No published accuracy for "VLM as verifier of a pose pipeline's rep count" was found.
- Twelve Labs and NVIDIA VSS engineering write-ups were not read in detail.

## Key Question 6: Privacy and compliance facts for sending footage of identifiable members to a cloud API

### Takeaway
All three vendors' paid APIs exclude customer content from training by default but keep it for a period (OpenAI up to 30 days, Gemini 55 days, Anthropic standard 30 days), zero-retention is by approval only and excludes batch and file-storage features, and all three usage policies restrict biometric use: Google bars biometrics "without legally-required consent" and tracking people without consent, OpenAI bars non-consensual face databases and biometric classification, and Anthropic names facial recognition and consent-less tracking and its models refuse to name people in images. Exercise analysis of consenting members is not itself barred, but face-matching for check-in should stay on local infrastructure.

### Cited Findings

**OpenAI**
- API data is not used to train or improve models unless the customer opts in. Abuse-monitoring logs are kept up to 30 days by default. — [OpenAI: your data](https://developers.openai.com/api/docs/guides/your-data)
- Zero Data Retention (ZDR) and Modified Abuse Monitoring exclude customer content from those logs but require prior approval from OpenAI (contact sales) and additional requirements. Files and Batches are not ZDR-eligible: files persist until deleted, batches until deleted, with 30-day abuse logs. — [OpenAI: your data](https://developers.openai.com/api/docs/guides/your-data)
- Video understanding: hosted processing uses a temporary copy of the upload; under ZDR it is deleted after each read, but the Files API keeps the original until it is deleted or expires. — [OpenAI video understanding guide](https://developers.openai.com/api/docs/guides/tools-video-understanding)
- Image and file inputs are scanned for child sexual abuse material on submission, and flagged content is kept for manual review even under ZDR. — [OpenAI: your data](https://developers.openai.com/api/docs/guides/your-data)
- Usage policies (effective 17 December 2026) prohibit "facial recognition databases without data subject consent", "real-time remote biometric identification in public spaces", "evaluation or classification of individuals based on their social behavior, personal traits, or biometric data", "inference regarding an individual's emotions in the workplace and educational settings", and attempts to "aggregate, monitor, profile, or distribute individuals' private or sensitive information without their authorization". — [OpenAI usage policies](https://openai.com/policies/usage-policies/)

**Google Gemini API**
- Paid-tier content is "not used to improve our products"; free-tier content is. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Google retains prompts, context and outputs for 55 days for abuse monitoring on the Gemini Developer API. Developer logs default to a 55-day maximum and can be set to 7, 14, 28 or 55 days. — [Gemini API abuse monitoring](https://ai.google.dev/gemini-api/docs/usage-policies); [Gemini API data logging](https://ai.google.dev/gemini-api/docs/logs-policy)
- For "guaranteed zero data retention or enterprise data processing agreements", Google's docs direct customers to Vertex AI; the Developer API mentions approved ZDR exceptions per project. — [Gemini API zero data retention](https://ai.google.dev/gemini-api/docs/zdr)
- Google's Generative AI Prohibited Use Policy (last modified 17 December 2024) prohibits "using personal data or biometrics without legally-required consent" and content that "tracks or monitors people without their consent". It does not mention facial recognition by name. — [Google Generative AI Prohibited Use Policy](https://policies.google.com/terms/generative-ai/use-policy)
- A secondary source says that since 26 October 2026 new paid Gemini API projects log Generate Content requests by default for 55 days, separately from abuse monitoring. Not confirmed against Google's page. — [Nodion ZDR explainer](https://www.nodion.com/en/blog/2610-zero-data-retention-llm-api/)

**Anthropic**
- Retained data "is never used for model training without your express permission". Standard API retention is 30 days; three special arrangements exist (legacy ZDR, HIPAA readiness, Enterprise Frontier Safeguards ZDR in beta). — [Claude API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- "Covered Models" require 30-day retention unless the organisation specifically qualifies: Claude Fable 5.2 / 5.1 / 5, Claude Mythos 5.2 / 5.1 / 5, and Claude Opus 5.6. Sonnet 5.6 and Haiku 5.5 are not on that list. — [Claude API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- Not eligible for ZDR: Batch processing (29-day retention) and the Files API (kept until deleted or expired). Prompt caching is eligible (prompts and outputs not stored). — [Claude API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- Even with ZDR, content flagged by automated trust-and-safety systems may be retained for up to 2 years. — [Claude API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- ZDR is enabled per organisation by the account team and does not extend automatically to other organisations. — [Anthropic privacy centre: ZDR scope](https://privacy.claude.com/en/articles/8956058-i-have-a-zero-data-retention-agreement-with-anthropic-what-products-does-it-apply-to)
- Usage Policy (effective 8 December 2026) lists as not permitted: using products "for facial recognition" in the surveillance/law-enforcement section; "biometric categorization system[s] for categorizing people based on their biometric data"; "emotional recognition systems"; to "target or track a person or their property without that person's consent"; and treats "biometric or neural data (including facial recognition)" as sensitive under its privacy standard. — [Anthropic Usage Policy](https://www.anthropic.com/legal/aup)
- Claude "cannot be used to name people in images and refuses to do so". — [Claude vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- US-only inference is available (`inference_geo: "us"`) at a 1.1× price multiplier. — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)

### Inferences
- With signed member consent, sending a clip and asking "what exercise is this and how many plates are on the bar" is activity analysis, not biometric identification, and fits within all three policies as quoted. Asking a hosted model "which member is this" or to match a face to an enrolment photo does not, and Claude will refuse outright. Face-matching should run on a local model, with only an anonymous track ID attached to clips sent to the cloud.
- "Without that person's consent" is the common hinge in the Google and Anthropic tracking clauses, so non-members who appear in frame (guests, staff, other members who declined) are the exposure. Cropping each clip to the consenting member's tracked bounding box and blurring other people before upload reduces both the policy and the state-privacy-law exposure.
- Default retention means identifiable footage sits on a vendor's servers for 30–55 days. Zero retention requires a sales conversation with every vendor, and the cheapest route (batch) is excluded from ZDR on OpenAI and Anthropic. A small gym business should assume standard retention applies and write its consent form accordingly, or keep video on-site and send only derived data (pose traces, cropped equipment stills without faces).
- Blurring or cropping out faces before upload costs nothing in exercise-recognition terms and removes most of the biometric-data question from the cloud leg.
- Vendor choice interacts with privacy: on Anthropic, the cheaper models (Sonnet 5.6, Haiku 5.5) are the ones available under ZDR without special qualification; on Google, firm ZDR means Vertex AI rather than the Gemini Developer API, with separate pricing not researched here.

### Gaps
- State biometric-privacy law (e.g. Illinois BIPA, Texas CUBI, Washington's My Health My Data Act) was outside this assignment and was not researched; the gym's state is still unspecified.
- Vertex AI pricing and retention terms for Gemini, and Azure/Bedrock equivalents for OpenAI and Claude, were not retrieved.
- OpenAI's developer-facing "service terms" wording on biometric identification was seen only as a forum quotation and is not relied on here.
- Whether any vendor considers gait or body-shape re-identification across cameras to be "biometric" under its policy is not addressed in the policy text read.
- The secondary claim about new default request logging on paid Gemini projects from 26 October 2026 needs checking against Google's logs policy page.
