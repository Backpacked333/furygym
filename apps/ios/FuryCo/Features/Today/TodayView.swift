import FuryCore
import SwiftUI

/// Home: the next booking with its check-in, today's published workout, and online program progress.
struct TodayView: View {
    private struct Snapshot {
        var entries: [CalendarEntry]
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
                                .background(FC.bg4, in: Circle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Profile")
                    }
                    ScreenHeader(eyebrow: DateText.longDay(model.today, in: model.timeZone), title: "Today")

                    if let unfinished = snapshot.unfinished { resumeCard(unfinished) }
                    attention
                    RecoveryCard()
                    ForEach(snapshot.cancelled) { cancelledNotice($0) }
                    if let next = snapshot.nextClass { bookingCard(next) }
                    workoutSection(snapshot.entries, workouts: snapshot.workouts)
                    ForEach(snapshot.enrollments.filter { $0.status == .active }) { enrollment in
                        programRow(enrollment, calendar: snapshot.programCalendar)
                    }
                    if let me = snapshot.community { communityCard(me, latest: snapshot.latest) }
                    if let post = snapshot.hub.first(where: { $0.kind == .announcement }) ?? snapshot.hub.first { hubCard(post) }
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
        async let entries = model.backend.calendar(from: today, to: today)
        async let classes = model.backend.classes(from: Date().addingTimeInterval(-1800), to: Date().addingTimeInterval(7 * 86_400))
        async let enrollments = model.backend.enrollments()
        async let programCalendar = model.backend.calendar(from: today.adding(days: -180), to: today.adding(days: 180))
        async let hub = model.backend.hubPosts(today: today)
        async let community = loadCommunity()
        let upcoming = try await classes
        let booked = upcoming.first { $0.myBookingStatus == .booked || $0.myBookingStatus == .waitlisted }
        let cancelled = upcoming.filter { $0.cancelledOnAthlete(now: Date()) }
        let todays = try await entries
        var workouts: [UUID: Workout] = [:]
        for entry in todays where entry.source == .facility { workouts[entry.workoutId] = try? await model.backend.workout(id: entry.workoutId) }
        return Snapshot(
            entries: todays, nextClass: booked, cancelled: cancelled, enrollments: try await enrollments,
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
                Image(systemName: finished ? "checkmark" : "play.fill").font(.title3).frame(width: 48, height: 48).background(FC.redFill, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text(finished ? "Save your workout" : "Resume workout").font(.headline)
                    Text(title).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .background(FC.red.opacity(0.16), in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous).stroke(FC.red.opacity(0.4), lineWidth: 0.5))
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
        .overlay(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous).stroke(FC.orange.opacity(0.35), lineWidth: 0.5))
    }

