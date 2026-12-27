import FuryCore
import SwiftUI

/// Fury Co. design tokens, shared with the website: a true-black canvas, warm dark surfaces, chalk for
/// what is there, and a colour per training track. Fury red is kept for what is happening now and for
/// the one thing to press.
enum FC {
    static let bg = Color.black
    static let bg2 = Color(hex: "#181516")
    static let bg3 = Color(hex: "#262223")
    static let bg4 = Color(hex: "#373132")
    /// Secondary and tertiary label colours.
    static let label2 = Color(red: 250 / 255, green: 238 / 255, blue: 238 / 255).opacity(0.68)
    static let label3 = Color(red: 250 / 255, green: 238 / 255, blue: 238 / 255).opacity(0.34)
    static let fill = Color(red: 1, green: 236 / 255, blue: 236 / 255).opacity(0.12)
    static let fillSoft = Color(red: 1, green: 236 / 255, blue: 236 / 255).opacity(0.08)
    static let separator = Color(red: 1, green: 236 / 255, blue: 236 / 255).opacity(0.13)
    /// Off-white for a choice that is made and a place that is taken.
    static let chalk = Color(hex: "#F8F3F2")
    static let red = Color(hex: "#FF4245")
    static let redFill = Color(hex: "#E0182D")
    static let redHi = Color(hex: "#FF6165")
    static let green = Color(hex: "#30D158")
    static let orange = Color(hex: "#FF9230")
    static let yellow = Color(hex: "#FFD600")
    static let indigo = Color(hex: "#6D7CFF")
    static let gray = Color(hex: "#8E8E93")

    static let cardRadius: CGFloat = 18
    static let fieldRadius: CGFloat = 12
    static let sheetRadius: CGFloat = 36
    static let screenPadding: CGFloat = 16

    /// Big numbers: PRs, timers, stats. Condensed, like a scoreboard, so they can be large.
    static func metric(_ size: CGFloat) -> Font {
        .system(size: size, weight: .bold).width(.condensed).monospacedDigit()
    }

    /// Numbers and prescriptions inside text, which grow with the reader's text size.
    static func score(_ style: Font.TextStyle) -> Font {
        .system(style, design: .default, weight: .bold).width(.condensed).monospacedDigit()
    }

    /// Titles, set wide.
    static func title(_ style: Font.TextStyle) -> Font {
        .system(style, design: .default, weight: .bold).width(.expanded)
    }

    /// The voice of the wordmark: black, wide and leaning forward.
    static func brand(_ size: CGFloat) -> Font {
        .system(size: size, weight: .black).width(.expanded).italic()
    }
}

extension Color {
    /// "#RRGGBB". Falls back to the neutral track grey for anything else.
    init(hex: String?) {
        let cleaned = (hex ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "# "))
        guard cleaned.count == 6, let value = UInt32(cleaned, radix: 16) else {
            self = Color(red: 142 / 255, green: 142 / 255, blue: 147 / 255)
            return
        }
        self = Color(
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }
}

// MARK: Surfaces

/// The standard grouped card.
struct FCard<Content: View>: View {
    var padding: CGFloat = 16
    var spacing: CGFloat = 12
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }
}

/// A glass capsule or circle for controls that float over content.
struct GlassBackground<S: Shape>: View {
    let shape: S
    /// Darker, for the tab bar: rows slide right underneath it and must not show through its labels.
    var dark = false

    var body: some View {
        shape.fill(.ultraThinMaterial)
            .overlay(shape.fill(Color.black.opacity(dark ? 0.5 : 0)))
            .overlay(shape.fill(Color(red: 118 / 255, green: 118 / 255, blue: 128 / 255).opacity(0.18)))
            .overlay(shape.stroke(Color.white.opacity(0.18), lineWidth: 0.5))
    }
}

/// A photograph under the gym's red light, fading to black where the words sit.
struct HeroBackdrop: View {
    let photo: StockPhoto
    var tint: Color = FC.redFill

    var body: some View {
        Photo(photo)
            .overlay {
                RadialGradient(colors: [tint.opacity(0.30), tint.opacity(0)], center: UnitPoint(x: 0.75, y: 0.25), startRadius: 0, endRadius: 280)
                RadialGradient(colors: [FC.orange.opacity(0.12), FC.orange.opacity(0)], center: UnitPoint(x: 0.12, y: 0.92), startRadius: 0, endRadius: 240)
                LinearGradient(stops: [.init(color: .black.opacity(0.25), location: 0), .init(color: .clear, location: 0.3), .init(color: .black.opacity(0.72), location: 0.72), .init(color: .black, location: 1)],
                               startPoint: .top, endPoint: .bottom)
            }
    }
}

