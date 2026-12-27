import FuryCore
import SwiftUI

/// Fury Co. design tokens, the same values as `apps/web/src/app/globals.css`: a true-black canvas, flat
/// surfaces lifted by a hairline, red for the brand and the one next action, and a colour per track.
enum FC {
    static let bg = Color.black
    static let bg2 = Color(hex: "#131316")
    static let bg3 = Color(hex: "#1D1D21")
    static let bg4 = Color(hex: "#2B2B31")
    /// Secondary and tertiary label colours.
    static let label2 = Color(red: 235 / 255, green: 235 / 255, blue: 245 / 255).opacity(0.66)
    static let label3 = Color(red: 235 / 255, green: 235 / 255, blue: 245 / 255).opacity(0.46)
    static let fill = Color(red: 150 / 255, green: 150 / 255, blue: 165 / 255).opacity(0.16)
    static let fillSoft = Color(red: 150 / 255, green: 150 / 255, blue: 165 / 255).opacity(0.09)
    static let separator = Color.white.opacity(0.09)
    static let red = Color(hex: "#FF4245")
    static let redFill = Color(hex: "#E3142B")
    static let redHi = Color(hex: "#FF6F72")
    static let green = Color(hex: "#34D27B")
    static let orange = Color(hex: "#FF9F40")
    static let yellow = Color(hex: "#FFD23D")
    static let indigo = Color(hex: "#8B97FF")
    static let gray = Color(hex: "#8E8E93")

    static let cardRadius: CGFloat = 20
    static let fieldRadius: CGFloat = 12
    static let controlRadius: CGFloat = 10
    static let sheetRadius: CGFloat = 32
    static let screenPadding: CGFloat = 16

    /// Names of things: screens, classes, workouts. Condensed and slanted, like the wordmark.
    static func display(_ size: CGFloat) -> Font {
        .custom("FuryDisplay-HeavyItalic", size: size, relativeTo: .title)
    }

    /// Numbers to be read at a glance: records, timers, times, counts.
    static func metric(_ size: CGFloat) -> Font {
        .custom("FuryDisplay-Bold", fixedSize: size).monospacedDigit()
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

extension View {
    /// A raised plane: flat, with a hairline that catches the light.
    func plane(_ radius: CGFloat = FC.cardRadius) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return background(FC.bg2, in: shape).overlay(shape.strokeBorder(FC.separator, lineWidth: 1).allowsHitTesting(false))
    }
}

/// The standard grouped card.
struct FCard<Content: View>: View {
    var padding: CGFloat = 16
    var spacing: CGFloat = 12
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .plane()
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

/// A photograph fading into the surface below it where the words sit.
struct HeroBackdrop: View {
    let photo: StockPhoto
    var tint: Color = .clear
    /// What the picture fades into: the page, or the card it sits on.
    var base: Color = .black

