import Network
import XCTest

/// Walks through the real app as Alex, a member, and films it. Not a check of the product: that is
/// HyroxTests. Run by .github/workflows/demo.yml against the made-up gym in demo/data.sql.
///
/// The tests run in this order on one simulator, and each carries on from what the last one did.
final class Films: XCTestCase {
    @MainActor private var app: XCUIApplication { XCUIApplication(bundleIdentifier: "com.hyroxgym.athletics") }
    @MainActor private var phone: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }
    private var folder: URL { URL(fileURLWithPath: ProcessInfo.processInfo.environment["DEMO_OUT"] ?? NSTemporaryDirectory(), isDirectory: true) }

    // MARK: The films

    @MainActor func test01SignInAndToday() {
        open(signedIn: false)
        shot("01-welcome")
        film("01-sign-in-and-today") {
            tap(front("Sign in"))
            type("alex@hyrox.test", in: app.textFields["Email"])
            type("HyroxDemo123!", in: app.secureTextFields["Password"])
            shot("02-sign-in")
            tap(front("Sign in"))
            need(app.buttons["Profile"], 40)
            pause(2.5)
            shot("03-today")
            scroll(0.4)
            pause(1.5)
            shot("04-today-more")
            scroll(-0.4)
        }
    }

    @MainActor func test02BookAClass() {
        open()
        film("02-book-a-class") {
            tab("Classes")
            pause(2)
            shot("05-classes")
            if app.buttons["Engine"].exists {
                app.buttons["Engine"].tap()
                pause(1.5)
            }
            reach(button("Noon Engine")).tap()
            need(app.buttons["Reserve spot"])
            pause(2)
            shot("06-class")
            tap(app.buttons["Reserve spot"])
            need(app.buttons["Confirm reservation"])
            pause(1.5)
            shot("07-reserve")
            tap(app.buttons["Confirm reservation"])
            allowNotifications()
            need(app.buttons["Cancel booking"], 30)
            pause(1.5)
            shot("08-booked")
            tap(app.buttons["Back"])
            pause(1)
            tab("Today")
            pause(2)
            shot("09-today-with-class")
        }
    }

    @MainActor func test03APlaceOpens() {
        open()
        film("03-a-place-opens") {
            tab("Classes")
            pause(1.5)
            reach(button("Selection Work")).tap()
            tap(app.buttons["Join waitlist"])
            pause(1.5)
            shot("10-join-waitlist")
            tap(front("Join waitlist"))
            allowNotifications(3)
            need(button("Leave waitlist"), 30)
            pause(1.5)
            shot("11-on-the-waitlist")
            notice("place", shot: "12-a-place-opened")
            need(app.buttons["Cancel booking"], 30)
            pause(2.5)
            shot("13-place-confirmed")
        }
    }

    @MainActor func test04LiveWorkout() {
        open()
        film("04-live-workout") {
            pause(1)
            reach(button("Squat Day")).tap()
            need(app.buttons["Start workout"])
            pause(1.5)
            shot("14-workout")
            scroll(0.35)
            pause(1.5)
            tap(app.buttons["Start workout"])
            allowNotifications(2)
            need(app.buttons["Complete set 1"])
            pause(2)
            shot("15-live-set")
            reach(app.buttons["Complete set 1"]).tap()
            pause(3)
            shot("16-rest-timer")
            tap(app.buttons["Skip rest"])
            for set in 2...4 {
                reach(app.buttons["Complete set \(set)"]).tap()
                pause(1)
                // The rest timer goes on in the Dynamic Island while the athlete is in another app.
                if set == 3 {
                    XCUIDevice.shared.press(.home)
                    pause(3)
                    shot("18-dynamic-island")
                    app.activate()
                    pause(1.5)
                }
                tap(app.buttons["Skip rest"])
            }
            // Five pounds more than Alex has ever done for five.
            type("245", in: reach(app.textFields["Set 5 load"]))
            type("5", in: app.textFields["Set 5 reps"])
            hideKeyboard()
            reach(app.buttons["Complete set 5"]).tap()
            pause(1.5)
            shot("17-last-set")
            tap(button("Next: Pull-up"))
            pause(1.2)
            for (set, reps) in ["12", "10"].enumerated() {
                type(reps, in: reach(app.textFields["Set \(set + 1) reps"]))
                hideKeyboard()
                reach(app.buttons["Complete set \(set + 1)"]).tap()
                pause(1)
                if app.buttons["Skip rest"].exists { app.buttons["Skip rest"].tap() }
            }
            shot("19-second-block")
            tap(button("Next: 8-Minute AMRAP"))
            pause(1)
            tap(app.buttons["Start clock"])
            pause(20) // ten seconds to get ready, then the clock itself
            shot("20-amrap-clock")
            tap(app.buttons["Stop"])
            type("142", in: reach(app.textFields["Reps"]), orSkip: true)
            hideKeyboard()
            pause(1)
            tap(app.buttons["Finish workout"])
            need(button("Finish & save"))
            pause(1.5)
            shot("21-check-results")
            scroll(0.45)
            pause(1)
            scroll(0.45)
            shot("22-session-notes")
            tap(button("Finish & save"))
            need(app.buttons["View progress"], 30)
            shot("23-new-record")
            pause(4)
            shot("24-workout-complete")
            tap(app.buttons["View progress"])
            pause(2.5)
        }
    }

    @MainActor func test05CoachReplies() {
        open()
        film("05-coach-replies") {
            notice("reply", shot: "25-coach-replied")
            need(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'last set moved well'")).firstMatch, 30)
            pause(3)
            shot("26-reply")
        }
    }

    @MainActor func test06Progress() {
        open()
        film("06-progress") {
            tab("Progress")
            pause(2.5)
            shot("27-records")
            // The workout on the Today tab names the lift too, further into its label.
            reach(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Back Squat'")).firstMatch).tap()
            pause(2.5)
            shot("28-lift-history")
            if app.buttons["6M"].exists { app.buttons["6M"].tap() }
            pause(1.5)
            tap(app.buttons["Back"])
            pause(0.8)
            tap(app.buttons["Benchmarks"])
            pause(2)
            shot("29-benchmarks")
            tap(app.buttons["History"])
            pause(2)
            shot("30-history")
            scroll(0.4)
            pause(1)
        }
    }

    @MainActor func test07TrainingCalendar() {
        open()
        film("07-training-calendar") {
            tab("Train")
            pause(2)
            shot("31-training-week")
            scroll(0.4)
            pause(1)
            scroll(-0.4)
            tap(app.buttons["Month"])
            pause(2)
            shot("32-training-month")
            tap(app.buttons["List"])
            pause(2)
            shot("33-training-list")
            tab("Today")
            pause(1)
            reach(button("Selection Prep")).tap()
            pause(2.5)
            shot("34-program-plan")
            scroll(0.45)
            pause(2)
            shot("35-program-weeks")
        }
    }

    @MainActor func test08OnlinePrograms() {
        open()
        film("08-online-programs") {
            tap(app.buttons["Profile"])
            pause(1.5)
            reach(button("Train anywhere")).tap()
            pause(2.5)
            shot("36-programs")
            scroll(0.3)
            pause(1)
            reach(button("Engine Builder")).tap()
            pause(2.5)
            shot("37-program")
            scroll(0.4)
            pause(1.5)
            // The app only sells programs where the App Store allows a link to the web.
            if app.buttons["Choose start date"].waitForExistence(timeout: 3) {
                app.buttons["Choose start date"].tap()
                pause(2)
                shot("38-start-date")
                tap(app.buttons["Continue"])
                pause(2)
                shot("39-confirm-program")
            }
        }
    }

    @MainActor func test09CheckIn() {
        open()
        film("09-check-in") {
            tap(front("Check in"))
            need(app.descendants(matching: .any)["Your check-in code"].firstMatch)
            pause(3)
            shot("40-check-in")
            call("/stage?do=scan")
            need(app.descendants(matching: .any)["Checked in"].firstMatch, 25)
            pause(2.5)
            shot("41-checked-in")
        }
    }

    @MainActor func test10ProfileAndMembership() {
        open()
        film("10-profile-and-membership") {
            tap(app.buttons["Profile"])
            pause(2)
            shot("42-profile")
            tap(app.buttons["Manage membership"])
            pause(2)
            shot("43-membership")
            reach(button("Freeze membership")).tap()
            pause(2)
            shot("44-freeze")
            app.swipeDown(velocity: .fast)
            pause(1.2)
            tap(app.buttons["Back"])
            pause(0.8)
            reach(button("Purchase history")).tap()
            pause(2)
            shot("45-purchases")
            tap(app.buttons["Back"])
            pause(0.8)
            tap(app.buttons["Settings"])
            pause(2)
            shot("46-settings")
            scroll(0.5)
            pause(1.5)
            shot("47-notifications")
        }
    }

    // Named to run between 10 and 11, which signs Alex out.
    @MainActor func test10bHyroxHub() {
        open()
        film("13-hyrox-hub") {
            reach(app.buttons["hyrox-hub"]).tap()
            pause(2.5)
            shot("60-hub")
            scroll(0.5)
            pause(2)
            shot("61-hub-more")
            scroll(-0.5)
            pause(1)
            tap(app.buttons["Back"])
            tap(front("Classes"))
            tap(app.buttons["Search classes"])
            type("engine", in: app.textFields["Class, coach or track"])
            pause(2)
            shot("62-class-search")
        }
    }

    @MainActor func test10cAppleHealth() {
        call("/stage?do=logged")
        let watch = XCUIApplication(bundleIdentifier: "com.hyroxgym.watchdata")
        watch.launch()
        allowHealth(watch)
        XCTAssertTrue(watch.staticTexts["Saved"].waitForExistence(timeout: 30), "Apple Health was not filled")
        watch.terminate()
        open()
        film("14-apple-health") {
            reach(button("Squat Day")).tap()
            need(button("Edit your log"))
            pause(1)
            _ = reach(app.buttons["Connect Apple Health"])
            pause(1.5)
            shot("63-connect-apple-health")
            tap(app.buttons["Connect Apple Health"])
            allowHealth(app, shot: "64-apple-health-access")
            _ = reach(app.staticTexts["Strength training"])
            pause(2.5)
            shot("65-heart-rate")
            let add = app.switches.matching(NSPredicate(format: "label CONTAINS 'Add heart rate'")).firstMatch
            _ = reach(add)
            pause(0.8)
            add.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
            pause(0.8)
            type("Finally! 245 for five.", in: field("Say something about it"))
            pause(0.8)
            let share = front("Share")
            clearOfKeyboard(share)
            shot("66-share-workout")
            tap(share)
            need(app.staticTexts["Shared with the gym"], 30)
            hideKeyboard()
            pause(2)
            shot("67-shared")
        }
        XCTAssertFalse(app.buttons["Connect Apple Health"].exists)
        tap(app.buttons["Back"])
        tap(app.buttons["Profile"])
        tap(app.buttons["Settings"])
        _ = reach(app.switches["Connect Apple Health"])
        pause(1)
        shot("68-apple-health-settings")
    }

    @MainActor func test10dCommunity() {
        open()
        film("15-community") {
            reach(app.buttons["community"]).tap()
            let fives = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'High-five'"))
            need(fives.firstMatch, 30)
            pause(2.5)
            shot("69-community")
            scroll(0.4)
            pause(1.2)
            // Not Alex's own, which is the first.
            reach(fives.element(boundBy: 1)).tap()
            pause(1.5)
            shot("70-high-five")
            scroll(0.4)
            pause(1.2)
            scroll(-0.4)
            tap(reach(app.buttons.matching(NSPredicate(format: "label ENDSWITH ' comments'")).element(boundBy: 1)))
            let answer = field("Add a comment")
            need(answer)
            pause(2)
            shot("71-comments")
            type("That last set was all heart.", in: answer)
            tap(app.buttons["Send comment"])
            need(app.staticTexts["That last set was all heart."], 30)
            hideKeyboard()
            pause(1.5)
            scroll(0.4)
            pause(1)
            shot("72-commented")
            tap(app.buttons["Back"])
            tap(app.buttons["Community settings"])
            need(app.staticTexts["Community settings"])
            pause(2)
            shot("73-community-settings")
        }
    }

    @MainActor func test10eLeaderboard() {
        call("/stage?do=logged")
        open()
        film("16-leaderboard") {
            reach(button("Squat Day")).tap()
            need(button("Edit your log"))
            pause(1)
            tap(reach(button("Leaderboard")))
            need(app.buttons["Scaled"].firstMatch)
            pause(2.5)
            shot("74-leaderboard")
            tap(front("Scaled"))
            pause(2)
            shot("75-leaderboard-scaled")
            tap(front("Rx"))
            pause(1)
        }
    }

    @MainActor func test11JoinTheGym() {
        open()
        tap(app.buttons["Profile"])
        tap(app.buttons["Settings"])
        reach(button("Sign out")).tap()
        need(app.buttons["Join the gym"])
        film("11-join-the-gym") {
            pause(1)
            tap(app.buttons["Join the gym"])
            type("Taylor Reed", in: app.textFields["Full name"])
            type("taylor@example.com", in: app.textFields["Email"])
            type("StrongEngine26", in: app.secureTextFields["Password (8+ characters)"])
            shot("48-create-account")
            tap(app.buttons["Create account"])
            need(app.buttons["Continue"], 40)
            // iOS offers to keep the new password, on top of the app.
            let later = [phone, app].map { $0.buttons["Not Now"] }
            let end = Date().addingTimeInterval(8)
            while !later.contains(where: \.exists), Date() < end { pause(0.3) }
            later.first(where: \.exists)?.tap()
            pause(2)
            shot("49-choose-membership")
            tap(app.buttons["Continue"])
            need(button("Liability"))
            pause(1)
            tap(button("Liability"))
            pause(2)
            shot("50-read-waiver")
            app.swipeDown(velocity: .fast)
            pause(1.2)
            shot("51-sign-waiver")
            tap(app.buttons["Agree & sign"])
            need(app.buttons["Continue to payment"], 30)
            pause(2)
            shot("52-checkout")
        }
        // Stripe's own page comes here. This is what the athlete sees once it has confirmed the payment.
        call("/stage?do=paid")
        film("12-first-day") {
            call("/stage?do=open&url=hyroxgym%3A%2F%2Fcheckout%2Fsuccess")
            if phone.buttons["Open"].waitForExistence(timeout: 4) { phone.buttons["Open"].tap() }
            if app.alerts.buttons["OK"].waitForExistence(timeout: 10) {
                pause(1.5)
                app.alerts.buttons["OK"].tap()
            }
            need(app.staticTexts["Book your first class"], 30)
            pause(2)
            shot("53-you-are-in")
            tap(app.buttons["Done"])
            pause(3)
            shot("54-first-day")
        }
    }

    // MARK: Around them

    /// Opens the app, signed in as Alex unless told otherwise.
    @MainActor private func open(signedIn: Bool = true) {
        continueAfterFailure = false
        app.launch()
        let welcome = app.staticTexts["Already a member?"], home = app.buttons["Profile"]
        let end = Date().addingTimeInterval(60)
        while !welcome.exists, !home.exists, Date() < end { pause(0.3) }
        if signedIn, welcome.exists {
            tap(front("Sign in"))
            type("alex@hyrox.test", in: app.textFields["Email"])
            type("HyroxDemo123!", in: app.secureTextFields["Password"])
            // On a simulator that has just started, a tap can get lost.
            for _ in 0..<3 where !home.exists {
                front("Sign in").tap()
                if home.waitForExistence(timeout: 15) { break }
            }
        }
        need(signedIn ? home : welcome, 40)
        pause(1.5)
    }

    /// Records the phone's screen while the scene plays. The recorder is `simctl` on the Mac outside.
    @MainActor private func film(_ name: String, _ scene: () -> Void) {
        call("/film?name=\(name)")
        pause(1)
        scene()
        pause(1.5)
        call("/film")
    }

    /// Leaves the app, lets something happen at the gym, and opens the notification it causes.
    @MainActor private func notice(_ event: String, shot name: String) {
        XCUIDevice.shared.press(.home)
        pause(2)
        call("/stage?do=\(event)")
        // On GitHub's Mac it takes the simulator ten to twenty seconds to show it.
        let views = phone.descendants(matching: .any)
        let banner = views.matching(NSPredicate(format: "identifier == 'NotificationShortLookView' OR label CONTAINS 'You’re in' OR label CONTAINS 'Your coach replied'")).firstMatch
        let end = Date().addingTimeInterval(45)
        while !banner.exists, Date() < end { pause(0.2) }
        pause(0.8)
        shot(name)
        phone.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.1)).tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "The notification did not open the app")
    }

    @MainActor private func allowNotifications(_ seconds: Double = 8) {
        let allow = phone.buttons["Allow"]
        guard allow.waitForExistence(timeout: seconds) else { return }
        pause(1)
        allow.tap()
    }

    /// Answers Apple's own page about what an app may read and save, wherever this iOS shows it.
    @MainActor private func allowHealth(_ asking: XCUIApplication, shot name: String? = nil, line: UInt = #line) {
        let places = [asking, XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService"), phone]
        func find(_ label: String, _ seconds: Double) -> XCUIElement? {
            let end = Date().addingTimeInterval(seconds)
            repeat {
                for place in places where place.state != .notRunning {
                    let found = place.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label))
                    if let match = found.allElementsBoundByIndex.last(where: { $0.isHittable }) { return match }
                }
                pause(0.3)
            } while Date() < end
            return nil
        }
        if let all = find("Turn On All", 20) {
            pause(1)
            all.tap()
            pause(1.5)
            if let name { shot(name) }
            if let allow = find("Allow", 5) {
                allow.tap()
                return pause(1.5)
            }
        }
        shot("stopped-at-line-\(line)")
        let seen = places.filter { $0.state != .notRunning }.map { $0.debugDescription }.joined(separator: "\n\n")
        try? seen.write(to: folder.appendingPathComponent("stopped-at-line-\(line).txt"), atomically: true, encoding: .utf8)
        XCTFail("Apple Health did not ask", line: line)
    }

    /// A text field that grows with its text, which iOS counts as a text view.
    @MainActor private func field(_ prompt: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "(elementType == %lu OR elementType == %lu) AND (placeholderValue BEGINSWITH %@ OR label BEGINSWITH %@ OR value BEGINSWITH %@)",
                                                             XCUIElement.ElementType.textField.rawValue, XCUIElement.ElementType.textView.rawValue, prompt, prompt, prompt)).firstMatch
    }

    /// Moves the page up by its upper half, which the keyboard does not cover.
    @MainActor private func clearOfKeyboard(_ element: XCUIElement) {
        let keyboard = app.keyboards.firstMatch
        for _ in 0..<5 where keyboard.exists && element.frame.maxY > keyboard.frame.minY - 120 {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.42))
            from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 0, dy: -140)), withVelocity: 500, thenHoldForDuration: 0.1)
            pause(0.4)
        }
    }

    @MainActor private func tab(_ name: String) { tap(front(name)) }

    @MainActor private func button(_ text: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Of several buttons with the same name, the one on top: in a sheet, or in the tab bar.
    @MainActor private func front(_ name: String) -> XCUIElement {
        let all = app.buttons.matching(NSPredicate(format: "label == %@", name))
        need(all.firstMatch)
        return all.allElementsBoundByIndex.last { $0.isHittable } ?? all.firstMatch
    }

    @MainActor private func tap(_ element: XCUIElement, line: UInt = #line) {
        need(element, line: line).tap()
        pause(0.6)
    }

    /// Scrolls until the element is clear of the bars at the top and bottom.
    @MainActor private func reach(_ element: XCUIElement, line: UInt = #line) -> XCUIElement {
        let found = need(element, line: line)
        let height = app.frame.height
        for _ in 0..<8 {
            let middle = found.frame.midY
            if middle > height * 0.74 { scroll(0.25) } else if middle < height * 0.13 { scroll(-0.25) } else { break }
            if abs(found.frame.midY - middle) < 2 { break } // the end of the page
        }
        return found
    }

    @MainActor private func type(_ text: String, in field: XCUIElement, orSkip: Bool = false, line: UInt = #line) {
        need(field, line: line)
        // A tap can miss while the page is still moving.
        for _ in 0..<4 {
            field.tap()
            pause(0.5)
            if focused(field) { break }
        }
        // Typing without the keyboard would end the film.
        if orSkip, !focused(field) { return print("FILM: could not type \(text), line \(line)") }
        field.typeText(text)
        pause(0.4)
    }

    @MainActor private func focused(_ field: XCUIElement) -> Bool { (field.value(forKey: "hasKeyboardFocus") as? Bool) == true }

    @MainActor private func hideKeyboard() {
        guard app.keyboards.firstMatch.exists else { return }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35))
            .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.97)))
        pause(0.8)
    }

    /// Moves the page by a part of the screen, as a thumb would.
    @MainActor private func scroll(_ part: Double) {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: part > 0 ? 0.7 : 0.3))
        let to = from.withOffset(CGVector(dx: 0, dy: -part * app.frame.height))
        from.press(forDuration: 0.05, thenDragTo: to, withVelocity: 600, thenHoldForDuration: 0.1)
        pause(0.4)
    }

    /// Waits for something to be on screen. If it never is, saves what was, since nobody is watching.
    @MainActor @discardableResult
    private func need(_ element: XCUIElement, _ seconds: Double = 20, line: UInt = #line) -> XCUIElement {
        if element.exists || element.waitForExistence(timeout: seconds) { return element }
        shot("stopped-at-line-\(line)")
        try? app.debugDescription.write(to: folder.appendingPathComponent("stopped-at-line-\(line).txt"), atomically: true, encoding: .utf8)
        XCTFail("Not on screen: \(element)", line: line)
        return element
    }

    @MainActor private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent("\(name).png"))
    }

    private func pause(_ seconds: Double) { RunLoop.current.run(until: Date().addingTimeInterval(seconds)) }

    /// Asks the demo backend for something and waits until it is done.
    private func call(_ path: String, line: UInt = #line) {
        final class Answer: @unchecked Sendable { var text = "" }
        let answer = Answer()
        let done = DispatchSemaphore(value: 0)
        let connection = NWConnection(host: "127.0.0.1", port: 54321, using: .tcp)
        connection.start(queue: DispatchQueue(label: "demo"))
        connection.send(content: Data("GET \(path) HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n".utf8), completion: .contentProcessed { _ in })
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { data, _, _, _ in
            answer.text = String(decoding: data ?? Data(), as: UTF8.self)
            done.signal()
        }
        let waited = done.wait(timeout: .now() + 60)
        connection.cancel()
        XCTAssertTrue(waited == .success && answer.text.hasPrefix("HTTP/1.1 200"), "\(path): \(answer.text)", line: line)
    }
}