/// A photograph filling whatever space it is given. Decoration, so VoiceOver skips it.
struct Photo: View {
    let photo: StockPhoto

    init(_ photo: StockPhoto) { self.photo = photo }

    var body: some View {
        // The colour takes the taps and the size; the picture only covers it.
        FC.bg3
            .overlay { Image("Photos/\(photo.rawValue)").resizable().scaledToFill().allowsHitTesting(false) }
            .clipped()
            .accessibilityHidden(true)
    }
}

/// The small still that opens a movement video.
struct VideoThumb: View {
    let photo: StockPhoto

    var body: some View {
        Photo(photo)
            .overlay { Color.black.opacity(0.35) }
            .overlay { Image(systemName: "play.fill").font(.footnote).foregroundStyle(.white) }
            .frame(width: 64, height: 44)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

/// The round glass play mark over a large picture.
struct PlayMark: View {
    var size: CGFloat = 60

    var body: some View {
        Image(systemName: "play.fill").font(.system(size: size * 0.36, weight: .semibold)).foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(GlassBackground(shape: Circle()))
            .accessibilityHidden(true)
    }
}

// MARK: Buttons

struct FCButtonStyle: ButtonStyle {
    enum Kind { case filled, glass, gray, tinted, white, outline, destructive }
    enum Size { case large, medium, small }

    var kind: Kind = .filled
    var size: Size = .large
    var fullWidth = true
    @Environment(\.isEnabled) private var isEnabled

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: size == .large ? 14 : size == .medium ? 10 : 8, style: .continuous)
    }

    func makeBody(configuration: Configuration) -> some View {
        let height: CGFloat = size == .large ? 52 : size == .medium ? 38 : 32
        let font: Font = size == .large ? .headline : size == .medium ? .subheadline.weight(.semibold) : .footnote.weight(.semibold)
        return configuration.label
            .font(font)
            .lineLimit(1)
            .padding(.horizontal, size == .large ? 24 : size == .medium ? 14 : 12)
            .frame(maxWidth: fullWidth && size == .large ? .infinity : nil, minHeight: height, maxHeight: height)
            .foregroundStyle(foreground)
            .background(background)
            .clipShape(shape)
            .overlay(kind == .outline ? shape.stroke(Color.white.opacity(0.55), lineWidth: 1.5) : nil)
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .contentShape(shape)
    }

    private var foreground: Color {
        switch kind {
        case .filled, .glass, .gray, .outline: return .white
        case .tinted: return FC.redHi
        case .white: return .black
        case .destructive: return FC.red
        }
    }

    @ViewBuilder private var background: some View {
        switch kind {
        case .filled: FC.redFill
        case .glass: GlassBackground(shape: shape)
        case .gray, .destructive: FC.fill
        case .tinted: FC.red.opacity(0.16)
        case .white: Color.white
        case .outline: Color.black.opacity(0.32)
        }
    }
}

extension ButtonStyle where Self == FCButtonStyle {
    static var fcFilled: FCButtonStyle { FCButtonStyle() }
    static func fc(_ kind: FCButtonStyle.Kind, size: FCButtonStyle.Size = .large, fullWidth: Bool = true) -> FCButtonStyle {
        FCButtonStyle(kind: kind, size: size, fullWidth: fullWidth)
    }
}

/// A 44pt round glass button holding one SF Symbol.
struct GlassIconButton: View {
    let systemName: String
    let label: String
    var tint: Color = .white
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: 44, height: 44)
                .background(GlassBackground(shape: Circle()))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

// MARK: Labels

struct Chip: View {
    let text: String
    var color: Color = FC.red
    var dot = false
    var systemImage: String?
    var solid = false

