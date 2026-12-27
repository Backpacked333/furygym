# Exercise recognition, repetition counting, set/rest segmentation and load estimation from fixed gym cameras (state as of late December 2026)

Reading guide for the report writer:

- Research date: 2026-12-27. Every number carries the year of its source.
- Verification tags used below:
  - **[full text]** = I read the number in the paper, rulebook or specification itself.
  - **[abstract]** = I read only the abstract or the project page.
  - **[search summary]** = the number comes from a search-engine summary of the page and I did not open the page. Treat as unverified.
  - **[vendor claim]** = marketing statement with no published method or test data.
- "MAE" in repetition-counting papers is almost always *normalised* error (|predicted − true| / true, averaged over videos), not an error in reps. "OBO" = share of videos where the count is within ±1 of truth. "OBZ"/"Exact" = share of videos where the count is exactly right.
- Nearly every benchmark below is single-person, trimmed, internet or phone footage. Only GymCam (2018) was measured on a real, shared gym floor with several people in view. This is stated per finding.

---

## 1. Repetition counting: leading methods, their errors, and how simple joint-angle or signal-processing counters compare

### Takeaway
The best published video counters (ESCounts 2024, CountLLM 2025) get the count within ±1 on roughly 56–64% of RepCount test videos and exactly right on only about a quarter to two fifths of clips, and general video-language models are clearly worse than these specialists, collapsing above about 13 reps. Per-exercise pose state machines report 95–99% in their own single-person, front-facing tests, but no source compares them with learned counters on the same crowded-gym footage, so the realistic choice for a prototype is a per-exercise keypoint signal counter with a learned counter as a cross-check, plus member confirmation.

### Cited Findings

