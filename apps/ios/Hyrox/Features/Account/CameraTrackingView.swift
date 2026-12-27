import HyroxCore
import SwiftUI
import UIKit

/// Camera tracking, from Profile: what it is, the gym's own wording, and the athlete's choice.
///
/// Nothing here is assumed. The athlete reads what they are agreeing to, says they are an adult,
/// and types their name; stopping deletes what the cameras noted.
struct CameraTrackingView: View {
    @Environment(AppModel.self) private var model
    @State private var reload = 0

    var body: some View {
        AsyncContent(reloadKey: reload, load: load) { status in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if status.tracking {
                        CameraTrackingSettings(status: status) { changed() }
                    } else if status.canOffer {
                        CameraTrackingOffer(status: status, agreed: { changed() })
                    } else {
                        FCard {
                            Text("Not available").font(.headline)
                            Text("Camera tracking is not switched on at this gym.").font(.subheadline).foregroundStyle(FC.label2)
                        }
                    }
                }
                .padding(16)
            }
            .screenBackground()
        }
        .fcNavigation(title: "Camera tracking")
    }

    private func changed() {
        reload += 1
        model.didChange()
    }

    private func load() async throws -> VisionStatus {
        guard let gym = model.gym?.id, let status = try await model.backend.myVision(gymID: gym) else {
            return VisionStatus(enabled: false, retentionDays: 0)
        }
        return status
    }
}

/// The offer, in the join flow: the same wording, with a way past it.
struct CameraTrackingStep: View {
    let status: VisionStatus
    let done: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                ScreenHeader(eyebrow: "Optional", title: "Camera tracking")
                CameraTrackingOffer(status: status, agreed: done, skip: done)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
    }
}

/// What the cameras do, the gym's wording, and the three things that make an agreement:
/// being an adult, a typed name, and a tap. The name is not filled in for them: typing it is the act.
struct CameraTrackingOffer: View {
    @Environment(AppModel.self) private var model
    let status: VisionStatus
    let agreed: () -> Void
    /// Set where the athlete is being asked, rather than having come looking.
    var skip: (() -> Void)?

    @State private var adult = false
    @State private var name = ""
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Cameras on the gym floor can note your workout for you: the exercise, your reps, the weight on the bar and how long you rest. Afterwards you choose what goes in your log.")
                .font(.subheadline)
                .padding(.horizontal, 4)
            CameraTrackingFacts(retentionDays: status.retentionDays)
            if let policy = status.policies.tracking { VisionPolicyCard(policy: policy) }

            FCard {
                Toggle("I am 18 or older", isOn: $adult).tint(FC.red)
            }
            ListHeader(text: "Signature")
            VisionSignatureCard(name: $name)
            ErrorText(message: error)

            Button(saving ? "Saving…" : "Agree") { Task { await agree() } }
                .buttonStyle(.fcFilled)
                .disabled(!adult || name.trimmingCharacters(in: .whitespaces).count < 2 || saving)
            if let skip {
                Button("Not now") { skip() }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(FC.label2)
                    .frame(maxWidth: .infinity, minHeight: 34)
                Text("You can switch it on later in Profile.").font(.footnote).foregroundStyle(FC.label3).frame(maxWidth: .infinity)
            }
        }
    }

    private func agree() async {
        guard let gym = model.gym?.id else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            try await model.backend.giveVisionConsent(gymID: gym, kind: .tracking, signedName: name.trimmingCharacters(in: .whitespaces), adult: adult)
            Haptics.success()
            agreed()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}

/// For someone who has agreed: where things stand, the optional photo, and the way out.
struct CameraTrackingSettings: View {
    @Environment(AppModel.self) private var model
    let status: VisionStatus
    let changed: () -> Void

    @State private var faceName = ""
    @State private var working = false
    @State private var error: String?
    @State private var photoNote: String?
    @State private var takingPhoto = false
    @State private var confirmStop = false
    @State private var confirmStopFace = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            FCard {
                HStack {
                    Eyebrow(text: "Camera tracking", color: FC.green)
                    Spacer()
                    Chip(text: "On", color: FC.green, systemImage: "checkmark")
                }
                Text(status.enabled
                    ? "Scan in at the front desk and the cameras start noting your workout. Afterwards, open your workout log to see what they noted and choose what to keep."
                    : "The gym has switched its cameras off for now. Your agreement is still on file until you stop it below.")
                    .font(.subheadline)
            }
            CameraTrackingFacts(retentionDays: status.retentionDays)

