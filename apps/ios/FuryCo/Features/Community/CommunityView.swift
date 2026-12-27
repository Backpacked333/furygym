import FuryCore
import SwiftUI

/// What the feed shows, kept while the athlete is in a post or its comments.
@MainActor
@Observable
final class CommunityFeed {
    private(set) var posts: [CommunityPost] = []
    private(set) var isLoaded = false
    private(set) var hasMore = true
    /// The first page could not be loaded.
    private(set) var loadError: String?
    var actionError: String?
    private var loadingMore = false
    private var changing: Set<UUID> = []
    private static let page = 20

    func load(_ backend: Backend, gymID: UUID) async {
        do {
            let first = try await backend.communityFeed(gymID: gymID, limit: Self.page)
            guard !Task.isCancelled else { return }
            posts = first
            hasMore = first.count == Self.page
            isLoaded = true
            loadError = nil
        } catch {
            if !Task.isCancelled, !(error is CancellationError) { loadError = Backend.message(for: error) }
        }
    }

    func loadMore(_ backend: Backend, gymID: UUID) async {
        guard hasMore, !loadingMore, let last = posts.last else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let older = try await backend.communityFeed(gymID: gymID, before: last.createdAt, limit: Self.page)
            let joined = CommunityPost.appending(older, to: posts)
            // Nothing new means the end, even if the page was full of posts already shown.
            hasMore = older.count == Self.page && joined.count > posts.count
            posts = joined
        } catch {
            // Scrolling to the end again tries again.
        }
    }

    /// Reads one post again after something happened inside it, or drops it when it is gone.
    func refresh(_ id: UUID, _ backend: Backend) async {
        do {
            let post = try await backend.communityThread(postID: id).post
            replace(post)
        } catch {
            if Backend.message(for: error) == ServerMessage.friendly("community_gone") { posts.removeAll { $0.id == id } }
        }
    }

    /// Shows at once, and goes back if it could not be stored.
    func highFive(_ post: CommunityPost, _ backend: Backend) async {
        guard changing.insert(post.id).inserted else { return }
        defer { changing.remove(post.id) }
        let on = !post.highFived
        if on { Haptics.tick() }
        replace(post.highFived(on))
        do {
            try await backend.highFive(postID: post.id, on)
        } catch {
            if let shown = posts.first(where: { $0.id == post.id }) { replace(shown.highFived(!on)) }
            actionError = Backend.message(for: error)
        }
    }

    private func replace(_ post: CommunityPost) {
        if let index = posts.firstIndex(where: { $0.id == post.id }) { posts[index] = post }
    }
}

struct CommunityView: View {
    var body: some View {
        CommunityGate { me in CommunityFeedView(me: me) }
            .fcNavigation()
    }
}

/// Shows its content to members of the community, and the way in to everyone else.
struct CommunityGate<Content: View>: View {
    @Environment(AppModel.self) private var model
    @ViewBuilder let content: (CommunityMe) -> Content

    var body: some View {
        AsyncContent(reloadKey: model.revision, load: load) { me in
            if me.joined {
                content(me)
            } else if me.available {
                CommunityWelcome(name: me.name)
            } else {
                ContentUnavailableView("Community", systemImage: "hands.clap.fill", description: Text(ServerMessage.friendly("community_unavailable")))
            }
        }
    }

    private func load() async throws -> CommunityMe {
        guard let gym = model.gym else { throw Backend.WebError(message: "The gym could not be loaded.") }
        return try await model.backend.communityMe(gymID: gym.id)
    }
}

