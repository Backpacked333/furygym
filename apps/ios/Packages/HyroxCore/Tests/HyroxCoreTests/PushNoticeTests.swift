import HyroxCore
import XCTest

final class PushNoticeTests: XCTestCase {
    private let id = UUID(uuidString: "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed")!

    func testReadsWhatTheServerSends() throws {
        // The shape apps/web/tests/push.test.ts expects of the server.
        let json = """
        {"aps":{"alert":{"title":"Class cancelled","body":"CrossFit, Tue, Dec 29 at 6:00 AM."},"sound":"default","content-available":1},"kind":"cancelled","id":"1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed"}
        """
        let info = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
        XCTAssertEqual(PushNotice(userInfo: info), PushNotice(kind: .cancelled, id: id))
        XCTAssertEqual(PushNotice(userInfo: ["kind": "waitlist", "id": id.uuidString]), PushNotice(kind: .waitlist, id: id))
        XCTAssertEqual(PushNotice(userInfo: ["kind": "reply", "id": id.uuidString]), PushNotice(kind: .reply, id: id))
    }

    func testIgnoresThePhonesOwnNotificationsAndAnythingUnknown() {
        XCTAssertNil(PushNotice(userInfo: [:]))
        XCTAssertNil(PushNotice(userInfo: ["kind": "birthday", "id": id.uuidString]))
        XCTAssertNil(PushNotice(userInfo: ["kind": "reply", "id": "not-an-id"]))
        XCTAssertNil(PushNotice(userInfo: ["kind": "reply"]))
    }

    func testPreferencesDecodeFromTheAccount() throws {
        let rows = try JSONCoding.decoder().decode([PushPreferences].self, from: Data(#"[{"push_waitlist":true,"push_cancelled":false,"push_replies":true}]"#.utf8))
        XCTAssertEqual(rows, [PushPreferences(pushCancelled: false)])
    }
}