    var body: some View {
        Photo(photo)
            .overlay {
                RadialGradient(colors: [tint.opacity(0.22), tint.opacity(0)], center: UnitPoint(x: 0.75, y: 0.25), startRadius: 0, endRadius: 280)
                LinearGradient(stops: [.init(color: .black.opacity(0.25), location: 0), .init(color: .clear, location: 0.3), .init(color: base.opacity(0.72), location: 0.72), .init(color: base, location: 1)],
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
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        let height: CGFloat = size == .large ? 50 : size == .medium ? 34 : 28
        let shape = RoundedRectangle(cornerRadius: size == .large ? 14 : FC.controlRadius, style: .continuous)
        let font: Font = size == .large ? .headline : size == .medium ? .subheadline.weight(.semibold) : .footnote.weight(.semibold)
        return configuration.label
            .font(font)
            .lineLimit(1)
            .padding(.horizontal, size == .large ? 24 : size == .medium ? 14 : 12)
            .frame(maxWidth: fullWidth && size == .large ? .infinity : nil, minHeight: height, maxHeight: height)
            .foregroundStyle(foreground)
            .background(background)
            .clipShape(shape)
            .overlay(kind == .outline ? shape.strokeBorder(Color.white.opacity(0.55), lineWidth: 1.5) : nil)
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(.snappy(duration: 0.15), value: configuration.isPressed)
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
        case .glass: GlassBackground(shape: Rectangle())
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
    /// Over a photo the tint alone is unreadable, so it gets a dark backing.
    var onPhoto = false

    var body: some View {
        HStack(spacing: 5) {
            if dot { Circle().fill(solid ? .black : color).frame(width: 6, height: 6) }
            if let systemImage { Image(systemName: systemImage).font(.system(size: 10, weight: .bold)) }
            Text(text).font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 8)
        .frame(height: 24)
        .foregroundStyle(solid ? .black : color)
        .background(solid ? color : color.opacity(0.18), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        .background(.black.opacity(onPhoto ? 0.72 : 0), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        .fixedSize()
    }
}

/// A track pill in the track's own colour.
struct TrackChip: View {
    let name: String?
    let hex: String?
    var onPhoto = false

    var body: some View {
        Chip(text: name ?? "Workout", color: Color(hex: hex), dot: true, onPhoto: onPhoto)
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
                    Text(eyebrow).font(.subheadline).foregroundStyle(FC.label2)
                }
                Text(title.uppercased()).font(FC.display(44)).lineLimit(1).minimumScaleFactor(0.6)
                    .accessibilityLabel(title).accessibilityAddTraits(.isHeader)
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
        Text(text).font(.title3.weight(.semibold)).padding(.horizontal, 4).accessibilityAddTraits(.isHeader)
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
            .font(.custom("FuryDisplay-HeavyItalic", fixedSize: size * 0.72))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(FC.redFill, in: RoundedRectangle(cornerRadius: size * 0.25, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct Wordmark: View {
    var size: CGFloat = 18

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.35) {
            Text("FURY CO.").font(.custom("FuryDisplay-HeavyItalic", fixedSize: size * 1.25))
            Text("ATHLETICS").font(.system(size: size * 0.5, weight: .bold)).tracking(size * 0.12).foregroundStyle(FC.red)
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
            .clipShape(RoundedRectangle(cornerRadius: FC.cardRadius, style: .continuous))
            .plane()
    }
}

struct ListRow: View {
    var systemImage: String?
    var iconColor: Color = FC.bg4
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
                    .frame(width: 30, height: 30)
                    .background(iconColor, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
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
            if !isLast { FC.separator.frame(height: 0.5).padding(.leading, systemImage == nil ? 16 : 58) }
        }
        .contentShape(Rectangle())
    }
}

// MARK: Controls and indicators

/// The segmented control from the design system.
struct PillSegmented: View {
    let options: [String]
    @Binding var selection: Int

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(options.enumerated()), id: \.offset) { index, option in
                Button {
                    withAnimation(.snappy(duration: 0.2)) { selection = index }
                } label: {
                    Text(option)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(index == selection ? .black : FC.label2)
                        .frame(maxWidth: .infinity, minHeight: 34)
                        .background(index == selection ? Color.white : .clear, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(index == selection ? .isSelected : [])
            }
        }
        .padding(3)
        .background(FC.fill, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
    }
}

/// One slanted mark per place, visit or session: the gym's own way of counting. `wide` marks share the
/// width they are given. Past the most that can be told apart, the marks become shares of the total.
struct Ticks: View {
    let filled: Int
    let total: Int
    var color: Color = .white.opacity(0.82)
    var height: CGFloat = 14
    var wide = false

    var body: some View {
        let shown = min(max(total, 1), wide ? 30 : 14)
        let on = Int((Double(filled) * Double(shown) / Double(max(total, 1))).rounded())
        Canvas { context, size in
            let gap: CGFloat = wide ? 4 : 2
            let slant = size.height * 0.25
            let width = (size.width - slant - gap * CGFloat(shown - 1)) / CGFloat(shown)
            for index in 0..<shown {
                let x = CGFloat(index) * (width + gap)
                var mark = Path()
                mark.addLines([CGPoint(x: x + slant, y: 0), CGPoint(x: x + slant + width, y: 0), CGPoint(x: x + width, y: size.height), CGPoint(x: x, y: size.height)])
                mark.closeSubpath()
                context.fill(mark, with: .color(index < on ? color : FC.fill))
            }
        }
        .frame(width: wide ? nil : CGFloat(shown) * 6 + height * 0.25, height: height)
        .accessibilityHidden(true)
    }
}

struct CapacityBar: View {
    let booked: Int
    let capacity: Int

    var body: some View {
        let full = booked >= capacity
        HStack(spacing: 8) {
            Ticks(filled: booked, total: capacity, color: full ? FC.orange : .white.opacity(0.82), height: 11)
            Text("\(booked)/\(capacity)").font(FC.metric(15)).foregroundStyle(full ? FC.orange : FC.label2).lineLimit(1).fixedSize()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(booked) of \(capacity) places taken")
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

/// A small trend line with a filled area and a dot on the latest value.
struct Sparkline: View {
    let values: [Double]
    var color: Color = FC.red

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
                    .fill(color.opacity(0.14))
                    Path { path in
                        path.move(to: points[0])
                        points.dropFirst().forEach { path.addLine(to: $0) }
                    }
                    .stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                }
                if let last = points.last {
                    Circle().fill(color).frame(width: 9, height: 9).overlay(Circle().stroke(.black, lineWidth: 2)).position(last)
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

    var body: some View {
        let peak = max(values.max() ?? 1, 1)
        HStack(alignment: .bottom, spacing: 6) {
            ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(value == 0 ? FC.fill : index == values.count - 1 ? .white : .white.opacity(0.3))
                    .frame(height: max(4, CGFloat(value) / CGFloat(peak) * 64))
                    .frame(maxWidth: .infinity)
            }
        }
        .frame(height: 64, alignment: .bottom)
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
        .background(FC.bg3, in: RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: FC.fieldRadius, style: .continuous).strokeBorder(FC.separator, lineWidth: 1).allowsHitTesting(false))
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
                Rectangle().fill(.ultraThinMaterial).overlay(FC.bg2.opacity(0.88))
            }
            .presentationDragIndicator(.visible)
    }
}
