import CoreImage.CIFilterBuiltins
import CryptoKit
import HyroxCore
import SwiftUI

/// The athlete's check-in code. It changes every 30 seconds, so a screenshot cannot be reused.
struct CheckInView: View {
    @Environment(AppModel.self) private var model
    @State private var secret: String?
    @State private var error: String?
    @State private var nextClass: ClassSession?
    @State private var checkedIn = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                ScreenHeader(
                    eyebrow: nextClass.map { "\($0.title) · \(DateText.time($0.startsAt, in: model.timeZone))" } ?? model.gym?.name,
                    title: "Check in"
                )
                .padding(.top, 8)

                TimelineView(.periodic(from: .now, by: 1)) { context in
                    VStack(spacing: 14) {
                        Group {
                            if checkedIn {
                                Image(systemName: "checkmark").font(.system(size: 110, weight: .bold)).foregroundStyle(FC.green)
                                    .transition(reduceMotion ? .opacity : .scale(scale: 0.5).combined(with: .opacity))
                            } else if let secret, let userID = model.backend.currentUserID,
                               let image = Self.qrImage(CheckInCode.payload(userID: userID, code: Self.code(secret: secret, at: context.date))) {
                                Image(uiImage: image).resizable().scaledToFit().padding(22)
                            } else if let error {
                                Text(error).font(.footnote).foregroundStyle(.black).multilineTextAlignment(.center).padding(24)
                            } else {
                                ProgressView().tint(.black)
                            }
                        }
                        .frame(width: 276, height: 276)
                        .background(.white, in: RoundedRectangle(cornerRadius: 36, style: .continuous))
                        .accessibilityLabel(checkedIn ? "Checked in" : "Your check-in code")

                        Text(model.profile?.fullName ?? "").font(.headline)
                        Text(checkedIn ? "You’re checked in. Have a good session." : "Hold to the front-desk scanner · new code in \(CheckInCode.secondsRemaining(at: context.date))s")
                            .font(.footnote).foregroundStyle(FC.label2).monospacedDigit()
                    }
                }

                milestoneCard
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 12)
        }
        .screenBackground()
        .withTabBar()
        .toolbar(.hidden, for: .navigationBar)
        .task(id: [model.revision, checkedIn ? 1 : 0]) { await load() }
        .task(id: model.tab == .checkIn) { await watchForCheckIn() }
    }

    private var milestoneCard: some View {
        let milestone = model.milestone
        return FCard {
            HStack {
                Label("\(milestone.target)-class milestone", systemImage: "medal.fill").font(.headline).foregroundStyle(.white)
                Spacer()
                Text("\(milestone.visits) / \(milestone.target)").font(.subheadline.weight(.semibold)).monospacedDigit()
            }
            GeometryReader { proxy in
                Capsule().fill(FC.fill).overlay(alignment: .leading) {
                    Capsule().fill(FC.yellow).frame(width: proxy.size.width * CGFloat(Double(milestone.visits) / Double(milestone.target)))
                }
            }
            .frame(height: 6)
            Text(model.gym?.milestoneReward.map { "\(milestone.remaining) more \(milestone.remaining == 1 ? "visit" : "visits") unlocks \($0)" }
                ?? "\(milestone.remaining) more \(milestone.remaining == 1 ? "visit" : "visits") to go")
                .font(.footnote).foregroundStyle(FC.label2)
        }
    }

    /// While the code is on screen, looks for the visit the front desk just recorded.
    private func watchForCheckIn() async {
        checkedIn = false
        guard model.tab == .checkIn, let before = try? await model.backend.attendance() else { return }
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled, let latest = try? await model.backend.attendance(), latest.visits > before.visits else { continue }
            Haptics.success()
            withAnimation(reduceMotion ? nil : .spring(duration: 0.5, bounce: 0.4)) { checkedIn = true }
            await model.refreshAccount()
            model.didChange()
            return
        }
    }

    private func load() async {
        do {
            if secret == nil { secret = try await model.backend.checkInSecret() }
            error = nil
        } catch {
            self.error = Backend.message(for: error)
        }
        let sessions = (try? await model.backend.classes(from: Date().addingTimeInterval(-1800), to: Date().addingTimeInterval(86_400))) ?? []
        // Replaced by a newer load, which has the answer.
        guard !Task.isCancelled else { return }
        // Once checked in, that class is no longer the next one, but it is the one to show.
        if !checkedIn {
            nextClass = sessions.first { $0.myBookingStatus == .booked }
        } else if let attended = sessions.last(where: { $0.myBookingStatus == .attended }) {
            // With two classes booked, the desk picks the nearest, which may not be the one shown so far.
            nextClass = attended
        }
    }

    /// First ten hex characters of HMAC-SHA256(secret, counter) — the same sum the server checks.
    static func code(secret: String, at date: Date) -> String {
        let key = SymmetricKey(data: Data(secret.utf8))
        let mac = HMAC<SHA256>.authenticationCode(for: Data(String(CheckInCode.counter(at: date)).utf8), using: key)
        return String(mac.map { String(format: "%02x", $0) }.joined().prefix(10))
    }

    /// The code drawn as on the design board: separate rounded dots and three rounded corner marks.
    static func qrImage(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage, let code = CIContext().createCGImage(output, from: output.extent) else { return nil }
        let width = code.width, height = code.height
        var pixels = [UInt8](repeating: 255, count: width * height)
        let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                                          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            context.draw(code, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        let dark = { (x: Int, y: Int) in pixels[y * width + x] < 128 }
        // The corner marks touch three edges, so the first dark row and column are where the code starts.
        guard drawn, let top = (0..<height).first(where: { y in (0..<width).contains { dark($0, y) } }),
              let left = (0..<width).first(where: { x in (0..<height).contains { dark(x, $0) } })
        else { return nil }
        let count = width - 2 * left
        guard count >= 21, top + count <= height else { return nil }

        let size: CGFloat = 20
        let side = CGFloat(count) * size
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { _ in
            UIColor.black.setFill()
            let corners = [(0, 0), (count - 7, 0), (0, count - 7)]
            for y in 0..<count {
                for x in 0..<count where dark(left + x, top + y) && !corners.contains(where: { x >= $0.0 && x < $0.0 + 7 && y >= $0.1 && y < $0.1 + 7 }) {
                    let dot = CGRect(x: CGFloat(x) * size, y: CGFloat(y) * size, width: size, height: size).insetBy(dx: 0.8, dy: 0.8)
                    UIBezierPath(roundedRect: dot, cornerRadius: size * 0.3).fill()
                }
            }
            for (x, y) in corners {
                let mark = CGRect(x: CGFloat(x) * size, y: CGFloat(y) * size, width: 7 * size, height: 7 * size)
                let ring = UIBezierPath(roundedRect: mark, cornerRadius: size * 1.9)
                ring.append(UIBezierPath(roundedRect: mark.insetBy(dx: size, dy: size), cornerRadius: size * 1.1))
                ring.usesEvenOddFillRule = true
                ring.fill()
                UIBezierPath(roundedRect: mark.insetBy(dx: 2 * size, dy: 2 * size), cornerRadius: size * 0.7).fill()
            }
        }
    }
}
