# Hardware, deployment and running cost for in-gym multi-camera vision (edge vs cloud), as of late December 2026

Reading notes for the report writer:
- All prices are US dollars (USD). Each price carries the date of the source or snapshot. "List" means manufacturer or official price page; "reseller" means one retailer's listing on one day.
- 2026 was a year of large hardware price increases blamed on memory (DRAM) costs: Jetson (July 2026), Mac mini (May and June 2026), consumer GPUs (mid-2026), Raspberry Pi AI HAT+ 2, Luxonis. Any estimate built on 2025 prices is now too low by roughly 30-100%.
- Searches were run on 27 December 2026. Most findings come from search-result summaries of the cited pages; pages I opened and read directly are marked "(page read)". Where a number came only from a search summary it is marked "(search summary)" and should be re-checked before a purchase order.
- "Streams at N fps" figures in the Inferences sections are my arithmetic from cited single-model timings, not measurements. No source I found measures the exact pipeline we want (person detection + pose + tracking on 8-12 1080p RTSP streams).

## 1. NVIDIA Jetson line-up, pricing and throughput (Orin Nano Super, Orin NX, AGX Orin, AGX Thor / T5000 / T4000)

### Takeaway
NVIDIA raised Jetson prices by 33-101% in July 2026, so the cheap-Jetson assumption no longer holds: the Orin Nano Super kit is $399 (was $249), the AGX Orin kit $3,499 (was $1,999) and the AGX Thor kit $5,499 (was $3,499). On published model-only timings an Orin Nano Super or Orin NX is enough for a 2-camera pilot, while 8-12 cameras with detection plus pose needs an AGX Orin or Thor class box (or several small ones); only the 64 GB+ devices have comfortable room for a small vision-language model next to the camera pipeline.

### Cited Findings