/// What joining means, and the choices that come with it.
private struct CommunityWelcome: View {
    @Environment(AppModel.self) private var model
    let name: String
    @State private var onLeaderboards = true
    @State private var onTV = false
    @State private var joining = false
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HeroBackdrop(photo: .welcome).frame(height: 190).clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
                ScreenHeader(eyebrow: "Community", title: "Train together")
                FCard {
                    point("square.and.arrow.up.fill", "You choose what to share", "Nothing is posted by itself. After a workout you can share it: your result, records and class milestones.")
                    point("lock.fill", "The rest stays private", "Notes, RPE and coach feedback are never shown. Heart rate and calories are, only if you add them to a workout.")
                    point("person.fill", "You appear as \(name)", "Only members of the gym who joined can see you.")
                }
                CommunityChoices(onLeaderboards: $onLeaderboards, onTV: $onTV)
                Text(rules).font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 4)
                ErrorText(message: error)
            }
            .padding(16)
        }
        .screenBackground()
        .bottomBar {
            Button(joining ? "Joining…" : "Join the community") { Task { await join() } }.buttonStyle(.fcFilled).disabled(joining)
        }
    }

    /// Made into a string first: a link is only recognised in the finished text.
    private var rules: LocalizedStringKey {
        let text = "Be good to each other. Bullying, hate, sexual content and spam are not tolerated: anyone can report a post or block a person, and the gym removes what breaks this and stops whoever wrote it from posting. By joining you agree to this and to the [Terms of service](\(model.backend.webBaseURL.appending(path: "terms").absoluteString))."
        return LocalizedStringKey(text)
    }

    private func point(_ icon: String, _ title: String, _ detail: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon).foregroundStyle(FC.redHi).frame(width: 24)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(detail).font(.footnote).foregroundStyle(FC.label2)
            }
        }
    }

    private func join() async {
        guard let gym = model.gym else { return }
        joining = true
        defer { joining = false }
        do {
            try await model.backend.joinCommunity(gymID: gym.id, onLeaderboards: onLeaderboards, onTV: onTV)
            Haptics.success()
            model.didChange()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}

private struct CommunityChoices: View {
    @Binding var onLeaderboards: Bool
    @Binding var onTV: Bool

    var body: some View {
        ListGroup {
            row("Show me on leaderboards", "Your result on each workout you log", $onLeaderboards)
            row("Show me on the gym’s screens", "Visitors can see those too", Binding(get: { onLeaderboards && onTV }, set: { onTV = $0 }), isLast: true)
                .disabled(!onLeaderboards)
        }
    }

    private func row(_ title: String, _ detail: String, _ on: Binding<Bool>, isLast: Bool = false) -> some View {
        Toggle(isOn: on) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                Text(detail).font(.footnote).foregroundStyle(FC.label2)
            }
        }
        .tint(FC.redFill)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) { if !isLast { FC.separator.frame(height: 0.5).padding(.leading, 16) } }
    }
}

