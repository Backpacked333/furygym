# Commercial products and deployed systems for camera-based workout tracking (state as of late December 2026)

Research method note for the writer: findings below come from web searches and page fetches run on 2026-12-27. Many search hits were summaries of pages; where I could not open the primary page (blocked, 403, or host not resolvable) I say so. Items I know only from background knowledge and could not source in this session are placed under "Gaps" and labelled as unverified. Nothing in "Cited Findings" is from memory alone.

---

## 1. Whole-gym or multi-station camera tracking: who has shipped it, how it works, how members are identified, how load is captured

### Takeaway
As of late 2026 I found no funded, independently verified product that uses wall or ceiling cameras to log every member's exercise, reps, sets and weight across a whole commercial gym. What has shipped is narrower: one camera per rack (Perch, EliteForm), one camera per home device (Tempo, Tonal 2, Peloton IQ), sensors or electronics inside machines with an RFID/NFC tap for identity (EGYM, Sony Advagym, Virtuagym Connect), and phone-camera apps. Weight is the unsolved piece for cameras: every shipped system gets load from the machine, from smart or colour-coded equipment, or from the user typing it in.

### Cited Findings

**Closest claims to "whole gym on existing cameras" (unverified marketing)**
- GymAlyze markets a system that it says runs on a gym's existing CCTV with no wearables and reports reps, sets, weights, tempo and posture. These are vendor claims surfaced in a search summary; the site did not resolve from my session so I could not check who is behind it, how weight is read, or whether any gym uses it — [GymAlyze](https://www.gymalyze.com/)
- A December 2026 extended search for "gym ceiling cameras AI automatically log sets reps weight startup" returned no funded startup selling this; results were phone apps, a hobby GitHub issue and vendor landing pages — [Swade guide to camera rep counter apps, 2026](https://swade.app/guides/camera-rep-counter-apps/); [GitHub issue "camera can't weigh", proposes OCR of plate/machine numbers](https://github.com/jeanyves-figiel/Gym-Workout/issues/952)
- Watt (San Diego) uses sensors attached to machines, not cameras, and says it logs exercise type, reps and weight automatically (vendor claim) — [Watt](https://watt.fit/index.html)
- DUMAGUS (pilot in one commercial gym in Greece, article dated 12 Feb 2024, labelled a partnership piece) describes AI analysing data from "sensors synched up with a gym's equipment", counting reps and checking rep completion; users access it by smartphone; no cameras mentioned; the company was still seeking funding — [Athletech News](https://athletechnews.com/?p=103041)

**Research prototype that came closest (not a product)**
- GymCam (Carnegie Mellon, presented at UbiComp, 12 Sept 2019): a single stationary camera detects repetitive motion anywhere in view, counts reps, recognises the exercise, and learns where machines are so position plus motion identifies the exercise. It works if any repetitively moving body part is visible, and separates two people side by side because they do not move in sync. It deliberately reduces video to pixel-change (motion) data so faces are removed, and does not identify who the person is. The CMU article gives no accuracy numbers. The researchers also noted that instrumenting every machine is possible but expensive, and that a watch can sense a dumbbell curl but not a leg press — [CMU News, 11 Sept 2019](https://www.cmu.edu/news/stories/archives/2019/september/gymcam.html)
- Research on gym camera systems reports the techniques are "error-prone due to significant occlusion in gym settings" (search summary of the GymCam paper record) — [Crossref record for doi 10.1145/3287063](https://api.crossref.org/works/10.1145%2F3287063)

**Studios and gyms built around tracking**
- Lumin Fitness (Irving–Las Colinas, Texas): opened September 2023 as a company-owned prototype "smart studio" by a former Gold's Gym CEO; markets AI coaching, gamification and "motion tracking". Signed a 13-unit Texas franchise deal with Verge Fit Holdings in January 2024 — [Dallas Innovates](https://dallasinnovates.com/dallas-gamified-lumin-fitness-inks-franchise-agreement-for-13-new-texas-clubs/); [Athletech News](https://athletechnews.com/lumin-fitness-begins-franchise-expansion-with-texas-deal/)
- In October 2025 Lumin licensed its technology outside its own studio for the first time: "Lumin Solo" at Fitness Connection's Carrollton, Texas gym (first location 14 Oct 2025), described as "automatic tracking of reps and body mechanics without the need for a wearable device". The article does not say what hardware is used, how weight is captured or how members are identified — [Athletech News, 16 Oct 2025](https://athletechnews.com/lumin-fitness-solo-ai-personal-training-tech-fitness-connection/); [Fitt Insider press release](https://insider.fitt.co/press-release/lumin-fitness-debuts-lumin-solo-in-partnership-with-fitness-connection/)
- A MapQuest listing shows the original Lumin studio as "Closed" (undated; unconfirmed by any news source) — [MapQuest](https://startpage.mapquest.com/us/texas/lumin-fitness-528728014)

**Machine-embedded tracking with a tap for identity (the approach big equipment makers shipped)**
- EGYM Smart Strength (Series 3) machines identify the member by RFID and/or NFC; the gym picks which media are enabled, and EGYM recommends its own RFID wristbands or cards. The machine then auto-adjusts and tracks the workout; a guest mode exists for members without an EGYM ID — [EGYM login-method guide](https://knowledge.egym.com/en/manuals-and-compliance-documentation/facility-preparation-guide/login-method); [EGYM UK](https://uk.egym.com/workouts/smartstrength)
- Example deployment, March 2026: at Florida Gulf Coast University, students tap an RFID bracelet on a reader and the machine adjusts to their saved settings — [WUSF, 2 Mar 2026](https://www.wusf.org/health-news-florida/2026-03-02/egym-at-florida-gulf-coast-university-connects-exercise-with-wearable-technology)
- Sony Advagym (piloted with Precor): a sensor "puck" on each strength machine records reps and sets; the member taps a phone on the puck and data goes to the app — [Athletic Business press room](https://www.athleticbusiness.com/industry-press-room/article/15157047/precor-signs-pilot-contract-with-sony-to-deliver-smart-gym-solution-advagym)
- Virtuagym Connect: a retrofit sensor for existing stack-weight machines that tracks reps, sets and weight and syncs to the member profile — [Athletech News](https://athletechnews.com/virtuagym-connect-low-cost-way-for-gyms-to-gamify-strength-training/)

**Home devices with a built-in camera or depth sensor**
- Tempo: started in 2015 as "Pivot", a product designed for gyms, before moving to the home; its founders placed 3D cameras in gyms to collect thousands of hours of strength-training video. Tempo Studio uses 3D infrared sensors; the cheaper Tempo Move ($395 at launch) uses the phone's sensors. It counts reps, gives form feedback and recommends weights. TechCrunch's launch review noted "the computer vision doesn't always register every rep, especially if your posture is off". Raised a $220M Series C led by SoftBank in 2021; layoffs in October 2022 — [TechCrunch launch coverage](https://techcrunch.com/?p=1951028); [Athletech News on Tempo Move](https://athletechnews.com/tempo-move-395-dollar-smart-home-gym/); [SignalFire](https://www.signalfire.com/blog/tempo-raises-220m); [6figr layoff tracker (self-reported)](https://6figr.com/layoffs/tempo)
- Peloton IQ (launched 1 Oct 2025): AI plus computer vision using a built-in movement-tracking camera on the new Cross Training hardware (Bike+, Tread+, Row+) for rep counting and form feedback. One camera, one user, in the home. I found no independent accuracy data — [Business Wire, 1 Oct 2025](https://www.businesswire.com/news/home/20251001016206/en); [Peloton IQ page](https://www.onepeloton.com/peloton-iq); [Axios, 1 Oct 2025](https://www.axios.com/2025/10/01/peloton-cross-training-ai-bike)
- Tonal 2 (announced CES, January 2025): an on-device camera powers "Smart View" (see yourself on screen) and camera-assisted coaching, but Tonal's core Form Feedback comes from sensors on the cables (symmetry, smoothness, pace) across 111 exercises. Load is known exactly because the machine generates the resistance electronically — [Tonal blog](https://tonal.com/blog/experience-the-future-of-fitness-with-tonal-2); [Tonal Form Feedback](https://www.tonal.com/blog/introducing-form-feedback/); [Tonal Smart View support article](https://knowledge.tonal.com/s/article/Tonal-Smart-View)

**Software-only motion tracking vendors (sell to other fitness companies)**
- asensei: sells form-tracking software to connected-fitness companies; in a "connected gym room" members can have sets and reps tracked and get form feedback. Listed customers include Speede Fitness, PowerBlock and AMP Recover. Backed by SeventySix Capital (date not shown) — [citybiz](https://www.citybiz.co/article/296284/seventysix-capital-invests-in-asensei/); [CB Insights customer list](https://www.cbinsights.com/company/asensei/customers)
- Kemtai: computer-vision exercise platform now aimed at healthcare as well as fitness; April 2024 partnership with EXI — [CB Insights comparison page](https://www.cbinsights.com/compare/asensei-vs-kemtai)
- Sency: about $6.5M raised (seed March 2022); products include WODProof (video recording for functional-fitness athletes) and fitV — [Caplight profile](https://www.caplight.com/company/sency)
- Exer Labs (phone/laptop camera, raised $4.5M) and Onyx (phone camera rep counting) are phone-based, not gym hardware — [VentureBeat](https://venturebeat.com/ai/exer-labs-raises-2-million-and-launches-computer-vision-app-for-peloton-style-coached-workouts); [Fitt Insider](https://insider.fitt.co/onyx-ai-fitness-startup/)

**A documented shutdown and its reasons**
- Atlas AI (phone-camera form checker for gym lifters, $20/month) shut down in September 2023 with 15 customers; post-mortem published 12 Oct 2023. Reasons given: users did not refer friends, $20/month was hard to sell against free programs, a form checker alone was not enough to deliver results, and "most beginners are self-conscious in the gym, so asking them to video themselves could draw attention". The form checker also failed from a key camera angle until patched — [Founders' post-mortem](https://artanis.substack.com/p/atlas-ai-part-4-back-to-the-barbell)

### Inferences
- The pattern across a decade is consistent: vendors narrow the problem until identity and load become trivial. Per-rack cameras know who is lifting because the athlete logs in on that rack's tablet; smart machines know because of an RFID tap; home devices have one user. Nobody has shipped "anonymous person walks in, cameras follow them all session and log everything".
- A single CrossFit/Hyrox gym has advantages the general gym lacks: fixed stations, a coach-set workout that is known in advance (so the system is confirming an expected exercise rather than guessing from hundreds), classes with a roster, and a small member base. Prior art (GymCam's "position + motion = exercise") suggests using known station layout and the day's programming as strong priors.
- Load capture should not depend on vision alone. The realistic options seen in shipped products are: the programmed weight confirmed by the member, colour-coded bumper plates or equipment read by camera (the Tempo approach with its own colour-coded weights), or a tap/entry at a station. Expect a "confirm what the cameras saw" step.
- Lumin's move from its own studio to licensing software into an existing gym chain (Oct 2025) hints that the full "smart studio" build-out was harder to scale than selling the tracking as an add-on.
- The buyer is the gym, not the member, and members rarely pay extra for tracking (Atlas AI's lesson). For a single owner-operated gym this is fine, since the gym is the builder.

### Gaps
- I could not verify GymAlyze at all (host did not resolve from this session; it must be allowed in network settings or checked by hand). Treat it as an unverified landing page.
- No current (2025–2026) status found for Tempo: no dated news of closure, acquisition or relaunch. Whether Tempo Studio hardware is still sold is unknown.
- Lumin Fitness: unclear whether the original Irving studio is still open and whether any of the 13 franchise units opened. Hardware details (cameras vs sensors) not published in what I could read.
- No sourced information found in this session on: Orbbec-based gym systems, Speede (beyond being an asensei customer), Altis, Kabata smart dumbbells, Technogym vision features (Checkup, Biostrength), Life Fitness, Matrix, Anytime Fitness or other chains piloting AI cameras, Fitbod or Gymfitty vision features, Magic AI mirror, Forme. Absence here means "not searched deeply enough or not found", not "does not exist".
- Unverified background knowledge (not sourced here, do not cite without checking): SmartSpot (c. 2016, a camera-plus-screen unit for gym squat racks) and Gymtrack (Canada, sensor pins on weight stacks and wristbands) were earlier commercial-gym attempts that did not survive; Technogym Biostrength and EGYM capture load because the machine sets the resistance electronically; Kabata's dumbbells are motorised/adjustable and self-report load.
- No independent accuracy study found for any whole-room or multi-person gym camera product, because none appears to have shipped at scale.

---

## 2. Barbell and velocity-based-training camera products (Perch, EliteForm, GymAware, Vmaxpro/Enode, Metric, Output Sports, OpenBarbell)

### Takeaway
Rack-mounted cameras are the one place camera tracking in weight rooms is commercially proven and independently validated: Perch's single 3D camera agrees with lab motion capture to about ±0.01 m/s on mean bar velocity in squat and bench. These systems work because each camera watches one rack from a fixed spot, the athlete signs in on a tablet at that rack, and the load is entered or prescribed rather than seen.

### Cited Findings

**Perch (MIT spin-out, now part of Catapult)**
- Catapult (ASX: CAT) acquired Perch in June 2025. Reported price conflicts: US$18M per TechNexus and Kalkine, "up to US$28M" per Business News Australia (the difference may be an earn-out; that is my inference). Perch's models were trained on about 25 million reps from 40,000 users — [Fitt Insider, 6 Jun 2025](https://insider.fitt.co/catapult-sports-acquires-weight-room-analytics-platform-perch/); [Catapult blog](https://www.catapult.com/blog/perch-is-acquired-by-catapult); [TechNexus](https://www.technexus.com/perch-acquired-by-catapult-to-deliver-end-to-end-athlete-intelligence/); [Business News Australia](https://businessnewsaustralia.com/articles/catapult-group-lends-weight-to-growth-strategy-with--43m-deal-for-us-sports-tech-perch.html)
- Hardware as of 2026: the Perch P2, a compact 3D camera paired with an iOS or Android tablet over USB or Bluetooth; mounts to a rack with magnets or straps, or on a tripod, wall or floor; optional battery (~12 hours). Vendor claims: "validated against gold-standard motion capture", 37% wider field of view and 2x frame rate versus the previous unit. P2 was announced in early 2026 for spring 2026 availability — [Catapult Perch page](https://www.catapult.com/perch); [BriefGlance](https://briefglance.com/articles/catapults-perch-p2-redefines-athlete-performance-monitoring)
- Sign-in workflow: "an athlete walks up, logs in on the tablet and starts lifting"; the camera then shows sets, reps, velocity and power on the tablet. The tablet must be online or login fails (surfaced in search summaries; I could not open the help-centre page directly) — [Athletic Business press room](https://www.athleticbusiness.com/industry-press-room/article/15160822/perch-is-reinventing-the-weight-rack-and-helping-athletes-train-smarter); [Perch help centre](https://perch.catapultsports.com/hc/en-us/articles/13220131592335)
- Pricing: annual subscription per item in tiers (Plan, Evaluate, Train), hardware and rack adapter priced separately, top tier "Contact Sales". No public per-rack dollar figure found — [Perch pricing (now redirects to Catapult)](https://perch.fit/pricing)
- Independent validation: Weakley et al., Journal of Strength and Conditioning Research 37(4):787–792 (2023). 16 participants, back squat and bench press at 20–100% 1RM, two sessions, against 3D motion capture. Mean velocity bias −0.01 to 0.01 m/s for both lifts. Peak velocity underestimated by about 0.08–0.12 m/s in the squat and 0.01–0.02 m/s in the bench. Authors concluded practitioners "can confidently implement this device" — [USC research record](https://research.usc.edu.au/esploro/outputs/journalArticle/The-Criterion-Validity-and-Between-Day-Reliability/991128802202621)
- Weaker evidence on another lift: an undergraduate honours thesis (University of Mississippi, 2022) on deadlifts in trained women found Pearson r = 0.806 (mean velocity) and 0.908 (peak velocity) versus 3D motion capture — [eGrove thesis](https://egrove.olemiss.edu/hon_thesis/2614)
- A 2025 PLOS ONE systematic review of velocity-monitoring devices names the GymAware linear position transducer, the Perch single-camera system, the FLEX optical device and Vmaxpro as the promising tools (search summary; the PMC page was blocked to me) — [PMC12416690](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12416690/)

**EliteForm**
- EliteForm says it was the first, "over a decade ago", to bring 3D depth-camera technology to elite weight rooms; its legacy rack-mounted product is the PowerTracker, claimed to be used by Olympians and Power 5 schools (vendor claim) — [EliteForm Lift Tracker, App Store](https://apps.apple.com/app/id1534046841)
- Its newer direction is phone-only: the Lift Tracker app is "designed to use your phone, and only your phone" to report reps, velocity and power — [App Store](https://apps.apple.com/app/id1534046841)
- TeamSync (team product): coaches upload the roster and 1RM data; at the rack "athletes select their name, required lift and zone", the app calculates the load to put on the bar and gives per-rep feedback; coaches get the day's data afterwards — [Athletech News](https://athletechnews.com/eliteform-unveils-teamsync/); [TeamSync, App Store](https://apps.apple.com/us/app/app/id6448402012)

**Sensors and phone apps (comparison points)**
- Vmaxpro (now sold as Enode), a bar-mounted inertial sensor: a 2023 Scientific Reports study found it an equivalent, cheaper alternative to GymAware, but only when mean velocity is the metric used — [DOAJ record](https://doaj.org/article/81002a0d63fb45f084bba0096a21038b)
- Enode/Vmaxpro price: $399 to $1,599 depending on configuration — [SimpliFaster store](https://store.simplifaster.com/product/vmaxpro/)
- A 2020 study of six velocity devices found linear position transducers and smartphone apps usable, with inertial measurement units showing poorer reliability and validity (Perch not included) — [PMC7404723](https://pmc.ncbi.nlm.nih.gov/articles/PMC7404723)
- Metric VBT (phone camera app tracking the bar): a 2024 PLOS ONE study of three phone apps against lab hardware found Metric the most accurate (r = 0.937, ICC 0.935, SEE 0.017 m/s); app builds tested were from 2023. Reported on the vendor's own site, so treat with care — [Metric validation page](https://www.metric.coach/validation); [Metric summary of the study](https://www.metric.coach/articles/concurrent-validity-of-novel-smartphone-based-apps-monitoring-barbell-velocity-in-powerlifting-exercises)

### Inferences
- The validated camera accuracy is for one barbell, one lifter, a camera about a metre or two away with a clear view. It says nothing about wall cameras 5–10 m away watching several lifters; expect much worse velocity accuracy from room cameras, though rep counting is a far easier target than velocity.
- Every rack system separates the three problems: identity (tablet login or pick your name), load (typed, or prescribed from the programme and 1RM), movement (camera). A whole-gym system can copy that separation: a check-in link for identity, the day's programme for expected load, cameras for reps, rest and timing.
- EliteForm moving from fixed rack hardware to a phone-only app, and Perch being absorbed by Catapult for US$18–28M after roughly nine years, suggest standalone weight-room camera hardware is a small business. It sells to college and pro teams, not to member gyms.
- Peak-velocity error being larger than mean-velocity error (Perch, Vmaxpro) is a general pattern: averaged quantities are robust, instantaneous ones are not. Prefer reporting counts, durations and averages.

### Gaps
- No public Perch price per camera found. Unverified background knowledge: Perch has historically been quoted in the low thousands of dollars per rack per year.
- No independent validation study of EliteForm found in this session, and no primary documentation of the legacy PowerTracker's login flow (unverified recollection: a rack-mounted touchscreen where the athlete taps their name).
- GymAware RS and FLEX prices, Output Sports (an Irish wearable-sensor system) validity and pricing, and OpenBarbell (an open-source string-encoder device, unverified recollection that it is discontinued) were not sourced. A SimpliFaster article put FLEX at "about $500" but I could not pin down which article or its date.
- I could not open the 2025 PLOS ONE systematic review itself to extract per-device verdicts.

---

## 3. Team-sport and retail precedents for following many people across cameras (Hawk-Eye, Second Spectrum, Amazon Just Walk Out, Standard AI, Zippin)

### Takeaway
The two industries that have followed many people across many cameras at scale both rely on an identity anchor plus error correction. Sports tracking leans on jersey numbers, known rosters and many calibrated cameras; cashierless retail identifies the shopper once at an entry gate, tracks them anonymously, and (per reporting Amazon disputes) sent a large share of sessions to human reviewers. Amazon closed its own Go and Fresh stores in January 2026 and Standard AI abandoned autonomous checkout, which shows how costly "track everyone perfectly" is even with dozens of ceiling cameras and shelf sensors.

### Cited Findings

**Amazon Just Walk Out**
- How identity works: the shopper is linked to a payment method at the entry gate (card, mobile wallet, retailer app or Amazon One palm). After that, overhead cameras plus shelf weight sensors track what they take. Amazon's own material says that if a shopper returns with a different credit card "the system would have no idea it was the same person". Some stores use RFID tags read at the exit instead of cameras — [About Amazon: how Just Walk Out works](https://www.aboutamazon.com/news/retail/how-does-amazon-just-walk-out-work); [Just Walk Out explainer](https://www.justwalkout.com/resources/what-is-just-walk-out-technology-and-how-does-it-work); [About Amazon: RFID version](https://aboutamazon.com/news/retail/amazon-just-walk-out-rfid-technology)
- Human review: The Information reported (April 2024) that in 2022 about 700 of every 1,000 Just Walk Out sales were reviewed by a team of roughly 1,000 people in India, against an internal target of 50 per 1,000 — [Yahoo fact-check](https://www.yahoo.com/tech/does-amazons-cashless-just-walk-212303026.html); [Business Standard](https://business-standard.com/companies/news/amazon-s-just-walk-out-checkout-tech-was-powered-by-1-000-indian-workers-124040400463_1.html)
- Amazon disputed that framing: it said the India team mainly labels data to train the model and that human reviews had been falling year over year — [Telecoms.com](https://telecoms.com/ai/amazon-denies-just-walk-out-tech-relies-on-humans-watching-on-cctv); [Axios, 17 Apr 2024](https://www.axios.com/2024/04/17/amazon-walk-out-store-technology-grocery-expansion)
- April 2024: Amazon removed Just Walk Out from US Amazon Fresh grocery stores in favour of Dash Carts (smart trolleys) — [NPR, 3 Apr 2024](https://www.npr.org/2024/04/03/1242448552/amazon-remove-walk-out-technology)
- 27 January 2026: Amazon announced it is closing its physical Amazon Go and Amazon Fresh stores, saying it had not yet created a distinctive experience with a sustainable economic model for large-scale expansion; it will keep selling Just Walk Out to third parties such as stadium concession stands — [TechCrunch, 27 Jan 2026](https://techcrunch.com/2026/01/27/amazon-is-closing-its-physical-amazon-go-and-amazon-fresh-stores)

**Standard AI and Zippin**
- Standard AI (once valued at $1.5B) pivoted from autonomous checkout to computer-vision analytics for retailers, citing high costs and slower-than-expected consumer uptake; layoffs followed — [VentureBeat](https://venturebeat.com/ai/exclusive-standard-ai-shifts-focus-to-computer-vision-analytics-for-retailers-now-valued-at-1-5-billion); [CSP Daily News](https://cspdailynews.com/technologyservices/standard-ai-moves-away-autonomous-shopping-toward-ai-cameras)
- Zippin continues to be described as serving small-format, high-throughput sites: sports and entertainment venues, airports, hospitals, colleges, theme parks, workplaces (profile page; no dated 2025–2026 news found) — [CB Insights](https://www.cbinsights.com/company/zippin)

**Sports tracking**
- Hawk-Eye (Sony) SkeleTRACK tracks 29 skeletal points per player in real time and the company says it has been used in more than 32,000 matches across football, baseball, basketball, American football and ice hockey; identification uses "image processing and player recognition" (vendor description) — [Hawk-Eye TRACK](https://www.hawkeyeinnovations.com/track)
- The NBA switched its league tracking to Hawk-Eye from the 2023–24 season to get 3D pose (initially 18 points per player, rising to 29) rather than Second Spectrum's single point per player; Second Spectrum (owned by Genius Sports) stayed on as an analytics and League Pass augmentation provider — [ESPN](https://www.espn.com/nba/story/_/id/35818363/nba-use-hawk-eye-tracking-system-follow-players-ball); [Sports Video Group, 9 Mar 2023](https://www.sportsvideo.org/2023/03/09/nba-taps-sonys-hawk-eye-for-data-tracking-beginning-with-2023-24-season)
- Identity swaps are the known failure: a 2024 basketball tracking paper names occlusion between same-team players in similar jerseys as a major cause of ID switches — [arXiv 2406.19655, Basketball-SORT](https://arxiv.org/pdf/2406.19655)
- A University of Twente multi-camera soccer thesis reports that commercial tracking providers "still need manual interaction to correct tracking errors" and struggle in cluttered situations — [UTwente thesis](https://essay.utwente.nl/fileshare/file/73696/Oude%20Elferink_MA_EEMCS.pdf)

### Inferences
- "Identify once at a known point, then follow the body" is exactly Amazon's design, and it is the right shape for a gym. But Amazon's experience says identity hand-offs fail often enough in crowds that a correction mechanism is mandatory. In a gym the cheap correction mechanism is the member: show them "here is what we saw" and let them fix it, instead of paying reviewers.
- A gym is harder than a basketball court in some ways (no jersey numbers, people lying down, bending, leaving for the toilet, equipment occluding bodies) and easier in others (people stay at a station for minutes, sessions are 60 minutes, 10–30 people, errors cost nothing financially).
- Sports systems use a dozen or more calibrated, synchronised cameras for 10–22 people on an open floor. Planning on two or three cameras for a cluttered gym floor is optimistic; overlapping views of each station matter more than total coverage.
- Re-anchoring identity during the session (a tap or QR scan at a station, a wearable's Bluetooth signal, or a colour wristband) is the pattern every surviving system uses in some form. Track fragments that cannot be tied to a member with confidence should be dropped or queued for confirmation, not guessed.
- Retailers that survived moved to narrower jobs (analytics, small kiosks, RFID exits). Scope discipline is the lesson.

### Gaps
- No primary source found on Second Spectrum's or Hawk-Eye's camera counts per venue or their human quality-control workflow. Unverified background knowledge: NBA arenas use on the order of 12 or more Hawk-Eye cameras; optical tracking vendors have traditionally had operators fix identity swaps live.
- SkillCorner (tracking from broadcast video), Sportlogiq, PlayerMaker (foot-mounted sensors) and Zone7 (injury-risk analytics, no cameras) were not researched in this session.
- No current count of third-party Just Walk Out sites, and no post-2024 figure for its human-review rate.

---

## 4. Hyrox and functional-fitness competitions: timing, training-club tools, camera judging

### Takeaway
Official Hyrox timing is chip-and-mat timing by the German vendor mika:timing, with an ankle chip recording run and station splits; Hyrox tried its own in-house system in January 2025 and reverted within weeks. No official camera-based timing or judging exists in Hyrox or CrossFit as of late 2026; rep judging is human, with human video review, and "AI judge" work is academic or hobbyist.

### Cited Findings

**Race timing**
- Every participant gets an official timing chip at check-in, worn on the right ankle for the whole race; the chip captures official time including all workout zones and running segments — [HYROX APAC help centre](https://hyroxapac.zendesk.com/hc/en-us/articles/13979673508495)
- mika:timing is the timekeeper; official results and splits are on results.hyrox.com, which mika:timing runs, with archives back to the 2018/19 season — [Red Bull guide to Hyrox results](https://www.redbull.com/fr-fr/hyrox-resultats-chrono)
- Hyrox launched its own timing and analytics system at Manchester in January 2025. Data was captured but producing results for athletes was delayed; co-founder Moritz Fürste said "the product has not yet met the world-class standards we set for ourselves". Hyrox reverted to mika:timing from Bilbao (15 Feb 2025) for the rest of that season while continuing in-house development — [Rox Lyfe, Feb 2025](https://roxlyfe.com/timing-system-2-24-25/)
- A secondary chip is used as a fallback in at least some formats — [HYROX Challenger 15 singles guide](https://hyrox.com/challenger-15-singles-guide)
- Gym simulation events: third-party timers sell chip-timed "Hyrox sim" packages with live splits and claim to use the same hardware and software as official events (vendor claim); others describe manual or app-based timekeeping for small events — [Pop Up Races](https://www.popupraces.ie/hyrox-simulations); [RaceClocker](https://raceclocker.substack.com/p/hyrox-en-spartan-deka-manual-timekeeping); [Sports Timing Solutions](https://sportstimingsolutions.co.uk/ournews/how-to-provide-basic-race-timing-for-hyrox-type-events-for-free)

**Tools for Hyrox training gyms**
- Official HYROX Training Clubs (branded HYROX365 affiliation) get the Performance Hub: programming updated continuously, class tutorials, marketing material and a digital whiteboard for in-gym screens. Hyrox reported passing 5,000 training clubs worldwide — [HYROX gym partners](https://hyrox.com/gym-partners); [HYROX365 Performance Hub](https://www.hyrox365.com/learn-more/hyrox-performance-hub); [BarBend](https://barbend.com/news/hyrox-hits-milestone-5000-training-clubs-worldwide/)
- HYROX Training+ app: launched with ABC Fitness and EGYM, built by One FIIT, delivered inside gyms' existing apps; workouts, programmes, exercise guides and progress tracking — [BOXROX](https://www.boxrox.com/hyrox-launches-hyrox-training-app/)
- PushPress "Train" offers HYROX365 programming, member workout logging, Hyrox challenges and Baseline Fitness Tests, for official Training Clubs only — [PushPress](https://pushpress.com/partners/hyrox-x-train-by-pushpress)
- All of these rely on members logging results by hand; none advertises automatic capture.

**Judging**
- CrossFit uses human judges and human video review: the Games review team verifies loading, measurements, rep counts and movement standards from submitted video; during the Open anyone who has passed the Judges Course can comment on published videos — [CrossFit Games video review process](https://games.crossfit.com/article/video-submission-best-practices)
- Academic work: "KD-Judge" (arXiv, April 2026) pairs an LLM-assisted pipeline that turns the written movement standard into structured rules with a deterministic rule-based judge over pose keypoints, evaluated on a CrossFit rep dataset (CFRep). It argues earlier learned-scoring approaches lack transparent rep-level validation — [arXiv 2604.19834](https://arxiv.org/html/2604.19834v1)
- Earlier work (UNC Charlotte, 2020) combined pose estimation and machine learning to recognise CrossFit exercises and count reps in real time — [arXiv 2005.03194](https://arxiv.org/pdf/2005.03194)
- Hobby project ATG.AI (squat depth): 87% validation accuracy on single images, no proper video test set, works best from a side view — [GitHub](https://github.com/RanGlad12/ATG.AI)
- A Stanford CS231n student project (2024) attempted powerlifting judging via keypoint detection — [Stanford CS231n paper](https://cs231n.stanford.edu/2024/papers/automating-powerlifting-judging-through-keypoint-detection.pdf)

### Inferences
- Even Hyrox, with full control of the venue and one job (splits), failed on its first attempt at replacing a mature timing vendor. The hard part was delivering results to athletes reliably, not capturing data. Plan the "show the member their session" pipeline as carefully as the vision.
- Chip timing is the benchmark members will compare against for Hyrox simulations. Camera-derived station splits (time a person enters and leaves a station zone) are a much easier vision task than rep counting or load, and are probably the most reliable first deliverable for Hyrox-style sessions.
- There is an open niche: Hyrox's own gym tools are programming and manual logging. Nothing official captures station times or reps automatically in training.
- The 2026 KD-Judge approach (written standard → explicit rules → pose-based check) is the same "vision model plus reasoning" recipe the gym owner has in mind, and it is still at the research-paper stage.

### Gaps
- I could not open the Hyrox help-centre article (403); details on exactly where mats sit (station in/out, Roxzone) come from search summaries only.
- "PFT" (Hyrox Physical Fitness Test) tooling and any official gym leaderboard product were not found as distinct software.
- No evidence found of any official CrossFit, Hyrox, or weightlifting-federation AI judging pilot. Unverified background knowledge: Olympic weightlifting uses human referees with a jury and video replay.

---

## 5. Wearable-based automatic exercise recognition as a comparison point

### Takeaway
Apple's own Workout app (watchOS 26, 2025) still does not appear to recognise strength exercises or count reps; third-party apps do it from wrist motion with user confirmation after each set. Independent studies show wrist-based rep counting is good for some lifts and poor for others, and all products pair heart rate with exercise logs simply by time-aligning the two streams.

### Cited Findings
- watchOS 26 (announced June 2025) added Workout Buddy, an Apple Intelligence voice coach that supports Traditional and Functional Strength Training among other types, needs Apple Watch Series 6 or newer and a nearby Apple Intelligence-capable iPhone. Coverage of the release describes no native rep counting or exercise detection; DC Rainmaker's hands-on says structured workouts are unchanged — [Apple Newsroom, June 2025](https://www.apple.com/newsroom/2025/06/watchos-26-delivers-more-personalized-ways-to-stay-active-and-connected/); [DC Rainmaker, July 2025](https://www.dcrainmaker.com/2025/07/apple-watchos-26-workout-beta-real-world.html); [Engadget](https://www.engadget.com/wearables/how-to-use-workout-buddy-with-apple-watch-and-ios-26-130000922.html)
- A TechRadar reviewer found Workout Buddy stayed silent through a Traditional Strength Training session despite advertised support — [TechRadar](https://www.techradar.com/health-fitness/i-tried-watchos-26s-workout-buddy-but-had-to-turn-it-off-heres-why)
- Motra (formerly Train Fitness, Toronto; raised US$2.5M seed led by Relay Ventures) detects exercises and counts reps from Apple Watch wrist motion alone ("Neural Kinetic Profiling", vendor term). A reviewer notes recognition "is not always correct" but the user confirms exercise, reps and weight after each set — [App Store](https://apps.apple.com/us/app/-/id1548577496); [BetaKit](https://betakit.com/train-fitness-closes-2-5-million-usd-to-expand-automatic-workout-tracking-app-for-strength-training/)
- Garmin watches offer rep counting and automatic set detection in the strength activity (user can edit reps and add weight afterwards) — [Garmin manual](https://www8.garmin.com/manuals/webhelp/GUID-C2B794A7-F2FB-456B-B090-69C0111C43CB/EN-US/GUID-E46EDB3B-A02B-42C5-8FF5-AAD914F354C0.html)
- Independent test of Garmin: a conference abstract (20 participants, Instinct, Fenix 6 Pro, Vivoactive 3, dumbbell circuit) found no device valid for rep counts during front squats and concluded "manual counting should be utilized" — [International Journal of Exercise Science conference proceedings](https://digitalcommons.wku.edu/ijesab/vol14/iss3/143)
- Independent test of an Apple Watch app (StrengthControl; Sports, 2021; 30 recreational lifters): correct exercise recognised in 88.4% of 363 sets; rep counts accurate for squat and deadlift but poor for bench press; only 8.9% of 1RM predictions succeeded. First-generation watch hardware was a limiting factor — [PMC8471343](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8471343/)
- Research ceiling: a 2018 deep-learning study on CrossFit movements with wrist sensors reached 99.96% exercise recognition and rep counts within ±1 for 91% of sets (lab model, not a consumer feature) — [PMC6387025](https://pmc.ncbi.nlm.nih.gov/articles/PMC6387025/)
- WHOOP Strength Trainer: uses the strap's accelerometer and gyroscope to measure each rep's speed and intensity and combines that with the exercises and weights the user logs, producing "muscular load" that feeds Strain alongside heart-rate (cardiovascular) load. Logging improves accuracy; without logging the estimate is duration-based. WHOOP's own validation figure is a 97% test-retest correlation, which is a repeatability number, not accuracy against a reference — [WHOOP: R&D behind Strength Trainer](https://www.whoop.com/us/en/thelocker/the-research-and-development-behind-strength-trainer/); [WHOOP: how muscular load is measured](https://www.whoop.com/ca/en/thelocker/how-whoop-measures-muscular-load/)
- Device makers already merge watch heart rate with their own exercise log: Tempo announced Apple Watch integration in September 2021 — [MacRumors, 13 Sept 2021](https://www.macrumors.com/2021/09/13/tempo-gym-apple-watch-integration/)
- Wrist sensors are structurally blind to some exercises: a watch senses a dumbbell lift but not a leg press — [CMU News](https://www.cmu.edu/news/stories/archives/2019/september/gymcam.html)

### Inferences
- Cameras and watches fail in complementary places: the watch misses leg-dominant and machine work and cannot see load; cameras lose people behind equipment and cannot see effort. A combined system can use the watch's motion signal to confirm rep timing the camera saw, and the camera to label what the watch cannot.
- Since Apple still does not log sets natively, a gym system that writes sets, rest and exercise labels and overlays the member's heart rate fills a gap members actually feel.
- The standard interaction pattern in shipped wearable products is "detect, then ask the user to confirm". Members already accept that from Motra and Garmin, so a confirmation screen is a norm, not a weakness.
- Time alignment is the whole integration: heart-rate samples and camera events only need a shared clock. Clock drift between camera recorders and phones is the practical risk.

### Gaps
- I found no Apple support page explicitly stating that the Workout app does not count reps; the conclusion rests on absence from release coverage. Nothing was found about watchOS 27 (2026) in this session, so its strength features are unknown.
- No independent accuracy study found for Motra or for WHOOP Strength Trainer.
- How Apple exposes live heart rate to third parties (HealthKit workout sessions, delay in syncing samples) was outside this note's scope and not researched.

---

## 6. Privacy and legal incidents involving cameras, face recognition or biometrics in gyms and similar venues

### Takeaway
Gyms have repeatedly been sued or fined over biometrics, almost always for the same three failings: no written informed consent, no real alternative to the biometric method, and no assessment or retention policy. The products and operators that survived offered a non-biometric option, told people clearly, kept data for a limited time, and in several cases dropped face recognition even after being cleared.

### Cited Findings

**United States: gyms and member venues**
- L.A. Tan (tanning chain, fingerprint check-in for members): settled an Illinois Biometric Information Privacy Act (BIPA) class action in 2016 covering about 37,000 members; the first BIPA settlement. No breach or misuse was alleged; the claim was purely lack of notice and consent — [Proskauer, 14 Dec 2016](https://newmedialaw.proskauer.com/2016/12/14/illinois-biometric-privacy-suit-over-collection-of-fingerprints-settled/)
- Crunch Fitness: putative BIPA class action alleging members' fingerprints were collected to track personal-training sessions — [Proskauer](https://www.proskauer.com/blog/wow-illinois-biometric-privacy-suits-proliferate)
- XSport Fitness owners (Capital Fitness): proposed class action over collecting employees' fingerprints without permission — [ClassAction.org](https://www.classaction.org/news/class-action-xsport-fitness-owner-operators-collected-employees-fingerprints-without-permission)
- Sky Zone (trampoline parks): $1.05M BIPA settlement over employee fingerprint timekeeping — [Top Class Actions](https://topclassactions.com/lawsuit-settlements/closed-settlements/sky-zone-bipa-1-05m-class-action-settlement)
- Chicago Blackhawks: proposed BIPA class action alleging facial scanning of fans at home games — [ClassAction.org](https://www.classaction.org/blog/illinois-bipa-class-action-claims-chicago-blackhawks-use-facial-scanning-technology-at-home-games)
- Vendors get sued too: Incode Technologies (face-matching software supplier) paid $4M to settle BIPA claims over facial geometry scans — [ClassAction.org](https://classaction.org/news/incode-technologies-settlement-bipa-class-action-lawsuit-resolved-for-4-million)
- A 2025 year-in-review concludes BIPA "still presents a significant risk to businesses going into 2026 and beyond" — [National Law Review](https://natlawreview.com/article/2025-year-review-biometric-privacy-litigation)

**FTC v. Rite Aid (the federal template)**
- 19 Dec 2023: the FTC said Rite Aid used AI face recognition in hundreds of stores from 2012 to 2020 without telling customers, built a watch-list of tens of thousands of often low-quality images, and generated thousands of false matches that fell disproportionately on Black and Asian communities. Failures listed: no accuracy testing before or after deployment, no questions to vendors about accuracy, poor image quality control, no staff training on false positives. Order terms: five-year ban on face recognition for surveillance; delete images and any models built from them; notify consumers when enrolled and when action is taken; clear in-store notice; delete biometric data within five years; written complaint handling; security programme with independent assessments. Commission vote 3–0; described as proposed pending court approval because Rite Aid was in bankruptcy — [FTC press release](https://www.ftc.gov/news-events/news/press-releases/2023/12/rite-aid-banned-using-ai-facial-recognition-after-ftc-says-retailer-deployed-technology-without)

**Madison Square Garden**
- MSG Entertainment used face recognition to refuse entry to lawyers from firms suing it. A New York appeals court allowed the ban to stand for sporting events (the state statute relied on covers only theatrical performances and concerts). A federal proposed class action under New York City's biometrics law was dismissed (reported May 2024). The practice drew protests from state lawmakers and a letter from the New York Attorney General — [Fox Business](https://www.foxbusiness.com/lifestyle/new-york-appeals-court-madison-square-garden-ban-lawyers-suing-entry); [Biometric Update, May 2024](https://www.biometricupdate.com/202405/msge-wins-dismissal-of-biometric-data-privacy-law-allegations); [NY State Senate](https://www.nysenate.gov/newsroom/articles/2023/brad-hoylman-sigal/elected-officials-privacy-advocates-demand-msg); [CBS News](https://www.cbsnews.com/amp/news/madison-square-garden-face-recognition-illegal-new-york-attorney-general-letitia-james)

**Europe and UK: gyms specifically**
- Spain, 2025: the data protection agency (AEPD) fined gym operator SIDECU (Supera) €96,000 for making face recognition the only way into its centres, with no alternative, no impact assessment and inadequate information to members — [OECD AI incident record](https://oecd.ai/en/incidents/2025-08-06-3bbf)
- Catalonia: the Catalan authority reported fines of €160,000 for Supera and €27,000 for Metropolitan over fingerprint and face access control. This figure differs from the €96,000 above; they may be separate decisions and I did not reconcile them — [APDCAT](https://www.apd.cat/en/data-protection/160000-euros-fine-for-supera-for-using-fingerprints-without-complying-with-gdpr_3563_102.html)
- Lithuania, 2021: sports club VS Fitness fined €20,000; members' consent to fingerprint entry was ruled not voluntary because no other identification method was offered — [Lithuanian DPA](https://vdai.lrv.lt/en/news/fine-imposed-on-a-sports-club-for-infringements-of-the-general-data-protection-regulation-in-processing-of-fingerprints-of-the-customers-and-employees)
- UK, November 2024: after a Big Brother Watch complaint about face-scan entry gates, the regulator (ICO) found Energie Fitness had not broken the law because an alternative entry method existed, yet the chain told the ICO it would remove face recognition from all branches anyway — [Big Brother Watch, 18 Nov 2024](https://bigbrotherwatch.org.uk/?p=35780); [Freevacy](https://www.freevacy.com/news/big-brother-watch/energie-fitness-removes-facial-recognition-entry-system/5932)
- UK, February 2024: the ICO ordered Serco Leisure and seven leisure trusts to stop using face recognition and fingerprint scanning to record staff attendance — [ICO](https://ico.org.uk/about-the-ico/media-centre/news-and-blogs/2024/02/ico-orders-serco-leisure-to-stop-using-facial-recognition-technology/)

**Practices adopted by products that avoided trouble**
- No identity from video at all: GymCam reduces the feed to motion-only data so faces are eliminated, and lets people opt out of being tracked — [CMU News](https://www.cmu.edu/news/stories/archives/2019/september/gymcam.html)
- Identity from something the member holds or does, not their body: EGYM (RFID/NFC wristband or card, with a guest mode), Advagym (phone tap), Perch and EliteForm (tablet login or pick your name), Just Walk Out (payment card at the gate; palm is optional) — [EGYM](https://knowledge.egym.com/en/manuals-and-compliance-documentation/facility-preparation-guide/login-method); [Athletic Business](https://www.athleticbusiness.com/industry-press-room/article/15157047/precor-signs-pilot-contract-with-sony-to-deliver-smart-gym-solution-advagym); [Athletech News](https://athletechnews.com/eliteform-unveils-teamsync/); [About Amazon](https://www.aboutamazon.com/news/retail/how-does-amazon-just-walk-out-work)
- On-device processing is used as a selling point by phone rep-counter apps — [Swade guide, 2026](https://swade.app/guides/camera-rep-counter-apps/)

### Inferences
- The choice already made for this project (check-in link as the primary identity, face matching optional) lines up with what regulators accepted: Energie Fitness was cleared and VS Fitness and Supera were fined on exactly the question of whether a non-biometric alternative existed.
- Whole-body tracking after check-in may still count as biometric data in some states if it stores a body or gait "template" that can re-identify a person; the safest design keeps appearance features only for the length of the session and deletes them at the end, and stores only the resulting workout log.
- The Rite Aid order is a ready-made checklist: test accuracy before launch and keep testing, control image quality, train staff on false matches, give notice at enrolment and on site, set a deletion schedule, and delete models built from data if consent is withdrawn.
- Non-members appear on camera too (drop-ins, guests, children, staff). L.A. Tan and XSport show that staff and casual visitors bring claims as readily as members. Consent has to cover everyone in view, or non-consenting people must be excluded from processing (as GymCam's opt-out did).
- Reputational risk is separate from legal risk: Energie removed its system despite being cleared. Clear signage and a visible "not tracked today" option matter.

### Gaps
- I found no US lawsuit specifically about workout-tracking cameras in a gym; the cases are about entry and timekeeping biometrics. That reflects the absence of deployed whole-gym tracking more than its safety.
- The gym's state is unknown to me ("another US state"), so no state-specific rule is given. Unverified background knowledge to check with counsel: Illinois BIPA gives individuals the right to sue with statutory damages per violation; Texas and Washington have biometric statutes enforced by the state; Washington's My Health My Data Act and several comprehensive state privacy laws treat biometric and health data as sensitive.
- Whether the Rite Aid order received final court approval, and its current status after Rite Aid's later bankruptcy proceedings, was not checked.
- A search summary also mentioned a €27,000 Spanish fine against a gym named Llefisa (February 2024) for fingerprint access, but I could not tie it to a specific source page.
- The Big Brother Watch page itself returned a bot check; the Energie account rests on the search summary and the Freevacy report of it.
