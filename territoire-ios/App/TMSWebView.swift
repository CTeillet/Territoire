import Combine
import SwiftUI
import UIKit
import WebKit

/// What the TMS page asks of the app through the printer bridge.
@MainActor
protocol TMSWebHost: AnyObject {
    /// Reply sent back to the page, as a JavaScript object.
    func handle(_ command: PrinterBridgeCommand) async -> [String: Any]
}

/// The TMS site, signed in between launches. TMS pages stay here; other links open in their own app.
@MainActor
final class TMSWebModel: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate,
                         WKScriptMessageHandlerWithReply {
    @Published private(set) var hasLoaded = false
    @Published private(set) var failure: String?
    weak var host: TMSWebHost?

    let baseURL: URL
    let webView: WKWebView
    private var failedURL: URL?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private weak var popup: UIViewController?
    private let refreshControl = UIRefreshControl()
    private let refreshIndicator = UIActivityIndicatorView(style: .medium)
    private var refreshNavigation: WKNavigation?
    private var pullObservation: NSKeyValueObservation?

    private static let downloadsFolder = FileManager.default.temporaryDirectory
        .appendingPathComponent("Telechargements", isDirectory: true)

    override init() {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "TMSBaseURL") as? String,
              let url = URL(string: value), url.scheme == "https", url.host != nil else {
            fatalError("TMSBaseURL absent ou invalide dans Info.plist")
        }
        baseURL = url
        let configuration = WKWebViewConfiguration()
        // Persistent store: the session cookies survive app restarts, like in Safari.
        configuration.websiteDataStore = .default()
        // The territory map opens with window.open after a network request, without a user gesture.
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
        let contentController = WKUserContentController()
        configuration.userContentController = contentController
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        // The page prints through window.webkit.messageHandlers.tmsPrinter; absent in Safari.
        contentController.addScriptMessageHandler(self, contentWorld: .page, name: PrinterBridgeCommand.handlerName)
        // A long press on a link to a TMS page shows no preview nor menu; images and other links keep theirs.
        contentController.addUserScript(WKUserScript(
            source: Self.styleScript(WebPolicy.linkCalloutStyleSheet(base: url)),
            injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient))
        // Files shared during a previous launch are no longer needed.
        try? FileManager.default.removeItem(at: Self.downloadsFolder)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        installPullToRefresh()
        webView.load(URLRequest(url: baseURL))
    }

    func retry() {
        failure = nil
        webView.load(URLRequest(url: failedURL ?? webView.url ?? baseURL))
    }

    /// Adds the style sheet to the page, from the app's script world. React 19 skips unknown tags of <head> when it
    /// hydrates, and the element stays across the site's client-side navigations.
    private static func styleScript(_ css: String) -> String {
        let literal = (try? JSONSerialization.data(withJSONObject: css, options: .fragmentsAllowed))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
        return """
            (() => {
              const style = document.createElement("style");
              style.textContent = \(literal);
              (document.head || document.documentElement).appendChild(style);
            })();
            """
    }

    // MARK: Pull to refresh

    /// Pulling the page down reloads it, as in a native list. UIRefreshControl provides the gesture, its threshold and
    /// haptic feedback, and keeps the page lowered until the reload ends; its own spinner is made transparent. The page
    /// goes under the status bar (viewport-fit=cover), for which WebKit sets the scroll view's
    /// contentInsetAdjustmentBehavior to .never: UIKit would then draw its spinner from the top of the screen, under the
    /// Dynamic Island. The app's spinner sits just below the status bar, over the top of the page.
    private func installPullToRefresh() {
        let scrollView = webView.scrollView
        refreshControl.tintColor = .clear
        refreshControl.addTarget(self, action: #selector(pulledToRefresh), for: .valueChanged)
        scrollView.refreshControl = refreshControl
        // A page shorter than the screen can be pulled as well.
        scrollView.alwaysBounceVertical = true

        refreshIndicator.translatesAutoresizingMaskIntoConstraints = false
        refreshIndicator.hidesWhenStopped = false
        refreshIndicator.isUserInteractionEnabled = false
        refreshIndicator.alpha = 0
        webView.addSubview(refreshIndicator)
        NSLayoutConstraint.activate([
            refreshIndicator.centerXAnchor.constraint(equalTo: webView.centerXAnchor),
            refreshIndicator.centerYAnchor.constraint(equalTo: webView.safeAreaLayoutGuide.topAnchor, constant: 28),
        ])
        // UIKit scrolls on the main thread.
        pullObservation = scrollView.observe(\.contentOffset) { [weak self] _, _ in
            MainActor.assumeIsolated { () -> Void in self?.showPullProgress() }
        }
    }

    /// The spinner appears as the page is pulled down, like the ticks of the system one.
    private func showPullProgress() {
        guard !refreshControl.isRefreshing else { return }
        let scrollView = webView.scrollView
        let pulled = -(scrollView.contentOffset.y + scrollView.adjustedContentInset.top)
        let alpha = min(max((pulled - 16) / 64, 0), 1)
        if refreshIndicator.alpha != alpha { refreshIndicator.alpha = alpha }
    }

    @objc private func pulledToRefresh() {
        refreshIndicator.alpha = 1
        refreshIndicator.startAnimating()
        // No page yet (the first load failed): start from the home page.
        refreshNavigation = webView.url == nil ? webView.load(URLRequest(url: baseURL)) : webView.reload()
        if refreshNavigation == nil { endRefreshing() }
    }

    /// At the end of the reload, loaded or failed.
    private func endRefreshing(after navigation: WKNavigation?) {
        if navigation === refreshNavigation { endRefreshing() }
    }

    private func endRefreshing() {
        refreshNavigation = nil
        guard refreshControl.isRefreshing else { return }
        refreshIndicator.stopAnimating()
        refreshIndicator.alpha = 0
        refreshControl.endRefreshing()
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        switch WebPolicy.destination(of: url, base: baseURL) {
        case .tms where navigationAction.targetFrame == nil:
            // target="_blank" to a TMS page: the app has no tabs, it opens in place.
            self.webView.load(navigationAction.request)
            decisionHandler(.cancel)
        case .tms, .generated:
            decisionHandler(.allow)
        case .external where navigationAction.targetFrame?.isMainFrame == false:
            // A frame embedded in a TMS page stays in the page; only whole pages leave the app.
            decisionHandler(.allow)
        case .external:
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        case .blocked:
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let disposition = (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
        if !navigationResponse.canShowMIMEType || disposition?.lowercased().hasPrefix("attachment") == true {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === self.webView else { return }
        hasLoaded = true
        failure = nil
        failedURL = nil
        endRefreshing(after: navigation)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if webView === self.webView { endRefreshing(after: navigation) }
        showFailure(error, in: webView)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === self.webView { endRefreshing(after: navigation) }
        showFailure(error, in: webView)
    }

    private func showFailure(_ error: Error, in webView: WKWebView) {
        let error = error as NSError
        // Cancelled, or turned into a download or an external link: not a failure.
        guard webView === self.webView,
              !(error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled),
              !(error.domain == "WebKitErrorDomain" && error.code == 102) else { return }
        failedURL = error.userInfo[NSURLErrorFailingURLErrorKey] as? URL
        failure = error.localizedDescription
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS reclaimed the page's memory: reload rather than leave a blank screen.
        guard webView === self.webView else {
            closePopup()
            return
        }
        endRefreshing()
        if webView.url == nil { webView.load(URLRequest(url: baseURL)) } else { webView.reload() }
    }

    // MARK: Windows and dialogs

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let url = navigationAction.request.url ?? URL(string: "about:blank")!
        switch WebPolicy.destination(of: url, base: baseURL) {
        case .tms:
            self.webView.load(navigationAction.request)
        case .generated:
            // Same configuration as the opener: the new view can read the page's blob.
            return openPopup(configuration)
        case .external:
            UIApplication.shared.open(url)
        case .blocked:
            break
        }
        return nil
    }

    func webViewDidClose(_ webView: WKWebView) {
        if webView !== self.webView { closePopup() }
    }

    private func openPopup(_ configuration: WKWebViewConfiguration) -> WKWebView? {
        guard let presenter = presenter() else { return nil }
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.uiDelegate = self
        let controller = UIViewController()
        controller.view = view
        controller.navigationItem.rightBarButtonItem = UIBarButtonItem(
            systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.closePopup() })
        let navigation = UINavigationController(rootViewController: controller)
        presenter.present(navigation, animated: true)
        popup = navigation
        return view
    }

    private func closePopup() {
        popup?.dismiss(animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, otherwise: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text ?? "")
        })
        present(alert) { completionHandler(nil) }
    }

    // MARK: Printer bridge

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        // The TMS page itself only: not an embedded frame, a popup or another site.
        guard message.webView === webView, message.frameInfo.isMainFrame,
              WebPolicy.isTrustedOrigin(scheme: origin.protocol, host: origin.host, port: origin.port, base: baseURL),
              let host else {
            replyHandler(nil, "Demande refusée : elle ne vient pas de TMS.")
            return
        }
        let command: PrinterBridgeCommand
        do {
            command = try PrinterBridgeCommand(body: message.body)
        } catch {
            replyHandler(nil, error.localizedDescription)
            return
        }
        Task {
            let reply = await host.handle(command)
            replyHandler(reply, nil)
        }
    }

    // MARK: Downloads

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        // One folder per download: two files with the same name never overwrite each other.
        let folder = Self.downloadsFolder.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let file = folder.appendingPathComponent(WebPolicy.downloadFileName(suggestedFilename))
            downloads[ObjectIdentifier(download)] = file
            completionHandler(file)
        } catch {
            completionHandler(nil)
            showMessage("Téléchargement impossible : \(error.localizedDescription)")
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        // Enregistrer dans Fichiers, AirDrop, Design&Print 2…
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = webView
        present(sheet) {}
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard downloads.removeValue(forKey: ObjectIdentifier(download)) != nil else { return }
        showMessage("Téléchargement impossible : \(error.localizedDescription)")
    }

    // MARK: Presentation

    private func presenter() -> UIViewController? {
        var top = webView.window?.rootViewController
        while let presented = top?.presentedViewController, !presented.isBeingDismissed { top = presented }
        return top
    }

    private func present(_ controller: UIViewController, otherwise fallback: () -> Void) {
        if let presenter = presenter() {
            presenter.present(controller, animated: true)
        } else {
            fallback()
        }
    }

    private func showMessage(_ message: String) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert) {}
    }
}

struct TMSWebView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// TMS in full screen, with a way back when the site cannot be reached.
struct TMSRootView: View {
    @ObservedObject var web: TMSWebModel
    let openPrinter: () -> Void

    var body: some View {
        TMSWebView(webView: web.webView)
            // Edge to edge, like a native app: the page goes under the status bar and the home indicator. Its
            // viewport-fit=cover lets it place its bars with env(safe-area-inset-*); a page without it is still kept
            // clear of them by WebKit. WebKit also keeps the focused field above the keyboard.
            .ignoresSafeArea()
            .overlay {
                if let failure = web.failure {
                    unreachable(failure)
                } else if !web.hasLoaded {
                    ProgressView()
                }
            }
    }

    private func unreachable(_ message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "wifi.exclamationmark")
                .font(.largeTitle).foregroundStyle(.secondary)
            Text("TMS est injoignable").font(.headline)
            Text(message)
                .font(.callout).foregroundStyle(.secondary).multilineTextAlignment(.center)
            Button("Réessayer") { web.retry() }
                .buttonStyle(.borderedProminent)
            Button("Imprimante d'étiquettes") { openPrinter() }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemBackground))
    }
}
