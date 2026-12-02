import Foundation

/// Where a web view URL goes. Only the TMS origin is displayed as a page inside the app.
enum WebDestination: Equatable {
    /// Page of the TMS site.
    case tms
    /// Content made by a TMS page (blob, data, about:blank): shown or downloaded in place.
    case generated
    /// Other site or app (Safari, Plans, Waze, Téléphone, Mail…), handed over to iOS.
    case external
    /// Never opened (file, javascript, unknown apps, blobs of another site).
    case blocked
}

enum WebPolicy {
    private static let externalSchemes: Set<String> = ["http", "https", "tel", "mailto", "sms", "maps"]

    static func destination(of url: URL, base: URL) -> WebDestination {
        guard let scheme = url.scheme?.lowercased() else { return .blocked }
        switch scheme {
        case "about", "data":
            return .generated
        case "blob":
            // blob:https://tms.example/<uuid> belongs to the page that created it
            guard let inner = URL(string: String(url.absoluteString.dropFirst("blob:".count))) else { return .blocked }
            return isSameOrigin(inner, base) ? .generated : .blocked
        default:
            if isSameOrigin(url, base) { return .tms }
            return externalSchemes.contains(scheme) ? .external : .blocked
        }
    }

    static func isSameOrigin(_ url: URL, _ base: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
              scheme == base.scheme?.lowercased(),
              let host = url.host?.lowercased(), host == base.host?.lowercased() else { return false }
        return effectivePort(url) == effectivePort(base)
    }

    /// Origin of a frame as WebKit reports it, where port 0 is the default port of the scheme.
    static func isTrustedOrigin(scheme: String, host: String, port: Int, base: URL) -> Bool {
        guard let baseScheme = base.scheme?.lowercased(), ["http", "https"].contains(baseScheme),
              scheme.lowercased() == baseScheme,
              let baseHost = base.host?.lowercased(), host.lowercased() == baseHost else { return false }
        let defaultPort = baseScheme == "https" ? 443 : 80
        return (port == 0 ? defaultPort : port) == (base.port ?? defaultPort)
    }

    private static func effectivePort(_ url: URL) -> Int? {
        url.port ?? (url.scheme?.lowercased() == "https" ? 443 : 80)
    }

    /// Last path component only: a page cannot choose where the file is written.
    static func downloadFileName(_ suggested: String) -> String {
        let name = suggested.split(whereSeparator: { "/\\:".contains($0) }).last.map(String.init) ?? ""
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines.union(.controlCharacters))
        return trimmed.isEmpty || trimmed.allSatisfy({ $0 == "." }) ? "fichier" : String(trimmed.prefix(120))
    }

    // MARK: Long press on links

    /// CSS added to the TMS pages of the app. A long press on a link to a TMS page shows neither WebKit's preview of
    /// the page nor its menu, and does not select the link's text, like a row of a native app. Images (saving the
    /// territory card) and links that leave TMS (routes, phone numbers, e-mail addresses) keep their menu.
    ///
    /// WebKit reads -webkit-touch-callout before it builds any menu. Swift alone cannot do it: passing nil to the
    /// completion handler of webView(_:contextMenuConfigurationForElement:completionHandler:), though documented as
    /// "no menu", makes WebKit fall back to its default menu and preview for http(s) links (DataDetectors), and
    /// allowsLinkPreview = false removes the menu of images as well.
    static func linkCalloutStyleSheet(base: URL) -> String {
        let selectors = internalLinkRules(base: base).map(\.selector).joined(separator: ",\n")
        return selectors + " {\n  -webkit-touch-callout: none;\n  -webkit-user-select: none;\n  user-select: none;\n}\n"
    }

    /// Whether a link keeps its long-press menu in the app, from its href as written in the page: the rule of
    /// linkCalloutStyleSheet, which works on the attribute and not on the resolved URL. TMS links are paths
    /// ("/territoires/12", as Next.js writes them), anchors and queries of the page, and URLs of the TMS origin.
    static func keepsLinkMenu(href: String, base: URL) -> Bool {
        !internalLinkRules(base: base).contains { $0.matches(href) }
    }

    private struct LinkRule {
        let selector: String
        let matches: (String) -> Bool
    }

    private static func internalLinkRules(base: URL) -> [LinkRule] {
        var rules = [
            // "//host/path" is a link to another site written without its scheme.
            LinkRule(selector: #"a[href^="/"]:not([href^="//"])"#) { $0.hasPrefix("/") && !$0.hasPrefix("//") },
            LinkRule(selector: ##"a[href^="#"]"##) { $0.hasPrefix("#") },
            LinkRule(selector: #"a[href^="?"]"#) { $0.hasPrefix("?") },
        ]
        guard let origin = webOrigin(of: base) else { return rules }
        // The i flag: scheme and host ignore case. The separator after the origin leaves out
        // https://tms.example.org.other.example and the other ports.
        rules.append(LinkRule(selector: "a[href=\(cssString(origin)) i]") { $0.lowercased() == origin })
        for separator in ["/", "?", "#"] {
            let prefix = origin + separator
            rules.append(LinkRule(selector: "a[href^=\(cssString(prefix)) i]") { $0.lowercased().hasPrefix(prefix) })
        }
        return rules
    }

    /// "https://tms.example.org", with ":port" when it is not the scheme's default; nil without http(s) and a host.
    private static func webOrigin(of url: URL) -> String? {
        guard let scheme = url.scheme?.lowercased(), ["http", "https"].contains(scheme),
              let host = url.host?.lowercased(), !host.isEmpty else { return nil }
        let defaultPort = scheme == "https" ? 443 : 80
        guard let port = url.port, port != defaultPort else { return "\(scheme)://\(host)" }
        return "\(scheme)://\(host):\(port)"
    }

    private static func cssString(_ value: String) -> String {
        "\"" + value.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }
}