Prices (page read; Notebookcheck, published 22 July 2026, updated 5 October 2026, citing NVIDIA's official pricing page; module prices are 1,000-unit volume prices, so a single unit from a reseller costs more):
- Jetson AGX Thor Developer Kit: $5,499 (was $3,499, +57%) — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- Jetson T5000 module: $4,999 (was $2,999); Jetson T4000 module: $2,999 (was $1,999) — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- Jetson AGX Orin Developer Kit: $3,499 (was $1,999, +75%); AGX Orin 64GB module $2,999 (was $1,599); AGX Orin 32GB module $1,799 (was $899) — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- Jetson Orin NX 16GB module: $999 (was $599); Orin NX 8GB module: $649 (was $399) — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- Jetson Orin Nano Super Developer Kit: $399 (was $249, +60%); Orin Nano 8GB module $399 (was $299); Orin Nano 4GB module $349 (was $199) — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- NVIDIA gave no reason for the increase; observers attribute it to rising memory costs — [Notebookcheck](https://www.notebookcheck.net/Nvidia-quietly-increases-Jetson-prices-by-up-to-101.1348323.0.html)
- Launch prices in August 2025 were $3,499 for the Thor developer kit, $2,999 for the T5000 and $1,999 for the T4000 — [TechRepublic](https://www.techrepublic.com/article/news-nvidia-thor/)
- Complete boxed Orin systems from Seeed (carrier board, case, SSD, module), reseller listings (search summary): reComputer Robotics J4012 (Orin NX 16GB) $1,359.98 on Amazon, snapshot dated 23 April 2026, i.e. before the July increase — [SpecPicks listing](https://specpicks.com/product/B0GCM33GSM); reComputer Super J3011 (Orin Nano 8GB) $1,123.99 on Newegg, undated — [Newegg](https://www.newegg.com/p/3C6-00UV-003Y6). These two prices look inconsistent with each other (the smaller module costs almost as much), so treat both as unverified.

Compute, memory and power:
- Orin Nano 8GB in Super mode: 67 sparse / 33 dense INT8 TOPS, 17 FP16 TFLOPS, 6 Arm A78 cores at 1.7 GHz, 102 GB/s memory bandwidth, power modes 15 W / 25 W / MAXN SUPER (page read) — [NVIDIA JetPack 6.2 blog](https://developer.nvidia.com/blog/nvidia-jetpack-6-2-brings-super-mode-to-nvidia-jetson-orin-nano-and-jetson-orin-nx-modules)
- Orin NX 16GB in Super mode: 157 sparse / 78 dense INT8 TOPS, 8 A78 cores at 2.0 GHz, two deep-learning accelerators (DLA) at 80/40 TOPS, power modes 10 / 15 / 25 / 40 W / MAXN SUPER; Orin NX 8GB: 117/58 TOPS, 6 cores (page read) — [NVIDIA JetPack 6.2 blog](https://developer.nvidia.com/blog/nvidia-jetpack-6-2-brings-super-mode-to-nvidia-jetson-orin-nano-and-jetson-orin-nx-modules)
- Thor T5000: 2560-core Blackwell GPU, 2070 FP4 TFLOPS (sparse), 128 GB memory, 40-130 W. T4000: 1536-core GPU, 1200 FP4 TFLOPS, 64 GB, 40-75 W (search summary) — [NVIDIA Jetson Thor page](https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/)
- NVIDIA announced mid-range Thor modules on 15 July 2026: T3000 (865 FP4 TFLOPS, 32 GB, about 65 W) and T2000 (400 FP4 TFLOPS, 16 GB); planned for Q1 2027, no price announced (search summary) — [NVIDIA blog](https://blogs.nvidia.com/blog/2026/07/15/jetson-thor-robotics-edge-ai-agent/); [ServeTheHome](https://www.servethehome.com/nvidia-announces-expanded-jetson-thor-lineup-with-mid-range-t3000-and-t2000-modules/)

Measured detector speed (page read; Ultralytics YOLO26, 640x640 input, TensorRT, model inference only, "does not include pre/post-processing"; milliseconds per image):

| Model | Thor FP16 | AGX Orin 64GB FP16 | Orin NX 16GB FP16 | Orin Nano Super FP16 | Orin NX 16GB INT8 | Orin Nano Super INT8 |
|---|---|---|---|---|---|---|
| YOLO26n | 1.39 | 2.62 | 4.13 | 4.57 | 3.49 | 3.80 |
| YOLO26s | 1.77 | 3.76 | 6.41 | 7.17 | 4.78 | 5.25 |
| YOLO26m | 2.58 | 6.24 | 11.66 | 13.59 | 8.22 | 9.30 |
| YOLO26l | 3.34 | 7.93 | 14.77 | 17.42 | 10.49 | 11.83 |
| YOLO26x | 5.16 | 13.50 | 26.76 | 32.60 | 17.32 | 19.99 |

— [Ultralytics Jetson guide](https://docs.ultralytics.com/guides/nvidia-jetson/)

Measured pose-model speed (page read; RTMPose top-down pose, TensorRT FP16, milliseconds per person crop, detector not included):

| Model | Input | Jetson AGX Orin | Jetson Orin NX | RTX 3090 | GTX 1660 Ti |
|---|---|---|---|---|---|
| RTMPose-t | 256x192 | 1.63 | 1.97 | 0.98 | 1.06 |
| RTMPose-s | 256x192 | 1.85 | 2.18 | 1.12 | 1.39 |
| RTMPose-m | 256x192 | 2.72 | 3.35 | 1.18 | 2.29 |
| RTMPose-l | 256x192 | 3.67 | 4.78 | 1.37 | 3.46 |
| RTMPose-l | 384x288 | 4.93 | 7.23 | 1.74 | 6.05 |
| RTMPose-l whole-body | 384x288 | 5.08 | 7.20 | 1.75 / 4.24 | 7.68 |

— [MMPose RTMPose benchmark](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose/benchmark)

Other measured anchors:
- One-stage YOLOv8s-pose on AGX Orin: about 259 FPS at batch 1, 640 px, measured with trtexec and excluding post-processing (search summary) — [deepstream-yolo-pose](https://github.com/YunghuiHsu/deepstream-yolo-pose)
- Full multi-stream pipeline on Orin NX 16GB: 4 x 720p RTSP streams at 30 fps each (120 aggregate) with RF-DETR Nano FP16 in DeepStream, including decode, inference, on-screen display and H.264 encode; GPU about 97% busy, "basically no room left to add a fifth 30 fps stream". A second Roboflow post reports about 66% GPU for the same setup, so the two conflict (search summary) — [Roboflow DeepStream post](https://blog.roboflow.com/rf-detr-nvidia-deepstream/); contradicted by [Roboflow edge models post](https://roboflow.com/blog/best-vision-models-for-edge-deployment-2)
- Orin Nano Super with the smallest RF-DETR "Atto" detector: 357 total FPS, 29.8 per camera across 12 cameras, detection only (search summary) — [Roboflow edge models post](https://roboflow.com/blog/best-vision-models-for-edge-deployment-2)
- NVIDIA DeepStream 9.2 end-to-end figures (capture, decode, pre-process, batch, inference, post-process; 1080p H.265 input; FP16): PeopleNet 2.6.3 at 640x640 with the multi-view 3D tracker (MV3DT) runs 349 FPS on Thor and 147 FPS on AGX Orin; RT-DETR 640x640 with the NvDCF tracker 189 FPS on Thor and 96 FPS on AGX Orin. The page has no Orin NX or Orin Nano rows and no pose model (page read) — [NVIDIA DeepStream performance](https://docs.nvidia.com/metropolis/deepstream/dev-guide/text/DS_Performance.html)
- NVIDIA Metropolis documentation gives a deployment limit of up to 8 streams per DLA (16 total) on AGX Orin and 3 streams per DLA (6 total) on Orin NX 16GB (search summary; exact page not confirmed) — [NVIDIA Metropolis docs](https://docs.nvidia.com/moj/deepstream/deepstream.html)
- Python pipelines run roughly half as fast as C++ TensorRT on the same Orin Nano (about 90 FPS raw trtexec vs about half that in Python) (search summary) — [Hackster](https://www.hackster.io/qwe018931/pushing-limits-yolov8-vs-v26-on-jetson-orin-nano-b89267)
- A forum user measured about 35 FPS for YOLOX-S inference on an Orin Nano Super; NVIDIA staff noted video decode is a separate cost that depends on the reader implementation (search summary) — [NVIDIA forum](https://forums.developer.nvidia.com/t/expected-fps-for-yolox-s-tensorrt-engine-on-jetson-orin-nano-jetpack-6-2/329875)
- INT8 calibration in the Ultralytics DeepStream path was tested only with TensorRT 8.x and has been reported to crash with TensorRT 10 on Orin Nano (search summary) — [Ultralytics DeepStream guide](https://docs.ultralytics.com/guides/deepstream-nvidia-jetson)

Small vision-language models (VLMs) on Jetson:
- NVIDIA's own figures in tokens per second, Super mode (page read; NVIDIA's table labels are inconsistent about which device each table belongs to). Orin Nano 8GB: Qwen2-VL 2B 4.4, SmolVLM 2B 12.9, PaliGemma2 3B 21.6, InternVL2.5 4B 5.1, VILA 1.5 8B 0.8. Orin NX 16GB: Qwen2-VL 2B 4.8, SmolVLM 2B 14.3, PaliGemma2 3B 23.8, InternVL2.5 4B 4.4 — [NVIDIA JetPack 6.2 blog](https://developer.nvidia.com/blog/nvidia-jetpack-6-2-brings-super-mode-to-nvidia-jetson-orin-nano-and-jetson-orin-nx-modules)
- Text LLM speeds on the same devices for reference: Orin Nano 8GB Super runs Qwen 2.5 7B at 21.8 tokens/s and Llama 3.2 3B at 43.1; Orin NX 16GB Super runs them at 23.5 and 45.8 (page read) — [NVIDIA JetPack 6.2 blog](https://developer.nvidia.com/blog/nvidia-jetpack-6-2-brings-super-mode-to-nvidia-jetson-orin-nano-and-jetson-orin-nx-modules)
- NVIDIA's guide for Cosmos Reason 2B (24 February 2026) covers AGX Thor, AGX Orin 64GB/32GB and Orin Nano Super, served with vLLM using an FP8 checkpoint: about 5 GB of weights plus an 8 GB container, NVMe SSD required. On Thor and AGX Orin the context is 8,192 tokens; on Orin Nano Super it is cut to 256 tokens, 2 video frames and 150,528 pixels, with the troubleshooting advice to run no other GPU-heavy process. The guide publishes no speed numbers (page read) — [Hugging Face / NVIDIA](https://huggingface.co/blog/nvidia/cosmos-on-jetson)
- A community benchmark reports Cosmos-Reason2-2B (4-bit, llama.cpp) at about 38 tokens/s on an Orin Nano 8GB in MAXN SUPER mode (search summary, row was truncated; verify) — [jetson-orin-nano-benchmarks](https://github.com/hokwangchoi/jetson-orin-nano-benchmarks)
- NVIDIA's Video Search and Summarization (VSS) blueprint lists Jetson Thor as a minimum single-device configuration alongside RTX Pro 6000 and DGX Spark, and states Cosmos Reason 2 needs an L40S-class GPU as a minimum; AGX Thor is validated in VSS 3.3.0 on JetPack 7.2. No stream count per device is documented (search summary) — [NVIDIA VSS blueprint card](https://build.nvidia.com/nvidia/video-search-and-summarization/blueprintcard); [VSS 3.3.0 prerequisites](https://docs.nvidia.com/vss/3.3.0/getting-started/prerequisites)

### Inferences
- Stream budget, my arithmetic. Assume each camera is sampled at 15 fps with about 4 people in view, a YOLO26s detector (FP16) and RTMPose-m (256x192) on each person. GPU time per camera per second = 15 detector passes + 60 pose crops:
  - Orin NX 16GB: 15 x 6.41 ms + 60 x 3.35 ms = about 0.30 s of GPU per second per camera, so about 3 cameras at 100% GPU in theory. The Roboflow full-pipeline result (4 x 30 fps of a nano detector saturates the device) says real pipelines reach roughly half of the model-only figure, so plan on 2 cameras with this two-stage design, or 3-4 if a one-stage pose model (YOLO-pose class) replaces detector + RTMPose.
  - Orin Nano Super: model timings are about 10% slower than Orin NX 16GB, but it has 8 GB shared memory and 6 slower cores. Plan on 2 cameras at 10-15 fps. This matches the pilot.
  - AGX Orin 64GB: 15 x 3.76 ms + 60 x 2.72 ms = about 0.22 s per camera, so about 4.5 cameras in theory with two-stage; with a one-stage pose model at about 4 ms per frame (259 FPS YOLOv8s-pose) it is 15 x 4 ms = 0.06 s per camera, so 8-12 cameras at 15 fps is plausible with headroom. Batching pose crops improves this further.
  - Thor (T5000): detector timings are about 2.1x faster than AGX Orin and DeepStream end-to-end figures are about 2.0-2.4x faster, so 12 cameras with two-stage detection + pose at 15-30 fps should fit, with memory (128 GB) left for a VLM.
- Realistic device-to-job mapping (estimate, to be confirmed by a bench test on our own footage): Orin Nano Super = 2 cameras, no VLM alongside; Orin NX 16GB = 3-4 cameras, a 2B VLM only if run between workloads; AGX Orin 64GB = 8-12 cameras with a one-stage pose model, plus a 2B-4B VLM; Thor = 12+ cameras plus a 7B-8B VLM or Cosmos Reason.
- VLM speed is adequate for "occasional" use but not for live use on the small devices: at 4-14 tokens/s a 150-token answer takes 10-35 seconds on an Orin Nano or NX. That suits a queue of "please double-check this set" jobs, not real-time feedback.
- The July 2026 price rise changes the ranking. An AGX Orin kit at $3,499 now costs more than a small PC with a consumer NVIDIA graphics card that is several times faster (see section 2). The Jetson's remaining advantages are low power, small size, no moving parts and a long-supported software stack.
- A module's 1,000-unit price is not what one gym pays. For a single purchase the developer kit, or a boxed system from Seeed, Advantech, Connect Tech and similar, is the real price.
- Use C++/DeepStream or at least hardware decode with batched TensorRT. A naive Python + OpenCV loop can halve throughput and make a correct hardware choice look wrong.

### Gaps
- I found no published measurement of detection + pose + tracking on 8-12 simultaneous 1080p RTSP streams for any Jetson. Every stream count above is derived, not measured.
- No RTMO (one-stage RTMPose family) or rtmlib timings on Jetson were found.
- DeepStream 7.0 has a Jetson table that includes Orin NX and Orin Nano for PeopleNet, but the extraction was garbled and I could not read it reliably.
- AGX Orin 64GB headline specs (commonly quoted as 275 TOPS, 15-60 W, 64 GB) were not re-verified in this session.
- No tokens-per-second figures were found for Qwen2.5-VL / Qwen3-VL, Gemma 3n or SmolVLM2 on Orin, or for any VLM on Thor. NVIDIA's TensorRT Edge-LLM benchmark pages reportedly have Thor rows for the Qwen3-VL family, but I did not retrieve the numbers ([TensorRT Edge-LLM benchmarks](https://nvidia.github.io/TensorRT-Edge-LLM/latest/user_guide/performance/performance-benchmarks.html)).
- I could not confirm a current (December 2026) street price for a single Orin NX 16GB boxed system, or whether Seeed and other carriers passed the July increase through. A third listing that showed $1,199 for a reComputer Super J4012 was on a domain I do not trust, so I left it out.
- T3000 / T2000 pricing is not announced. If they land in Q1 2027 they may be the right size for this job, but that is speculation.
- Whether Orin Nano has a hardware video encoder (I believe it has decode only) was not checked; it matters only if the box must also re-encode clips.

## 2. Alternatives: PCs with consumer NVIDIA GPUs, Apple Silicon, NPUs, Hailo / Raspberry Pi, smart cameras, and software stacks

### Takeaway
A small PC with one consumer NVIDIA card (RTX 5060 Ti 16GB class) is the strongest value for the whole-gym box even at inflated 2026 prices, because a single desktop GPU runs pose models 2-4x faster than an AGX Orin; Hailo / Raspberry Pi kits are cheap and fine for one or two streams of a fixed small model but cannot host a VLM or large models, and I found no measured multi-stream pose numbers for Mac mini, Intel/AMD NPUs or on-camera pose apps. For software, NVIDIA DeepStream is the proven multi-stream path, Roboflow Inference is the quicker path, Frigate is a recorder with object detection (no pose), and NVIDIA VSS needs Thor-class hardware or bigger.

### Cited Findings

Consumer NVIDIA GPUs:
- RTX 5060 Ti 16GB launched at $429. In August 2026 one Newegg-based analysis put the median at $804.99 (up 39% from $569.99 in June) and the RTX 5070 at $899.99 (up 36%); TechSpot's tracker showed $664 for the 5060 Ti 16GB on 25 August 2026; one deal at $580 was called the year's low. Coverage blames the memory shortage (search summary; no December 2026 figure found) — [Wccftech](https://wccftech.com/geforce-rtx-5060-ti-16-gb-touches-800-price-tag-on-newegg-a-gpu-that-launched-at-429-last-year/); [TechSpot tracker](https://www.techspot.com/products/gpu/nvidia-geforce-rtx-5060-ti.307872/); [PC Guide](https://www.pcguide.com/deals/the-lowest-price-the-year-hits-msi-rtx-5060-ti-16gb-for-prime-day-but-it-may-not-stck-around/)
- Desktop-GPU pose speed for scale: RTMPose-m (256x192) takes 1.18 ms on an RTX 3090 and 2.29 ms on a 2019-era GTX 1660 Ti, against 2.72 ms on AGX Orin and 3.35 ms on Orin NX (page read) — [MMPose RTMPose benchmark](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose/benchmark)
- NVIDIA's DeepStream 9.2 desktop table uses workstation cards only (no RTX 50-series consumer cards): an RTX PRO 4500 runs PeopleNet 2.6.3 with the multi-view tracker at 741 FPS and RT-DETR with NvDCF at 379 FPS end to end, about 5x and 4x an AGX Orin (page read) — [NVIDIA DeepStream performance](https://docs.nvidia.com/metropolis/deepstream/dev-guide/text/DS_Performance.html)
- One cost model assumes a single NVIDIA L4 server at about $9,000 carries about 24 simultaneous 1080p streams and draws about 300 W; the 24-stream density is the article's assumption (page read) — [Fora Soft, June 2026, updated October 2026](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)

Apple Silicon:
- Mac mini (M4, 16 GB, 512 GB) starts at $799 since 1 May 2026 (was $599; the 256 GB model was dropped) — [MacRumors](https://www.macrumors.com/2026/05/01/mac-mini-now-starts-at-799/)
- M4 Pro Mac mini starting price rose $200 to $1,599 in June 2026, attributed to memory costs — [MacRumors](https://macrumors.com/2026/06/25/apple-hikes-m4-pro-mac-mini-starting-price)

Hailo and Raspberry Pi:
- Raspberry Pi AI HAT+ 2 (Hailo-10H, rated 40 TOPS at INT4 / 20 TOPS at INT8, about 2.5 W) launched in January 2026 at $130 and is listed at $200 on Raspberry Pi's product page and July 2026 product brief. Raspberry Pi says its computer-vision performance is comparable to the original 26 TOPS AI HAT+ (Hailo-8); the extra capability is for small generative models (search summary) — [Raspberry Pi product page](https://raspberrypi.com/products/ai-hat-plus-2); [Raspberry Pi launch post](https://www.raspberrypi.com/news/introducing-the-raspberry-pi-ai-hat-plus-2-generative-ai-on-raspberry-pi-5/)
- Hailo-8L (13 TOPS) on a Raspberry Pi 5: YOLOv8s-pose at 640x640 reaches about 123 FPS at batch 8 per a Hailo community post; at batch 1 Seeed's wiki reports 65 FPS for pose (80.7 FPS for YOLOv8s detection) while an independent user measured 46 FPS for pose (54 FPS detection). Hailo staff say Model Zoo figures are raw chip throughput, not application FPS (search summary) — [Hailo community](https://community.hailo.ai/t/raspberry-pi-5-with-hailo-8l-expected-performance/746); [Seeed wiki](https://wiki.seeedstudio.com/benchmark_on_rpi5_and_cm4_running_yolov8s_with_rpi_ai_kit/); [Hailo community re-measurement](https://community.hailo.ai/t/the-performance-on-the-raspberry-pi-5-with-the-hailo-8-chip-seems-not-good-as-he-official-results/17473)
- A user reported only 16 FPS for YOLOv8m at 640x640 on a Pi 5 with Hailo against 130+ expected, illustrating the gap between chip and application numbers (search summary) — [Hailo community](https://community.hailo.ai/t/low-fps-with-yolov8m-640x640-on-raspberry-pi-5-only-16-fps-vs-130-expected/17313/2)

Smart cameras with on-board compute:
- Luxonis OAK 4 D (PoE camera with on-board Qualcomm-class processor, 8 GB RAM, 128 GB storage, Luxonis claims 52 TOPS; a reseller lists 48 TOPS INT8) is $1,049 on Luxonis's store with a "temporary surcharge ... due to memory and storage market volatility"; it was $849 at launch in November 2025. OAK 4 D Pro is $1,149 (search summary, undated store page seen December 2026) — [Luxonis store](https://shop.luxonis.com/products/oak-4-d); [LinuxGizmos launch coverage](https://linuxgizmos.com/oak-4-d-and-oak-4-s-standalone-edge-vision-cameras-with-poe-and-48mp-imaging/)
- Axis describes the P3265 series analytics as deep learning on the edge and supports third-party apps through its ACAP platform (search summary) — [Axis P3265-V](https://www.axis.com/en-gb/products/axis-p3265-v)
- A cost model puts the premium for a smart (analytics-capable) camera at $150-450 over a plain one (page read) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)

Software stacks:
- NVIDIA DeepStream 9.2 is current and its benchmarks include a multi-view 3D tracker (MV3DT) for following people across cameras (page read) — [NVIDIA DeepStream performance](https://docs.nvidia.com/metropolis/deepstream/dev-guide/text/DS_Performance.html)
- NVIDIA VSS: minimum single-device configurations are RTX Pro 6000, DGX Spark, Jetson Thor or data-centre cards (80 GB), or 4 x L40/L40S/A6000 (search summary) — [NVIDIA VSS blueprint card](https://build.nvidia.com/nvidia/video-search-and-summarization/blueprintcard)
- Roboflow Inference on Orin NX: RF-DETR Nano at 384x384 runs 21.2 inferences/s with ONNX and 78.5 with TensorRT; RF-DETR Small 52.5 with TensorRT; YOLOv8x at 640x640 runs 22 with TensorRT against 6.4 with ONNX (search summary; table partly garbled) — [Roboflow Inference benchmarks](https://inference.roboflow.com/using_inference/benchmarks/)
- Frigate: Google Coral is no longer recommended for new installs; recommended detectors are Hailo-8/8L and Intel integrated GPU/NPU through OpenVINO; Jetson TensorRT support is community-maintained at typically 20-40 ms per inference; Hailo-8L runs SSD MobileNet v1 in about 17-21 ms; "when using many cameras one detector may not be enough" (search summary) — [Frigate hardware](https://docs.frigate.video/frigate/hardware); [Frigate object detectors](https://docs.frigate.video/configuration/object_detectors)

### Inferences
- For the 8-12 camera box, a mini-tower or small-form-factor PC with one RTX 5060 Ti 16GB is likely the best throughput per dollar: the card alone is about $580-$805 (mid-2026) and a complete machine is probably $1,500-$2,200 (my estimate; no sourced system price). On the RTMPose table even a 2019 mid-range desktop card beat AGX Orin, so a current 16 GB card should handle 12 cameras of detection + pose with room for a 4-bit 7B-8B VLM in 16 GB of video memory. The trade-offs against a Jetson are power draw (roughly 150-300 W under load against 25-130 W), fans and dust in a gym, and physical size.
- A Raspberry Pi 5 + Hailo kit (roughly $80-$120 for the Pi plus $110-$200 for the accelerator; Pi price not sourced here) can run a small one-stage pose model on 1-2 streams. It is a credible ultra-cheap pilot but a dead end: models must be compiled with Hailo's toolchain, application FPS is well below chip FPS, and it cannot run the larger pose models or a useful VLM.
- On-camera compute (OAK 4, Axis ACAP) puts one $1,000+ device per viewpoint. At 8-12 cameras that is $8,400-$12,600 for cameras alone versus roughly $1,000-$2,400 for plain PoE cameras plus one $2,000-$5,500 box. Central compute wins on cost, and it also makes cross-camera tracking simpler because all streams meet in one process.
- Frigate is useful as the recording / RTSP re-streaming layer if the gym also wants ordinary security recording, but it does not do pose and should not be the analytics engine.
- VSS is a ready-made "ask questions about video" stack, but its floor (Thor, or an L40S-class card for Cosmos Reason 2) is above what this project needs for "occasional VLM calls". Calling one small VLM directly is simpler.

### Gaps
- No measured Core ML or MLX multi-stream pose throughput for Mac mini M4 / M4 Pro was found, and no information on an M5 Mac mini. Apple hardware also cannot run TensorRT or DeepStream, so the pipeline would have to be rebuilt on Core ML; I found no evidence either way on how hard that is.
- No measured multi-stream numbers for Intel Core Ultra or AMD Ryzen AI NPUs with OpenVINO were found beyond Frigate's single-model latencies.
- No current price for complete RTX 5060 / 5070 mini PCs, and no December 2026 GPU prices (latest data is August 2026). RTX 5090 pricing was not researched.
- No measured benchmark for the 26 TOPS Hailo-8 (non-L) or Hailo-10H running pose on multiple streams; Seeed has a "multistream inference on Raspberry Pi 5 with Hailo-8" page that I did not open ([Seeed wiki](https://wiki.seeedstudio.com/benchmark_of_multistream_inference_on_raspberrypi5_with_hailo8/)).
- I could not confirm whether any Axis or Hanwha camera ships an on-camera skeletal pose app usable for exercise analysis. Their built-in analytics are aimed at people/vehicle detection and counting.
- Roboflow's licensing/pricing for commercial self-hosted Inference was not found. Ultralytics YOLO models carry an AGPL-3.0 licence unless an enterprise licence is bought; this was not researched and needs a check before commercial use.

## 3. Cameras: what to buy for pose analysis at 5-10 m

### Takeaway
Buy plain PoE network cameras that expose RTSP/ONVIF, run at 1080p-4K and 25-60 fps with manual shutter control, and are not made by Hikvision or Dahua; expect about $100-$200 each for consumer brands (Reolink, UniFi) and $600-$1,100+ for Axis or Hanwha models that are explicitly NDAA-compliant. Depth or stereo cameras ($500-$1,150 each) are only worth it at specific stations where metric measurements (bar speed, squat depth) matter, because they need short cable runs or their own computer.

### Cited Findings

Prices and models:
- Reolink RLC-810A (4K PoE bullet): from about $99.99; a listing dated July 2026 shows $99.99 (search summary) — [Reolink](https://reolink.com/blog/reolink-rlc-810a-review/)
- Ubiquiti UniFi: G5 Pro was $399 at review time and one US store listing shows $499; G6 Pro Turret appears at $279 in one US listing; the G6 Bullet was reviewed as "4K AI under $200"; one snapshot showed the G6 Pro Bullet out of stock on 20 November with no restock date (search summary; store pages undated and inconsistent) — [Ubiquiti US store](https://store.ui.com/us/en/category/all-cameras-nvrs); [StorageReview](https://www.storagereview.com/review/ubiquiti-g6-bullet-and-instant-camera-review-4k-ai-under-200)
- UniFi Protect can expose a standard stream per camera: enabled in the camera's settings (Advanced, or "Share Livestream" depending on version); encrypted RTSPS on port 7441, plain RTSP on port 7447; needs a UniFi Protect recorder/console in the loop (search summary of third-party guides; Ubiquiti's own documentation not retrieved) — [Home Assistant UniFi Protect integration](https://www.home-assistant.io/integrations/unifiprotect); [SmartRTSP guide](https://www.smartrtsp.com/cameras/ubiquiti)
- Axis P3265-V (1080p dome, 60 fps class): $616.99 at CDW and $598.98 at Staples, but CDW marks it discontinued on 19 March 2026 and Axis has published a discontinuation notice for the P326x series (search summary) — [CDW](https://cdw.com/product/axis-p3265-v-dome-camera/6842518); [Axis](https://www.axis.com/en-gb/products/axis-p3265-v)
- Axis Q1656-LE (4 MP box camera, up to 60 fps, software support until 31 December 2033): $2,094.99-$2,169.99 at CDW (search summary, undated) — [CDW](https://www.cdw.com/product/axis-q1656-le-network-surveillance-camera-box/6847705)
- Hanwha Vision XNV-6083R (2 MP outdoor vandal dome, AI, 2.8-12 mm lens): $954.99 at CDW (list $1,400), $1,240 at SHI. XND-6083RV (2 MP indoor dome, listed as NDAA compliant): $1,025.70 at one retailer, $1,124 at SHI (list $1,450) (search summary, undated) — [CDW](https://m.cdw.com/product/hanwha-vision-2mp-ir-outdoor-vandal-dome-camera/7235802); [SHI](https://www.shi.com/product/46400320/Hanwha-Vision-WiseNet-X-XND-6083RV); [Connection](https://www.connection.com/product/hanwha-2mp-ir-indoor-vandal-dome-ai-camera-with-2.8-12mm-lens/xnd-6083rv/41368354)
- Depth and stereo: Stereolabs ZED 2i US$499 on Stereolabs' store (a blog lists $550); ZED X about $750-$773; Luxonis OAK-D Pro PoE $579 on Luxonis's shop; Orbbec Femto Bolt about $350 and Femto Mega about $600; RealSense D455 about $400 (the last three from a single 2026 comparison blog, not confirmed at a retailer) (search summary) — [Stereolabs store](https://www.stereolabs.com/en-sg/store/products/zed-2i); [Luxonis shop](https://shop.luxonis.com/products/oak-d-pro-poe); [RoboticsCenter comparison](https://www.roboticscenter.ai/blog/best-depth-cameras-robotics)
- Stereolabs body tracking on a ZED Box / AGX Orin: about 36 fps with the 38-keypoint accurate model and 60 fps with the fast model, single camera; for Orin NX 16GB Stereolabs advises the light depth mode and only one tracking module at a time; the SDK has a Fusion API for multi-camera body tracking (search summary) — [Stereolabs support](https://support.stereolabs.com/hc/en-us/articles/1500009119722-Are-there-any-benchmarks-on-the-speed-in-FPS-or-ms-pose-with-regards-to-your-pose-estimation-module-for-the-ZED-cameras); [Stereolabs community](https://community.stereolabs.com/t/recommended-jetson-model-for-2x-zed-2i-real-time-depth-and-tracking/11487)

US restrictions on Hikvision and Dahua:
- Equipment on the FCC Covered List (which names Hikvision and Dahua) cannot get new FCC equipment authorizations. In October 2025 the FCC voted to also block approvals for devices containing covered parts and to allow barring previously approved equipment in certain cases; one source says that since July 2026 certain previously authorized equipment can no longer be imported or marketed, with further bans proposed. Hikvision and Dahua have challenged parts of the rules in court (search summary; outcome of the appeals not found) — [Steptoe year in review](https://www.steptoe.com/en/news-publications/6g-a-step-beyond-blog/fcc-equipment-authorization-and-covered-list-year-in-review.html); [Wiley](https://www.wiley.law/alert-Covered-List-Roundup-FCC-Takes-Steps-to-Weed-Out-Equipment-with-Prohibited-Components-Grants-First-Robotics-Waiver); [Yahoo/Reuters](https://www.yahoo.com/news/articles/us-agency-votes-tighten-restrictions-190043751.html)
- NDAA Section 889 binds federal agencies and, through contract clauses, federal contractors and grant recipients; a private business with no federal money is generally free to buy and use such cameras, though "use" is not clearly defined (search summary of secondary sources; statute not read) — [IPVM NDAA guide](https://ipvm.com/reports/ndaa-guide); [Acquisition.gov Section 889 flyer](https://acquisition.gov/sites/default/files/page_file_uploads/889-Flyer-Approved.pdf)

Image quality for moving people:
- Axis: a slow shutter blurs moving objects and shortening exposure reduces blur; when imaging fast motion short exposure times are necessary; wide-dynamic-range (WDR) modes can add motion blur and ghosting artifacts (search summary) — [Axis image-quality troubleshooting](https://help.axis.com/troubleshooting-image-quality); [Axis global vs rolling shutter white paper, 2026](https://whitepapers.axis.com/download/wp_global_shutter_vs_rolling_shutter_t10238266_2607.pdf)

Time synchronisation:
- Aligning cameras by network time (NTP) alone gives accuracy of about half a frame (about 16 ms at 30 fps); a phase-alignment method reached better than 250 microseconds on unmodified phones (search summary) — [arXiv 1812.09366](https://arxiv.org/pdf/1812.09366.pdf)
- RTSP streams can be aligned in software if the camera sends RTCP sender reports mapping wall-clock time to stream time; ONVIF-compliant cameras always send them; all cameras must run at the same frame rate (search summary) — [rtsp-streamsync](https://github.com/LukasBommes/rtsp-streamsync)
- Precision Time Protocol (PTP) is more accurate when network cards timestamp packets in hardware; non-PTP switches in the path add jitter (search summary) — [Stereolabs multi-camera docs](https://www.stereolabs.com/docs/video/multi-camera)
- A software method (RocSync) reports millisecond-level synchronisation across mixed cameras using a visible timing device (search summary) — [arXiv 2511.14948](https://arxiv.org/html/2511.14948v1)

Bitrate:
- Vendor guidance for 1080p at 30 fps: H.264 about 2-5 Mbps (one vendor: 4 high / 2.8 medium / 2 low; another: 5 default), H.265 about 30-50% less; a floor of about 1 Mbps per megapixel (search summary; which vendor gave which figure not verified) — [Reolink bandwidth guide](https://reolink.com/blog/ip-camera-bandwidth-calculation/); [VXG recommended bitrates](https://help.videoexpertsgroup.com/kb/recommended-bitrate-settings)

### Inferences
- Specification to shop against (my synthesis): wired PoE; RTSP and ONVIF; H.264 or H.265 main stream at 1080p minimum (4 MP or 4K preferred for the wider views); 25-30 fps minimum, 50-60 fps for stations where bar speed matters; manual maximum-exposure setting; WDR that can be switched off; fixed lens around 2.8-4 mm; NTP client. Gyms are brightly and evenly lit, so low-light performance matters much less than shutter control.
- Motion blur arithmetic: a barbell or hand moving at 2 m/s travels 67 mm during a 1/30 s exposure and 8 mm during 1/250 s. At about 190 pixels per metre (1080p at 5 m, see section 4) that is about 13 pixels of smear against under 2 pixels. So cap exposure at roughly 1/250 s where the camera allows it. No source gives this number for gyms; it is my calculation.
- Global shutter is not needed. Rolling-shutter skew matters for very fast motion or moving cameras; fixed cameras watching human lifting at short exposure are fine. Global-shutter machine-vision cameras also bring USB/GMSL cabling and no RTSP, which hurts simplicity.
- Hikvision / Dahua: it is probably still legal for a private gym with no federal contracts to use them, but they should be avoided. The FCC is actively tightening import and marketing rules through 2026, future supply and firmware support are uncertain, and for a product that films identifiable members the reputational cost is not worth a $50 saving per camera. Many cheap white-label brands (including some Amcrest and Lorex models) have used Dahua or Hikvision hardware; this was not verified here and should be checked per model.
- Consumer-brand trade-off: Reolink at about $100 is the cheapest credible pilot camera. UniFi is attractive if the gym already runs UniFi networking, but streams come via the Protect recorder rather than straight from the camera, which adds a dependency and some latency. Axis/Hanwha cost 5-10x more and buy long firmware support, documented NDAA status, reliable ONVIF timestamps and precise exposure control.
- Synchronisation need: at 16 ms offset a limb moving 1 m/s is 16 mm out of place between two views, which is a visible error when triangulating 3D joints. For 2D-per-camera analysis with hand-off between cameras (the likely first design), NTP-level sync is enough. For true multi-view 3D at a station, use RTCP-timestamp alignment plus a one-off visual sync check, or a single stereo camera that is synchronised internally.
- When a depth/stereo camera is worth it: (1) a station where metric outputs matter, such as bar velocity in m/s or squat depth in cm, from one viewpoint; (2) heavy occlusion where 2D keypoints are ambiguous; (3) when the team wants ready-made 3D skeletons (the ZED SDK). It is not worth it for rep counting, exercise recognition or rest timing, which work from 2D keypoints. Costs beyond the sticker: ZED 2i is USB and ZED X is GMSL2, so each needs a computer within a few metres; OAK PoE models avoid that but cost $579-$1,149 each.

### Gaps
- I did not confirm from a datasheet that the Reolink RLC-810A supports RTSP/ONVIF, its maximum frame rate at 4K, or whether it allows a fixed fast shutter. Many consumer cameras expose only anti-flicker/exposure presets. This must be checked on the bench before buying in quantity.
- No prices found for Amcrest models, the Axis P1465-LE or M30-series, or Hanwha's cheaper Q/A-series, and no confirmation of which Hanwha models reach 60 fps.
- No source gives a recommended shutter speed for pose estimation of weightlifting; the 1/250 s figure is my estimate.
- Whether any affordable PoE security camera supports PTP was not established.
- The current status of the Hikvision/Dahua court challenges, and the exact list of previously authorized models now barred from import, were not found.
- Intel RealSense current product line, ownership and prices were not verified (only one blog figure for the D455).
- Depth accuracy versus distance for ZED/OAK/Femto at 5-10 m was not researched; stereo depth error generally grows quickly with distance, which may rule out depth at 10 m.

## 4. Camera placement and coverage rules of thumb

### Takeaway
Published guidance from motion-capture practice is to put cameras around chest/shoulder height in a horseshoe, about 30-45 degrees off the line the person is facing, with the whole body in every view; pure side views suffer from limb occlusion. Pose models are trained on person crops of about 256x192 pixels, so aim for a person at least about 250 pixels tall, which a 1080p camera with a wide lens delivers out to roughly 6.5-7 m and a 4K camera to roughly 13 m (my geometry, not a published threshold).

### Cited Findings
- Qualisys (markerless capture): markerless software performs best with frontal and sagittal views, so arrange cameras in a horseshoe, symmetric around the capture volume; mount at approximately shoulder level, pointed so each camera sees the subject's full height, ideally centred in the frame (search summary) — [Qualisys camera placement](https://docs.qualisys.com/getting-started/content/19_video_in_qtm_series/19d_tips_and_tricks_for_markerless_capture/camera_placement.htm)
- OpenCap best practices (two-phone 3D capture): cameras at 30-45 degrees off the line facing forward from the participant is typically best; pure sagittal views do not work well because of limb occlusion; all cameras must see the calibration checkerboard, so none can be behind the subject during calibration (search summary of a Notion mirror and developer forum replies) — [OpenCap best practices](https://modelhealth.notion.site/Best-Practices-d6c7f13064d44dd48910d19ba03e2aad); [OpenCap forum](https://simtk.org/plugins/phpBB/viewtopic.php?p=48647)
- Low-resolution pose research: most pose models assume input crops of 256x192 or larger, and state-of-the-art models degrade significantly on low-resolution people (search summary) — [arXiv 2405.12247](https://ar5iv.labs.arxiv.org/html/2405.12247)
- Super-resolution can help keypoint detection for small people but can hurt when the person occupies very few pixels; there is no agreed numeric definition of "low resolution" (search summary) — [Hardy et al., VISAPP 2022](https://www.scitepress.org/PublishedPapers/2022/108637/108637.pdf)
- RTMPose's standard inputs are 256x192 and 384x288 pixels per person (page read) — [MMPose RTMPose benchmark](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose/benchmark)
- Multi-view reconstruction is harder when keypoints are noisy or another person blocks a camera (search summary) — [arXiv 2303.10654](https://www.arxiv.org/pdf/2303.10654)
- NVIDIA's DeepStream includes a multi-view 3D tracker (MV3DT) benchmarked with people detectors, intended for tracking across calibrated overlapping cameras (page read) — [NVIDIA DeepStream performance](https://docs.nvidia.com/metropolis/deepstream/dev-guide/text/DS_Performance.html)
- A 2025 IEEE Access study compared a single-camera markerless 3D system against marker-based capture from different camera positions to find the best placement; its specific recommendations were not retrieved (search summary) — [DOAJ record](https://doaj.org/article/bbd796d1b42c43c994aa24a51ec1ec64)

### Inferences
- Pixels on target, my geometry. A 1080p (16:9) camera with a roughly 90-degree horizontal field of view (2.8 mm lens, ignoring lens distortion) has about 59 degrees vertically. At 5 m the frame covers about 5.6 m of height, so 1080 / 5.6 = about 190 pixels per metre and a 1.75 m person is about 335 pixels tall. At 7 m about 240 pixels; at 10 m about 170 pixels. A 4K camera doubles these: about 670 pixels at 5 m, 335 at 10 m. A narrower 4 mm lens (about 80 degrees) gains about 15-20%.
- Rule of thumb: keep a standing person at least about 250 pixels tall so the 256x192 crop is not upsampled. That means 1080p out to about 6.5-7 m and 4K out to about 13 m with a wide lens. Below about 120-150 pixels expect wrists, ankles and bar position to become unreliable. These thresholds are my reasoning from model input sizes, not a published accuracy curve.
- Station placement (squat rack or platform), my synthesis: two cameras per station at about 1.5-2.5 m height, 3-5 m away, about 30-45 degrees either side of the lifter's facing direction (front-oblique), so the bar, hips, knees and ankles stay visible and plates on the bar do not block the body as they do from a pure side view. This is the 2-camera pilot. Security-style ceiling-corner mounting (3 m+ high, steep down-angle) foreshortens the legs and is worse for joint angles, though it is better for avoiding people walking in front; a compromise is about 2.2-2.7 m with a 15-25 degree down-tilt.
- Whole-gym coverage, my estimate: one wide 4K camera usefully covers a floor patch roughly 8 m x 8 m (about 60-70 m2, 650-750 sq ft) for tracking and coarse exercise recognition, before occlusion by equipment. With every spot seen by two cameras for hand-off, 8-12 cameras corresponds to roughly 250-400 m2 (2,700-4,300 sq ft) of open training floor. Racks, machines and mirrors will cut this; a site survey with a phone at the planned mounting points is the cheap way to check.
- Overlap for hand-off: neighbouring cameras should share a strip at least one to two person-widths (about 1-2 m) wide at floor level so a tracked person is seen by both for a second or more while walking. Mirrors create duplicate "people" and should be masked out in each camera's region of interest.
- Calibration: per-camera lens calibration with a printed checkerboard (once, before mounting), then floor-plane registration by marking 4+ known floor points (tape marks or equipment feet) visible to each camera so every camera maps to one gym floor plan. For true 3D at a station, a shared checkerboard or a person-walking calibration between the two cameras. Wide 2.8 mm lenses have visible barrel distortion, so undistort before measuring angles near the frame edge.

### Gaps
- No source gives a validated minimum pixel height for pose accuracy, cameras per square metre for gyms, or required overlap for hand-off. All numbers in the Inferences above are engineering estimates.
- No sports-analytics vendor documentation (for example from gym-tracking or basketball-tracking products) describing their mounting rules was found.
- OpenCap's official best-practices page was not retrieved directly; the content came from a mirror and forum replies.

## 5. Cloud alternative: streaming and processing video in the cloud, and hosted VLM calls for clips

### Takeaway
Processing 8-12 camera streams in the cloud for 12 hours a day costs roughly $175-$300 per month for one rented L4-class GPU plus about $45-$130 per month for ingest, and needs a sustained uplink of about 16-48 Mbps; that is about $7,800-$15,200 over three years, which after the 2026 price increases is in the same range as or above an owned edge box and gives up the "video stays in the building" design goal. Sending only a short clip or a few keyframes per set to a hosted VLM is cheap, about $0.0004-$0.007 per set depending on the model, so a hybrid (edge for video, cloud VLM for selected clips) costs tens to a few hundred dollars per month.

### Cited Findings

GPU rental prices (per GPU-hour, on demand unless stated):
- AWS g6.xlarge (1 x NVIDIA L4 24 GB, 4 vCPU, 16 GB RAM): $0.8048 on demand, $0.670 spot, $0.524 with a 1-year reservation, $0.369 with a 3-year reservation (page read; region/OS not stated on the page, snapshot December 2026) — [Vantage](https://instances.vantage.sh/aws/ec2/g6.xlarge)
- AWS A10G about $1.006 and T4 about $0.526 on demand (search summary, 2026) — [Spheron](https://www.spheron.network/blog/nvidia-a10g-vs-t4-cheapest-gpu-for-small-model-inference-2026/)
- Cheapest on-demand listings tracked: L4 $0.33, A10G $1.00 per GPU-hour; market-wide L4 runs $0.44-$0.80; Google Cloud L4 about $0.70; Google Cloud T4 spot $0.20 in early November 2026 (search summary) — [GetDeploying](https://getdeploying.com/gpus/nvidia-a10g-vs-nvidia-l4); [FrenzyCap](https://www.frenzycap.com/gpu-prices)
- RunPod: L4 $0.48 (8 November 2026 listing); RTX 4090 $0.69 on Secure Cloud and $0.34 on Community Cloud. Modal: T4 $0.59, L4 $0.80, A10 about $1.10, billed per second. Lambda does not offer RTX 4090 and no A10 price was found (search summary) — [AIMultiple](https://aimultiple.com/serverless-gpu); [Tech Insider](https://tech-insider.org/runpod-vs-lambda-vs-vast-ai-2026/)
- Cloud GPU prices for identical hardware vary about 5x between providers in 2026 (search summary) — [Hostinger](https://www.hostinger.com/tutorials/cloud-gpu-pricing/)

Ingest, storage, bandwidth and managed services:
- Amazon Kinesis Video Streams, US East: $0.0085 per GB ingested, $0.0085 per GB consumed, $0.0119 per GB consumed via HLS (search summary) — [AWS pricing](https://aws.amazon.com/kinesis/video-streams/pricing/)
- A modelled per-camera monthly cost (4 MP camera, 2 Mbps H.265, continuous 24/7): on-camera edge about $3; on-premises GPU server about $8 (rising to $10-12 with operating overhead); rented cloud GPU about $45 (compute $24 + storage $15 + bandwidth $5); per-minute managed API about $4,350 (page read; modelled, not measured) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- Assumptions behind that model: S3 Standard $0.023 per GB-month and 648 GB per camera for 30 days at 2 Mbps; egress about $0.09 per GB; US commercial electricity $0.145 per kWh (EIA, August 2026); 24 streams per L4 (page read) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- Managed video AI, October 2026: AWS Rekognition stored-video label detection $0.10 per minute, Rekognition Streaming Video Events about $0.00817 per minute processed; Google Cloud Video Intelligence $0.10 per minute ($0.12 streaming), first 1,000 minutes per month free (page read) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- Buying a GPU server breaks even against on-demand rental in about 16.4 months and against a 3-year committed plan in about 38 months, at 24/7 use (page read; modelled) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- Uplink per 1080p30 stream: about 2-4 Mbps H.265, 4-5 Mbps H.264 (search summary) — [Reolink bandwidth guide](https://reolink.com/blog/ip-camera-bandwidth-calculation/); [VXG](https://help.videoexpertsgroup.com/kb/recommended-bitrate-settings)

Hosted VLM pricing and video tokenisation (Google Gemini API, pages read 27 December 2026; other vendors not checked):
- Video is sampled at 1 frame per second by default; a frame is 66 tokens at low media resolution (the default) or 258 tokens at high; audio is 32 tokens per second; in total about 100 tokens per second of video at default resolution or about 300 at high. A custom frame rate up to 24 fps can be set — [Google AI Studio video docs](https://aistudio.google.com/docs/video-understanding)
- Paid-tier prices per million tokens (input / output): Gemini 3.8 Flash and 3.6 Flash $0.75 / $3.75 until 31 December 2026, rising to $1.50 / $7.50 on 1 January 2027; Gemini 3.5 Flash-Lite $0.30 / $2.50; Gemini 3.1 Flash-Lite $0.25 / $1.50; Gemini 2.5 Flash-Lite $0.10 / $0.40; Gemini Helium and Gemini 4 Hydrogen $1.50 / $7.50; Gemini Neon $3.00 / $15.00; Gemini Carbon $4.00 / $20.00. Batch mode is half price on most models — [Google AI Studio pricing](https://aistudio.google.com/docs/pricing)

### Inferences
- Full-cloud compute for 8-12 cameras at 12 hours/day (360 GPU-hours/month), assuming one L4 handles all streams (Fora Soft assumes 24 per L4; with pose added, 8-12 is a safer loading): AWS g6.xlarge on demand 360 x $0.8048 = about $290/month; RunPod L4 360 x $0.48 = about $173/month; Modal L4 360 x $0.80 = about $288/month. Left running 24/7 the AWS figure is about $579/month.
- Data volume: one camera at 2 Mbps for 12 hours is 10.8 GB/day, about 324 GB/month; at 4 Mbps about 648 GB/month. For 12 cameras that is about 3,900-7,800 GB/month. Kinesis Video Streams ingest plus consume at $0.0085 + $0.0085 per GB is about $66-$132/month for 12 cameras ($44-$88 for 8). Storing 30 days of all 12 cameras in S3 Standard would add about $90-$180/month; storing nothing avoids it.
- Uplink: 8 cameras x 2 Mbps = 16 Mbps at the low end; 12 cameras x 4 Mbps = 48 Mbps at the high end, sustained for 12 hours a day, plus headroom. Many small-business cable connections have upload speeds in the 10-35 Mbps range (not sourced here), so full-cloud processing may force a fibre upgrade, and any internet outage stops tracking entirely.
- Three-year totals (my arithmetic): full cloud = ($173 to $290 compute + $44 to $132 ingest) x 36 = about $7,800 to $15,200, before any engineering to keep latency acceptable. An owned edge box = $1,500-$5,500 hardware + roughly $150-$570 of electricity (40-150 W average at $0.145/kWh, 24/7, 36 months) = about $1,700-$6,100 (cameras, switch and cabling are needed in both designs and are excluded from both sides). So edge is still cheaper, typically by 2-4x rather than the 5-6x that the Fora Soft 24/7 model shows, because this gym only runs 12 hours a day and Jetson prices rose in 2026. Against the cheapest cloud option (RunPod L4) and the dearest edge option (Thor kit at $5,499) the two are close; the deciding factors are then privacy, uplink and outage tolerance, which all favour edge.
- Managed per-minute video APIs are not viable: 12 cameras x 720 minutes/day x $0.10 = $864 per day.
- Cost of sending one detected set to a hosted VLM (my arithmetic, 30-second clip, about 300 output tokens):
  - Default sampling (1 fps, low resolution, about 100 tokens/s = 3,000 input tokens): Gemini 3.8 Flash about $0.0034 per set in December 2026, about $0.0068 from January 2027; Gemini 3.5 Flash-Lite about $0.0017; Gemini 2.5 Flash-Lite about $0.0004.
  - Denser sampling for form analysis (4 fps at high resolution, about 31,000 video tokens + audio): Gemini 3.8 Flash about $0.025 per set now, about $0.05 from January 2027; 3.5 Flash-Lite about $0.010.
  - Eight high-resolution keyframes instead of video (8 x 258 = about 2,100 tokens): about $0.0027 on 3.8 Flash now, about $0.0009 on 3.1 Flash-Lite.
- Monthly VLM bill, assuming 150 member visits/day x 20 sets = 3,000 sets/day (90,000/month; the visit and set counts are my assumptions): every set at default sampling on 3.8 Flash = about $300/month now and about $610/month from January 2027; on 3.5 Flash-Lite about $150/month; on 2.5 Flash-Lite about $38/month. Sending only the 10-20% of sets the on-site models are unsure about cuts this to roughly $4-$120/month. Batch mode halves it again if answers can wait.
- Privacy note for the design: sending clips to a hosted VLM is video leaving the building. If used, it should be opt-in per member, limited to the cropped person, and ideally replaced by keypoint sequences or blurred/cropped keyframes. Running a small VLM on the edge box (section 1) avoids this but needs an AGX Orin / Thor / 16 GB GPU class machine.

### Gaps
- No prices were retrieved directly from GCP, Azure, Lambda or CoreWeave pricing pages; the AWS figure came from a third-party tracker and the others from aggregators dated August-November 2026.
- I did not price hosted VLMs from other vendors (Anthropic, OpenAI, open models on Together/Fireworks) or self-hosting a VLM on a rented GPU.
- How many pose-estimation streams one L4 really handles was not measured; 24 streams is one article's assumption for detection workloads.
- Typical upload speeds and prices for small-business internet in the gym's area were not researched.
- Kinesis Video Streams may not be needed (streams can be relayed directly to a GPU instance); the cost of that simpler path is just instance bandwidth, which is free inbound on AWS as far as I know but was not verified.

## 6. Operating an unattended box in a small business

### Takeaway
The box should be treated as an appliance: remotely updatable, reachable through an outbound-only tunnel, encrypted at rest, and able to keep working and queue results when the internet is down. Tooling for this is inexpensive (balena about $2-3 per device per month, Jetson disk encryption built in), but I found little published guidance specific to small-venue vision appliances, so most of what follows is standard practice rather than cited fact.

### Cited Findings
- balena (container-based remote update and fleet management, supports Jetson): official pricing page lists $3 per device per month on the Prototype plan and $2 on Pilot/Production/Enterprise; third-party trackers show plan minimums of $159/month (Prototype) and $329/month (Pilot), a free tier with 10 devices, and $49 per extra team seat (search summary, November-December 2026 snapshots; sources conflict on plan structure) — [balena pricing](https://balena.io/pricing); [PricingSaaS tracker](https://pricingsaas.com/companies/balena)
- Tailscale (outbound-only private network for remote access): the free Personal plan covers up to 6 users with unlimited user devices but is for non-commercial use, so a business needs a paid plan; pricing was restructured in April 2026 (search summary) — [Tailscale pricing FAQ](https://tailscale.com/docs/reference/faq/pricing); [Tailscale pricing change blog](https://tailscale.com/blog/pricing-v4)
- Mender (over-the-air updates): 10 devices free for the first 12 months per its calculator page; enterprise pricing is by quote; no public per-device price found (search summary) — [Mender pricing](https://mender.io/pricing); [Mender calculator](https://mender.io/pricing/price-calculator)
- Jetson Linux supports full-disk encryption based on LUKS, with the key derived inside the secure world (OP-TEE trusted application); it is enabled at flash time (ROOTFS_ENC=1). Secure Boot is documented separately (search summary) — [NVIDIA Jetson Linux disk encryption](https://docs.nvidia.com/jetson/archives/r36.5/DeveloperGuide/SD/Security/DiskEncryption.html)
- Jetson devices need an NVMe SSD for VLM workloads (page read) — [Hugging Face / NVIDIA](https://huggingface.co/blog/nvidia/cosmos-on-jetson)
- Reported reliability issues to plan for: a ZED SDK 5.3.0 user saw frame rate decay over time while recording with body tracking on AGX Orin (fixed by reverting SDK version); an AGX Orin user got gibberish VLM output until pinning an older vLLM version (search summary / page read; single-user reports) — [Stereolabs community](https://community.stereolabs.com/t/zed-sdk-5-3-0-svo2-recording-fps-drops-over-time-when-body-tracking-is-enabled/11352); [Hugging Face / NVIDIA comments](https://huggingface.co/blog/nvidia/cosmos-on-jetson)
- Staff time for on-premises video analytics is estimated at $2-4 per camera per month in one cost model (page read; estimate) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)

### Inferences
- Recommended baseline for a gym with no IT staff (standard practice, not sourced):
  - Remote management: ship the software as containers with an over-the-air updater (balena is the least effort on Jetson; on an x86 box, plain Docker plus an update agent). Pin every version (JetPack, TensorRT, models) and roll out updates to one test box before the gym's box, because the single-user reports above show that minor version bumps break pipelines.
  - Remote access: outbound-only tunnel (Tailscale or WireGuard), no port forwarding on the gym router, SSH keys only, no shared passwords.
  - Network: cameras on their own PoE switch or VLAN with no internet access; only the box talks to the cameras and only the box talks out. Change every camera's default password and disable its cloud/P2P features.
  - Encryption at rest: full-disk encryption (LUKS on Jetson, LUKS or BitLocker on x86, with the key sealed to the device's secure element/TPM so it boots unattended). Keep raw video in a short ring buffer (hours, not weeks) and store only derived events (member ID, exercise, reps, timestamps) long term; member reference photos/face templates are the most sensitive data and should be encrypted separately.
  - Internet drops: all detection runs locally, so tracking continues. Write events to a local database/queue and sync to the cloud database when the link returns (store-and-forward), with idempotent upserts so nothing is double-counted. Only the hosted-VLM step and the member app's live view are unavailable during an outage.
  - Power and heat: a small UPS ($80-$200, not sourced) so brown-outs do not corrupt the disk; mount the box off the floor, away from chalk dust and direct sun, with clear airflow. A fanless or low-fan Jetson tolerates a dusty gym better than a tower PC with a graphics card; a PC needs dust filters and a yearly clean. Add a hardware watchdog and auto-restart on power return.
  - Monitoring: a heartbeat to the cloud every minute with temperature, disk, per-camera frame rate, and an alert if a camera goes dark or a lens is blocked.
  - Physical security: lockable enclosure or back-office placement; disk encryption makes theft of the box a hardware loss rather than a data breach.
- Running cost of this layer: about $2-3/month for device management if on a per-device plan (or free under a small free tier), plus a paid remote-access seat or two; under roughly $30/month in total. The larger cost is someone being on call when a camera or the box fails.
- Regulatory expectations: because the system identifies people (check-in link plus optional face match), state biometric-privacy laws are the binding rules rather than a hardware standard. The hardware choices that support compliance are: local processing, short raw-video retention, encryption, access logs, and the ability to delete one member's data on request. Legal specifics belong to the compliance researcher's notes.

### Gaps
- No published security-hardening checklist specific to small-business vision appliances was found; the baseline above is general practice.
- Current Tailscale business plan price per user and Mender per-device price were not retrieved.
- NVIDIA's own fleet tooling for Jetson (and whether it is free for a single device) was not researched.
- No field data on Jetson or mini-PC failure rates or thermal throttling in gym environments was found.
- Whether balena fully supports JetPack 7 / Thor as of December 2026 was not checked.

## 7. Total cost of ownership examples and comparable deployments

### Takeaway
I found no independent, measured cost case study for a small venue (gym, studio, shop) running its own vision system; the only detailed numbers are a vendor's cost model that puts on-premises GPU analytics at about $8-12 per camera per month against about $45 for rented cloud GPUs. Built up from the prices in these notes, the 2-camera pilot costs roughly $900-$1,200 in hardware (or $2,800-$3,900 with Axis/Hanwha cameras and a boxed Orin NX), and a 10-camera rollout roughly $3,200-$9,900 with consumer cameras or $8,200-$18,100 with Axis/Hanwha cameras, plus roughly $10-$180 per month to run (more if every set is sent to a hosted VLM).

### Cited Findings
- Modelled per-camera monthly costs for continuous analytics: on-camera $3, on-premises GPU server $8 ($10-12 with overhead), rented cloud GPU $45, per-minute cloud API $4,350 (page read; June 2026, updated October 2026; modelled from list prices, "a model to fill in with your own quotes") — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- Modelled 500-camera campus: on-premises about $4,200/month ($8.40 per camera, hardware $213,300 + power $39,060 over 60 months, 21 GPUs), cloud on demand about $22,000/month ($44 per camera), cloud with a 3-year plan about $15,500/month ($31 per camera); staff time excluded (page read) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- The same model notes stream density per GPU ranges from about 81 streams with a pruned detector to about 4 streams at 30 fps with a transformer model in NVIDIA's DeepStream benchmarks, and that halving density doubles per-camera GPU cost (page read) — [Fora Soft](https://www.forasoft.com/learn/video-surveillance/articles-vms/economics-of-analytics-bandwidth-compute-storage)
- A Fora Soft blog post claims edge analytics undercut cloud above roughly 20 continuous-stream cameras within about 12 months (referenced by the article above; not modelled there) — [Fora Soft blog](https://www.forasoft.com/blog/article/edge-ai-vs-cloud-ai-video-surveillance)
- Vendor TCO frameworks for retail video list hardware, subscriptions, IT labour and investigation time as components but give no per-camera figures; one notes year-three annual cost often exceeds the whole year-one budget (search summary; vendor marketing) — [Spot AI](https://www.spot.ai/blog/cloud-vs-on-prem-video-security-retail); [Lumana](https://www.lumana.ai/blog/what-does-ai-video-surveillance-actually-cost-a-total-cost-of-ownership-guide-for-enterprise-deployments)
- Ultralytics published an enterprise computer-vision TCO article in 2026 (not opened) — [Ultralytics](https://www.ultralytics.com/blog/enterprise-computer-vision-total-cost-of-ownership)

### Inferences

Draft shopping list A: one-station pilot, 2 cameras (prices as cited above; items marked "est." are my unsourced estimates):

| Item | Budget build | Sturdier build |
|---|---|---|
| Compute | Jetson Orin Nano Super Developer Kit, $399 (July 2026 list) | Boxed Orin NX 16GB system (Seeed reComputer class), about $1,360 (April 2026 reseller; likely higher now) |
| Storage | 500 GB-1 TB NVMe SSD, $60-$120 est. | Included or same |
| Cameras x2 | Reolink RLC-810A class 4K PoE, 2 x $100 = $200 | Hanwha XND-6083RV 2 x about $1,025 = $2,050, or Axis equivalent $600-$1,000 each |
| Network | 5-8 port PoE+ switch $50-$100 est.; Cat6 cable and mounts $50-$100 est. | Same |
| Protection | Small UPS $80-$150 est.; enclosure $30-$80 est. | Same |
| Calibration | Printed checkerboard, tape, tripod for tests, about $30 est. | Same |
| Total hardware | about $900-$1,200 | about $2,800-$3,900 |

- A third pilot option that doubles as the rollout box: buy the whole-gym computer now (below) and attach 2 cameras. That avoids re-porting from an 8 GB Jetson to a bigger machine and lets the team test a local VLM from day one.
- A depth add-on for the pilot station (optional): one ZED 2i at about $499 or OAK-D Pro PoE at $579 to judge whether metric bar speed and depth are worth it.

Draft shopping list B: whole gym, 10 cameras (range 8-12):

| Item | Option 1: one PC with consumer GPU | Option 2: Jetson AGX Orin 64GB kit | Option 3: Jetson AGX Thor kit |
|---|---|---|---|
| Compute | Small PC + RTX 5060 Ti 16GB, $1,500-$2,200 est. (card alone $580-$805, mid-2026) | $3,499 (July 2026 list) + SSD $100 est. | $5,499 (July 2026 list) + SSD if needed |
| Power draw | about 150-300 W under load (est.) | 15-60 W (not re-verified) | 40-130 W (cited) |
| Electricity at $0.145/kWh, 24/7 | about $16-$31/month | about $2-$6/month | about $4-$14/month |
| Local VLM headroom | 16 GB video memory: 4-bit 7B-8B VLM | 64 GB shared: 2B-8B VLM, slower | 128 GB shared: large VLM, Cosmos Reason, VSS |
| Fit for 8-12 cameras | Strong (est.) | Adequate with one-stage pose model (est.) | Strong (est.) |

Common items for the rollout:
- Cameras x10: consumer 4K PoE at $100-$280 each = $1,000-$2,800; or Axis/Hanwha at $600-$1,100 each = $6,000-$11,000.
- 16-port PoE+ switch $150-$350 est.; cabling and mounts $300-$800 est. if self-installed; professional low-voltage cable installation is commonly quoted per drop and could add $1,500-$3,000 for 10 drops (est., not sourced).
- UPS $150-$250 est.; lockable wall cabinet $100-$200 est.
- Hardware totals (my arithmetic, self-installed cabling): with consumer cameras, about $3,200-$6,600 for Option 1, about $5,300-$8,000 for Option 2, about $7,200-$9,900 for Option 3. With Axis/Hanwha cameras add about $5,000-$8,200. Professional cable installation is extra.

Running cost per month for the rollout (my arithmetic): electricity $2-$31; device management and remote access about $5-$30; hosted VLM calls $0 (local VLM only) to about $4-$120 (uncertain sets only) or about $40-$610 (every set, depending on model and the January 2027 Gemini price rise); internet as already paid by the gym. That is roughly $10-$180/month in cash running cost when only uncertain sets go to a hosted VLM. Amortised over 36 months, hardware adds about $90-$275/month with consumer cameras. All-in that is roughly $100-$450/month, or about $10-$45 per camera per month at this small scale, which is higher than Fora Soft's $8-12 because a 10-camera site cannot fill a GPU the way a 500-camera campus can.

What runs where (recommendation from the evidence above):
- In the gym box: video decode, person detection, pose, tracking and cross-camera hand-off, identity matching at check-in, rep/rest/exercise logic, short encrypted ring buffer of raw video, event queue.
- In the cloud by default: only derived events (who, what exercise, reps, load estimate, timestamps) synced to the existing database, plus fleet management and monitoring.
- In the cloud by opt-in exception: short cropped clips or keyframes of low-confidence sets sent to a hosted VLM, until a local VLM on the box is good enough to replace it.
- The cloud-only design is the comparison case: it costs more over three years, depends on a 16-48 Mbps uplink, stops working in an outage and sends raw video of identifiable members off site.

### Gaps
- No measured case study of a gym, sports facility or small retailer's actual spend on a self-run vision system was found. Commercial gym-tracking vendors' hardware bills of materials and per-site costs were not found either.
- Installation labour (cable drops, mounting, electrician) is a real cost that I could only estimate.
- Prices for small items (SSD, PoE switch, UPS, enclosure, Raspberry Pi 5) were not sourced and SSD prices in particular rose in 2026 with the memory shortage, so the "est." figures may be low.
- Hardware prices moved sharply during 2026 and may move again (for example the Gemini Flash price doubles on 1 January 2027, and Jetson T3000/T2000 arrive in Q1 2027). Every figure here should be re-quoted in the week of purchase.
- A one-day bench test on the gym's own footage (target pipeline on a rented or borrowed AGX Orin and on an RTX 5060 Ti PC, counting streams at 15 fps) would replace most of the estimates in sections 1, 2 and 7 with measurements; nothing I found removes the need for it.
