import FuryCore
import SwiftUI

/// Fury Hub: the gym's news, videos, member offers and shop. Everything with a link opens in the browser.
struct HubView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        AsyncContent(reloadKey: model.revision, load: { try await model.backend.hubPosts(today: model.today) }) { posts in
            ScrollView { HubPosts(posts: posts).padding(16) }.screenBackground()
        }
        .fcNavigation()
    }
}

struct HubPosts: View {
    @Environment(\.openURL) private var openURL
    let posts: [HubPost]

    var body: some View {
        let videos = posts.filter { $0.kind == .video }
        let small = posts.filter { $0.kind == .shop || $0.kind == .offer }.sorted { $0.kind == .shop && $1.kind != .shop }
        VStack(alignment: .leading, spacing: 14) {
            ScreenHeader(eyebrow: "Fury Co.", title: "Hub")
            if posts.isEmpty { FCard { Text("Nothing here yet. News, videos and offers from the gym will show up here.").foregroundStyle(FC.label2) } }
            ForEach(posts.filter { $0.kind == .announcement || $0.kind == .unknown }) { announcement($0) }
            if let first = videos.first { video(first) }
            if !small.isEmpty {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: small.count == 1 ? 1 : 2), spacing: 12) {
                    ForEach(small) { tile($0) }
                }
            }
            ForEach(videos.dropFirst()) { video($0) }
        }
    }

    private func announcement(_ post: HubPost) -> some View {
        FCard {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: "megaphone.fill").font(.title3).foregroundStyle(FC.red).frame(width: 26)
                VStack(alignment: .leading, spacing: 4) {
                    Text(post.title).font(.headline)
                    if let body = post.body, !body.isEmpty { Text(body).font(.subheadline).foregroundStyle(FC.label2) }
                    if let url = post.url { Button("Read more") { openURL(url) }.font(.subheadline.weight(.semibold)).foregroundStyle(FC.redHi).frame(minHeight: 34) }
                }
            }
        }
    }

    private func video(_ post: HubPost) -> some View {
        Button { if let url = post.url { openURL(url) } } label: {
            HeroBackdrop(photo: .matching(post.title, post.body))
                .frame(height: 210)
                .overlay { PlayMark() }
                .overlay(alignment: .bottom) {
                    HStack(alignment: .bottom, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(post.title).font(.headline)
                            if let body = post.body, !body.isEmpty { Text(body).font(.footnote).foregroundStyle(FC.label2).lineLimit(1) }
                        }
                        Spacer(minLength: 0)
                        if let duration = post.duration {
                            Text(duration).font(.footnote.weight(.semibold).monospacedDigit()).padding(.horizontal, 10).frame(height: 26).background(GlassBackground(shape: RoundedRectangle(cornerRadius: 12, style: .continuous)))
                        }
                    }
                    .multilineTextAlignment(.leading)
                    .padding(16)
                }
                .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityHint("Plays in the browser")
    }

    private func tile(_ post: HubPost) -> some View {
        let shop = post.kind == .shop
        return VStack(alignment: .leading, spacing: 0) {
            Photo(shop ? .merch : .recovery).frame(height: 116)
                .overlay(alignment: .topLeading) {
                    Image(systemName: shop ? "bag.fill" : "tag.fill").font(.subheadline.weight(.semibold)).foregroundStyle(shop ? .white : FC.red)
                        .frame(width: 34, height: 34).background(GlassBackground(shape: Circle())).padding(10)
                        .accessibilityHidden(true)
                }
            VStack(alignment: .leading, spacing: 4) {
                Text(post.title).font(.headline)
                if let body = post.body, !body.isEmpty { Text(body).font(.footnote).foregroundStyle(FC.label2) }
                Spacer(minLength: 6)
                if let url = post.url {
                    Button { openURL(url) } label: {
                        Label(shop ? "Open store" : "Claim", systemImage: "arrow.up.right").labelStyle(TrailingIcon()).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.fc(shop ? .gray : .tinted, size: .medium, fullWidth: false))
                }
            }
            .padding(14)
        }
        .frame(maxWidth: .infinity, minHeight: 256, alignment: .topLeading)
        .background(FC.bg2)
        .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }
}

private struct TrailingIcon: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 5) {
            configuration.title
            configuration.icon.font(.caption.weight(.bold))
        }
    }
}