            if status.face || status.policies.face != nil {
                ListHeader(text: "Recognize me (optional)").padding(.top, 6)
                Text("Optional. With a photo of your face, the cameras can find you by themselves after you scan in, so you do not have to say where you are. The photo is used for nothing else, and it is deleted when you stop.")
                    .font(.subheadline)
                    .padding(.horizontal, 4)
                if status.face {
                    photoCard
                } else if let policy = status.policies.face {
                    VisionPolicyCard(policy: policy)
                    VisionSignatureCard(name: $faceName)
                    Button(working ? "Saving…" : "Agree to the photo") { Task { await agreeToFace() } }
                        .buttonStyle(.fc(.gray))
                        .disabled(faceName.trimmingCharacters(in: .whitespaces).count < 2 || working)
                }
            }

            ErrorText(message: error)

            ListGroup {
                Button { confirmStop = true } label: {
                    ListRow(title: "Stop and delete", titleColor: FC.red, showChevron: false, isLast: true)
                }
                .buttonStyle(.plain)
                .disabled(working)
            }
            .padding(.top, 6)
            Text("Stops camera tracking and deletes everything the cameras noted about you, and your photo with it. Workouts you already saved stay in your log.")
                .font(.footnote).foregroundStyle(FC.label2).padding(.horizontal, 16)
        }
        .confirmationDialog("Stop camera tracking?", isPresented: $confirmStop, titleVisibility: .visible) {
            Button("Stop and delete", role: .destructive) { Task { await withdraw(.tracking) } }
            Button("Keep it on", role: .cancel) {}
        } message: {
            Text("Everything the cameras noted about you is deleted, and your photo with it. This cannot be undone.")
        }
        .confirmationDialog("Delete your photo?", isPresented: $confirmStopFace, titleVisibility: .visible) {
            Button("Stop and delete photo", role: .destructive) { Task { await withdraw(.face) } }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("The cameras stop recognizing you from a photo and the photo is deleted. Camera tracking stays on: you say where you are instead.")
        }
        .fullScreenCover(isPresented: $takingPhoto) {
            CameraPicker { image in
                takingPhoto = false
                if let image { Task { await send(image) } }
            }
            .ignoresSafeArea()
        }
    }

    private var photoCard: some View {
        FCard {
            HStack(spacing: 10) {
                Image(systemName: status.hasPhoto ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(status.hasPhoto ? FC.green : FC.label3)
                Text(status.hasPhoto ? "Your photo is on file." : "No photo yet.").font(.headline)
            }
            Text("Face the camera in good light, without a cap or sunglasses. Only your face needs to be in the picture.")
                .font(.footnote).foregroundStyle(FC.label2)
            if let photoNote { Text(photoNote).font(.footnote).foregroundStyle(FC.green) }
            HStack(spacing: 10) {
                Button(working ? "Sending…" : status.hasPhoto ? "Retake photo" : "Take photo") { takePhoto() }
                    .buttonStyle(.fc(.filled, size: .medium, fullWidth: false))
                    .disabled(working)
                Button("Stop and delete photo") { confirmStopFace = true }
                    .buttonStyle(.fc(.destructive, size: .medium, fullWidth: false))
                    .disabled(working)
            }
        }
    }

    private func takePhoto() {
        error = nil
        photoNote = nil
        guard CameraPicker.isAvailable else {
            error = "This device has no camera to take the photo with."
            return
        }
        takingPhoto = true
    }

    private func send(_ image: UIImage) async {
        guard let jpeg = FacePhoto.jpeg(from: image) else {
            error = "That photo could not be prepared. Take it again."
            return
        }
        working = true
        defer { working = false }
        do {
            try await model.backend.uploadVisionFace(jpeg: jpeg)
            Haptics.success()
            photoNote = "Photo saved."
            changed()
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func agreeToFace() async {
        guard let gym = model.gym?.id else { return }
        working = true
        error = nil
        defer { working = false }
        do {
            // Only an adult can have agreed to tracking, and this is asked of no one else.
            try await model.backend.giveVisionConsent(gymID: gym, kind: .face, signedName: faceName.trimmingCharacters(in: .whitespaces), adult: true)
            changed()
        } catch {
            self.error = Backend.message(for: error)
        }
    }

    private func withdraw(_ kind: VisionConsentKind) async {
        guard let gym = model.gym?.id else { return }
        working = true
        error = nil
        photoNote = nil
        defer { working = false }
        do {
            try await model.backend.withdrawVisionConsent(gymID: gym, kind: kind)
            changed()
        } catch {
            self.error = Backend.message(for: error)
        }
    }
}

// MARK: Pieces

/// The four things worth knowing before agreeing, in the app's own plain words. The gym's wording
/// is shown beside these, never replaced by them.
struct CameraTrackingFacts: View {
    let retentionDays: Int

    var body: some View {
        FCard(spacing: 14) {
            fact("eye.fill", "Only you see what the cameras noted.")
            fact("video.slash.fill", "No video is kept. The cameras write down numbers, not pictures.")
            fact("calendar", retentionDays > 0
                ? "What they noted is deleted after \(retentionDays) \(retentionDays == 1 ? "day" : "days")."
                : "What they noted is deleted after a short time set by the gym.")
            fact("hand.raised.fill", "It is optional. Nothing about your membership changes either way, and you can stop at any time.")
        }
    }

    private func fact(_ systemImage: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(FC.label2)
                .frame(width: 24)
            Text(text).font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

/// The gym's published wording, in full. The page scrolls, so all of it is read on the way to the button.
struct VisionPolicyCard: View {
    let policy: VisionPolicy

    var body: some View {
        FCard {
            Eyebrow(text: "What you are agreeing to")
            Text(policy.title).font(.headline)
            Text(policy.body).font(.subheadline).foregroundStyle(FC.label2).fixedSize(horizontal: false, vertical: true)
            Text("Version \(policy.version)").font(.caption).foregroundStyle(FC.label3)
        }
    }
}

/// A typed name as a signature, the way waivers are signed.
struct VisionSignatureCard: View {
    @Environment(AppModel.self) private var model
    @Binding var name: String

    var body: some View {
        FCard {
            TextField("Type your full legal name", text: $name)
                .textContentType(.name)
                .font(.title3.italic())
            FC.separator.frame(height: 0.5)
            Text("\(name.isEmpty ? "Your name" : name) · \(DateText.date(Date(), in: model.timeZone))")
                .font(.footnote).foregroundStyle(FC.label2)
        }
    }
}

// MARK: The photo

/// The system camera, facing the athlete, for one picture.
struct CameraPicker: UIViewControllerRepresentable {
    /// Called with the picture, or nil when the athlete backed out.
    let onImage: (UIImage?) -> Void

    /// False in the simulator and on a device whose camera is restricted.
    static var isAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    func makeCoordinator() -> Coordinator { Coordinator(onImage: onImage) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        if UIImagePickerController.isCameraDeviceAvailable(.front) { picker.cameraDevice = .front }
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onImage: (UIImage?) -> Void

        init(onImage: @escaping (UIImage?) -> Void) {
            self.onImage = onImage
        }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            onImage(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            onImage(nil)
        }
    }
}

/// Makes a picture small before it leaves the phone: enough to recognise a face, no more.
enum FacePhoto {
    static let longestSide: CGFloat = 720
    /// The website refuses anything over 400 KB. This stays well under.
    static let byteLimit = 300_000

    /// An upright JPEG with nothing attached to it: redrawing drops where and when it was taken.
    static func jpeg(from image: UIImage) -> Data? {
        let longest = max(image.size.width, image.size.height)
        guard longest > 0 else { return nil }
        let scale = min(1, longestSide / longest)
        let size = CGSize(width: max((image.size.width * scale).rounded(), 1), height: max((image.size.height * scale).rounded(), 1))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let small = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        let qualities: [CGFloat] = [0.8, 0.65, 0.5, 0.35]
        for quality in qualities {
            if let data = small.jpegData(compressionQuality: quality), data.count <= byteLimit { return data }
        }
        return nil
    }
}