    private func bookingCard(_ session: ClassSession) -> some View {
        let waitlisted = session.myBookingStatus == .waitlisted
        let minutes = Int(session.startsAt.timeIntervalSinceNow / 60)
        let countdown = minutes <= 0 ? "now" : minutes < 60 ? "in \(minutes) min" : minutes < 24 * 60 ? "in \(minutes / 60) hr \(minutes % 60) min" : DateText.relativeDay(DayDate(session.startsAt, in: model.timeZone), today: model.today, in: model.timeZone)
        return VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                Circle().fill(waitlisted ? FC.orange : FC.green).frame(width: 8, height: 8)
                Text(minutes <= 0 ? "Starting now" : minutes < 24 * 60 ? "Starts \(countdown)" : countdown).font(.subheadline.weight(.semibold))
                Spacer()
                if waitlisted {
                    Chip(text: session.myWaitlistPosition.map { "Waitlist #\($0)" } ?? "Waitlist", color: FC.orange, onPhoto: true)
                } else {
                    Chip(text: "Booked", color: FC.green, systemImage: "checkmark", onPhoto: true)
                }
            }
            VStack(alignment: .leading, spacing: 8) {
                Text(session.title.uppercased()).font(FC.display(42)).lineLimit(2).minimumScaleFactor(0.7).accessibilityLabel(session.title)
                HStack(spacing: 8) {
                    Text(DateText.time(session.startsAt, in: model.timeZone)).font(FC.metric(20))
                    if let coach = session.coachName { Text("Coach \(coach)").font(.subheadline).foregroundStyle(FC.label2).lineLimit(1) }
                }
            }
            .padding(.top, 44)
            CapacityBar(booked: session.bookedCount, capacity: session.capacity)
            HStack(spacing: 10) {
                if !waitlisted {
                    Button { model.tab = .checkIn } label: { Label("Check in", systemImage: "qrcode") }
                        .buttonStyle(.fcFilled)
                }
                NavigationLink(value: session) { Text("Details") }
                    .buttonStyle(.fc(.gray, fullWidth: waitlisted))
            }
        }
        .padding(18)
        .background {
            Photo(.matching(session.title, session.trackName))
                .overlay(LinearGradient(stops: [.init(color: .black.opacity(0.45), location: 0), .init(color: .black.opacity(0.35), location: 0.3), .init(color: .black.opacity(0.88), location: 0.8)], startPoint: .top, endPoint: .bottom))
        }
        .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous).strokeBorder(FC.separator, lineWidth: 1).allowsHitTesting(false))
    }

    @ViewBuilder private func workoutSection(_ entries: [CalendarEntry], workouts: [UUID: Workout]) -> some View {
        let gym = entries.filter { $0.source == .facility }
        ForEach(gym) { entry in
            NavigationLink(value: entry.route) {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack(alignment: .bottomLeading) {
                        HeroBackdrop(photo: .matching(entry.title, entry.trackName), tint: .clear, base: FC.bg2).frame(height: 170)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                TrackChip(name: entry.trackName, hex: entry.trackColor, onPhoto: true)
                                Spacer()
                                if entry.isCompleted { Chip(text: "Logged", color: FC.green, systemImage: "checkmark", onPhoto: true) }
                            }
                            Spacer()
                            Text(entry.title.uppercased()).font(FC.display(34)).lineLimit(2).minimumScaleFactor(0.7).multilineTextAlignment(.leading).accessibilityLabel(entry.title)
                        }
                        .padding(16)
                    }
                    .frame(height: 170)
                    VStack(alignment: .leading, spacing: 14) {
                        if let workout = workouts[entry.workoutId], !workout.items.isEmpty { blocks(workout.items) }
                        HStack {
                            Text(entry.isCompleted ? "View your log" : "Open workout")
                            Image(systemName: "arrow.right").accessibilityHidden(true)
                        }
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background(FC.fill, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                    }
                    .padding(16)
                    .padding(.top, -4)
                }
                .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
                .plane()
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

    /// What the workout holds, one lettered line for each block.
    private func blocks(_ items: [WorkoutItem]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(items.prefix(4).enumerated()), id: \.element.id) { index, item in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(BlockLetter.at(index)).font(FC.display(18)).foregroundStyle(FC.label3).frame(width: 16, alignment: .leading)
                    Text(item.title).font(.subheadline.weight(.semibold)).lineLimit(1).layoutPriority(1)
                    if let first = item.prescription?.split(separator: "\n").first { Text(first).font(.subheadline).foregroundStyle(FC.label2).lineLimit(1) }
                }
            }
            if items.count > 4 { Text("+\(items.count - 4) more").font(.footnote).foregroundStyle(FC.label2) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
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
                Ring(progress: mine.isEmpty ? 0 : Double(done) / Double(mine.count), size: 56, lineWidth: 6, color: FC.indigo) {
                    Text(ringLabel).font(.footnote.weight(.bold))
                }
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: "Online program", color: FC.indigo)
                    Text(enrollment.programs?.name ?? "Program").font(.headline)
                    Text(detail).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .plane()
        }
        .buttonStyle(.plain)
    }

    /// The way into the community, showing the latest workout someone shared.
    private func communityCard(_ me: CommunityMe, latest: CommunityPost?) -> some View {
        let title = latest.map { $0.isMine ? "You shared \($0.workoutTitle)" : "\($0.name) shared \($0.workoutTitle)" }
        let counts = latest.map { "\($0.highFives) high-five\($0.highFives == 1 ? "" : "s") · \($0.comments) comment\($0.comments == 1 ? "" : "s")" }
        return NavigationLink(value: AccountRoute.community) {
            HStack(spacing: 14) {
                Image(systemName: "hands.clap.fill").font(.title3).foregroundStyle(FC.redHi)
                    .frame(width: 56, height: 56).background(FC.red.opacity(0.16), in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: "Community")
                    Text(title ?? (me.joined ? "Share your next workout" : "Train together")).font(.headline).lineLimit(1)
                    Text(counts ?? (me.joined ? "Nobody has shared one yet" : "See what the gym is up to, and share your own")).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(FC.label3)
            }
            .padding(16)
            .plane()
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
            .plane()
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