    var body: some View {
        HStack(spacing: 5) {
            if dot { Circle().fill(color).frame(width: 6, height: 6) }
            if let systemImage { Image(systemName: systemImage).font(.system(size: 10, weight: .bold)) }
            Text(text).font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 8)
        .frame(height: 24)
        .foregroundStyle(solid ? .white : color)
        .background(solid ? color : color.opacity(0.18), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
        .fixedSize()
    }
}

/// The forward-leaning mark that stands for a track, wherever its colour appears.
struct Slant: Shape {
    func path(in rect: CGRect) -> Path {
        let lean = min(rect.width * 0.5, rect.height * 0.28)
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + lean, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - lean, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// A track's name beside its mark.
struct TrackChip: View {
    let name: String?
    let hex: String?

    var body: some View {
        HStack(spacing: 7) {
            Slant().fill(Color(hex: hex)).frame(width: 8, height: 13)
            Text(name ?? "Workout").font(.subheadline.weight(.semibold))
        }
        .accessibilityElement(children: .combine)
    }
}

/// Small label above a title or section.
struct Eyebrow: View {
    let text: String
    var color: Color = FC.label2

    var body: some View {
        Text(text).font(.footnote.weight(.semibold)).foregroundStyle(color)
    }
}

/// The large-title header used at the top of root screens.
struct ScreenHeader<Trailing: View>: View {
    var eyebrow: String?
    let title: String
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(alignment: .bottom, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                if let eyebrow {
                    Text(eyebrow).font(.subheadline.weight(.medium)).foregroundStyle(FC.label2)
                }
                Text(title).font(FC.title(.largeTitle)).accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 8)
            trailing
        }
        .padding(.horizontal, 4)
    }
}

extension ScreenHeader where Trailing == EmptyView {
    init(eyebrow: String? = nil, title: String) {
        self.init(eyebrow: eyebrow, title: title) { EmptyView() }
    }
}

struct GroupTitle: View {
    let text: String

    var body: some View {
        Text(text).font(FC.title(.title3)).padding(.horizontal, 4).accessibilityAddTraits(.isHeader)
    }
}

struct ListHeader: View {
    let text: String

    var body: some View {
        Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(FC.label2).padding(.horizontal, 4)
    }
}

struct AppMark: View {
    var size: CGFloat = 32

    var body: some View {
        Text("F")
            .font(FC.brand(size * 0.6))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(FC.redFill, in: RoundedRectangle(cornerRadius: size * 0.27, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct Wordmark: View {
    var size: CGFloat = 18

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.35) {
            Text("FURY CO.").font(FC.brand(size))
            Text("ATHLETICS").font(.system(size: size * 0.5, weight: .bold).width(.expanded)).tracking(size * 0.08).foregroundStyle(FC.red)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Fury Co. Athletics")
    }
}

// MARK: Lists

/// A grouped list card whose rows are separated by hairlines.
struct ListGroup<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) { content }
            .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }
}

struct ListRow: View {
    var systemImage: String?
    var iconColor: Color = FC.bg3
    let title: String
    var subtitle: String?
    var value: String?
    var titleColor: Color = .white
    var showChevron = true
    var isLast = false

    var body: some View {
        HStack(spacing: 12) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 32, height: 32)
                    .background(iconColor, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body).foregroundStyle(titleColor)
                if let subtitle { Text(subtitle).font(.footnote).foregroundStyle(FC.label2) }
            }
            Spacer(minLength: 8)
            if let value { Text(value).font(.body.monospacedDigit()).foregroundStyle(FC.label2).lineLimit(1) }
            if showChevron { Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(FC.label3) }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 52)
        .padding(.vertical, subtitle == nil ? 0 : 6)
        .overlay(alignment: .bottom) {
            if !isLast { FC.separator.frame(height: 0.5).padding(.leading, systemImage == nil ? 16 : 60) }
        }
        .contentShape(Rectangle())
    }
}

// MARK: Controls and indicators

/// The segmented control: the choice slides across in chalk.
struct PillSegmented: View {
    let options: [String]
    @Binding var selection: Int
    @Namespace private var space

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(options.enumerated()), id: \.offset) { index, option in
                Button {
                    withAnimation(.snappy(duration: 0.2)) { selection = index }
                } label: {
                    Text(option)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(index == selection ? Color.black : FC.label2)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background {
                            if index == selection {
                                RoundedRectangle(cornerRadius: 9, style: .continuous).fill(FC.chalk).matchedGeometryEffect(id: "choice", in: space)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(index == selection ? .isSelected : [])
            }
        }
        .padding(3)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
    }
}

/// A class as its places: one mark each. Chalk is taken, hollow is open, green is yours.
struct Seats: View {
    let capacity: Int
    let booked: Int
    var mine = false
    var color: Color = FC.chalk.opacity(0.8)
    var height: CGFloat = 10