private struct CommunityFeedView: View {
    @Environment(AppModel.self) private var model
    let me: CommunityMe
    @State private var feed = CommunityFeed()

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                ScreenHeader(eyebrow: model.gym?.name, title: "Community")
                if me.muted { FCard { Text(ServerMessage.friendly("community_muted")).font(.subheadline).foregroundStyle(FC.label2) } }
                if !feed.isLoaded {
                    if feed.loadError == nil { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
                } else if feed.posts.isEmpty {
                    FCard {
                        Text("Nobody has shared a workout yet").font(.headline)
                        Text("Log one and tap Share with the gym to be the first.").font(.footnote).foregroundStyle(FC.label2)
                    }
                }
                if let error = feed.loadError {
                    FCard {
                        ErrorText(message: error)
                        Button("Try again") { Task { await load() } }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false))
                    }
                }
                ForEach(feed.posts) { post in
                    CommunityPostCard(post: post, unit: model.loadUnit, highFive: me.muted ? nil : { Task { await feed.highFive(post, model.backend) } }) {
                        NavigationLink(value: post) { CommentCount(count: post.comments) }.buttonStyle(.plain)
                    } menu: {
                        CommunityMenu(target: .init(post)) { await load() }
                    }
                    .onAppear { if post.id == feed.posts.last?.id, let gym = model.gym { Task { await feed.loadMore(model.backend, gymID: gym.id) } } }
                }
            }
            .padding(16)
        }
        .screenBackground()
        .refreshable { await load() }
        .task(id: model.revision) { await load() }
        .navigationDestination(for: CommunityPost.self) { post in
            CommunityPostView(postID: post.id, me: me) { await feed.refresh(post.id, model.backend) }
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(value: AccountRoute.communitySettings) {
                    Image(systemName: "gearshape.fill").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                        .frame(width: 44, height: 44).background(GlassBackground(shape: Circle()))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Community settings")
            }
        }
        .alert("That didn’t work", isPresented: Binding(get: { feed.actionError != nil }, set: { if !$0 { feed.actionError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(feed.actionError ?? "")
        }
    }

    private func load() async {
        guard let gym = model.gym else { return }
        await feed.load(model.backend, gymID: gym.id)
    }
}

/// One post with its comments.
private struct CommunityPostView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let postID: UUID
    let me: CommunityMe
    /// Something here changed what the feed shows for this post.
    let changed: () async -> Void
    @State private var reload = 0
    @State private var text = ""
    @State private var sending = false
    @State private var error: String?

    var body: some View {
        AsyncContent(reloadKey: reload, load: { try await model.backend.communityThread(postID: postID) }) { thread in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    CommunityPostCard(post: thread.post, unit: model.loadUnit, highFive: me.muted ? nil : { Task { await highFive(thread.post) } }) {
                        CommentCount(count: thread.post.comments)
                    } menu: {
                        CommunityMenu(target: .init(thread.post)) {
                            await changed()
                            dismiss()
                        }
                    }
                    ForEach(thread.comments) { comment in
                        HStack(alignment: .top, spacing: 12) {
                            CommunityAvatar(name: comment.name, size: 34)
                            VStack(alignment: .leading, spacing: 3) {
                                CommunityByline(name: comment.name, isStaff: comment.isStaff, at: comment.createdAt)
                                Text(comment.body).font(.subheadline).textSelection(.enabled)
                            }
                            Spacer(minLength: 0)
                            CommunityMenu(target: .init(comment)) { await refresh() }
                        }
                        .padding(.horizontal, 4)
                    }
                }
                .padding(16)
            }
            .screenBackground()
            .scrollDismissesKeyboard(.interactively)
            .bottomBar { if !me.muted { composer } }
        }
        .fcNavigation(title: "Comments")
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 8) {
            ErrorText(message: error)
            HStack(alignment: .bottom, spacing: 10) {
                TextField("Add a comment", text: $text, axis: .vertical)
                    .lineLimit(1...4)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 13)
                    .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                Button { Task { await send() } } label: {
                    Image(systemName: "arrow.up").font(.headline.weight(.bold)).foregroundStyle(.white)
                        .frame(width: 48, height: 48).background(FC.redFill.opacity(canSend ? 1 : 0.4), in: Circle())
                }
                .buttonStyle(.plain)
                .disabled(!canSend)
                .accessibilityLabel("Send comment")
            }
        }
    }

    private var canSend: Bool { !sending && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func refresh() async {
        reload += 1
        await changed()
    }

    private func send() async {
        sending = true
        error = nil
        defer { sending = false }
        do {
            try await model.backend.addComment(postID: postID, body: text)
            text = ""
            await refresh()
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func highFive(_ post: CommunityPost) async {
        if !post.highFived { Haptics.tick() }
        do {
            try await model.backend.highFive(postID: post.id, !post.highFived)
            await refresh()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}

// MARK: Pieces

private struct CommunityAvatar: View {
    let name: String
    var size: CGFloat = 44

    var body: some View {
        Text(String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased())
            .font(size > 40 ? .subheadline.weight(.bold) : .caption.weight(.bold))
            .frame(width: size, height: size)
            .background(FC.bg4, in: Circle())
            .accessibilityHidden(true)
    }
}

private struct CommunityByline: View {
    let name: String
    let isStaff: Bool
    let at: Date

    var body: some View {
        HStack(spacing: 6) {
            Text(name).font(.subheadline.weight(.semibold))
            if isStaff { Text("Coach").font(.caption2.weight(.bold)).foregroundStyle(FC.redHi).padding(.horizontal, 7).frame(height: 18).background(FC.red.opacity(0.18), in: RoundedRectangle(cornerRadius: 8, style: .continuous)) }
            Text(at.formatted(.relative(presentation: .named))).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
        }
    }
}

private struct CommentCount: View {
    let count: Int

    var body: some View {
        Label(count == 0 ? "Comment" : "\(count)", systemImage: "bubble.right.fill")
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(FC.label2)
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(FC.fill, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityLabel("\(count) comments")
    }
}

/// A shared workout. It holds no way to act on it itself, so pictures of it need no backend.
struct CommunityPostCard<Comments: View, PostMenu: View>: View {
    let post: CommunityPost
    let unit: LoadUnit
    /// Nil when they cannot give one.
    let highFive: (() -> Void)?
    @ViewBuilder let comments: Comments
    @ViewBuilder let menu: PostMenu

    var body: some View {
        FCard {
            HStack(alignment: .top, spacing: 12) {
                CommunityAvatar(name: post.name)
                VStack(alignment: .leading, spacing: 3) {
                    CommunityByline(name: post.name, isStaff: post.isStaff, at: post.createdAt)
                    Text(post.workoutTitle).font(.title3.bold())
                }
                Spacer(minLength: 0)
                menu
            }
            if let caption = post.caption { Text(caption).font(.body) }
            let tier = post.tier.flatMap { $0 == .unknown ? nil : $0.label }
            if post.track != nil || tier != nil || post.durationSeconds != nil {
                HStack(spacing: 6) {
                    if let track = post.track { TrackChip(name: track, hex: post.trackColor) }
                    if let tier { Chip(text: tier, color: .white) }
                    if let seconds = post.durationSeconds { Chip(text: SessionLength.label(seconds), color: .white, systemImage: "clock") }
                }
            }
            if let effort = post.effort {
                Label(effort, systemImage: "heart.fill").font(.subheadline.weight(.semibold)).foregroundStyle(FC.red)
            }
            if let visits = post.milestone {
                award("star.fill", FC.orange, "\(visits) visits", "Class milestone")
            }
            ForEach(Array(post.prs.prefix(3).enumerated()), id: \.offset) { _, pr in
                award("medal.fill", FC.yellow, result(pr), "\(pr.title) · New record")
            }
            if post.prs.count > 3 { Text("+\(post.prs.count - 3) more records").font(.footnote).foregroundStyle(FC.label2) }
            HStack(spacing: 8) {
                Button { highFive?() } label: {
                    Label("\(post.highFives)", systemImage: "hands.clap.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(post.highFived ? FC.redHi : FC.label2)
                        .contentTransition(.numericText())
                        .padding(.horizontal, 14)
                        .frame(minHeight: 44)
                        .background(post.highFived ? FC.red.opacity(0.18) : FC.fill, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(highFive == nil)
                .animation(.snappy(duration: 0.2), value: post.highFived)
                .accessibilityLabel("High-five, \(post.highFives) so far")
                .accessibilityAddTraits(post.highFived ? .isSelected : [])
                comments
            }
        }
    }

    private func award(_ icon: String, _ color: Color, _ title: String, _ detail: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(color).frame(width: 36, height: 36).background(color.opacity(0.2), in: Circle())
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.headline.monospacedDigit())
                Text(detail).font(.footnote).foregroundStyle(FC.label2)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func result(_ pr: LogResult.PR) -> String {
        if let time = pr.timeSeconds { return Format.duration(time) }
        if let kg = pr.loadKg { return "\(Format.load(TrainingMath.displayLoad(kilograms: kg, unit: unit), unit: unit.rawValue))\(pr.reps.map { " × \($0)" } ?? "")" }
        return pr.reps.map { "\($0) reps" } ?? "Done"
    }
}

/// Delete for one's own words, report and block for everyone else's.
private struct CommunityMenu: View {
    struct Target {
        let userID: UUID
        let name: String
        let isMine: Bool
        let canDelete: Bool
        var postID: UUID?
        var commentID: UUID?

        init(_ post: CommunityPost) { (userID, name, isMine, canDelete, postID) = (post.userId, post.name, post.isMine, post.isMine, post.id) }
        init(_ comment: CommunityComment) { (userID, name, isMine, canDelete, commentID) = (comment.userId, comment.name, comment.isMine, comment.canDelete, comment.id) }
    }

    private enum Outcome { case reported, failed(String) }

    @Environment(AppModel.self) private var model
    let target: Target
    let changed: () async -> Void
    @State private var reporting = false
    @State private var blocking = false
    @State private var deleting = false
    @State private var outcome: Outcome?

    var body: some View {
        Menu {
            if target.canDelete { Button("Delete", systemImage: "trash", role: .destructive) { deleting = true } }
            if !target.isMine {
                Button("Report", systemImage: "flag") { reporting = true }
                Button("Block \(target.name)", systemImage: "hand.raised", role: .destructive) { blocking = true }
            }
        } label: {
            Image(systemName: "ellipsis").font(.headline).foregroundStyle(FC.label2).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .accessibilityLabel("More")
        .confirmationDialog("Why are you reporting this?", isPresented: $reporting, titleVisibility: .visible) {
            ForEach(ReportReason.allCases, id: \.self) { reason in
                Button(reason.label) {
                    Task { await act(then: .reported) { try await $0.report(reason, postID: target.postID, commentID: target.commentID) } }
                }
            }
        } message: {
            Text("The gym’s staff will look at it. \(target.name) is not told who reported it.")
        }
        .confirmationDialog("Block \(target.name)?", isPresented: $blocking, titleVisibility: .visible) {
            Button("Block", role: .destructive) { Task { await act { try await $0.block(userID: target.userID, true) } } }
        } message: {
            Text("You will not see each other’s posts, comments or results here. They are not told. You can undo this in Community settings.")
        }
        .confirmationDialog("Delete this?", isPresented: $deleting, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                Task {
                    await act { backend in
                        if let id = target.commentID { try await backend.deleteComment(id: id) } else if let id = target.postID { try await backend.deleteCommunityPost(id: id) }
                    }
                }
            }
        } message: {
            Text(target.commentID == nil ? "Your workout stays in your history." : "It is removed for everyone.")
        }
        .alert(isReported ? "Thanks for telling us" : "That didn’t work", isPresented: Binding(get: { outcome != nil }, set: { if !$0 { outcome = nil } })) {
            // The post leaves the screen only now, because this message would leave with it.
            Button("OK", role: .cancel) { if isReported { Task { await changed() } } }
        } message: {
            if case .failed(let message) = outcome { Text(message) } else { Text("Staff will take a look. You will not see it again.") }
        }
    }

    private var isReported: Bool { if case .reported = outcome { true } else { false } }

    private func act(then result: Outcome? = nil, _ work: (Backend) async throws -> Void) async {
        do {
            try await work(model.backend)
            if let result { outcome = result } else { await changed() }
        } catch {
            outcome = .failed(Backend.message(for: error))
        }
    }
}

// MARK: Sharing a workout

/// Shares a saved workout, or shows that it is shared. Hidden from those who cannot take part.
struct ShareWorkoutCard: View {
    /// Missing only where a picture of the page is drawn without an account.
    @Environment(AppModel.self) private var model: AppModel?
    let logID: UUID
    /// What their watch or WHOOP has for it, which they can add.
    var effort: HealthEffort?
    @State private var addsEffort = false
    @State private var me: CommunityMe?
    @State private var postID: UUID?
    @State private var caption = ""
    @State private var busy = false
    @State private var joining = false
    @State private var error: String?

    var body: some View {
        // A stack rather than a group: an empty group has nothing for the task below to run on.
        VStack(spacing: 0) {
            if let me, me.available, !me.muted {
                FCard {
                    HStack(spacing: 12) {
                        Image(systemName: "hands.clap.fill").foregroundStyle(FC.redHi)
                        Text(postID == nil ? "Share with the gym" : "Shared with the gym").font(.headline)
                        Spacer(minLength: 0)
                        if postID != nil { Image(systemName: "checkmark.circle.fill").foregroundStyle(FC.green).accessibilityHidden(true) }
                    }
                    if postID != nil {
                        Text("Members see your result and records, and what you added from your \(hasWhoop ? "watch or WHOOP" : "watch"). Never your notes.").font(.footnote).foregroundStyle(FC.label2)
                        Button("Stop sharing") { Task { await stop() } }.buttonStyle(.fc(.gray, size: .medium, fullWidth: false)).disabled(busy)
                    } else if me.joined {
                        TextField("Say something about it (optional)", text: $caption, axis: .vertical)
                            .lineLimit(1...4).padding(14).background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
                        if let summary = effort?.summary {
                            Toggle(isOn: $addsEffort) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(effort?.strain == nil ? "Add heart rate and calories" : "Add strain, heart rate and calories")
                                    Text(summary).font(.footnote).foregroundStyle(FC.label2)
                                }
                            }
                            .tint(FC.redFill)
                        }
                        Button(busy ? "Sharing…" : "Share") { Task { await share() } }.buttonStyle(.fc(.tinted, size: .medium)).disabled(busy)
                    } else {
                        Text("Join the community to share workouts and see what others are doing.").font(.footnote).foregroundStyle(FC.label2)
                        Button("Take a look") { joining = true }.buttonStyle(.fc(.tinted, size: .medium, fullWidth: false))
                    }
                    ErrorText(message: error)
                }
            }
        }
        .task(id: model?.revision) { await load() }
        .sheet(isPresented: $joining) {
            CommunitySheet {
                // Once they have joined, back to the workout they came to share.
                CommunityGate { _ in Color.clear.onAppear { joining = false } }
            }
        }
    }

    /// It is not named to members of a gym that has not set it up.
    private var hasWhoop: Bool { model.map { $0.whoop.isAvailable(to: $0.backend.currentUserID) } ?? false }

    private func load() async {
        guard let model, let gym = model.gym else { return }
        // Nothing here is worth an error on a page about something else.
        guard let now = try? await model.backend.communityMe(gymID: gym.id), !Task.isCancelled else { return }
        let shared = now.joined ? (try? await model.backend.sharedPost(logID: logID)) ?? nil : nil
        guard !Task.isCancelled else { return }
        (me, postID) = (now, shared)
    }

    private func share() async {
        guard let model else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            postID = try await model.backend.shareWorkout(logID: logID, caption: caption, effort: addsEffort ? effort : nil)
            Haptics.success()
            model.didChange()
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func stop() async {
        guard let model, let id = postID else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await model.backend.deleteCommunityPost(id: id)
            postID = nil
            model.didChange()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}

/// A page over the current screen with its own way out.
private struct CommunitySheet<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    @ViewBuilder let content: Content

    var body: some View {
        NavigationStack {
            content.toolbar {
                ToolbarItem(placement: .topBarTrailing) { GlassIconButton(systemName: "xmark", label: "Close") { dismiss() } }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
        }
        .presentationBackground(FC.bg)
    }
}

// MARK: Leaderboard

extension Workout {
    /// Whether any block records something athletes can be ranked on.
    var isRanked: Bool { items.contains { !Set($0.metrics).isDisjoint(with: [.time, .load, .distance, .reps]) } }
}

struct LeaderboardSheet: View {
    @Environment(AppModel.self) private var model
    let workoutID: UUID
    let title: String
    let scaled: Bool

    var body: some View {
        CommunitySheet {
            CommunityGate { me in
                AsyncContent(reloadKey: model.revision, load: { try await model.backend.leaderboard(workoutID: workoutID) }) { rows in
                    ScrollView { LeaderboardList(title: title, rows: rows, unit: model.loadUnit, hidden: !me.onLeaderboards, scaled: scaled).padding(16) }.screenBackground()
                }
            }
        }
    }
}

struct LeaderboardList: View {
    let title: String
    let rows: [LeaderboardRow]
    let unit: LoadUnit
    /// The athlete chose not to be ranked.
    var hidden = false
    @State private var tier: Int

    init(title: String, rows: [LeaderboardRow], unit: LoadUnit, hidden: Bool = false, scaled: Bool = false) {
        (self.title, self.rows, self.unit, self.hidden) = (title, rows, unit, hidden)
        _tier = State(initialValue: scaled && rows.contains { $0.tier == .scaled } ? 1 : 0)
    }

    var body: some View {
        let hasScaled = rows.contains { $0.tier == .scaled }
        let blocks = LeaderboardBlock.blocks(rows, scaled: hasScaled && tier == 1)
        VStack(alignment: .leading, spacing: 14) {
            ScreenHeader(eyebrow: "Leaderboard", title: title)
            if hasScaled { PillSegmented(options: ["Rx", "Scaled"], selection: $tier) }
            if blocks.isEmpty {
                FCard {
                    Text("No results yet").font(.headline)
                    Text("Members who take part appear here once they log this workout.").font(.footnote).foregroundStyle(FC.label2)
                }
            }
            ForEach(blocks) { block in
                ListHeader(text: block.title).padding(.top, 4)
                ListGroup {
                    ForEach(Array(block.rows.enumerated()), id: \.offset) { index, row in
                        place(row, isLast: index == block.rows.count - 1)
                    }
                }
            }
            if hidden { Text("You are not listed, because you chose to stay off leaderboards. You can change that in Community settings.").font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 16) }
        }
    }

    private func place(_ row: LeaderboardRow, isLast: Bool) -> some View {
        HStack(spacing: 12) {
            Text("\(row.rank)")
                .font(.headline.monospacedDigit())
                .foregroundStyle(row.rank == 1 ? FC.yellow : FC.label2)
                .frame(minWidth: 30)
            Text(row.isMe ? "You" : row.name).font(.body.weight(row.isMe ? .bold : .regular))
            Spacer(minLength: 8)
            Text(row.result(in: unit)).font(.body.weight(.semibold).monospacedDigit())
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 52)
        .background(row.isMe ? FC.red.opacity(0.16) : .clear)
        .overlay(alignment: .bottom) { if !isLast { FC.separator.frame(height: 0.5).padding(.leading, 58) } }
        .accessibilityElement(children: .combine)
    }
}

// MARK: Settings

struct CommunitySettingsView: View {
    var body: some View {
        CommunityGate { me in CommunitySettingsForm(me: me) }
            .fcNavigation(title: "Community settings")
    }
}

private struct CommunitySettingsForm: View {
    @Environment(AppModel.self) private var model
    let me: CommunityMe
    @State private var onLeaderboards: Bool
    @State private var onTV: Bool
    @State private var saving: Task<Void, Never>?
    @State private var leaving = false
    @State private var error: String?

    init(me: CommunityMe) {
        self.me = me
        _onLeaderboards = State(initialValue: me.onLeaderboards)
        _onTV = State(initialValue: me.onTv)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                ListHeader(text: "Others see you as \(me.name)")
                CommunityChoices(
                    onLeaderboards: Binding(get: { onLeaderboards }, set: { onLeaderboards = $0; save() }),
                    onTV: Binding(get: { onTV }, set: { onTV = $0; save() })
                )
                ErrorText(message: error)

                if !me.blocked.isEmpty {
                    ListHeader(text: "Blocked").padding(.top, 6)
                    ListGroup {
                        ForEach(me.blocked) { person in
                            HStack {
                                Text(person.name)
                                Spacer()
                                Button("Unblock") { Task { await run { try await $0.block(userID: person.id, false) } } }.buttonStyle(.fc(.gray, size: .small, fullWidth: false))
                            }
                            .padding(.horizontal, 16)
                            .frame(minHeight: 52)
                        }
                    }
                }

                ListGroup {
                    Link(destination: model.backend.webBaseURL.appending(path: "support")) { ListRow(title: "Contact the gym") }.buttonStyle(.plain)
                    Button { leaving = true } label: { ListRow(title: "Leave the community", titleColor: FC.red, showChevron: false, isLast: true) }.buttonStyle(.plain)
                }
                .padding(.top, 10)
                Text("Leaving deletes your posts, comments and high-fives. Your training history stays.").font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 16)
            }
            .padding(16)
        }
        .screenBackground()
        .confirmationDialog("Leave the community?", isPresented: $leaving, titleVisibility: .visible) {
            Button("Leave and delete my posts", role: .destructive) {
                Task { if let gym = model.gym { await run { try await $0.leaveCommunity(gymID: gym.id) } } }
            }
        }
    }

    /// One after the other, so the last flick of a switch is what gets stored.
    private func save() {
        guard let gym = model.gym else { return }
        let (leaderboards, tv, previous) = (onLeaderboards, onLeaderboards && onTV, saving)
        saving = Task {
            await previous?.value
            do {
                try await model.backend.joinCommunity(gymID: gym.id, onLeaderboards: leaderboards, onTV: tv)
                error = nil
            } catch {
                self.error = Backend.message(for: error)
                // Show what is really stored, unless it has been changed again since.
                if (leaderboards, tv) == (onLeaderboards, onLeaderboards && onTV), let stored = try? await model.backend.communityMe(gymID: gym.id) {
                    (onLeaderboards, onTV) = (stored.onLeaderboards, stored.onTv)
                }
            }
        }
    }

    private func run(_ work: (Backend) async throws -> Void) async {
        await saving?.value
        do {
            try await work(model.backend)
            error = nil
            model.didChange()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}
