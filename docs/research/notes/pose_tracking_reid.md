# Pose estimation, tracking and re-identification stack for gym cameras (state as of late December 2026)

Scope note: every number below carries its benchmark and the year of the source. "Checked Dec 2026" means the page was read on 2026-12-27. Speed figures are only comparable within the same source (hardware and what is included in the timing differ between sources). Items I could not confirm from a primary source are in each section's Gaps list, not in Cited Findings.

## 1. Which 2D multi-person pose models are best today (accuracy, occlusion robustness, real-time throughput, licence)?

### Takeaway
For a commercial product, the practical choice is between the Apache-2.0 family (RTMPose / RTMO / RTMW through MMPose or the lightweight `rtmlib`, plus the newer RF-DETR Keypoint and DETRPose) and Ultralytics YOLO26-pose, which is equally fast and accurate but needs a paid Enterprise Licence for any closed-source use. Meta's Sapiens/Sapiens2 are the accuracy ceiling but are ruled out by licence (non-commercial; Sapiens2 explicitly bans biometric processing and surveillance) and by size. All real-time one-stage models score only about 40-46 AP on the occlusion benchmark OCHuman, so heavy occlusion (racks, people overlapping) remains the weak point regardless of model.

### Cited Findings

**RTMPose / RTMO / RTMW (OpenMMLab, 2023-2024)**
- RTMPose top-down models, COCO val AP with AIC+COCO training: t 68.5, s 72.2, m 75.8, l 76.5 at 256x192; m 77.0 and l 77.3 at 384x288. Latency per person crop, TensorRT FP16 on a GTX 1660 Ti: t 1.06 ms, s 1.39 ms, m 2.29 ms, l 3.46 ms; ONNX Runtime on i7-11700 CPU: t 3.20 ms, s 4.48 ms, m 11.06 ms, l 18.85 ms (project README, numbers from 2023, page checked Dec 2026) — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- RTMPose pipeline-level throughput stated by the project: m 90+ FPS on CPU and 430+ FPS on GTX 1660 Ti; l 50+ / 280+ FPS; l-384 160+ FPS on GPU — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- "Body8" RTMPose weights are trained on AI Challenger, MS COCO, CrowdPose, MPII, sub-JHMDB, Halpe and PoseTrack18 (OCHuman used for evaluation only); COCO AP: m 74.9, l 76.7 (256x192), l 78.3 and x 78.8 (384x288) — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- RTMW whole-body (133 keypoints: body, feet, hands, face), COCO-WholeBody AP: l 66.0 and x 67.2 at 256x192; l 70.1 and x 70.2 at 384x288 — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- Deployment back-ends listed for RTMPose: ONNX Runtime, TensorRT (FP16), ncnn, CoreML, OpenVINO, RKNN, TorchScript via MMDeploy — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- RTMO (one-stage, no separate person detector): RTMO-l 74.8 AP on COCO val2017 at 141 FPS on a single V100 GPU; paper submitted Dec 2023, CVPR 2024 — [RTMO paper](https://arxiv.org/abs/2312.07526)
- RTMO-l reaches 73.2 AP on CrowdPose, which the authors called state of the art for one-stage methods at the time (2023) — [RTMO paper, ar5iv copy](https://ar5iv.labs.arxiv.org/html/2312.07526)
- `rtmlib` is a small Python wrapper that runs RTMPose, RTMO, RTMW, DWPose, RTMW3D and ViTPose plus YOLOX / RF-DETR / RTMDet detectors without the MMPose/mmcv dependency stack; back-ends named are OpenCV, ONNX Runtime, OpenVINO and TensorRT; devices cpu / cuda / mps. It lists DWPose-l at 66.5 whole-body AP (384x288) and RTMW3D-x at 68.0. The repo page shows no tagged releases and 96 commits (checked Dec 2026) — [rtmlib](https://github.com/Tau-J/rtmlib)
- `rtmlib` and RTMPose code are Apache-2.0, but the README warns that weights trained on non-commercial datasets such as COCO-WholeBody carry separate terms and tells commercial users to review the training datasets' licences — [rtmlib](https://github.com/Tau-J/rtmlib)

**Ultralytics YOLO-pose (YOLO11 2024, YOLO26 current)**
- YOLO26-pose on COCO Keypoints val2017, 640 px, mAP 50-95: n 56.9, s 62.9, m 68.8, l 70.3, x 71.7. TensorRT FP16 latency on an RTX PRO 6000: n 0.45 ms, s 0.59 ms, m 0.96 ms, l 1.30 ms, x 1.93 ms; ONNX CPU latency (8 EPYC 9655 cores): n 7.2 ms, s 17.7 ms, m 48.9 ms, l 61.9 ms, x 129.2 ms. Timings exclude pre-processing (docs checked Dec 2026) — [Ultralytics pose docs](https://docs.ultralytics.com/tasks/pose/)
- YOLO11-pose (released 27 Sep 2024) on the same protocol: n 50.0, s 58.9, m 64.9, l 66.1, x 69.5 mAP 50-95 — [Ultralytics YOLO11 docs](https://docs.ultralytics.com/models/yolo11/)
- The Ultralytics pose page links to a preview of an unreleased YOLO27 without giving figures (checked Dec 2026) — [Ultralytics pose docs](https://docs.ultralytics.com/tasks/pose/)
- Jetson timings published by Ultralytics are for YOLO26 *detection* models at 640 px, inference only, TensorRT FP32 / FP16 / INT8 in ms per image: Orin Nano Super — n 7.53 / 4.57 / 3.80, s 13.60 / 7.17 / 5.25, m 28.19 / 13.59 / 9.30, l 35.88 / 17.42 / 11.83, x 67.17 / 32.60 / 19.99; Orin NX 16GB — n 7.01 / 4.13 / 3.49, s 12.62 / 6.41 / 4.78, m 24.69 / 11.66 / 8.22, x 57.18 / 26.76 / 17.32; AGX Orin 64GB — n 4.18 / 2.62 / 2.30, s 6.82 / 3.76 / 2.98, m 12.60 / 6.24 / 4.72, x 28.43 / 13.50 / 9.33; AGX Thor — n 1.90 / 1.39 / 1.52, m 5.56 / 2.58 / 2.49, x 12.29 / 5.16 / 4.72. The page has no pose-model or multi-stream figures (checked Dec 2026) — [Ultralytics Jetson guide](https://docs.ultralytics.com/guides/nvidia-jetson/)
- Real-world Jetson reports are lower than inference-only tables: one user got about 20 FPS end-to-end with YOLO11n TensorRT FP16 on an Orin Nano Super when video decoding and OpenCV were included, while inference alone measured 7-13 ms — [NVIDIA developer forum](https://forums.developer.nvidia.com/t/low-performance-jetson-orin-nano-super/318862)

**Newer Apache-licensed entrants (2025-2026)**
- DETRPose (real-time DETR-style pose; arXiv v2 dated 2 Jul 2026). COCO val2017 AP and TensorRT FP16 latency on an RTX A5500: DETRPose-N 57.0 / 1.55 ms, S 67.0 / 2.39 ms, M 69.4 / 3.47 ms, L 72.7 / 4.66 ms, X 73.3 / 7.36 ms. In the same table: RTMO-S 67.6 / 2.55 ms, RTMO-M 71.0 / 3.51 ms, RTMO-L 72.4 / 4.89 ms; YOLO26-N 56.3 / 1.40 ms, S 62.4 / 1.47 ms, M 68.4 / 2.28 ms, L 69.6 / 2.92 ms, X 71.4 / 4.45 ms; YOLO11-X 67.2 / 4.93 ms — [DETRPose paper](https://arxiv.org/html/2506.13027)
- CrowdPose test AP (crowded scenes), same paper: RTMO-S 67.3, RTMO-M 71.1, RTMO-L 73.2; DETRPose-S 67.4, M 72.0, L 73.3, X 75.1; the heavy ED-Pose Swin-L reaches 72.9 at 92 ms — [DETRPose paper](https://arxiv.org/html/2506.13027)
- OCHuman test AP (heavy person-person occlusion), same paper: YOLO11-S/M/L/X 33.4 / 35.3 / 37.5 / 38.3; YOLOv8-X 38.7; RTMO-S/M/L 40.9 / 40.6 / 41.6; DETRPose-S/M/L/X 42.2 / 41.6 / 45.2 / 45.8 — [DETRPose paper](https://arxiv.org/html/2506.13027)
- RF-DETR Keypoint (Preview) from Roboflow: 71.8 COCO keypoint AP at 9.7 ms, 40.7M parameters, Apache-2.0. RF-DETR detection Nano/Small/Medium/Large are Apache-2.0 (48.4 / 53.0 / 54.7 / 56.5 COCO AP at 2.3 / 3.5 / 4.4 / 6.8 ms on a T4, TensorRT FP16), while the Atto/Femto/Pico/XL/2XL and NAS models are under Roboflow's PML 1.0 licence (checked Dec 2026) — [RF-DETR repository](https://github.com/roboflow/rf-detr)
- ER-Pose (preprint, 9 Mar 2026): a YOLO-style single-stage pose model with no post-processing, evaluated on COCO, CrowdPose and OCHuman; reports gains over a YOLO-Pose baseline (for the nano size, +3.2 AP on COCO and +6.7 on CrowdPose without pre-training) — [ER-Pose paper](https://arxiv.org/abs/2603.08681)

**ViTPose / ViTPose++ (accuracy-oriented top-down, 2022-2023)**
- Apache-2.0. COCO val AP at 256x192: ViTPose-B 75.8, L 78.3, H 79.1; ViTPose++ S 75.8, B 77.0, L 78.6, H 79.4; best reported 81.1 AP on COCO test-dev with a ViTAE-G backbone (no public weights for that one). Last dated README entry is Jan 2023 — [ViTPose repository](https://github.com/ViTAE-Transformer/ViTPose)
- ViTPose occlusion numbers are measured differently from the one-stage models above: OCHuman AP *with ground-truth person boxes* is 88.0 (B), 90.9 (L/H); CrowdPose test AP with a YOLOv3 detector is 74.7 (B), 76.6 (L), 76.3 (H) — [ViTPose repository](https://github.com/ViTAE-Transformer/ViTPose)

**Meta Sapiens (2024) and Sapiens2 (2026)**
- Sapiens: ViT models of 0.3B / 0.6B / 1B / 2B parameters, pretrained on 300 million human images, native 1024x1024 input, covering 2D pose, body-part segmentation, depth and normals — [Sapiens repository](https://github.com/facebookresearch/sapiens)
- The Sapiens LICENSE file is CC BY-NC 4.0: rights granted for non-commercial purposes only (checked Dec 2026) — [Sapiens LICENSE](https://raw.githubusercontent.com/facebookresearch/sapiens/main/LICENSE)
- Sapiens2 was released 24 Apr 2026: models from 0.1B to 5B parameters, pretrained on 1 billion human images, 1024x768 input (one 4K variant), 308 whole-body keypoints, safetensors checkpoints — [Sapiens2 repository](https://github.com/facebookresearch/sapiens2)
- The Sapiens2 License is a royalty-free limited licence whose restrictions prohibit use "for purposes of surveillance, including any research or development relating to surveillance" and "for biometric processing", plus identifying individuals; Meta may audit use (checked Dec 2026) — [Sapiens2 LICENSE](https://raw.githubusercontent.com/facebookresearch/sapiens2/main/LICENSE.md)

**MediaPipe**
- MediaPipe Pose Landmarker (BlazePose-based) outputs 33 landmarks in image and world coordinates; the `num_poses` option sets the maximum number of people and defaults to 1 — [Google MediaPipe Pose Landmarker guide](https://ai.google.dev/mediapipe/solutions/vision/pose_landmarker)

### Inferences
- The same model is reported with different numbers in different sources: RTMO-L is 74.8 COCO AP in its own paper but 72.4 in the DETRPose table; YOLO11x-pose is 69.5 in Ultralytics docs but 67.2 in the DETRPose table. The likely cause is different training data (RTMO's headline figure uses extra datasets) and evaluation settings, but I did not confirm this. Treat cross-source differences of 1-3 AP as noise and benchmark candidates on real gym footage.
- For the gym case (lying on benches, bending over, rack occlusion), the OCHuman column is more predictive than COCO AP. On it the real-time ranking is DETRPose > RTMO > YOLOv8/11, and none exceeds 46 AP, versus 67-75 on CrowdPose. Expect missing or wrong keypoints whenever two bodies overlap; the product should carry a per-keypoint confidence and avoid counting reps from low-confidence frames.
- Top-down RTMPose is probably the safer first choice for 2-8 fixed cameras: a person detector plus a per-person crop gives the highest per-person accuracy (RTMPose-m 75.8 AP at about 2.3 ms per crop on a 1660 Ti) and the same detector boxes feed the tracker. One-stage RTMO/DETRPose/YOLO-pose cost the same whether there are 2 or 20 people, which matters for full classes.
- Rough capacity estimate (my arithmetic from the Ultralytics detection table, not a measurement): a small detector at about 7 ms FP16 on an Orin Nano Super is about 140 inferences per second of pure inference; 8 streams at 10-15 fps need 80-120 per second before pose crops, decoding, tracking and re-ID. An Orin Nano is therefore marginal for 8 streams with top-down pose; Orin NX/AGX Orin or a mini PC with a consumer GPU has real headroom. Processing at 10-15 fps rather than 30 is likely sufficient for rep counting.
- Sapiens/Sapiens2 are unusable here on licence alone (v1 non-commercial; v2 bans biometric processing and surveillance, which is what member tracking in a gym is), independent of their heavy compute.
- MediaPipe's single-person default and phone-oriented design make it a poor fit for wall cameras with many people; it is better suited to a member's own phone.

### Gaps
- No published pose-model benchmark on Jetson Orin Nano/NX/AGX was found for RTMPose, RTMO, DETRPose or YOLO-pose; the only Jetson tables found are Ultralytics detection models. This must be measured on the target device.
- OCHuman and CrowdPose numbers for YOLO26-pose and RTMPose (detector-box protocol) were not retrieved (DETRPose appendix Table 12 reportedly has YOLO26 on OCHuman but I did not read the values).
- I did not confirm the current maintenance status or latest release date of MMPose itself, or the licence text of the DETRPose code repository (only the paper's CC BY 4.0 licence was seen).
- Sapiens/Sapiens2 pose accuracy and speed figures were not on the pages read.
- The MediaPipe licence (believed Apache-2.0) and DWPose's licence/training-data terms were not confirmed from primary pages.
- No benchmark exists for gym-specific poses (supine on bench, deep squat behind a rack, wall-camera viewpoint); all figures are from general datasets.

## 2. Is 3D pose / mesh recovery from a single fixed camera practical and useful for exercise form and rep analysis?

### Takeaway
Single-camera 3D is usable as an add-on but not as the foundation: the mesh-recovery research models mostly depend on the SMPL body model (non-commercial without a Meshcapade licence), and the one commercially licensed option (Meta SAM 3D Body with the MHR body model) runs at roughly 0.1-0.5 s per person even after acceleration. For a first product, 2D keypoints over time are enough for rep counting and rest timing; 3D is better obtained by triangulating 2D keypoints from two calibrated overlapping cameras or by a lightweight 2D-to-3D lifter.

### Cited Findings
- SAM 3D Body (Meta, Nov 2025) checkpoints and code are under the SAM License; the MHR body model it outputs is described as released under a permissive commercial licence — [SAM 3D Body model card](https://huggingface.co/facebook/sam-3d-body-dinov3/blob/main/README.md)
- A third-party summary of the SAM License describes it as worldwide, royalty-free, permitting commercial use, with conditions (pass the licence on, no military/weapons/espionage uses, trade-control compliance) and a clause letting Meta change terms — [Roboflow licence summary](https://roboflow.com/model-licenses/segment-anything-3)
- The original SAM 3D Body is slow: the Fast SAM 3D Body paper (arXiv, Mar 2026) says its latency of several seconds per image precludes real-time use, reports up to a 10.9x end-to-end speed-up with on-par fidelity, and a real-time demo at about 65 ms per frame on an RTX 5090 — [Fast SAM 3D Body](https://arxiv.org/abs/2603.15603)
- A developer write-up reports about 490 ms per person for SAM 3D Body and 106 ms for Fast SAM 3D Body, and argues MHR is the only body model with a commercial HMR path because HMR 2.0, TokenHMR, SMPLer-X, ROMP, HybrIK and WHAM all output SMPL parameters whose model files are non-commercial (secondary source, vendor-adjacent) — [DEV Community article](https://dev.to/arkadiuss/a-3d-body-scan-for-nine-cents-without-smpl-4me1)
- The SMPL-X model licence is for academic research and directs commercial users to licensing through Meshcapade — [SMPL-X model licence](https://smpl-x.is.tue.mpg.de/modellicense.html)
- A packaging of GVHMR states its weights follow the original GVHMR licence (non-commercial research) and that SMPL/SMPL-X files are registration-gated and cannot be redistributed — [GVHMR on Hugging Face](https://huggingface.co/ryanrudes/gvhmr)
- `rtmlib` ships RTMW3D (133-keypoint 3D whole-body, 68.0 AP listed for RTMW3D-x) under Apache-2.0 code terms — [rtmlib](https://github.com/Tau-J/rtmlib)
- A November 2026 evaluation on the Fit3D fitness dataset compared monocular lifters (TCPFormer, PoseMamba-L) fed by RTMPose or YOLO-Pose 2D keypoints against a multi-view model (MVGFormer); it finds 2D detector quality strongly affects lifting accuracy and concludes that 2D detection quality, temporal modelling and post-processing filters must be considered jointly for exercise analysis — [Fitness 3D pose evaluation](https://arxiv.org/abs/2611.02929)
- MediaPipe Pose Landmarker returns 33 landmarks in world (3D) coordinates from a single view — [Google MediaPipe Pose Landmarker guide](https://ai.google.dev/mediapipe/solutions/vision/pose_landmarker)

### Inferences
- Rep counting, tempo, rest time and exercise classification can be built on 2D keypoint trajectories; these do not need metric 3D. Form metrics that depend on depth (knee valgus seen from the side, bar path toward/away from camera) are where monocular 3D is least reliable, because depth along the camera axis is the ambiguous dimension.
- Because the gym will buy its own cameras, placing two cameras with overlapping views of each station and calibrating them once gives triangulated 3D from the same 2D pose model at almost no extra compute, and also resolves most occlusions. This is a design choice the hardware purchase should account for.
- SAM 3D Body is realistic only as an offline or on-demand step (for example, analysing one flagged lift), not as a continuous 8-stream process on a Jetson.
- Camera-estimated load ("how much weight they lifted") is not answered by pose or mesh models at all; it needs plate/dumbbell detection or equipment sensors, which is outside this research scope.

### Gaps
- The abstract of the Nov 2026 fitness evaluation gives no MPJPE or joint-angle error values; I could not quote monocular versus multi-view error in degrees or millimetres.
- Licence terms and speed for WHAM, 4D-Humans/HMR2, TRAM and MotionBERT were not confirmed from their own repositories (one secondary source says 4D-Humans code is MIT but depends on SMPL).
- I did not read the SAM License text in full; commercial permission rests on Meta's model card plus third-party summaries.
- No source was found measuring 3D pose accuracy from a high wall-mounted camera angle on gym exercises specifically.

## 3. Which person trackers are best, and what do benchmark identity-switch rates imply for following one person through a 60-minute class?

### Takeaway
Motion-only trackers (ByteTrack, OC-SORT) are fast and fine on pedestrian benchmarks but collapse on association quality when people look alike and move irregularly (DanceTrack IDF1 about 52-55); adding appearance and learned association (Deep OC-SORT, BoT-SORT, CAMELTrack, SAM2-based trackers) raises that to 61-84 IDF1 but still not to "never swaps". No tracker can be trusted to hold one identity for 60 minutes on its own, so the system needs periodic identity re-anchoring (check-in zone, face, cross-camera geometry, wearable signal) and should treat tracker output as short tracklets to be stitched.

### Cited Findings

**Classic tracking-by-detection (2021-2023 papers)**
- MOT17 test (pedestrians; HOTA / MOTA / IDF1 / ID switches): ByteTrack 63.1 / 80.3 / 77.3 / 2,196; OC-SORT 63.2 / 78.0 / 77.5 / 1,950; StrongSORT 63.5 / 78.3 / 78.5 / 1,446; StrongSORT++ (offline post-processing) 64.4 / 79.6 / 79.5 / 1,194; Deep OC-SORT 64.9 / 79.4 / 80.6 / 1,023 (paper Feb 2023) — [Deep OC-SORT paper](https://ar5iv.labs.arxiv.org/html/2302.11813)
- MOT20 test (very crowded; HOTA / MOTA / IDF1 / ID switches): ByteTrack 61.3 / 77.8 / 75.2 / 1,223; OC-SORT 62.1 / 75.5 / 75.9 / 913; StrongSORT 61.5 / 72.2 / 75.9 / 1,066; Deep OC-SORT 63.9 / 75.6 / 79.2 / 779 — [Deep OC-SORT paper](https://ar5iv.labs.arxiv.org/html/2302.11813)
- DanceTrack test (similar clothing, irregular motion; HOTA / IDF1 / AssA): SORT 47.9 / 50.8 / 31.2; ByteTrack 47.3 / 52.5 / 31.4; OC-SORT 55.1 / 54.6 / 38.3; StrongSORT++ 55.6 / 55.2 / 38.6; Deep OC-SORT 61.3 / 61.5 / 45.8, with detection-driven MOTA near 90 for all of them — [Deep OC-SORT paper](https://ar5iv.labs.arxiv.org/html/2302.11813)
- The DanceTrack authors report that all algorithms show a significant drop from MOT17 to DanceTrack on HOTA, IDF1 and AssA, which is why it is used to test association under uniform appearance — [DanceTrack paper](https://arxiv.org/pdf/2111.14690)

**2025 trackers**
- CAMELTrack (May 2025; learned association over box, re-ID and optional pose-keypoint cues). DanceTrack test HOTA / IDF1: 66.1 / 71.1, and 69.3 / 74.9 with RTMPose keypoints as an extra cue; compared with Hybrid-SORT 65.7 / 67.4, DiffMOT 62.3 / 64.0, MOTIP 67.5 / 72.2, MeMOTR 68.5 / 71.2 — [CAMELTrack paper](https://arxiv.org/html/2505.01257v1)
- SportsMOT test (team sports, similar kit) HOTA / IDF1: ByteTrack 62.1 / 69.1; OC-SORT 68.1 / 68.0; MixSORT 74.1 / 74.4; DiffMOT 76.2 / 76.1; Deep-EIoU 77.2 / 79.8; MOTIP 71.9 / 75.0; CAMELTrack 80.4 / 84.8 — [CAMELTrack paper](https://arxiv.org/html/2505.01257v1)
- CAMELTrack on MOT17 test: 62.4 HOTA / 76.5 IDF1 at about 13 FPS; its per-frame cost is 24.4 ms YOLOX + 16.8 ms RTMPose + 16 ms BPBReID + 18 ms association (hardware not stated in the part read). On PoseTrack21 val with private detections it reaches 66.0 HOTA / 76.0 IDF1 — [CAMELTrack paper](https://arxiv.org/html/2505.01257v1)
- SAM2MOT (Apr 2025, revised Nov 2025; tracking-by-segmentation on SAM 2.1-large with a Co-DINO or Grounding-DINO detector, no fine-tuning): DanceTrack test 75.8 HOTA / 83.9 IDF1 / 72.2 AssA (Grounding-DINO-L) versus MOTIP 73.7 / 79.4 and MOTRv2 69.9 / 71.7 in the same table. The authors name inference speed as the main limitation (no FPS given) and note that SAM2's memory is short-term so extended occlusions cause track loss — [SAM2MOT paper](https://arxiv.org/html/2504.04519v5)

**SAM 3 / SAM 3.1 (Meta)**
- SAM 3 is an 848M-parameter model that detects, segments and tracks all instances of a text- or exemplar-prompted concept in video; SAM 3.1 "Object Multiplex" (27 Mar 2026) adds shared-memory joint multi-object tracking described as significantly faster. Video results: pHOTA 58.0 on SA-V test (human 70.5), 69.9 on YT-Temporal-1B, HOTA 44.5 on LVVIS. Requires a CUDA GPU; the repo gives no FPS figures. Licence: SAM License — [SAM 3 repository](https://github.com/facebookresearch/sam3)
- SAM and SAM 2 are Apache-2.0, whereas SAM 3 uses the custom SAM License; Roboflow notes SAM 3 is computationally expensive and needs a large GPU — [Roboflow licence summary](https://roboflow.com/model-licenses/segment-anything-3)

**BoxMOT (the common Python tracker library)**
- BoxMOT bundles occluboost, BoT-SORT, BoostTrack, StrongSORT, Deep OC-SORT, ByteTrack, Hybrid-SORT, OC-SORT and SFSORT, with C++ ports for some. Its own table, MOT17 ablation split (HOTA / MOTA / IDF1): occluboost 71.10 / 78.50 / 85.28; BoT-SORT 69.68 / 78.23 / 82.33; BoostTrack 69.25 / 75.91 / 83.20; StrongSORT 68.05 / 76.19 / 80.76; Deep OC-SORT 67.95 / 75.83 / 80.54; ByteTrack 67.68 / 78.04 / 79.16; OC-SORT 66.44 / 74.55 / 77.90. SportsMOT val HOTA / IDF1: occluboost 83.17 / 89.36; Hybrid-SORT 81.14 / 81.88; StrongSORT 79.80 / 80.27; BoT-SORT 76.93 / 78.30; ByteTrack 67.93 / 76.90 (checked Dec 2026) — [BoxMOT repository](https://github.com/mikel-brostrom/boxmot)
- BoxMOT is licensed AGPL-3.0, and each integrated detector/segmentor keeps its own upstream licence — [BoxMOT repository](https://github.com/mikel-brostrom/boxmot)

### Inferences
- A gym class resembles DanceTrack/SportsMOT (similar clothing, non-linear motion, frequent crossing) far more than MOT17 (pedestrians walking). On those benchmarks even the best practical trackers have IDF1 of roughly 75-85, meaning a meaningful share of frames carry the wrong identity. Benchmark clips are also short; errors accumulate over a 60-minute session and an identity swap, once made, persists until something corrects it. So "follow one person for an hour from the tracker alone" should be assumed false.
- The design that follows: (a) fixed cameras with known floor geometry, so position continuity is a strong cue; (b) short, high-confidence tracklets rather than forced long tracks; (c) explicit re-anchoring events (check-in spot, face when visible, station assignment, Apple Watch motion/heart-rate correlation with observed movement); (d) offline stitching after the class, since the product does not need live identity. Offline association consistently beats online in the benchmarks above and in the AI City results in section 4.
- Pose keypoints help association (CAMELTrack gains +3.2 HOTA on DanceTrack from adding them) and the pose model is already being run, so a keypoint-aware association step is nearly free.
- Licensing shapes the choice: ByteTrack/OC-SORT-style logic is simple enough to implement in-house; BoxMOT is AGPL-3.0 and so carries the same open-sourcing obligation as Ultralytics for a closed-source service. SAM 2 (Apache-2.0) is usable commercially but SAM2/SAM3-based tracking is too heavy for a Jetson handling 2-8 streams; it is plausible only for offline re-processing on a desktop GPU or in the cloud.

### Gaps
- BoT-SORT's MOT17/MOT20/DanceTrack test-set numbers were not retrieved from a primary source (it appears only in BoxMOT's ablation table). "occluboost" appears in BoxMOT's table but I found no paper or description for it.
- No FPS figures for SAM 2, SAM 3 or SAM2MOT with many tracked people were found; no SAM 3 result on DanceTrack/MOT17 was found.
- No benchmark measures identity persistence over 30-60 minute continuous indoor sequences; the 60-minute implication above is reasoning from short-clip metrics, not a measured result.
- CAMELTrack's code licence, and the licences of the re-ID weights each tracker ships with, were not confirmed.
- MOT17/MOT20 test numbers for 2025-2026 trackers (BoostTrack++, NOOUGAT and others) were not collected.

## 4. Multi-camera tracking and person re-identification: best models, accuracy, behaviour when everyone wears similar gym clothes, AI City Challenge results, and commercial licensing of weights

### Takeaway
Appearance re-ID scores in the mid-90s rank-1 on its home benchmarks but drops steeply across domains and when clothing is not distinctive, so it should be a secondary cue behind camera geometry and time. Leading multi-camera systems in the AI City Challenge are offline, calibration- and 3D-driven, and even the 2025 winner reached only about 70 HOTA on clean synthetic data. Almost all public re-ID weights are trained on research-only datasets; NVIDIA's TAO ReIdentificationNet is the main vendor-supplied option, with its own EULA and tool restrictions, and fine-tuning on the gym's own consented footage is the cleanest route.

### Cited Findings

**Re-ID model accuracy on standard benchmarks**
- OSNet (2.2M parameters, 0.98 GFLOPs): Market-1501 rank-1 94.2 / mAP 82.6; MSMT17 rank-1 74.9 / mAP 43.8. OSNet x0.25 (0.2M parameters): Market-1501 91.2 / 75.0; MSMT17 61.4 / 29.5 — [Torchreid model zoo](https://kaiyangzhou.github.io/deep-person-reid/MODEL_ZOO.html)
- OSNet cross-domain (trained elsewhere, tested on Market-1501) rank-1 / mAP: MSMT17 to Market-1501, osnet_ain_x1_0 70.1 / 43.3 and osnet_x1_0 66.6 / 37.5; multi-source training (MSMT17 + Duke + CUHK03) to Market-1501, osnet_ain_x1_0 73.3 / 45.8 — [Torchreid model zoo](https://kaiyangzhou.github.io/deep-person-reid/MODEL_ZOO.html)
- TransReID (2021): 64.9 mAP / 83.3 rank-1 on MSMT17 with its JPM and SIE modules — [TransReID paper](https://arxiv.org/pdf/2102.04378)
- CLIP-ReID (2022), ViT version without re-ranking: MSMT17 73.4 mAP / 88.7 rank-1, and 75.8 / 89.7 with SIE and OLP; Market-1501 90.5 mAP / 95.4 rank-1 — [CLIP-ReID paper](https://arxiv.org/pdf/2211.13977)
- SOLIDER (2023), mAP / rank-1 without re-ranking: Swin-T MSMT17 67.4 / 85.9 and Market-1501 91.6 / 96.1; Swin-S 76.9 / 90.8 and 93.3 / 96.6; Swin-B 77.1 / 90.7 and 93.9 / 96.9. With re-ranking Swin-B reaches 86.5 / 91.7 on MSMT17 and 95.6 / 96.7 on Market-1501. The repository is labelled MIT — [SOLIDER-REID repository](https://github.com/tinyvision/SOLIDER-REID)
- NVIDIA TAO ReIdentificationNet Transformer (Swin backbone, input 256x128, 256- or 1024-dim embedding), on NVIDIA's internal test protocol: swin_tiny 93.3 mAP / 95.3 rank-1; swin_base 1024-dim 94.6 / 96.2; swin_tiny_v2 trained with extra proprietary data 94.9 / 96.9. Training data: Market-1501 (751 identities), a sample of the AI City 2023 MTMC people-tracking set (106 identities) and an NVIDIA proprietary set (2,969 identities), after self-supervised pre-training on about 3 million crops. The card says accuracy on external images is expected to be lower and recommends fine-tuning (checked Dec 2026) — [NVIDIA NGC model card](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/tao/models/reidentificationnet_transformer)

**Generalisation and similar clothing**
- A January 2026 study ("Person Re-ID in 2025") tested 11 models on 9 datasets. Reported mAP: OSNet 83.57 on Market-1501 but 3.37 on MSMT17; CLIP-ReID 66.22 on MSMT17, 50.59 on Market-1501, 58.28 on Duke, 39.83 on CUHK03, 16.32 on LaST, 13.93 on IUSReID (severe occlusion) and 7.93 on CelebReID (clothing variation). Zero-shot foundation models were far worse: SigLIP2 about 5-6 mAP on Market-1501/MSMT17, DINOv2 about 0.3-4.7. The authors conclude no single model combines strong surveillance performance with cross-domain generalisation. (The paper has internal inconsistencies about which dataset OSNet was trained on.) — [Person Re-ID in 2025](https://arxiv.org/html/2601.20598v1)
- Clothes-changing benchmarks show how much re-ID leans on clothing: on PRCC in the clothes-changing setting a 2025 method (IFD) reports 65.3 rank-1 / 61.7 mAP, and on LTCC 64.3 rank-1 / 42.3 mAP, with the earlier CCFA baseline at 61.2 / 58.4 and 45.3 / 22.1 — [IFD paper](https://arxiv.org/pdf/2501.05851)
- On SportsMOT, where players share kit, appearance-and-motion trackers reach 74-85 IDF1 rather than near-perfect association (see section 3) — [CAMELTrack paper](https://arxiv.org/html/2505.01257v1)

**AI City Challenge multi-camera people tracking**
- 2025 (9th challenge) Track 1 "Multi-Camera 3D Perception": synthetic NVIDIA Omniverse data, 42 hours from 504 cameras across 19 indoor layouts (warehouse, hospital, retail, office) in one section of the report, with a larger figure elsewhere in the same report; classes are people, robots and forklifts; RGB, calibration and optional depth maps provided. Metric is 3D HOTA with 3D-box IoU matching and a 10% bonus for online methods. Leaderboard: ZV 69.91 (offline), SKKU-AutoLab 63.14 (offline), TeamQDT 28.75 (online), UTE AI Lab 25.40 (online) — [9th AI City Challenge report](https://arxiv.org/html/2508.13564v1)
- 2025 methods: the winner fused depth maps into a unified point cloud with a transformer 3D detector (V-DETR) and combined short-term online tracking with global offline association; second place used BEV tracklets linked to point-cloud clusters plus ViT re-ID and pose-based yaw; the report notes offline methods led in accuracy — [9th AI City Challenge report](https://arxiv.org/html/2508.13564v1)
- 2024 (8th challenge) Track 1 was multi-target multi-camera people tracking with more cameras and characters, 3D annotation and camera matrices, and new rules encouraging online tracking — [8th AI City Challenge report](https://arxiv.org/abs/2404.09432)
- A CVPR 2024 workshop paper from the 2024 Track 1 reports the highest HOTA of 71.94% for its team's offline method (figure taken from a search-result summary of the paper, not read in full) — [Yoshida et al., CVPRW 2024](https://openaccess.thecvf.com/content/CVPR2024W/AICity/papers/Yoshida_Overlap_Suppression_Clustering__for_Offline_Multi-Camera_People_Tracking_CVPRW_2024_paper.pdf)

**Licensing of re-ID weights and data**
- A mirror of the Market-1501 readme states the dataset "should be used for research only. Please DO NOT distribute or use it for commercial purpose" (third-party copy of the original notice) — [Market-1501 mirror on Hugging Face](https://huggingface.co/datasets/Lekim89/market1501)
- Redistributed OSNet weights are labelled MIT (matching the upstream Torchreid repository licence), with an explicit warning that the training datasets carry research-oriented terms and that production users should review their own use case — [LibreReID OSNet card](https://huggingface.co/LibreYOLO/LibreReID-osnet)
- Luxonis lists its OSNet model as MIT with commercial use allowed — [Luxonis model zoo](https://models.luxonis.com/luxonis/osnet/aim_56shrgyoKdoJrz1Wu8qKWV)
- NVIDIA's ReIdentificationNet Transformer is "covered by the Model EULA" (NVIDIA AI Enterprise EULA terms on download), is marked "No Enterprise support", and "can only be used with" TAO Toolkit, DeepStream SDK or TensorRT — [NVIDIA NGC model card](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/tao/models/reidentificationnet_transformer)
- NVIDIA's documentation gives a different AI City identity count for the same model (156 rather than 106) and names the pre-training set as NV-PeopleCrops with about 3.2M unlabelled images — [NVIDIA TAO documentation](https://docs.nvidia.com/tao/tao-toolkit/text/model_zoo/cv_models/reidentificationnet_transformer.html)

### Inferences
- In a gym, clothing-based re-ID is weakest exactly where it is needed: many members in dark shorts and plain tops, viewed from behind or lying down, under changing occlusion. Benchmarks with distinctive street clothes (Market-1501, about 95 rank-1) overstate what to expect; cross-domain (about 66-73 rank-1) and clothes-changing (about 65 rank-1) numbers are the more honest planning figures before any fine-tuning.
- Within a single visit clothing does not change, so a per-session appearance gallery built at check-in (several crops from several angles) is much easier than general re-ID: the task is closed-set among the 10-30 people currently in the room, not open-set retrieval among thousands. Closed-set matching combined with floor-position continuity across calibrated cameras is the realistic route to acceptable identity accuracy.
- The AI City winners rely on calibrated cameras, 3D/BEV reasoning and offline global association rather than on re-ID alone, and scores are 63-72 HOTA on synthetic data with perfect calibration. This supports designing the gym with overlapping, calibrated cameras and doing identity resolution after the session.
- "MIT" or "Apache" on a re-ID repository covers the code and the author's grant on the weights; it does not remove the research-only terms of Market-1501/MSMT17-style training data. For a paid US product the low-risk options are (1) NVIDIA's model under its EULA if the deployment already uses TensorRT/DeepStream, or (2) training/fine-tuning a small model (OSNet-size, 2.2M parameters) on the gym's own footage collected with member consent, starting from a backbone with clean provenance.
- OSNet's size (about 1 GFLOP) means re-ID embedding cost is negligible next to detection and pose on any Orin-class device.

### Gaps
- The MSMT17 licence text and the status of DukeMTMC (widely reported as withdrawn) were not confirmed from primary pages.
- Whether NVIDIA's Model EULA permits use in a commercial product without an NVIDIA AI Enterprise subscription was not confirmed; the card does not say "commercial use" explicitly for the Transformer variant. Jetson throughput for this model was not listed.
- AI City 2023 Track 1 results and the full 2024 leaderboard were not retrieved; the 2024 top score comes from a search summary.
- No study was found that measures re-ID accuracy specifically among people in similar athletic clothing inside a gym; the similar-clothing conclusion is drawn from sports-tracking and clothes-changing benchmarks.
- I found no "foundation" re-ID model with both strong cross-domain accuracy and clearly commercial weights. SOLIDER's pre-training data terms (believed to be the LUPerson web-video set) were not confirmed.
- No head-to-head 2025-2026 table of CLIP-ReID vs SOLIDER vs TransReID under one protocol was found; the figures above are from each model's own paper/repo.

## 5. Face recognition at CCTV distance for re-acquiring identity: commercially licensed options and realistic accuracy at 5-10 m

### Takeaway
Face matching is commercially available (OpenCV's SFace under Apache-2.0, AWS Rekognition as a paid API, InsightFace only with a purchased licence), but at 5-10 m from a wide-angle wall camera faces are typically only about 8-25 pixels between the eyes, which is at or below the range where matchers stay reliable, before accounting for downward camera angle, motion blur and people facing away. Face should be used at a deliberate choke point (entrance/check-in camera at 1-3 m), not as a floor-wide re-identification signal.

### Cited Findings
- InsightFace code is MIT, but its README says the open-sourced recognition model packs such as buffalo_l require contacting InsightFace for licensing — [InsightFace README](https://raw.githubusercontent.com/deepinsight/insightface/HEAD/README.md)
- InsightFace's licensing page states the pretrained packages are for non-commercial academic research only and that any commercial product, SaaS API or enterprise deployment needs a separate commercial model licence (checked Dec 2026) — [InsightFace licensing page](https://www.insightface.ai/solutions/face-recognition-licensing)
- OpenCV Zoo is Apache-2.0 at repository level, with the note that individual models have their own licences; it publishes benchmark timings including Jetson devices (as an image table) — [OpenCV Zoo](https://github.com/opencv/opencv_zoo)
- OpenCV's SFace recogniser (MobileFaceNet trained with the SFace loss, ONNX, with int8-quantised variants): all files Apache-2.0; accuracy from the repo's evaluation tool is 0.9940 (0.9932 quantised); the demo pairs it with the YuNet detector — [OpenCV SFace model card](https://huggingface.co/opencv/face_recognition_sface)
- AWS Rekognition guidance: it "can recognize faces as small as 50 x 50 pixels in image resolutions up to 1920 x 1080", higher-resolution images need a larger minimum face size, and larger faces give more accurate comparisons. Recommended pose limits are pitch under 30 degrees face-down and 45 degrees face-up, yaw under 45 degrees; images should be sharp, evenly lit, eyes visible, not occluded — [AWS Rekognition documentation](https://docs.aws.amazon.com/rekognition/latest/dg/recommendations-facial-input-images.html)
- A 2025 controlled study on downsampled mugshots measured ArcFace verification accuracy by inter-pupillary distance (IPD): 96.9% at 30 px, 98.4% at 20 px, 100% at 15 px, 95.3% at 10 px and 26.6% at 5 px; human reviewers fell from 66.2% at 30 px to 50.7% at 10 px and 35.9% at 5 px. It cites forensic guidance (OSAC) of 64-128 px IPD for face recognition systems, with 64 px possibly sufficient only in ideal conditions. Data were frontal, controlled images, so results may not transfer to surveillance footage — [Peepers & Pixels](https://arxiv.org/html/2503.20108v1)
- Research on recognition at long range (the BRIAR programme) fuses face with body shape and gait because face alone is unreliable; its degraded-quality sets have IPD between 15 and 100 px — [Person Recognition at Altitude and Range](https://arxiv.org/html/2505.04616v1)

### Inferences
- Pixel budget, my own geometry (assumes a 90-degree horizontal field of view and an average adult IPD of about 63 mm): a 4K camera (3840 px wide) covers 16 m of width at 8 m distance, about 240 px per metre, so IPD is about 15 px; at 5 m it is about 24 px. A 1080p camera gives about 12 px at 5 m and about 8 px at 8 m. Rekognition's 50 x 50 px minimum face at 1080p corresponds to being within roughly 3 m of such a camera. These are best-case, frontal, sharp-image figures.
- The controlled-study cliff between 10 px and 5 px IPD, combined with steep downward angles from wall/ceiling mounts (Rekognition wants pitch under 30 degrees), exercise postures and motion blur, means floor-wide face re-acquisition at 5-10 m will work only opportunistically. A narrow-field or 4K camera aimed at the entrance or check-in spot at head height turns face into a reliable anchor event.
- This matches the user's chosen design (check-in link plus optional face): enrol at sign-up, match at a controlled check-in point, then carry identity by body tracking, and treat any later face hit on the floor as a bonus correction.
- Face templates are biometric identifiers under US state laws; whichever engine is used, an on-device open model (SFace) keeps templates off third-party servers, while Rekognition sends images to AWS. That trade-off belongs to the legal/privacy workstream.

### Gaps
- YuNet's own licence file was not read (a secondary source says the YuNet + SFace pair is Apache-2.0; I recall YuNet being MIT, unconfirmed). dlib's licence and accuracy were not checked.
- SFace's 0.994 figure does not name its benchmark on the page read (probably LFW); no low-resolution or surveillance-condition accuracy was found for SFace or YuNet, and SFace is a small 2021 model likely to degrade faster than ArcFace-class models at small face sizes.
- No NIST FRTE/FIVE figure tying accuracy to a specific distance or IPD for overhead cameras was found; I did not retrieve current vendor rankings.
- AWS Rekognition pricing and any commercial SDK alternatives (and their costs) were not researched.

## 6. Licence pitfalls for a commercial product (Ultralytics AGPL-3.0 and enterprise licence, MMPose/rtmlib Apache-2.0, weights trained on non-commercial data)

### Takeaway
Three separate layers must each be clear: the code licence, the weight licence, and the terms of the datasets the weights were trained on. Ultralytics YOLO (any version, including weights you train yourself and SaaS/internal use) and BoxMOT are AGPL-3.0 and need either full open-sourcing or a paid licence with unpublished, quote-based pricing; the Apache-2.0 stack (RTMPose/RTMO via rtmlib or MMPose, RF-DETR base sizes, YOLOX, SAM 2, ViTPose, OpenCV SFace) avoids that, with residual dataset-terms risk on some weights.

### Cited Findings
- Ultralytics states that all YOLO trained models fall under AGPL-3.0 by default and that the licence covers both the training code and the models produced; using custom-trained or fine-tuned models in a proprietary or commercial setting requires an Enterprise License. Internal business tools, SaaS platforms, APIs and cloud systems using YOLO behind the scenes are all listed as needing it, and the FAQ says deploying via SaaS/API does not avoid AGPL obligations. AGPL compliance means releasing the complete source of the whole derivative work, including the larger application and, where applicable, model weights (checked Dec 2026) — [Ultralytics licence page](https://www.ultralytics.com/license)
- Enterprise Licence pricing is not published: it is "tailored to each organization's size and specific use case" via a request form, can be scoped to a project or the whole organisation, and the comparison table includes an annual-fee row. The page does not mention exported ONNX/TensorRT models specifically — [Ultralytics licence page](https://www.ultralytics.com/license)
- The YOLO26 pose documentation itself says an application that tracks body movements with these keypoints, if kept closed-source, needs an Enterprise License — [Ultralytics pose docs](https://docs.ultralytics.com/tasks/pose/)
- Ultralytics lists embedded deployment on hardware and edge devices and closed SaaS products as Enterprise cases — [Ultralytics blog](https://www.ultralytics.com/blog/is-yolo-free-for-commercial-use)
- Roboflow states it is an authorised licensor of Ultralytics models, with self-hosted commercial deployment tied to its own enterprise tiers — [Roboflow](https://roboflow.com/ultralytics)
- `rtmlib` and RTMPose code are Apache-2.0; the README separately warns that weights trained on non-commercial datasets (COCO-WholeBody is named) have their own terms — [rtmlib](https://github.com/Tau-J/rtmlib)
- RF-DETR: the package, Nano/Small/Medium/Large detectors, segmentation models and the Keypoint preview are Apache-2.0; Atto/Femto/Pico/XL/2XL and NAS models are under Roboflow's PML 1.0 — [RF-DETR repository](https://github.com/roboflow/rf-detr)
- BoxMOT is AGPL-3.0 — [BoxMOT repository](https://github.com/mikel-brostrom/boxmot)
- ViTPose is Apache-2.0 — [ViTPose repository](https://github.com/ViTAE-Transformer/ViTPose)
- Sapiens is CC BY-NC 4.0 (non-commercial) — [Sapiens LICENSE](https://raw.githubusercontent.com/facebookresearch/sapiens/main/LICENSE); Sapiens2 prohibits surveillance and biometric processing — [Sapiens2 LICENSE](https://raw.githubusercontent.com/facebookresearch/sapiens2/main/LICENSE.md)
- SAM and SAM 2 are Apache-2.0; SAM 3 and SAM 3D Body use Meta's SAM License, summarised by third parties as permitting commercial use with use restrictions and a clause allowing Meta to change terms — [Roboflow licence summary](https://roboflow.com/model-licenses/segment-anything-3)
- The SMPL/SMPL-X body models that most mesh-recovery methods output are research-only, with commercial licences sold through Meshcapade — [SMPL-X model licence](https://smpl-x.is.tue.mpg.de/modellicense.html)
- InsightFace recognition model packs are non-commercial without a purchased licence even though the code is MIT — [InsightFace licensing page](https://www.insightface.ai/solutions/face-recognition-licensing)
- OpenCV SFace model files are Apache-2.0 — [OpenCV SFace model card](https://huggingface.co/opencv/face_recognition_sface)
- Market-1501 carries a research-only, no-commercial-use notice, and redistributors of OSNet weights flag that dataset terms remain a consideration despite the MIT label — [Market-1501 mirror](https://huggingface.co/datasets/Lekim89/market1501); [LibreReID OSNet card](https://huggingface.co/LibreYOLO/LibreReID-osnet)
- NVIDIA's re-ID model is under NVIDIA's Model EULA and restricted to use with TAO, DeepStream or TensorRT — [NVIDIA NGC model card](https://catalog.ngc.nvidia.com/orgs/nvidia/teams/tao/models/reidentificationnet_transformer)

### Inferences
- A stack that is Apache-2.0 end to end is available today and is not a compromise on accuracy for the pose step: an Apache-licensed detector (RF-DETR base sizes or YOLOX), RTMPose/RTMO or RF-DETR Keypoint/DETRPose for pose, an in-house ByteTrack/OC-SORT-style tracker with keypoint and geometry cues, a self-trained small re-ID model, and OpenCV SFace (or a paid engine) at check-in. This avoids both AGPL components (Ultralytics, BoxMOT).
- If the team prefers Ultralytics for convenience, budget for an annual Enterprise Licence and get the quote before building on it; nothing public indicates the price. Running it "only on our own server" or "only internally" does not avoid the requirement according to Ultralytics' own page.
- Body-keypoint weights trained on COCO/AIC/MPII/CrowdPose-type data are in wide commercial use, but the image licences of those datasets are mixed and model licences do not resolve that; whole-body weights (RTMW, DWPose) are explicitly flagged by rtmlib because of COCO-WholeBody. Preferring the 17- or 26-keypoint body models over whole-body ones reduces this exposure, and hands/face keypoints add little for rep counting anyway. This is a point for legal review rather than something the research can settle.
- Meta's newer human-centric models are moving toward use-based restrictions (Sapiens2's ban on biometric processing and surveillance); any Meta model considered later should have its licence read for those clauses, since member tracking in a gym plainly falls under them.

### Gaps
- Actual Ultralytics Enterprise Licence prices were not found anywhere public.
- Whether AGPL/Enterprise terms explicitly extend to exported ONNX/TensorRT engines is not stated on the page read (the general statement that trained models are covered suggests yes).
- I did not read the full SAM License, the NVIDIA Model EULA, Roboflow's PML 1.0, or the individual dataset licences (COCO-WholeBody, AI Challenger, MPII, CrowdPose, Halpe, MSMT17); statements about them rely on the summaries cited.
- Licences of YOLOX and SAM 2 are stated here from the rtmlib listing and the Roboflow summary respectively; YOLOX's Apache-2.0 licence was not read from its own repository.
- None of this is legal advice; biometric-privacy law for the specific US state is outside this note.