    var body: some View {
        let total = min(max(capacity, 1), 40)
        // A very large class still reads as a share of the room.
        let taken = capacity <= 40 ? min(max(booked, 0), total) : Int((Double(booked) / Double(capacity) * 40).rounded(.up))
        HStack(spacing: total > 20 ? 2 : 3) {
            ForEach(0..<total, id: \.self) { index in
                RoundedRectangle(cornerRadius: min(height * 0.2, 4), style: .continuous)
                    .fill(fill(index, taken: taken))
                    .frame(maxWidth: height * 2.4)
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }

    private func fill(_ index: Int, taken: Int) -> Color {
        if mine && index == max(taken - 1, 0) { return FC.green }
        return index < taken ? color : FC.fill
    }
}

/// The places in a class with the count beside them.
struct SeatRow: View {
    let booked: Int
    let capacity: Int
    var mine = false
    var height: CGFloat = 8

    var body: some View {
        HStack(spacing: 8) {
            Seats(capacity: capacity, booked: booked, mine: mine, height: height)
            Text("\(booked)/\(capacity)").font(FC.score(.footnote)).foregroundStyle(booked >= capacity ? FC.orange : FC.label2).fixedSize()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(booked) of \(capacity) places taken")
    }
}

/// A clock time as a scoreboard shows it: the digits large, AM or PM small beside them.
struct ClockText: View {
    let date: Date
    let timeZone: TimeZone
    var size: CGFloat = 56

    var body: some View {
        let parts = DateText.time(date, in: timeZone).split(whereSeparator: \.isWhitespace).map(String.init)
        HStack(alignment: .firstTextBaseline, spacing: size * 0.08) {
            Text(parts.first ?? "").font(FC.metric(size))
            if parts.count > 1 { Text(parts[1]).font(.system(size: max(size * 0.32, 11), weight: .semibold)).foregroundStyle(FC.label2) }
        }
        .lineLimit(1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(DateText.time(date, in: timeZone))
    }
}

/// Numbers side by side, divided by hairlines.
struct StatStrip: View {
    struct Item: Identifiable {
        let label: String
        let value: String
        let unit: String
        var id: String { label }
    }

    let items: [Item]

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.label).font(.footnote).foregroundStyle(FC.label2).lineLimit(1).minimumScaleFactor(0.8)
                    Text(item.value).font(FC.metric(items.count > 3 ? 28 : 34)).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.5).frame(height: 38)
                    Text(item.unit).font(.footnote).foregroundStyle(FC.label2).lineLimit(1)
                }
                .padding(.leading, index == 0 ? 0 : 14)
                .padding(.trailing, 6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(alignment: .leading) { if index > 0 { FC.separator.frame(width: 1) } }
                .accessibilityElement(children: .combine)
            }
        }
        .padding(18)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
    }
}

struct Ring<Center: View>: View {
    let progress: Double
    var size: CGFloat = 64
    var lineWidth: CGFloat = 7
    var color: Color = FC.red
    @ViewBuilder var center: Center

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.22), lineWidth: lineWidth)
            Circle().trim(from: 0, to: min(max(progress, 0), 1))
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
            center
        }
        .frame(width: size, height: size)
    }
}

/// A small trend line in chalk, with a red dot on where the athlete is now.
struct Sparkline: View {
    let values: [Double]
    var color: Color = FC.chalk.opacity(0.75)

    var body: some View {
        GeometryReader { proxy in
            let points = Self.points(values, in: proxy.size)
            ZStack {
                if points.count > 1 {
                    Path { path in
                        path.move(to: CGPoint(x: points[0].x, y: proxy.size.height))
                        points.forEach { path.addLine(to: $0) }
                        path.addLine(to: CGPoint(x: points[points.count - 1].x, y: proxy.size.height))
                        path.closeSubpath()
                    }
                    .fill(color.opacity(0.1))
                    Path { path in
                        path.move(to: points[0])
                        points.dropFirst().forEach { path.addLine(to: $0) }
                    }
                    .stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                }
                if let last = points.last {
                    Circle().fill(FC.red).frame(width: 9, height: 9).overlay(Circle().stroke(FC.bg2, lineWidth: 2)).position(last)
                }
            }
        }
        .accessibilityHidden(true)
    }

    static func points(_ values: [Double], in size: CGSize) -> [CGPoint] {
        guard !values.isEmpty else { return [] }
        let low = values.min() ?? 0, high = values.max() ?? 1
        let span = max(high - low, 0.0001)
        let inset: CGFloat = 6
        return values.enumerated().map { index, value in
            let x = values.count == 1 ? size.width - inset : inset + CGFloat(index) * (size.width - 2 * inset) / CGFloat(values.count - 1)
            let y = size.height - inset - CGFloat((value - low) / span) * (size.height - 2 * inset)
            return CGPoint(x: x, y: y)
        }
    }
}

/// Weekly bars; the latest week is highlighted.
struct MiniBars: View {
    let values: [Int]
    var height: CGFloat = 64

