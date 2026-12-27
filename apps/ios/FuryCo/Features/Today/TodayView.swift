import FuryCore
import SwiftUI

/// Home: the week so far, the next booking with its check-in, today's published workout, and what the gym is up to.
struct TodayView: View {
    private struct Snapshot {
        var entries: [CalendarEntry]
        /// Monday to Sunday, for the strip at the top.
        var week: [CalendarEntry]
        var nextClass: ClassSession?
        var cancelled: [ClassSession]
        var enrollments: [Enrollment]
        var programCalendar: [CalendarEntry]
        /// A live workout the athlete left without finishing.
        var unfinished: LogDraft?
        /// What today's workouts hold, by workout. Missing for one that could not be read.
        var workouts: [UUID: Workout]
        var hub: [HubPost]
        /// Nil when they cannot take part, or it could not be read.
        var community: CommunityMe?
        var latest: CommunityPost?
    }

    @Environment(AppModel.self) private var model

    var body: some View {
        AsyncContent(reloadKey: model.revision, load: load) { snapshot in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Wordmark(size: 17)
                        Spacer()
                        NavigationLink(value: AccountRoute.profile) {
                            Text(model.initials)
                                .font(.subheadline.weight(.bold))
                                .frame(width: 44, height: 44)
                                .background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Profile")
                    }
                    ScreenHeader(eyebrow: DateText.longDay(model.today, in: model.timeZone), title: "Today")
                    weekStrip(snapshot.week)

                    if let unfinished = snapshot.unfinished { resumeCard(unfinished) }
                    attention
                    RecoveryCard()
                    ForEach(snapshot.cancelled) { cancelledNotice($0) }
                    if let next = snapshot.nextClass { NextClassCard(session: next) }
                    workoutSection(snapshot.entries, workouts: snapshot.workouts)
                    // One list with hairlines between: these lead elsewhere, so they stay quieter than today's training.
                    VStack(spacing: 1) {
                        ForEach(snapshot.enrollments.filter { $0.status == .active }) { enrollment in
                            programRow(enrollment, calendar: snapshot.programCalendar)
                        }
                        if let me = snapshot.community { communityCard(me, latest: snapshot.latest) }
                        if let post = snapshot.hub.first(where: { $0.kind == .announcement }) ?? snapshot.hub.first { hubCard(post) }
                    }
                    .background(FC.separator)
                    .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
                    if !model.entitlements.hasFacilityAccess && snapshot.enrollments.isEmpty { getStarted }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 12)
            }
            .screenBackground()
            .withTabBar()
        }
        .navigationDestination(for: WorkoutRoute.self) { WorkoutDetailView(route: $0) }
        .navigationDestination(for: AccountRoute.self) { $0.destination }
        .navigationDestination(for: ClassSession.self) { ClassDetailView(session: $0) }
        .toolbar(.hidden, for: .navigationBar)
    }

    private func load() async throws -> Snapshot {
        let today = model.today
        async let week = model.backend.calendar(from: today.startOfWeek, to: today.startOfWeek.adding(days: 6))
        async let classes = model.backend.classes(from: Date().addingTimeInterval(-1800), to: Date().addingTimeInterval(7 * 86_400))
        async let enrollments = model.backend.enrollments()
        async let programCalendar = model.backend.calendar(from: today.adding(days: -180), to: today.adding(days: 180))
        async let hub = model.backend.hubPosts(today: today)
        async let community = loadCommunity()
        let upcoming = try await classes
        let booked = upcoming.first { $0.myBookingStatus == .booked || $0.myBookingStatus == .waitlisted }
        let cancelled = upcoming.filter { $0.cancelledOnAthlete(now: Date()) }
        let thisWeek = try await week
        let todays = thisWeek.filter { $0.calendarDate == today }
        var workouts: [UUID: Workout] = [:]
        for entry in todays where entry.source == .facility { workouts[entry.workoutId] = try? await model.backend.workout(id: entry.workoutId) }
        return Snapshot(
            entries: todays, week: thisWeek, nextClass: booked, cancelled: cancelled, enrollments: try await enrollments,
            programCalendar: (try? await programCalendar)?.filter { $0.source == .program } ?? [],
            unfinished: model.drafts.all().first { $0.live != nil && $0.ownerID == model.backend.currentUserID },
            workouts: workouts, hub: (try? await hub) ?? [],
            community: await community.me, latest: await community.latest
        )
    }

    /// Never holds up or fails the rest of the page.
    private func loadCommunity() async -> (me: CommunityMe?, latest: CommunityPost?) {
        guard let gym = model.gym, let me = try? await model.backend.communityMe(gymID: gym.id), me.available else { return (nil, nil) }
        guard me.joined else { return (me, nil) }
        return (me, try? await model.backend.communityFeed(gymID: gym.id, limit: 1).first)
    }

    private func resumeCard(_ draft: LogDraft) -> some View {
        let title = draft.live?.title ?? "Your workout"
        let finished = draft.live?.finishedAt != nil
        return NavigationLink(value: WorkoutRoute(workoutID: draft.workoutId, enrollmentID: draft.enrollmentId, title: title, date: draft.performedOn, resume: true)) {
            HStack(spacing: 14) {
                Image(systemName: finished ? "checkmark" : "play.fill").font(.title3).foregroundStyle(FC.redFill).frame(width: 48, height: 48).background(.white, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(finished ? "Save your workout" : "Resume workout").font(.headline)
                    Text(title).font(.subheadline).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold))
            }
            .padding(16)
            .background(FC.redFill, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("resume-workout")
    }

    /// Things blocking the athlete: an unsigned waiver or a failed payment.
    @ViewBuilder private var attention: some View {
        if let error = model.loadError { FCard { ErrorText(message: error) } }
        if model.needsWaiver {
            NavigationLink(value: AccountRoute.waiver) {
                notice(icon: "signature", title: "Sign your waiver", detail: "Required before you can book a class.")
            }
            .buttonStyle(.plain)
        }
        if model.entitlements.pastDue {
            NavigationLink(value: AccountRoute.billing) {
                notice(icon: "exclamationmark.circle.fill", title: "Payment didn’t go through", detail: "Update your card to keep your membership active.")
            }
            .buttonStyle(.plain)
        }
    }

    /// The gym cancelled a class the athlete had a place in. Stays until the class would have finished.
    private func cancelledNotice(_ session: ClassSession) -> some View {
        let day = DateText.relativeDay(DayDate(session.startsAt, in: model.timeZone), today: model.today, in: model.timeZone)
        return Button { model.tab = .classes } label: {
            notice(icon: "calendar.badge.exclamationmark", title: "\(session.title) was cancelled",
                   detail: "\(day) at \(DateText.time(session.startsAt, in: model.timeZone)). Your place was released and any class credit returned. Tap to book another class.")
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("class-cancelled-notice")
    }

    private func notice(icon: String, title: String, detail: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).font(.title3).foregroundStyle(FC.orange).frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(detail).font(.footnote).foregroundStyle(FC.label2)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
        }
        .padding(16)
        .background(FC.orange.opacity(0.14), in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }

    /// Seven days at a glance: a mark for every session in its track's colour, a tick once it is logged.
    private func weekStrip(_ entries: [CalendarEntry]) -> some View {
        let open = entries.filter { !$0.locked }
        let logged = open.filter(\.isCompleted).count
        let byDay = Dictionary(grouping: open, by: \.calendarDate)
        let first = model.today.startOfWeek
        return Button { model.tab = .train } label: {
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { offset in
                    let day = first.adding(days: offset)
                    WeekDay(day: day, isToday: day == model.today, isPast: day < model.today, entries: byDay[day] ?? [])
                }
            }
            .padding(.vertical, 12)
            .padding(.horizontal, 6)
            .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("This week, \(logged) of \(open.count) sessions logged")
        .accessibilityHint("Opens your training calendar")
    }

    @ViewBuilder private func workoutSection(_ entries: [CalendarEntry], workouts: [UUID: Workout]) -> some View {
        let gym = entries.filter { $0.source == .facility }
        ForEach(gym) { entry in
            NavigationLink(value: entry.route) {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .bottomLeading) {
                        HeroBackdrop(photo: .matching(entry.title, entry.trackName), tint: Color(hex: entry.trackColor)).frame(height: 210)
                        VStack(alignment: .leading, spacing: 6) {
                            TrackChip(name: entry.trackName, hex: entry.trackColor)
                            HStack(alignment: .firstTextBaseline) {
                                Text(entry.title).font(FC.title(.title)).multilineTextAlignment(.leading)
                                Spacer()
                                if entry.isCompleted { Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(FC.green).accessibilityLabel("Logged") }
                            }
                        }
                        .padding(18)
                    }
                    VStack(alignment: .leading, spacing: 14) {
                        if let workout = workouts[entry.workoutId], !workout.items.isEmpty {
                            BlockLines(items: Array(workout.items.prefix(5)), color: Color(hex: entry.trackColor))
                        }
                        Text(entry.isCompleted ? "View your log" : "Open workout")
                            .font(.headline)
                            .foregroundStyle(entry.isCompleted ? .white : .black)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(entry.isCompleted ? FC.fill : FC.chalk, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .padding([.horizontal, .bottom], 18)
                }
                .background(FC.bg2)
                .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
            }
            .buttonStyle(.plain)
        }
        if gym.isEmpty && model.entitlements.hasFacilityAccess {
            FCard {
                Text("Nothing programmed for today.").font(.headline)
                Text("Check Train for the rest of the week.").font(.footnote).foregroundStyle(FC.label2)
            }
        }
    }

    private func programRow(_ enrollment: Enrollment, calendar: [CalendarEntry]) -> some View {
        let mine = calendar.filter { $0.enrollmentId == enrollment.id }
        let done = mine.filter(\.isCompleted).count
        let weeks = enrollment.programs?.durationWeeks ?? 0
        let phase = ProgramSchedule.phase(start: enrollment.startDate, expiresAt: enrollment.expiresAt, durationWeeks: weeks, today: model.today)
        let todays = mine.first { $0.calendarDate == model.today }
        let ringLabel: String
        let detail: String
        switch phase {
        case .upcoming(let days):
            ringLabel = "—"
            detail = days == 1 ? "Starts tomorrow" : "Starts in \(days) days"
        case .inProgress(let week, _):
            ringLabel = "W\(week)"
            detail = todays.map { "Today: \($0.title)" } ?? "Rest day"
        case .finished(let left):
            ringLabel = "✓"
            detail = "Complete · \(left) days of access left"
        case .expired:
            ringLabel = "—"
            detail = "Access has ended"
        }
        return NavigationLink(value: AccountRoute.program(enrollment.id)) {
            HStack(spacing: 14) {
                Ring(progress: mine.isEmpty ? 0 : Double(done) / Double(mine.count), size: 56, lineWidth: 5, color: Color(hex: mine.first?.trackColor)) {
                    Text(ringLabel).font(FC.score(.headline))
                }
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: "Online program")
                    Text(enrollment.programs?.name ?? "Program").font(.headline)
                    Text(detail).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .background(FC.bg2)
        }
        .buttonStyle(.plain)
    }

    /// The way into the community, showing the latest workout someone shared.
    private func communityCard(_ me: CommunityMe, latest: CommunityPost?) -> some View {
        let title = latest.map { $0.isMine ? "You shared \($0.workoutTitle)" : "\($0.name) shared \($0.workoutTitle)" }
        let counts = latest.map { "\($0.highFives) high-five\($0.highFives == 1 ? "" : "s") · \($0.comments) comment\($0.comments == 1 ? "" : "s")" }
        return NavigationLink(value: AccountRoute.community) {
            HStack(spacing: 14) {
                Image(systemName: "hands.clap.fill").font(.title3).foregroundStyle(.white)
                    .frame(width: 56, height: 56).background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: "Community")
                    Text(title ?? (me.joined ? "Share your next workout" : "Train together")).font(.headline).lineLimit(1)
                    Text(counts ?? (me.joined ? "Nobody has shared one yet" : "See what the gym is up to, and share your own")).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .background(FC.bg2)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("community")
    }

    /// The way into the Fury Hub, showing the latest news.
    private func hubCard(_ post: HubPost) -> some View {
        NavigationLink(value: AccountRoute.hub) {
            HStack(spacing: 14) {
                Photo(.welcome).frame(width: 56, height: 56).clipShape(RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: "Fury Hub")
                    Text(post.title).font(.headline).lineLimit(1)
                    Text(post.body ?? "News, videos and offers").font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .background(FC.bg2)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("fury-hub")
    }

    private var getStarted: some View {
        FCard {
            Text("Get started").font(.headline)
            Text("Join the gym to book classes and follow the daily programming, or train anywhere with an online program.")
                .font(.footnote).foregroundStyle(FC.label2)
            HStack(spacing: 10) {
                Button("Join the gym") { model.flow = .joinGym }.buttonStyle(.fc(.filled, size: .medium, fullWidth: false))
                Button("Online programs") { model.flow = .programs }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false))
            }
        }
    }
}

/// One day of the week strip.
private struct WeekDay: View {
    @Environment(AppModel.self) private var model
    let day: DayDate
    let isToday: Bool
    let isPast: Bool
    let entries: [CalendarEntry]

    var body: some View {
        let done = !entries.isEmpty && entries.allSatisfy(\.isCompleted)
        VStack(spacing: 6) {
            Text(DateText.weekdayInitial(day, in: model.timeZone)).font(.caption.weight(.semibold)).foregroundStyle(isToday ? FC.redHi : FC.label2)
            Text("\(day.day)").font(FC.metric(22)).foregroundStyle(isToday || !isPast ? .white : FC.label2)
            HStack(spacing: 2) {
                if done {
                    Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(FC.green)
                } else {
                    ForEach(entries.prefix(3)) { entry in
                        Slant().fill(Color(hex: entry.trackColor).opacity(isPast ? 0.4 : 1)).frame(width: 7, height: 11)
                    }
                }
            }
            .frame(height: 12)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 6)
        .background(isToday ? FC.fill : .clear, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
    }
}

/// The class the athlete is booked into, counting down, with their own place in it.
struct NextClassCard: View {
    @Environment(AppModel.self) private var model
    let session: ClassSession

    private var waitlisted: Bool { session.myBookingStatus == .waitlisted }

    var body: some View {
        FCard(padding: 18, spacing: 14) {
            HStack {
                if waitlisted {
                    Chip(text: session.myWaitlistPosition.map { "Waitlist #\($0)" } ?? "Waitlist", color: FC.orange)
                } else {
                    Chip(text: "Booked", color: FC.green, systemImage: "checkmark")
                }
                Spacer()
                TimelineView(.periodic(from: .now, by: 20)) { context in
                    Text(countdown(at: context.date)).font(.subheadline.weight(.semibold)).monospacedDigit()
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                ClockText(date: session.startsAt, timeZone: model.timeZone, size: 68)
                HStack(spacing: 8) {
                    Slant().fill(Color(hex: session.trackColor)).frame(width: 9, height: 15)
                    Text(session.title).font(FC.title(.title3)).lineLimit(2)
                }
                if let coach = session.coachName { Text("Coach \(coach)").font(.subheadline).foregroundStyle(FC.label2) }
            }
            SeatRow(booked: session.bookedCount, capacity: session.capacity, mine: !waitlisted, height: 14)
            HStack(spacing: 10) {
                if !waitlisted {
                    Button { model.tab = .checkIn } label: { Label("Check in", systemImage: "qrcode") }.buttonStyle(.fcFilled)
                }
                NavigationLink(value: session) { Text("Details").frame(maxWidth: .infinity) }.buttonStyle(.fc(.gray))
            }
        }
    }

    private func countdown(at now: Date) -> String {
        let minutes = Int((session.startsAt.timeIntervalSince(now) / 60).rounded(.up))
        if minutes <= 0 { return "Now" }
        if minutes < 60 { return "In \(minutes) min" }
        if minutes < 24 * 60 { return "In \(minutes / 60) hr \(minutes % 60) min" }
        return DateText.relativeDay(DayDate(session.startsAt, in: model.timeZone), today: model.today, in: model.timeZone)
    }
}