**Benchmarks and what they contain**
- RepCount (introduced with TransRAC, CVPR 2022) has 1,451 videos with about 20,000 fine-grained cycle annotations, and deliberately includes long videos with interruptions and inconsistent repetitions. [abstract] — [TransRAC, arXiv 2204.01018](https://arxiv.org/abs/2204.01018)
- RepCount-A videos can contain gaps between repetitions, which is what distinguishes it from Countix and UCFRep. [full text] — [A Short Note on Evaluating RepNet, arXiv 2411.08878](https://arxiv.org/abs/2411.08878)
- Countix (2020) was built from Kinetics (YouTube) clips and is about 90 times larger than earlier counting sets. [abstract] — [RepNet, arXiv 2006.15418](https://arxiv.org/abs/2006.15418)
- OVR (2024) annotates over 72,000 videos from Kinetics and Ego4D with the number of repetitions, the start and end time of the repetitions, and a free-text description of what repeats. Its baseline, OVRCounter, handles videos up to 320 frames. [abstract] — [OVR, arXiv 2407.17085](https://arxiv.org/abs/2407.17085)
- RepCount-pose (2023) covers only 8 action classes (bench press, front raise, jumping jack, pommel horse, sit-up, squat, pull-up, push-up), with 487 training videos and 151 test videos. [full text] — [PoseRAC, arXiv 2303.08450](https://arxiv.org/abs/2303.08450)
- Fitness-AQA (ECCV 2022) is a form-error dataset for three barbell exercises (back squat, barbell row, overhead press), not a counting benchmark. Its authors state that off-the-shelf pose estimators struggle on gym video because of camera angles, occlusion from gym equipment, illumination and clothing. [abstract] — [Fitness-AQA, arXiv 2202.14019](https://arxiv.org/abs/2202.14019)

**Published accuracy of video-level counters (all single-clip, internet-video benchmarks)**

| Method (year) | Encoder | RepCount MAE / OBO | UCFRep MAE / OBO | Countix MAE / OBO |
|---|---|---|---|---|
| TransRAC (2022) | Video Swin | 0.443 / 0.291 | 0.441 / 0.430 | not reported |
| MFL (2024) | ResNeXt3D-101 | 0.384 / 0.386 | 0.388 / 0.510 | not reported |
| ESCounts (2024) | VideoMAE ViT-B | 0.213 / 0.563 | 0.216 / 0.704 | 0.276 / 0.673 |
| CountLLM (2025) | Video Swin | 0.209 / 0.552 | 0.153 / 0.802 | 0.246 / 0.706 |
| CountLLM (2025) | VideoMAE | 0.162 / 0.639 | 0.116 / 0.839 | 0.215 / 0.801 |

- Table values as reported in the CountLLM paper (CVPR 2025). [full text] — [CountLLM, arXiv 2503.17690](https://arxiv.org/html/2503.17690v2)
- ESCounts (ACCV 2024) also reports exact-count accuracy: on RepCount it is exactly right on 24.5% of test videos (OBZ 0.245, RMSE 4.455), against 8.5% for TransRAC (RMSE 9.130). On Countix its OBZ is 0.319 and on UCFRep 0.381. [full text] — [ESCounts, arXiv 2403.18074](https://arxiv.org/abs/2403.18074)
- On RepCount-A's open-set split, where test action classes are not seen in training, ESCounts drops to MAE 0.436 / OBO 0.519 and TransRAC to 0.625 / 0.204. [full text] — [ESCounts, arXiv 2403.18074](https://arxiv.org/abs/2403.18074)
- Cross-dataset transfer (trained on RepCount, tested elsewhere): CountLLM reaches 0.139 / 0.816 on UCFRep and 0.281 / 0.730 on Countix; ESCounts reaches 0.317 / 0.571 and 0.374 / 0.521. On OVR-Kinetics, CountLLM reports 0.26 / 0.65 against OVRCounter's 0.39 / 0.59. [full text] — [CountLLM, arXiv 2503.17690](https://arxiv.org/html/2503.17690v2)
- CountLLM uses a Vicuna-7B language model, 32-frame test clips, and was trained on 8 NVIDIA A100 GPUs; its authors list the LLM's compute demand as a limitation. [full text] — [CountLLM, arXiv 2503.17690](https://arxiv.org/html/2503.17690v2)
- The widely copied RepNet row (MAE 0.995, OBO 0.013 on RepCount) comes from a modified RepNet inside the TransRAC code. RepNet's authors re-evaluated the original 2020 checkpoint in November 2024 and report 0.3308 / 0.5329 on RepCount-A without any training on it and at 112×112 resolution, 0.2088 / 0.7333 on UCFRep, and 0.3083 / 0.7047 on Countix. In the same table ESCounts is listed at 0.245 / 0.563 on RepCount-A. [full text] — [A Short Note on Evaluating RepNet, arXiv 2411.08878](https://arxiv.org/abs/2411.08878)
- The same note records that papers use different values of the MAE smoothing constant (0.1 in the TransRAC and ESCounts code), so MAE values are not strictly comparable across papers. [full text] — [A Short Note on Evaluating RepNet, arXiv 2411.08878](https://arxiv.org/abs/2411.08878)
- 2026 results I could not open (publisher page returned 403): a self-supervised period-adaptive method reports 0.129 MAE / 0.842 OBO on RepCount, and D2-STX reports 0.297 / 0.643 for RepCount-A→UCFRep and 0.359 / 0.605 for RepCount-A→Countix. [search summary] — [Gao et al., CVPR 2026 open access](https://openaccess.thecvf.com/content/CVPR2026F/html/Gao_Count_What_Repeats_Period-Adaptive_Multi-Scale_Consistency_for_Self-Supervised_Repetitive_Action_CVPRF_2026_paper.html); [D2-STX, CVPR 2026 open access](https://openaccess.thecvf.com/content/CVPR2026F/papers/Wang_D2-STX_Decoupling_Spatial-Temporal_Cross-Attention_for_Dual-branch_Repetitive_Action_Counting_CVPRF_2026_paper.pdf)

**Pose-based learned counters**
- PoseRAC (2023) counts from BlazePose keypoints by detecting two "salient poses" per action. On RepCount-pose it reports MAE 0.236 / OBO 0.560 at about 20 ms per frame, against TransRAC's 0.443 / 0.291 at 200 ms. Swapping BlazePose for ViTPose made it worse (0.305 / 0.463). It needs two hand-defined salient poses per exercise class. [full text] — [PoseRAC, arXiv 2303.08450](https://arxiv.org/abs/2303.08450)
- Adding averaged joint angles to PoseRAC's landmarks improved it to MAE 0.211 / OBO 0.599 on RepCount (2023). [full text] — [Joint-based PoseRAC, arXiv 2308.08632](https://arxiv.org/html/2308.08632v2)
- LiFT (June 2025), a skeleton-to-language model trained on a combined dataset of more than 1,900 exercise names, reports 85.3% OBO overall from RGB-derived skeletons. Per dataset, OBO is 0.979 on MM-Fit, 0.997 on Fit3D (every subject does exactly 5 reps, which the authors say inflates the score), 0.779 on InfiniteRep and 0.593 on RepCount. The authors note OBO falls as the rep count rises and results above 10 reps are unreliable. [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)
- LiFT's authors attribute the poor RepCount result to the data: edited videos with changing camera angles, multiple subjects in frame, and many exercise variants inside one class. [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)

**General video-language models as counters**
- RepProbe (October 2026) tests counting on about 42,000 clips cut to contain exactly 1 to 20 repetitions. On the real-video part, the specialist ESCounts has a mean error of 1.07 reps, 41.9% exact and 77.5% within ±1; RepNet has 2.20 reps, 21.7% exact and 53.0% within ±1. [full text] — [RepProbe, arXiv 2610.18844](https://arxiv.org/abs/2610.18844)
- In the same test, the best open video-language model (Cosmos-Reason2-8B) has a mean error of 2.89 reps, 17.5% exact and 47.5% within ±1; Qwen3-VL-8B has 5.02 reps, 12.9% and 35.0%; Video-R1-7B, VideoChat-R1.5-7B, LongVILA-R1-7B, InternVL3.5-8B and LLaVA-OneVision-7B are all below 20% within ±1. [full text] — [RepProbe, arXiv 2610.18844](https://arxiv.org/abs/2610.18844)
- For clips with 14–20 reps, ESCounts stays at 65.6% within ±1 while every general model is at or below 22.2%. The models' answers cluster on a preferred number ("fifteen" for Qwen3-VL, "eighteen" for Cosmos-Reason2) even though a linear probe on their internal features decodes the count better than their own answer. Raising frame coverage from one to eight frames per cycle cuts Cosmos-Reason2's error at 20 reps from 14.00 to 4.57 but does not remove the collapse. [full text] — [RepProbe, arXiv 2610.18844](https://arxiv.org/abs/2610.18844)
- RepProbe tested only open-weight models of about 7–8 billion parameters; it reports no numbers for the large proprietary models. [full text] — [RepProbe, arXiv 2610.18844](https://arxiv.org/abs/2610.18844)
- CountLLM's authors state qualitatively that VideoChat2, GPT-4V and VideoChatGPT count unreliably. [full text] — [CountLLM, arXiv 2503.17690](https://arxiv.org/html/2503.17690v2)

**Joint-angle state machines and signal processing**
- Pūioio (2023) is a phone app that chains pose estimation, thresholding, optical flow, a state machine and a counter. For squats, push-ups and pull-ups it reports 98.89% accuracy in live tests and up to 98.85% on pre-recorded videos. Single person, phone camera. [abstract] — [Pūioio, arXiv 2308.02420](https://arxiv.org/abs/2308.02420)
- A 2025 resistance-training study extracted joint-angle trajectories with five pose models and one signal-processing framework from 303 recordings of 26 participants doing eight upper-body exercises, and derived per-rep range of motion and duration. [abstract] — [AI Pose Analysis, arXiv 2510.20012](https://arxiv.org/abs/2510.20012)
- That study is described as validating each rep with a minimum range-of-motion threshold, plausible duration bounds and a concentric-to-eccentric timing check. [search summary] — [AI Pose Analysis, arXiv 2510.20012](https://arxiv.org/pdf/2510.20012)
- A review table in a movement-description-language paper lists 95–100% rep-counting accuracy for pose-angle threshold rules and 91–99% for CNN/LSTM counters, but the rows come from different papers and datasets, and it notes that threshold rules need manual tuning and depend on pose quality. [search summary] — [Movement Description Language, PMC13204307](https://pmc.ncbi.nlm.nih.gov/articles/PMC13204307/)
- Qualcomm researchers (2023) report that end-to-end learning on raw pixels can match pose-pipeline recognition on their fitness dataset and can support real-time rep counting. [abstract] — [Is end-to-end learning enough for fitness activity recognition?, arXiv 2305.08191](https://arxiv.org/abs/2305.08191)

**Real shared-gym measurement**
- GymCam (2018) used a single camera in a university varsity gym with several people training at once and counted repetitions to within ±1.7 on average. [abstract] (From my background knowledge, not re-verified in this session: it detects periodic motion in the scene rather than estimating each person's pose.) — [GymCam project page](https://karan-ahuja.com/gymcam.html)

**Licences**
- RepCount is described by a Hugging Face mirror as released for academic use. [search summary] — [lmms-lab-eval/repcount README](https://huggingface.co/datasets/lmms-lab-eval/repcount/blob/main/README.md)
- The LiFT paper itself is published under CC BY-NC-ND 4.0. [full text, PDF metadata] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)

### Inferences
- A set of 5–12 strict reps of a known exercise is the easy end of the counting problem; benchmark errors are dominated by long, messy internet videos. But a wall camera in a crowded gym adds partial occlusion, oblique views and small subjects, which no benchmark above measures. Expect the published ~56–64% OBO figures to be neither a floor nor a ceiling for this product.
- The strongest evidence-based design is: once the exercise is known, pick one or two driving signals for it (for example hip height for squats, wrist height for presses, elbow angle for curls), smooth, and count with a two-threshold state machine plus range-of-motion and duration checks. This is what the phone apps do and it is the only family with reported accuracy above 95%, though only in clean single-person conditions.
- A learned class-agnostic counter (RepNet's released checkpoint, or ESCounts) is a useful second opinion on the person crop: when the two counts disagree, mark the set as low-confidence and ask the member to confirm.
- A general video-language model should not be the counter. The RepProbe result (at most 22% within ±1 above 13 reps for open models) and the fact that specialists beat them at every count range make this clear. Its better role is naming the exercise or resolving ambiguity.
- For a member-facing log, "exact" matters more than "within ±1". The best specialist is exact on about 42% of clean 1–20 rep clips, so the product should present counts as editable drafts.

### Gaps
- No source measures any counter on multi-person footage from fixed wall cameras in a strength gym since GymCam (2018). The realistic accuracy must be measured on the pilot gym's own footage.
- No head-to-head comparison of a joint-angle state machine against RepNet/ESCounts/CountLLM on the same videos was found.
- No rep-counting numbers for large proprietary video-language models (for example the 2026 GPT, Gemini, Claude releases) were found; RepProbe covers only ~8B open models.
- The two CVPR 2026 results could not be opened (403), so their settings, venue track and code availability are unverified.
- Licence terms for Countix, UCFRep and OVR annotations were not confirmed. All three derive from YouTube/Kinetics or Ego4D videos, so commercial training use needs a legal check.
- PoseRAC's 20 ms figure: I could not confirm whether pose-estimation time is included.

---

## 2. Exercise recognition: skeleton models, video models, fitness datasets, how many classes are realistic, and the value of a short candidate list

### Takeaway
Skeleton classifiers reach 97–99% on 60 fitness classes with clean motion-capture skeletons but drop to 70–82% when the skeletons come from ordinary video, and open-vocabulary recognition over about 1,900 exercise names sits around 76%. The only real shared-gym result is 93.6% across the 5 most common exercise types (2018), so a few dozen classes narrowed by the day's programme is realistic and hundreds of free-form classes is not.

### Cited Findings

**Skeleton-based recognition on fitness data**
- FLAG3D (CVPR 2023) has 180,000 sequences of 60 fitness activity categories with motion-capture 3D pose, rendered video and phone video in natural environments. [abstract] — [FLAG3D, arXiv 2212.04638](https://arxiv.org/abs/2212.04638)
- On FLAG3D with motion-capture 3D skeletons (in-domain: 7 subjects train, 3 test), top-1 accuracy is 97.8% for ST-GCN, 98.6% for 2s-AGCN, 97.7% for MS-G3D and 97.5% for CTR-GCN. With 2D skeletons extracted from rendered and real-world video (out-of-domain), the same models fall to 69.9%, 81.6%, 73.6% and 77.2%; PoseC3D scores 79.9%. [full text] — [FLAG3D, arXiv 2212.04638](https://arxiv.org/abs/2212.04638)
- FLAG3D's authors show the errors concentrate in look-alike categories, for example several bent-over dumbbell and resistance-band movements. [full text] — [FLAG3D, arXiv 2212.04638](https://arxiv.org/abs/2212.04638)
- For reference on general benchmarks, the FLAG3D paper cites PoseC3D at 96.6% on NTU RGB+D 60 and 89.6% on NTU RGB+D 120, and 95.4% on FineGym (gymnastics). [full text] — [FLAG3D, arXiv 2212.04638](https://arxiv.org/abs/2212.04638)
- FLAG3D data is obtained by having an advisor or organisation representative sign a licence agreement and emailing it to the authors. [full text of project page] — [FLAG3D project page](https://andytang15.github.io/FLAG3D/)
- SkateFormer (ECCV 2024) is a transformer skeleton model that partitions joints and frames by relation type and reports state-of-the-art results on general skeleton benchmarks. [abstract] — [SkateFormer, arXiv 2403.09508](https://arxiv.org/abs/2403.09508)

**Open-vocabulary and large-class recognition**
- LiFT (June 2025) reports 76.5% exercise detection accuracy from RGB-derived skeletons across a vocabulary built from more than 1,900 exercise names (471 word classes), scored with partial credit for matching words. [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)
- LiFT's detection score by dataset: 98.77% on UCO, 73.66% on MM-Fit (10 exercises), 73.09% on Fit3D (47 exercises), 69.75% on InfiniteRep and 60.78% on RepCount. Fine-tuning only on Fit3D (1,246 training examples) lifts Fit3D to 89%. [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)
- Zero-shot transfer is poor: 20.8% on KIMORE and 16.7% on UI-PRMD (rehabilitation movements), rising to 49.7% with 40 examples and 74.5% with 200 examples on UI-PRMD. [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)
- LiFT's reported failure cases include labelling a deadlift as a "row" because the lifter picked the bar off the floor in a row-like way, and low overlap on unusual names such as "sumo squat pulse". [full text] — [LiFT, arXiv 2506.06480](https://arxiv.org/abs/2506.06480)

**Real gym, multiple people**
- GymCam (2018), single camera in a varsity gym: 84.6% accuracy separating exercise from other activity, 93.6% accuracy recognising the exercise type among the 5 most common types, and reps within ±1.7. [abstract] — [GymCam project page](https://karan-ahuja.com/gymcam.html)
- A secondary write-up of the same paper gives 92.6% for recognition and 99.6% for a detection stage, so figures differ slightly between versions. [search summary] — [GymCam, CORE copy of the paper](https://core.ac.uk/download/188193569.pdf)

**Video foundation models and vision-language models**
- V-JEPA 2 (June 2025) reports 77.3% top-1 on Something-Something v2 after pre-training on over 1 million hours of video. No fitness-specific result is given. [abstract] — [V-JEPA 2, arXiv 2506.09985](https://arxiv.org/abs/2506.09985)
- InternVideo2 (ECCV 2024) scales a video encoder to 6 billion parameters and reports state-of-the-art results across more than 60 video and audio tasks. No fitness-specific result is given. [abstract] — [InternVideo2, arXiv 2403.15377](https://arxiv.org/abs/2403.15377)
- Qualcomm's QEVD fitness-coaching benchmark (NeurIPS Datasets and Benchmarks 2024) found that existing vision-language models are limited at recognising exercise actions, spotting mistakes and giving timely feedback. [abstract] — [QEVD, arXiv 2407.08101](https://arxiv.org/abs/2407.08101)
- FitAQA (August 2026, accepted to AAAI 2027) covers 2,219 videos and 30 bodyweight exercises and finds current multimodal LLMs still struggle to assess exercise quality and to localise form errors in time; performance improves substantially when ground-truth perceptual evidence is supplied. [abstract] — [FitAQA, arXiv 2608.08736](https://arxiv.org/abs/2608.08736)
- Qualcomm's earlier fitness activity dataset is described as having 40 classes with 130–140 videos per class. [search summary] — [Is end-to-end learning enough for fitness activity recognition?, arXiv 2305.08191](https://ar5iv.labs.arxiv.org/html/2305.08191)

**CrossFit-style data**
- A 2022 IEEE paper segments workout video into 19 phases across 5 CrossFit exercises. [search summary] — [Transformers for Workout Video Segmentation, IEEE](https://ieeexplore.ieee.org/abstract/document/9897194/)
- A 2021 paper describes a video dataset of over 130 participants performing five CrossFit exercises for rep counting and validation. [search summary] — [Deep learning approaches for workout repetition counting and validation, ScienceDirect](https://www.sciencedirect.com/science/article/abs/pii/S016786552100324X)
- A wrist-worn-sensor (not video) study classifies 10 CrossFit-type exercises at 99.96%. [search summary] — [Recognition and Repetition Counting for Complex Physical Exercises with Deep Learning, PMC6387025](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6387025/)

**Commercial claims**
- atheo (Sydney; ceiling camera at 30 fps, on-site edge processing, skeletal keypoints only, identity from gym check-in) cites 88% / 88.14% for exercise recognition and rep counting with no description of the test. It is pre-launch with a waitlist. [vendor claim] — [atheo, How it works](https://www.atheo.ai/how-it-works)

### Inferences
- The gap between 97–99% (motion-capture skeletons) and 70–82% (skeletons from video) on the same 60 classes shows that pose quality, not the classifier, is the limiting factor. A wall camera with occlusion from racks and other members will sit at or below the "video" end.
- Realistic scope for a first prototype is roughly 20–40 exercise classes chosen from the gym's actual programming, trained or fine-tuned on a few hundred labelled clips per class from the gym's own cameras. LiFT's jump from 73% to 89% on Fit3D after fine-tuning on 1,246 examples, and from 17% to 75% with 200 examples on UI-PRMD, shows that small amounts of in-domain data matter more than model choice.
- A candidate list from the day's programmed workout turns a hundreds-way problem into a 5–10-way one. The published numbers bracket the likely benefit: 93.6% for 5 classes in a real gym (2018) against ~70–82% for 60 classes from video and ~76% for open vocabulary. No paper measures this prior directly, so the benefit is an inference.
- Equipment context is a strong extra cue that the skeleton-only benchmarks ignore: a detected barbell, kettlebell, sled, rower or wall-ball target, and the zone of the floor the person is in, remove most look-alike confusions (for example deadlift versus row).
- A vision-language model is best used as a fallback labeller on short clips when the classifier is unsure, with the candidate list in the prompt, not as the primary classifier.

### Gaps
- No public video dataset specific to Hyrox stations or to the full CrossFit movement list (thrusters, wall balls, kettlebell swings, sled work, sandbag lunges) was found.
- No published accuracy for VideoMAE v2, InternVideo2, V-JEPA 2 or X-CLIP-style zero-shot models on gym exercise classes was found.
- No paper quantifies the gain from a candidate list (programme prior) for exercise recognition.
- Licence terms for Fit3D, MM-Fit, QEVD and the two CrossFit video datasets were not checked. FLAG3D requires a signed agreement; whether it allows commercial use was not confirmed.
- The paywalled CrossFit papers were not opened, so their accuracy figures are not recorded here.
- Dunitt, which a search summary described as a multi-camera CCTV workout-tracking product, could not be verified: the page at its address returned unrelated content. Treat its existence and claims as unverified.

---

## 3. Set and rest segmentation: methods, accuracy, and how commercial systems detect the start and end of a set

### Takeaway
No public dataset or paper labels sets and rest periods in untrimmed gym video. The nearest evidence is that frontier multimodal models place event boundaries only loosely (a December 2026 benchmark reports endpoint F1 scores of only about 8 and 19 out of 100 at tolerances of 0.3 and 0.5 seconds), so set boundaries are best derived from the rep detector itself rather than from a separate segmentation model.

### Cited Findings
- A December 2026 benchmark tested six general multimodal models zero-shot on temporal action detection. On THUMOS14 (sports actions) the average mAP was 45.3 for GPT-6.1-Sol, 39.5 for Qwen-3.8-Max in video mode, 32.0 for Gemini-3.8-Flash, 32.0 for Muse-Spark-1.3, 18.8 for Claude-Sonnet-5.5 and 7.8 for DeepSeek-V4.1-Flash, against 77.1 for the supervised detector AdaTAD. On ActivityNet v1.3 the best models (43.0–43.8) match AdaTAD (42.9). [full text] — [A Benchmark for Zero-Shot Temporal Action Detection with Multimodal Large Language Models, arXiv 2612.15254](https://arxiv.org/abs/2612.15254)
- The same benchmark shows loose boundaries: GPT-6.1-Sol's segment F1 falls from 57.3 at 50% overlap to 21.6 at 75% overlap, and its endpoint F1 is only 7.9, 19.2 and 44.9 at tolerances of 0.3, 0.5 and 1.0 seconds. Events shorter than two seconds are recalled 14.8% of the time at 75% overlap, against 47.0% for 5–10-second events. The authors conclude that high overlap on long actions can hide poor sub-second boundary precision. [full text] — [arXiv 2612.15254](https://arxiv.org/abs/2612.15254)
- GymCam (2018) separated exercise from non-exercise activity in a real shared gym with 84.6% accuracy. [abstract] — [GymCam project page](https://karan-ahuja.com/gymcam.html)
- RepCount-A includes gaps between repetitions and fine-grained cycle annotations; OVR annotates the start and end time of the repeating segment; ESCounts predicts a density map that localises each repetition in time. These give rep-level timing from which a set can be bounded. [full text / abstract] — [A Short Note on Evaluating RepNet, arXiv 2411.08878](https://arxiv.org/abs/2411.08878); [OVR, arXiv 2407.17085](https://arxiv.org/abs/2407.17085); [ESCounts, arXiv 2403.18074](https://arxiv.org/abs/2403.18074)
- A WACV 2026 benchmark of 580 long periodic-workflow sequences reports that both unsupervised periodicity detectors and zero-shot LLM approaches find long, low-contrast periodic workflows hard. [abstract] — [Unsupervised Discovery of Long-Term Spatiotemporal Periodic Workflows, arXiv 2511.14945](https://arxiv.org/abs/2511.14945)
- A 2022 IEEE paper splits CrossFit videos into 19 movement phases across 5 exercises to support rep counting and feedback. [search summary] — [Transformers for Workout Video Segmentation, IEEE](https://ieeexplore.ieee.org/abstract/document/9897194/)
- Tempo's home system scans the weights "at the beginning of each set" and does not detect weight changes made mid-set, which shows the product treats set start as a discrete event. [full text of support article, last modified September 2025] — [Tempo Weight Recognition FAQs](https://support.tempo.fit/support/solutions/articles/151000154718-weight-recognition-faqs)
- For ergometers the machine itself reports workout state, interval type, rest time and rest distance, so work and rest boundaries need no vision (see section 6). [full text] — [Concept2 PM CSAFE Communication Definition, rev 0.34](https://cms.concept2.com/sites/default/files/2026-03/Concept2%20PM%20CSAFE%20Communication%20Definition.pdf)

### Inferences
- Define a set operationally: a run of consecutive reps of one exercise by one tracked person, closed when no rep is detected for a gap threshold (for example 8–15 seconds, tuned per exercise) or when the person leaves the station zone. Start time = start of first rep; end time = end of last rep; rest = gap to the next set's first rep. This needs no separate segmentation model and inherits the rep detector's timing, which is typically accurate to a few frames.
- Timing error from this approach should be well under a second for strict lifts, far tighter than the 0.3–1.0-second tolerances at which frontier multimodal models fail, which is why those models should not be asked for timestamps.
- Unracking, walking the bar out, and re-racking are natural bracketing events for barbell lifts and can be detected from bar position relative to the rack, improving set boundaries and giving a clean moment to read the plates.
- Circuit and Hyrox-style work has short transitions rather than rests, so zone entry and exit (section 7) plus equipment contact are better boundaries there than rep gaps.

### Gaps
- No public dataset with set and rest labels in continuous gym footage was found, and no paper reports set-boundary accuracy in seconds.
- No commercial vendor publishes how it detects set start and end from cameras; atheo's page gives no method.
- The December 2026 benchmark contains no gym data, so its boundary figures are indicative only.

---

## 4. Load estimation: reading plates, dumbbells, kettlebells and other implements, and non-camera ways of knowing the load

### Takeaway
I found no peer-reviewed paper, benchmark or open-source project that reads the total load on a barbell from camera footage and reports its accuracy; this is the least proven part of the whole system. The only shipping camera-based weight recognition (Tempo) works with its own colour-coded small plates and dumbbells at close range and explicitly excludes barbells, kettlebells and third-party weights, so the prototype should lean on colour-coded or tagged equipment, known Hyrox loads and member confirmation.

### Cited Findings

**Academic and open-source work**
- A targeted search found plate-tracking and barbell-detection work but no paper that infers plate identity or total mass from pixels and reports accuracy. [search summary of multiple queries] — closest items follow.
- A University of Maryland senior-design project (Barpath) uses a YOLO barbell detector and lists "automatic barbell weight estimation: use bar deformation + disc diameter" as future work only. [search summary] — [UMD ECE Expo poster](https://expo.umd.edu/sites/expo.umd.edu/files/design-expo/team-posters/EXPO%20Poster%20-%20ECE23%20-%20240-751-8147.pdf)
- A 2026 landmine-press study uses a YOLOv8 oriented-box detector on barbell ends and agrees closely with a linear transducer across four loads, but total load is an input to its model, not an output. [search summary] — [Sensors 2026, doi:10.3390/s26041161](https://doi.org/10.3390/s26041161)
- BarTrace (open source) finds the plate with circle detection, then trains a YOLO-style network to track it; the author notes all training video came from one gym. It tracks path and speed, not load. [search summary] — [BarTrace, GitHub](https://github.com/DaveBergstein/BarTrace)
- An older paper on estimating barbell and dumbbell motion from video notes that plate appearance varies in shape, size and colour, which complicates tracking. [search summary] — [arXiv 1306.4724](https://arxiv.org/html/1306.4724)
- A US patent for an intelligent weightlifting rack describes camera-based barbell tracking and a pre-exercise check on total barbell weight, with few technical details. [search summary] — [USPTO 12616868](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12616868)

**Community datasets (Roboflow Universe; small, unvalidated)**
- "barbell-weight-detect" has three classes: 10 kg, 5 kg and barbell. [search summary] — [Roboflow Universe](https://universe.roboflow.com/barbell-weight/barbell-weight-detect)
- "Weight Plate Detection" is a hosted plate detector with an API. [search summary] — [Roboflow Universe](https://universe.roboflow.com/recruiter-project/weight-plate-detection/model/1)
- A set of side-view plate projects by one user labels plates by kilogram value (7 to 15 classes, some at fixed camera distances of 115 cm and 200 cm, some colour-specific) and is listed as CC BY 4.0. [search summary] — [side_weight_plate_115cm](https://universe.roboflow.com/ian-d6kdd/side_weight_plate_115cm); [side_weight_plate_thickness](https://universe.roboflow.com/ian-d6kdd/side_weight_plate_thickness)
- A barbell detection set has about 957 images. [search summary] — [Roboflow Universe](https://universe.roboflow.com/computer-vision-1bdzc/barbell-detection)

**Commercial camera-based weight recognition**
- Tempo recognises weights with its 3D sensors, but only Tempo dumbbells and Tempo plates of 10 lb or less. It is not available for barbells, kettlebells, plates over 10 lb or non-Tempo weights. It requires a well-lit room, the whole dumbbell visible at the start of each set, and plates loaded biggest to smallest in the same order on both sides. Double 10 lb plate combinations are supported; triple are not. Mid-set changes are not detected. [full text of support article, last modified 12 September 2025] — [Tempo Weight Recognition FAQs](https://support.tempo.fit/support/solutions/articles/151000154718-weight-recognition-faqs)
- atheo states that its ceiling camera "reads the plates you loaded" and gives no method, supported equipment list or accuracy for weight. [vendor claim] — [atheo, How it works](https://www.atheo.ai/how-it-works)

**Colour codes that make load machine-readable**
- Competition kilogram plates follow a colour scheme: 25 kg red, 20 kg blue, 15 kg yellow, 10 kg green, 5 kg white. Small change plates reuse the colours at lower values (for example 2.5 kg red, 1.5 kg yellow), so colour alone does not fix the mass. [search summary; secondary sources] — [The Workout Mag plate colour guide](https://theworkoutmag.com/training-guide/barbell-color-plate-guide); [Poin-t-go weight plate colour chart](https://research.poin-t-go.com/en/guides/weight-plate-color-code)
- Hyrox equipment is colour-coded by division in the official rulebook: farmers-carry kettlebells 2×16 kg white, 2×24 kg grey, 2×32 kg black; sandbags 10 kg white, 20 kg grey, 30 kg black; wall balls 4 kg white, 6 kg grey, 9 kg black. [full text] — [HYROX Singles Rulebook, season 25/26, hosted on HYROX's India site](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)

**Non-camera load sensing**
- FEMO (SenSys 2015) attaches passive RFID tags to dumbbells and uses the Doppler shift of the backscatter to recognise and assess free-weight exercises. [search summary] — [FEMO, doi:10.1145/2809695.2809708](https://www.doi.org/10.1145/2809695.2809708)
- A 2024 paper notes that earlier sensing approaches, including RFID ones, recognise exercise type and repetitions but leave automatic workload sensing unsolved. [search summary] — [PPGSpotter, INFOCOM 2024](https://cis.temple.edu/~yu/research/PPGSpotter-info24.pdf)
- A vendor guide describes gyms fitting RFID tags to dumbbells so the rack knows which pairs are present, missing or misplaced. [vendor claim, search summary] — [Skelcore guide](https://www.skelcore.com/guides/why-gyms-installing-rfid-tracking-dumbbell-racks)
- Patents cover: a free-weight handle that identifies the plates loaded on it (US 9,126,072); a selector pin that reads an indicator decal on a weight stack (US 2014/0235409); strain sensors embedded in a barbell sleeve that report load, reps and velocity (US 10,549,154); and a strain-gauge load bolt that reads a weight machine's setting (US 12,311,220, granted May 2025). [search summary] — [US 9,126,072](https://uspto.report/patent/grant/9126072); [US 2014/0235409](https://uspto.report/patent/app/20140235409); [US 10,549,154](https://patents.justia.com/patent/10549154); [US 12,311,220](https://patentsgazette.uspto.gov/week21/OG/html/1534-4/US12311220-20250527.html)
- A patent family describes pairing a rack-mounted sensor that weighs the bar and plates with a collar sensor that measures bar movement, matching the two by the time of the lift. [search summary; patent text not opened] — [USPTO 11351420](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11351420)
- The FORM Lifting collar (2016) clips to the bar and reports velocity, force and acceleration over Bluetooth; it does not identify plates. [search summary] — [Stack3d on FORM collar](https://www.stack3d.com/2016/11/form-lifting-collar/)

### Inferences
- Total barbell load is a sum of discrete plates, so one missed or misread plate gives an error of 2.5–50 kg per pair. Unlike rep counting, there is no "close enough": the reading is either right or wrong, and a wrong number in a training log is worse than a blank.
- Likely failure cases, none of them measured in any source found: all-black rubber or iron plates where only diameter and thickness differ; plates stacked so only the outermost face is visible; front-on views where the plate stack is edge-on behind the lifter; pound and kilogram plates mixed; change plates hidden behind collars; and motion blur during the lift. The best moment to read is while the bar rests in the rack or on the floor, viewed from the side or at an angle along the sleeve.
- The gym is buying equipment and cameras new, which is a real advantage: choosing colour-coded kilogram bumper plates in one brand, colour-banded dumbbells and kettlebells, and optionally a printed marker (QR or ArUco) on each implement turns an open recognition problem into reading a small closed set. Tempo's design (own-brand plates only, fixed loading order, scan at set start) is the precedent.
- For plate-loaded barbells, a practical estimator is: detect plates per sleeve at rest; classify each by colour and relative diameter/thickness against the gym's known plate inventory; require both sleeves to agree; add the known bar weight; fuse readings from two cameras; and output a confidence. Below a threshold, show the member a pre-filled guess to confirm.
- Dumbbells and kettlebells are single objects with a fixed mass, so either colour bands, large printed numbers readable at the rack, or "which rack slot was it taken from" (camera on the rack, or RFID as in the vendor example) are more reliable than reading the object mid-lift.
- Sleds, sandbags and wall balls in a Hyrox class have loads fixed by division, so the load can be assigned from the member's division and the implement's colour with no measurement.
- Bar bend and bar speed are not credible ways to infer load from wall cameras: bend is millimetres at typical loads and speed depends on the lifter. The only mention found (bar deformation plus disc diameter) is a student project's future-work bullet.
- If camera reading proves unreliable in the pilot, load cells in rack J-hooks or a tagged-plate scheme are the fallback; the patents show the idea is established, but I found no off-the-shelf commercial product to buy.

### Gaps
- No published accuracy for plate classification or total-load estimation from video, in any condition, was found. This must be measured in the pilot.
- No evidence was found on OCR of printed numbers on plates, dumbbells or kettlebells at wall-camera distances.
- No dataset of kettlebells, dumbbells, sleds, sandbags or wall balls labelled by mass was found.
- No commercial RFID/NFC-tagged plate product or load-cell rack product was confirmed; only patents and one vendor article on dumbbell racks.
- The Roboflow dataset sizes, class lists and licences come from search snippets and were not opened; quality is unknown.
- The plate colour scheme was taken from secondary guides, not from the federation's own equipment rules.
- Whether Perch or similar rack-mounted camera systems read the load automatically or require it to be entered was not established.

---

## 5. Barbell tracking and velocity-based training from video: methods and accuracy against reference devices

### Takeaway
Side-on video at about 3 metres can measure mean concentric bar velocity nearly as well as a linear transducer (error 0.01–0.04 m/s for the best app in a 2024 lab study), and a rack-mounted 3D camera product has peer-reviewed validation, but results vary sharply by app and exercise and all were obtained in clean, single-lifter conditions.

### Cited Findings
- Renner, Mitter and Baca (PLoS One, 2024) compared three phone apps (Qwik VBT, Metric VBT, MyLift) and a RepOne linear transducer against a 200 Hz Vicon motion-capture system. Twenty competitive powerlifters performed squat, bench press and deadlift at 45–90% of competition best; 589 reps were analysed. Phones (iPhone SE 2022) were on a 1 m stand about 3 m to the side of the bar end; Qwik VBT used 1920×1080 video at 60 fps. [full text] — [PLoS One 19(11):e0313919, PMC11575817](https://pmc.ncbi.nlm.nih.gov/articles/PMC11575817/)
- Results from that study: the transducer and Qwik VBT had RMSE of 0.01–0.04 m/s with no missed or phantom reps (Qwik VBT R² 0.9959 in the squat against 0.9983 for the transducer). Metric VBT and MyLift had RMSE of 0.04–0.14 m/s; Metric missed 52 reps and produced 16 phantom reps; MyLift missed 175 reps, 168 of them in the bench press. Mean velocity across reps was 0.44 ± 0.17 m/s. [full text] — [PMC11575817](https://pmc.ncbi.nlm.nih.gov/articles/PMC11575817/)
- The authors caution that testing used a stable stand, a lab with no interfering objects and good lighting, and that real training environments may be less favourable. [full text] — [PMC11575817](https://pmc.ncbi.nlm.nih.gov/articles/PMC11575817/)
- Perch, a rack-mounted camera system, was validated against 3D motion capture by Weakley et al. (Journal of Strength and Conditioning Research, 2023) with 16 subjects at 20–100% of one-rep maximum in back squat and bench press. Mean-velocity bias was −0.01 to 0.01 m/s. Peak velocity was underestimated by 0.08–0.12 m/s in the squat and 0.01–0.02 m/s in the bench press. [search summary of abstract] — [PubMed 35947514](https://pubmed.ncbi.nlm.nih.gov/35947514/)
- A 2025 systematic review of six commercial phone velocity apps (literature to May 2025) found performance varied by app, exercise and load, with apps generally showing lower validity and reliability than linear transducers. [search summary] — [AUT open repository](https://openrepository.aut.ac.nz/bitstreams/c29c52ac-01ca-46cf-a7b5-df6e6661f9f6/download)
- The Iron Path app (2021) gave significantly lower mean velocities than a validated transducer for front and back squat, and its authors advised against using it as a substitute. [search summary] — [PubMed 33666594](https://pubmed.ncbi.nlm.nih.gov/33666594/)
- A phone app for the snatch has the user draw a box around the plate nearest the camera and tracks that plate through the lift; it was validated against 3D motion capture (Journal of Sports Sciences, 2020). [search summary] — [Balsalobre-Fernández et al., 2020](https://www.scribd.com/document/1091063835/10-1080-02640414-2020-1729453-pdf)
- A 2026 paper reports real-time barbell tracking across varied scenes using learned localisation, mentioning colour segmentation as one tracking cue. [search summary] — [WSEAS Transactions on Systems, 2026](https://wseas.com/journals/systems/2026/a165102-003(2026).pdf)

### Inferences
- Every validated video method found tracks the plate face from the side, relies on a known plate diameter for scale, and assumes the bar moves in a plane roughly parallel to the image. A wall camera at an oblique angle, several metres away, breaks those assumptions; velocity would need per-camera calibration (floor homography) and will be noisier.
- At 0.44 m/s mean velocity, a 0.04 m/s error is about 9%. That is acceptable for "this set was slower than last week" but marginal for prescribing load from velocity. Treat wall-camera velocity as a trend metric in the prototype, not as a transducer replacement.
- The plate detection needed for bar path is the same detector needed for load reading, so one model serves both.
- Missed and phantom reps in two of three apps under ideal conditions is a warning for rep counting from bar tracking alone; combine bar motion with body pose.

### Gaps
- No validation of bar velocity from fixed wall-mounted IP cameras at oblique angles or with several lifters in view was found.
- The Perch figures were not read in the full paper, and I did not confirm Perch's camera type or whether load is entered manually.
- The November 2025 Metric app study's results were not seen.
- Frame rate and shutter requirements for IP cameras (many default to 15–25 fps with long exposure) were not covered by any source; the validated apps used 60 fps.

---

## 6. Machine-readable alternatives to cameras: Concept2 PM5 data for RowErg, SkiErg and BikeErg

### Takeaway
The Concept2 PM5 monitor broadcasts, over Bluetooth Low Energy, everything a workout log needs for ergometer work (elapsed time, distance, pace, power, stroke rate, per-stroke force and work, heart rate from a paired strap, rest time and end-of-workout summaries) at up to 10 updates per second, so the SkiErg and rowing stations should be logged from the machine, with cameras only deciding who is on it.

### Cited Findings
- Concept2 publishes the interface in its "Performance Monitor CSAFE Communication Definition", revision 0.34 dated 17 July 2025 (file posted March 2026), which now also contains the Bluetooth attribute table. Concept2 states it encourages third-party developers to build apps for the PM5 and that the PM5 also supports ANT wireless commands appropriate to the machine type. [full text] — [Concept2 PM CSAFE Communication Definition](https://cms.concept2.com/sites/default/files/2026-03/Concept2%20PM%20CSAFE%20Communication%20Definition.pdf); [Concept2 software development page](https://www.concept2.com/support/software-development)
- Rowing-service characteristics and their contents (same specification) [full text]:
  - 0x0031 general status: elapsed time (0.01 s), distance (0.1 m), workout type, interval type, workout state, rowing state, stroke state, total work distance, workout duration, drag factor.
  - 0x0032 additional status 1: speed (0.001 m/s), stroke rate (strokes/min), heart rate (bpm, 255 = invalid), current pace and average pace (0.01 s per 500 m), rest distance, rest time, erg machine type.
  - 0x0033 additional status 2: interval count, average power, total calories, split/interval average pace, power and calories, last split time and distance.
  - 0x0034 sample rate (writable): status notifications every 1 s, 500 ms (default), 250 ms or 100 ms.
  - 0x0035 stroke data: drive length (0.01 m), drive time, recovery time, stroke distance, peak drive force and average drive force (0.1 lb), work per stroke (0.1 J), stroke count.
  - 0x0036 additional stroke data: stroke power (W), stroke calorie rate, stroke count, projected work time and distance.
  - 0x0037 / 0x0038 split and interval data: split time and distance, interval rest time and distance, average stroke rate, work and rest heart rate, average pace, calories, speed, power, average drag factor, split number, machine type.
  - 0x0039 end-of-workout summary: log date and time, elapsed time, distance, average stroke rate, ending/average/min/max heart rate, average drag factor, recovery heart rate (sent after one minute of rest), workout type, average pace.
  — [Concept2 PM CSAFE Communication Definition, rev 0.34](https://cms.concept2.com/sites/default/files/2026-03/Concept2%20PM%20CSAFE%20Communication%20Definition.pdf)
- The specification's revision history records a force-curve Bluetooth notification (updated June 2025; not supported on the first PM5 hardware version) and a new characteristic 0x0042 added July 2025 for end-of-split watt-minutes. [full text] — [Concept2 PM CSAFE Communication Definition, rev 0.34](https://cms.concept2.com/sites/default/files/2026-03/Concept2%20PM%20CSAFE%20Communication%20Definition.pdf)
- PM5 firmware 330 (October 2022) added Bluetooth characteristics for third-party apps. [search summary] — [Concept2 PM5 firmware timeline](https://www.concept2.com/support/monitors/pm5/firmware-timeline)
- Practical constraints from an open-source PM5 library: the monitor's wireless must be switched on from its menu; it advertises to only one Bluetooth connection at a time, so a phone app such as ErgData blocks a second listener; firmware 172 and later also sends battery, operational state and a logged-workout summary; newer firmware may advertise the standard fitness-machine service; the same data is available over USB polled at 100 ms. [full text of README] — [ergarcade/pm5-base](https://github.com/ergarcade/pm5-base)
- Bluetooth Low Energy throughput from the PM5 is about 1,000 bytes per second on Android and 640 on iOS under ideal conditions. [search summary] — [OpenRowingCommunity/c2bluetooth](https://github.com/OpenRowingCommunity/c2bluetooth)
- Concept2 lists a bridge product (WASP) that relays Bluetooth and ANT+ devices, including rowing machines and heart-rate monitors, over Wi-Fi to a central station. [full text] — [Concept2 software development page](https://www.concept2.com/support/software-development)

### Inferences
- The PM5 does not know who is rowing. The camera system's job at erg stations shrinks to identity: match the tracked person sitting at machine N during the workout window to that monitor's data stream. This is far easier than reading effort from video.
- Because the monitor accepts one Bluetooth connection, the gym must choose between a fixed gym hub per machine (USB to a small computer is the most robust) and letting members connect their own phones. A wired USB hub avoids the conflict.
- The PM5's work/rest state and split data give exact interval boundaries for erg pieces, and its heart-rate field offers a second source to cross-check against Apple Watch data.
- A "machine type" field is reported, which implies one integration covers RowErg, SkiErg and BikeErg; the enumerated values are in an appendix I did not read.

### Gaps
- I did not read the appendix listing machine-type values, nor the force-curve notification format.
- Whether ANT+ exposes the same per-stroke detail as Bluetooth was not checked.
- No source was found on other brands' machine data (for example air bikes or curved treadmills) or on the reliability of many PM5s connected at once in one room.

---

## 7. Hyrox: stations, standard weights by division, official timing, and whether camera-based station-dwell timing is established

### Takeaway
A Hyrox race is eight 1 km runs alternating with eight fixed stations whose loads are set by division and colour-coded, and official timing uses an ankle-worn chip read at more than 20 checkpoints, not cameras. Camera-based zone-entry and dwell timing exists in patents and retail analytics, but I found no deployed camera system that times functional-fitness stations.

### Cited Findings

**Stations and loads (official Singles rulebook, season 25/26)** [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)

| # | Station | Women Open | Men Open / Mixed | Women Pro | Men Pro |
|---|---|---|---|---|---|
| 1 | SkiErg | 1,000 m | 1,000 m | 1,000 m | 1,000 m |
| 2 | Sled push, 4 × 12.5 m | 102 kg incl. sled | 152 kg | 152 kg | 202 kg |
| 3 | Sled pull, 4 × 12.5 m | 78 kg incl. sled | 103 kg | 103 kg | 153 kg |
| 4 | Burpee broad jumps | 80 m | 80 m | 80 m | 80 m |
| 5 | Rowing | 1,000 m | 1,000 m | 1,000 m | 1,000 m |
| 6 | Farmers carry, 200 m | 2 × 16 kg | 2 × 24 kg | 2 × 24 kg | 2 × 32 kg |
| 7 | Sandbag lunges, 100 m | 10 kg | 20 kg | 20 kg | 30 kg |
| 8 | Wall balls, 100 reps | 4 kg | 6 kg | 6 kg | 9 kg |

- Wall-ball target height is 2.70 m for women's divisions and 3.00 m for men's divisions. [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)
- Each run is about 1,000 m and may be split into 1–5 laps depending on the venue; total running is 8 km. [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)
- A third-party guide says the Women Open wall-ball count was cut from 100 to 75; the 25/26 rulebook I read lists 100 reps for every division, so I treat the guide as wrong or as referring to a different format. [search summary] — [FitBudd guide](https://www.fitbudd.com/insights/what-is-hyrox-the-complete-guide-to-the-format-stations-weights?c84a98fb_page=37); contradicted by [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)

**Official timing and judging**
- Every racer wears a timing chip on an ankle strap for the whole race; racing without it is recorded as "did not start". Doubles carry two chips and relays four. Entering the transition area (Roxzone) or course before the start may trigger the chip. [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)
- The rulebook states that many penalties are detected automatically by the timing system from chip reads, for example wrong use of the IN/OUT arches or missing sled laps, while movement standards and rep counts are enforced by judges. [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)
- Where digital wall-ball targets are used, the system registers valid reps and no-reps automatically and shows them live; judges still assess starting position and squat depth and can enter a no-rep on their own interface. Each missing rep costs 15 seconds. [full text] — [HYROX Singles Rulebook 25/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf)
- HYROX's help centre says there are over 20 timing checkpoints giving total time and split times for each workout and run zone, and that elite races use a dedicated system with a secondary backup chip. [search summary; page returned 403 when opened] — [HYROX APAC help centre](https://hyroxapac.zendesk.com/hc/en-us/articles/13979673508495)
- Results are published at results.hyrox.com, managed by mika:timing. [search summary; secondary sources] — [Red Bull on HYROX results](https://www.redbull.com/fr-fr/hyrox-resultats-chrono); [Prommer HYROX results guide](https://prommer.net/en/training/hyrox/results/)
- A third-party analysis reports a median Roxzone (transition) time of 7:18, longer than any single station. [search summary; unverified third party] — [Station Zero](https://stationzero.coach/articles/d7-roxzone-ninth-station/)

**Camera-based station timing**
- A US patent describes sports timing with a camera rig that defines a 3D detection zone and a virtual plane and records the passing time when a threshold share of the athlete's body has crossed the plane, using any object-detection method. [search summary] — [USPTO 12444069](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12444069)
- A separate US patent covers computer-vision measurement of person dwell time by logging zone entry and exit times. [search summary] — [USPTO 12488672](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12488672)
- A search for camera-based station or dwell timing in CrossFit or Hyrox found no product, paper or public system. [search summary of query results] — closest items are the two patents above.

### Inferences
- For Hyrox-style classes the "record" is mostly time per station, not reps and load: six of eight stations are distance-based, the loads are fixed by division, and only wall balls need a rep count. That makes Hyrox the easiest workout type for a camera prototype.
- Station timing reduces to person tracking plus floor zones: draw a polygon per station on each camera's floor plane and log when a tracked member's foot point enters and leaves. This is standard multi-object-tracking practice and mirrors how the official chip-and-arch system works, but its accuracy depends entirely on keeping identity through crowds, which is the tracking researcher's topic rather than this one.
- SkiErg and row splits should come from the PM5 (section 6). Sled lengths can be counted from the sled's position crossing the 12.5 m lines. Wall balls can be counted from the ball reaching the target line, which is a cleaner signal than body pose and mirrors Hyrox's own digital target.
- Division (and therefore load) can be taken from the member's profile or from the colour of the kettlebells, sandbag or ball they pick up.

### Gaps
- The technology behind HYROX's timing (RFID type, mat or arch reader placement) is not named in any official source I could open.
- No evidence was found of anyone validating camera-derived station splits against chip timing.
- Hyrox training classes in a gym are not laid out like a race; no source describes typical class layouts, so zone design must come from the gym itself.
- I read only the Singles rulebook; Doubles and Relay rulebooks were not opened.
