import Foundation
import XCTest
@testable import PrinterProtocol

final class WebPolicyTests: XCTestCase {
    private let base = URL(string: "https://tms.cteillet.fr")!

    private func destination(_ value: String) -> WebDestination {
        WebPolicy.destination(of: URL(string: value)!, base: base)
    }

    func testKeepsOnlyTheTMSOriginInsideTheApp() {
        XCTAssertEqual(destination("https://tms.cteillet.fr/territoires/12?vue=carte"), .tms)
        XCTAssertEqual(destination("https://TMS.cteillet.fr:443/login"), .tms)
        XCTAssertEqual(destination("https://tms.cteillet.fr.example.com/"), .external)
        XCTAssertEqual(destination("https://tms.cteillet.fr:8443/"), .external)
        XCTAssertEqual(destination("http://tms.cteillet.fr/"), .external)
    }

    func testHandsRoutesAndContactsOverToIOS() {
        XCTAssertEqual(destination("https://www.google.com/maps/dir/?api=1&destination=48.8,2.3"), .external)
        XCTAssertEqual(destination("https://maps.apple.com/?daddr=48.8,2.3"), .external)
        XCTAssertEqual(destination("https://waze.com/ul?ll=48.8,2.3&navigate=yes"), .external)
        XCTAssertEqual(destination("tel:+33123456789"), .external)
        XCTAssertEqual(destination("mailto:contact@example.com"), .external)
    }

    func testKeepsGeneratedContent() {
        XCTAssertEqual(destination("blob:https://tms.cteillet.fr/5f0c8f2e-8f47-4a39-9a43-2a3f6e1f0c1d"), .generated)
        XCTAssertEqual(destination("about:blank"), .generated)
        XCTAssertEqual(destination("data:text/plain,etiquette"), .generated)
    }

    func testBlocksEverythingElse() {
        XCTAssertEqual(destination("blob:https://example.com/5f0c8f2e-8f47-4a39-9a43-2a3f6e1f0c1d"), .blocked)
        XCTAssertEqual(destination("javascript:alert(1)"), .blocked)
        XCTAssertEqual(destination("file:///etc/hosts"), .blocked)
        XCTAssertEqual(destination("autre-app://ouvrir"), .blocked)
        // The former TMS Impression links: the page now prints through the bridge
        XCTAssertEqual(destination("tmsprint://print?v=1"), .blocked)
    }

    func testTrustsOnlyTheTMSOriginForThePrinterBridge() {
        XCTAssertTrue(WebPolicy.isTrustedOrigin(scheme: "https", host: "tms.cteillet.fr", port: 0, base: base))
        XCTAssertTrue(WebPolicy.isTrustedOrigin(scheme: "https", host: "TMS.cteillet.fr", port: 443, base: base))
        XCTAssertFalse(WebPolicy.isTrustedOrigin(scheme: "http", host: "tms.cteillet.fr", port: 0, base: base))
        XCTAssertFalse(WebPolicy.isTrustedOrigin(scheme: "https", host: "tms.cteillet.fr", port: 8443, base: base))
        XCTAssertFalse(WebPolicy.isTrustedOrigin(scheme: "https", host: "example.com", port: 0, base: base))
        XCTAssertFalse(WebPolicy.isTrustedOrigin(scheme: "", host: "", port: 0, base: base))
    }

    func testLinksToTMSPagesLoseTheirLongPressMenu() {
        // As Next.js writes them, then the absolute forms of the TMS origin
        for href in ["/", "/territoires/12?vue=carte", "/personnes/3#attributions", "#letter-A", "?onglet=carte",
                     "https://tms.cteillet.fr", "https://tms.cteillet.fr/m/5f0c8f2e", "HTTPS://TMS.cteillet.fr/login",
                     "https://tms.cteillet.fr?x=1", "https://tms.cteillet.fr#haut"] {
            XCTAssertFalse(WebPolicy.keepsLinkMenu(href: href, base: base), href)
        }
    }

    func testImagesRoutesAndOtherSitesKeepTheirLongPressMenu() {
        for href in ["https://www.google.com/maps/dir/?api=1&destination=48.8,2.3", "https://maps.apple.com/?daddr=48.8,2.3",
                     "https://waze.com/ul?ll=48.8,2.3&navigate=yes", "tel:+33123456789", "mailto:contact@example.com",
                     "//example.com/page", "https://tms.cteillet.fr.example.com/", "https://tms.cteillet.fr:8443/",
                     "http://tms.cteillet.fr/", "blob:https://tms.cteillet.fr/5f0c8f2e", ""] {
            XCTAssertTrue(WebPolicy.keepsLinkMenu(href: href, base: base), href)
        }
    }

    func testLinkStyleSheetTargetsOnlyTMSLinks() {
        XCTAssertEqual(WebPolicy.linkCalloutStyleSheet(base: base), """
            a[href^="/"]:not([href^="//"]),
            a[href^="#"],
            a[href^="?"],
            a[href="https://tms.cteillet.fr" i],
            a[href^="https://tms.cteillet.fr/" i],
            a[href^="https://tms.cteillet.fr?" i],
            a[href^="https://tms.cteillet.fr#" i] {
              -webkit-touch-callout: none;
              -webkit-user-select: none;
              user-select: none;
            }

            """)
    }

    func testLinkStyleSheetKeepsANonDefaultPort() {
        let local = URL(string: "http://LOCALHOST:3000/")!
        XCTAssertTrue(WebPolicy.linkCalloutStyleSheet(base: local).contains(#"a[href^="http://localhost:3000/" i]"#))
        XCTAssertFalse(WebPolicy.keepsLinkMenu(href: "http://localhost:3000/territoires", base: local))
        XCTAssertTrue(WebPolicy.keepsLinkMenu(href: "http://localhost/territoires", base: local))
        XCTAssertTrue(WebPolicy.keepsLinkMenu(href: "http://localhost:30001/", base: local))
    }

    func testDownloadNamesStayInTheirFolder() {
        XCTAssertEqual(WebPolicy.downloadFileName("Statistiques_Campagne_2026-11-03.xlsx"), "Statistiques_Campagne_2026-11-03.xlsx")
        XCTAssertEqual(WebPolicy.downloadFileName("../../etiquette.lbx"), "etiquette.lbx")
        XCTAssertEqual(WebPolicy.downloadFileName("a\\b:c.txt"), "c.txt")
        XCTAssertEqual(WebPolicy.downloadFileName(".."), "fichier")
        XCTAssertEqual(WebPolicy.downloadFileName("  "), "fichier")
    }
}
