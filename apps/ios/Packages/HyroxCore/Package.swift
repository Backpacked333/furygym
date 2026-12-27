// swift-tools-version: 5.9
import PackageDescription

// Models and rules shared by every screen of the Hyrox app. Foundation only, so the same
// tests run on Linux in CI and on macOS.
let package = Package(
    name: "HyroxCore",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "HyroxCore", targets: ["HyroxCore"])],
    targets: [
        .target(name: "HyroxCore"),
        .testTarget(name: "HyroxCoreTests", dependencies: ["HyroxCore"], resources: [.copy("Fixtures")]),
    ]
)