    var body: some View {
        let peak = max(values.max() ?? 1, 1)
        HStack(alignment: .bottom, spacing: 6) {
            ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(index == values.count - 1 ? FC.red : value == 0 ? FC.fill : FC.chalk.opacity(0.5))
                    .frame(height: max(4, CGFloat(value) / CGFloat(peak) * height))
                    .frame(maxWidth: .infinity)
            }
        }
        .frame(height: height, alignment: .bottom)
        .accessibilityHidden(true)
    }
}

/// An inline message for something that went wrong, announced to VoiceOver.
struct ErrorText: View {
    let message: String?

    var body: some View {
        if let message {
            Label(message, systemImage: "exclamationmark.triangle.fill")
                .font(.footnote)
                .foregroundStyle(FC.orange)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// A text field styled as a design-system field.
struct FCField: View {
    let placeholder: String
    @Binding var text: String
    var systemImage: String?
    var secure = false

    var body: some View {
        HStack(spacing: 10) {
            if let systemImage { Image(systemName: systemImage).foregroundStyle(FC.label2) }
            if secure {
                SecureField(placeholder, text: $text)
            } else {
                TextField(placeholder, text: $text)
            }
        }
        .font(.body)
        .padding(.horizontal, 16)
        .frame(height: 52)
        .background(FC.bg2, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
    }
}

// MARK: Layout helpers

/// Loads a value, shows it, and offers a retry when loading fails. `reloadKey` re-runs the load
/// (for example when another tab changed something).
struct AsyncContent<Value, Content: View>: View {
    let reloadKey: Int
    let load: () async throws -> Value
    @ViewBuilder let content: (Value) -> Content

    @State private var value: Value?
    @State private var error: String?
    @State private var generation = 0
    @State private var refreshTask = ViewRefreshTask<Void>()

    var body: some View {
        Group {
            if let value {
                content(value)
            } else if let error {
                ContentUnavailableView {
                    Label("Couldn't load", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(error)
                } actions: {
                    Button("Try again") { Task { await refreshTask.run { await reload() } } }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(FC.bg.ignoresSafeArea())
        .task(id: reloadKey) { await refreshTask.run { await reload() } }
        .refreshable { await refreshTask.run { await reload() } }
        .onDisappear { refreshTask.cancel() }
    }

    private func reload() async {
        generation += 1
        let current = generation
        do {
            let loaded = try await load()
            guard current == generation, !Task.isCancelled else { return }
            value = loaded
            error = nil
        } catch is CancellationError {
            // The view went away; nothing to show.
        } catch {
            // A load interrupted by leaving the screen is not a failure worth showing.
            if Task.isCancelled || current != generation { return }
            value = nil
            self.error = Backend.message(for: error)
        }
    }
}

/// Refresh work follows the view's lifetime, not the system's short-lived gesture task.
@MainActor
final class ViewRefreshTask<Value: Sendable> {
    private var task: Task<Value, Never>?

    func run(_ operation: @escaping @MainActor () async -> Value) async -> Value {
        task?.cancel()
        let next = Task { await operation() }
        task = next
        return await next.value
    }

    func cancel() { task?.cancel() }
}

extension View {
    /// The app's black page background behind scrolling content.
    func screenBackground() -> some View {
        scrollContentBackground(.hidden).background(FC.bg.ignoresSafeArea())
    }

    /// Design-system sheet: tall rounded corners over a dark blur, with a close button.
    func fcSheet(height: CGFloat) -> some View {
        modifier(SheetSurface(height: height))
    }

    /// A sticky call-to-action area that fades the content beneath it into black.
    func bottomBar<Bar: View>(@ViewBuilder _ bar: () -> Bar) -> some View {
        safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 10) { bar() }
                .padding(.horizontal, 16)
                .padding(.top, 24)
                .padding(.bottom, 8)
                .background(LinearGradient(colors: [.black.opacity(0), .black, .black], startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        }
    }
}

private struct SheetSurface: ViewModifier {
    @Environment(\.dismiss) private var dismiss
    let height: CGFloat

    func body(content: Content) -> some View {
        content
            .overlay(alignment: .topTrailing) {
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 32, height: 32).background(FC.fill, in: Circle())
                        .frame(width: 44, height: 44).contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Close")
                .padding(.top, 13)
                .padding(.trailing, 14)
            }
            .presentationDetents([.height(height)])
            .presentationCornerRadius(FC.sheetRadius)
            .presentationBackground {
                Rectangle().fill(.ultraThinMaterial).overlay(Color(red: 30 / 255, green: 30 / 255, blue: 32 / 255).opacity(0.8))
            }
            .presentationDragIndicator(.visible)
    }
}
