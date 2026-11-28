import AppKit
import Foundation

final class TaskGraphMenuController: NSObject, NSApplicationDelegate {
  private var statusItem: NSStatusItem!
  private var pollTimer: Timer?
  private var serverProcess: Process?
  private var isRunning = false
  private var isBusy = false

  private var projectDir: String = ""
  private var bunPath: String = ""
  private var port: String = "4321"

  private let outLogPath = "/tmp/taskgraph.out.log"
  private let errLogPath = "/tmp/taskgraph.err.log"

  private var healthURL: URL { URL(string: "http://127.0.0.1:\(port)/health")! }
  private var webURL: URL { URL(string: "http://127.0.0.1:\(port)")! }
  private var graphiqlURL: URL { URL(string: "http://127.0.0.1:\(port)/graphql")! }

  private var statusMenuItem: NSMenuItem!
  private var startMenuItem: NSMenuItem!
  private var stopMenuItem: NSMenuItem!
  private var restartMenuItem: NSMenuItem!
  private var openUIMenuItem: NSMenuItem!

  func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.setActivationPolicy(.accessory)
    loadConfiguration()

    statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    buildMenu()
    updateUI(running: false)

    // Clicking TaskGraph.app starts the server if it is not already running
    checkHealth { [weak self] running in
      guard let self else { return }
      self.updateUI(running: running)
      if !running {
        self.startServer()
      }
    }

    pollTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
      self?.refreshStatus()
    }
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if !isRunning && !isBusy {
      startServer()
    } else {
      statusItem.button?.performClick(nil)
    }
    return true
  }

  func applicationWillTerminate(_ notification: Notification) {
    pollTimer?.invalidate()
    if let proc = serverProcess, proc.isRunning {
      proc.terminate()
      proc.waitUntilExit()
    }
  }

  private func loadConfiguration() {
    let processEnv = ProcessInfo.processInfo.environment
    let plistProjectDir = Bundle.main.object(forInfoDictionaryKey: "TaskGraphProjectDir") as? String
    let plistBunPath = Bundle.main.object(forInfoDictionaryKey: "TaskGraphBunPath") as? String
    let plistPort = Bundle.main.object(forInfoDictionaryKey: "TaskGraphPort") as? String

    // Determine initial projectDir to locate <projectDir>/.env
    let homeConfigEnv = parseDotEnv(
      filePath: (NSHomeDirectory() as NSString).appendingPathComponent(".config/taskgraph/.env")
    )

    let candidateDir =
      nonEmpty(processEnv["TASKGRAPH_PROJECT_DIR"])
      ?? nonEmpty(homeConfigEnv["TASKGRAPH_PROJECT_DIR"])
      ?? nonEmpty(plistProjectDir)
      ?? FileManager.default.currentDirectoryPath

    let expandedDir = (candidateDir as NSString).expandingTildeInPath
    let projectEnv = parseDotEnv(
      filePath: (expandedDir as NSString).appendingPathComponent(".env")
    )

    let finalDir =
      nonEmpty(processEnv["TASKGRAPH_PROJECT_DIR"])
      ?? nonEmpty(projectEnv["TASKGRAPH_PROJECT_DIR"])
      ?? nonEmpty(homeConfigEnv["TASKGRAPH_PROJECT_DIR"])
      ?? expandedDir
    projectDir = (finalDir as NSString).expandingTildeInPath

    port =
      nonEmpty(processEnv["PORT"])
      ?? nonEmpty(projectEnv["PORT"])
      ?? nonEmpty(homeConfigEnv["PORT"])
      ?? nonEmpty(plistPort)
      ?? "4321"

    let configuredBun =
      nonEmpty(processEnv["TASKGRAPH_BUN_PATH"])
      ?? nonEmpty(projectEnv["TASKGRAPH_BUN_PATH"])
      ?? nonEmpty(homeConfigEnv["TASKGRAPH_BUN_PATH"])
      ?? nonEmpty(plistBunPath)

    bunPath = resolveBunExecutable(preferred: configuredBun)
  }

  private func resolveBunExecutable(preferred: String?) -> String {
    var candidates: [String] = []
    if let preferred, !preferred.isEmpty {
      candidates.append((preferred as NSString).expandingTildeInPath)
    }
    candidates.append(contentsOf: [
      "/opt/homebrew/bin/bun",
      "/usr/local/bin/bun",
      (NSHomeDirectory() as NSString).appendingPathComponent(".bun/bin/bun"),
    ])
    for path in candidates where FileManager.default.isExecutableFile(atPath: path) {
      return path
    }
    return preferred ?? "bun"
  }

  private func nonEmpty(_ value: String?) -> String? {
    guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines),
          !trimmed.isEmpty else {
      return nil
    }
    return trimmed
  }

  private func parseDotEnv(filePath: String) -> [String: String] {
    guard let content = try? String(contentsOfFile: filePath, encoding: .utf8) else {
      return [:]
    }
    var dict: [String: String] = [:]
    for rawLine in content.components(separatedBy: .newlines) {
      let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
      if line.isEmpty || line.hasPrefix("#") { continue }
      let cleaned = line.hasPrefix("export ") ? String(line.dropFirst(7)) : line
      guard let eqIdx = cleaned.firstIndex(of: "=") else { continue }
      let key = String(cleaned[..<eqIdx]).trimmingCharacters(in: .whitespaces)
      var val = String(cleaned[cleaned.index(after: eqIdx)...]).trimmingCharacters(in: .whitespaces)
      if (val.hasPrefix("\"") && val.hasSuffix("\"")) || (val.hasPrefix("'") && val.hasSuffix("'")) {
        if val.count >= 2 {
          val = String(val.dropFirst().dropLast())
        }
      }
      if !key.isEmpty {
        dict[key] = val
      }
    }
    return dict
  }

  private func buildMenu() {
    let menu = NSMenu()

    statusMenuItem = NSMenuItem(title: "TaskGraph: Checking...", action: nil, keyEquivalent: "")
    statusMenuItem.isEnabled = false
    menu.addItem(statusMenuItem)

    menu.addItem(.separator())

    startMenuItem = NSMenuItem(title: "Start Server", action: #selector(handleStart), keyEquivalent: "s")
    startMenuItem.target = self
    menu.addItem(startMenuItem)

    stopMenuItem = NSMenuItem(title: "Stop Server", action: #selector(handleStop), keyEquivalent: "x")
    stopMenuItem.target = self
    menu.addItem(stopMenuItem)

    restartMenuItem = NSMenuItem(title: "Restart Server", action: #selector(handleRestart), keyEquivalent: "r")
    restartMenuItem.target = self
    menu.addItem(restartMenuItem)

    menu.addItem(.separator())

    openUIMenuItem = NSMenuItem(title: "Open Web UI (127.0.0.1:\(port))", action: #selector(handleOpenUI), keyEquivalent: "o")
    openUIMenuItem.target = self
    menu.addItem(openUIMenuItem)

    let graphiqlItem = NSMenuItem(title: "Open GraphiQL Explorer", action: #selector(handleOpenGraphiQL), keyEquivalent: "g")
    graphiqlItem.target = self
    menu.addItem(graphiqlItem)

    let logsItem = NSMenuItem(title: "View Error Log", action: #selector(handleOpenLogs), keyEquivalent: "l")
    logsItem.target = self
    menu.addItem(logsItem)

    menu.addItem(.separator())

    let quitItem = NSMenuItem(title: "Quit TaskGraph", action: #selector(handleQuit), keyEquivalent: "q")
    quitItem.target = self
    menu.addItem(quitItem)

    statusItem.menu = menu
  }

  private func updateUI(running: Bool) {
    isRunning = running

    if let button = statusItem.button {
      let symbolName = running ? "checkmark.circle.fill" : "pause.circle"
      let config = NSImage.SymbolConfiguration(pointSize: 13, weight: .semibold)
      if let img = NSImage(systemSymbolName: symbolName, accessibilityDescription: "TaskGraph")?.withSymbolConfiguration(config) {
        if running {
          let tinted = img.withSymbolConfiguration(
            NSImage.SymbolConfiguration(paletteColors: [.systemGreen])
          )
          button.image = tinted ?? img
        } else {
          img.isTemplate = true
          button.image = img
        }
      }
      button.imagePosition = .imageLeading
      if isBusy {
        button.title = " TaskGraph…"
      } else {
        button.title = running ? " TaskGraph: Running" : " TaskGraph: Stopped"
      }
    }

    if isBusy {
      statusMenuItem.title = "Status: Working…"
    } else {
      statusMenuItem.title = running
        ? "Status: Running (http://127.0.0.1:\(port))"
        : "Status: Stopped"
    }

    startMenuItem.isEnabled = !running && !isBusy
    stopMenuItem.isEnabled = running && !isBusy
    restartMenuItem.isEnabled = running && !isBusy
    openUIMenuItem.isEnabled = running
  }

  private func refreshStatus() {
    checkHealth { [weak self] running in
      self?.updateUI(running: running)
    }
  }

  private func checkHealth(completion: @escaping (Bool) -> Void) {
    var req = URLRequest(url: healthURL)
    req.timeoutInterval = 1.2
    URLSession.shared.dataTask(with: req) { data, response, _ in
      var ok = false
      if let http = response as? HTTPURLResponse, http.statusCode == 200,
         let data = data,
         let str = String(data: data, encoding: .utf8),
         str.contains("\"ok\":true") {
        ok = true
      }
      DispatchQueue.main.async {
        completion(ok)
      }
    }.resume()
  }

  @objc private func handleStart() {
    loadConfiguration()
    startServer()
  }

  @objc private func handleStop() {
    stopServer()
  }

  @objc private func handleRestart() {
    guard !isBusy else { return }
    loadConfiguration()
    isBusy = true
    updateUI(running: isRunning)
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      guard let self else { return }
      self.terminateRunningServer()
      self.waitForHealth(targetRunning: false)
      self.spawnServerProcess()
      self.waitForHealth(targetRunning: true)
      DispatchQueue.main.async {
        self.isBusy = false
        self.refreshStatus()
      }
    }
  }

  @objc private func handleOpenUI() {
    NSWorkspace.shared.open(webURL)
  }

  @objc private func handleOpenGraphiQL() {
    NSWorkspace.shared.open(graphiqlURL)
  }

  @objc private func handleOpenLogs() {
    if !FileManager.default.fileExists(atPath: errLogPath) {
      FileManager.default.createFile(atPath: errLogPath, contents: Data())
    }
    NSWorkspace.shared.open(URL(fileURLWithPath: errLogPath))
  }

  @objc private func handleQuit() {
    NSApp.terminate(nil)
  }

  private func startServer() {
    guard !isBusy else { return }
    isBusy = true
    updateUI(running: isRunning)

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      guard let self else { return }
      self.spawnServerProcess()
      self.waitForHealth(targetRunning: true)
      DispatchQueue.main.async {
        self.isBusy = false
        self.refreshStatus()
      }
    }
  }

  private func stopServer() {
    guard !isBusy else { return }
    isBusy = true
    updateUI(running: isRunning)

    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      guard let self else { return }
      self.terminateRunningServer()
      self.waitForHealth(targetRunning: false)
      DispatchQueue.main.async {
        self.isBusy = false
        self.refreshStatus()
      }
    }
  }

  private func spawnServerProcess() {
    if let proc = serverProcess, proc.isRunning {
      return
    }

    guard FileManager.default.fileExists(atPath: projectDir) else {
      try? "Configured projectDir does not exist: \(projectDir)\n".write(
        toFile: errLogPath,
        atomically: true,
        encoding: .utf8
      )
      return
    }

    FileManager.default.createFile(atPath: outLogPath, contents: Data())
    FileManager.default.createFile(atPath: errLogPath, contents: Data())

    let proc = Process()
    proc.executableURL = URL(fileURLWithPath: bunPath)
    proc.arguments = ["run", "start"]
    proc.currentDirectoryURL = URL(fileURLWithPath: projectDir)

    var env = ProcessInfo.processInfo.environment
    let existingPath = env["PATH"] ?? "/usr/bin:/bin"
    let bunDir = (NSHomeDirectory() as NSString).appendingPathComponent(".bun/bin")
    env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:\(bunDir):\(existingPath)"
    env["PORT"] = port
    proc.environment = env

    if let outHandle = FileHandle(forWritingAtPath: outLogPath) {
      proc.standardOutput = outHandle
    }
    if let errHandle = FileHandle(forWritingAtPath: errLogPath) {
      proc.standardError = errHandle
    }

    proc.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async {
        self?.serverProcess = nil
        self?.refreshStatus()
      }
    }

    do {
      try proc.run()
      serverProcess = proc
    } catch {
      try? "Failed to launch \(bunPath) in \(projectDir): \(error)\n".write(
        toFile: errLogPath,
        atomically: true,
        encoding: .utf8
      )
    }
  }

  private func terminateRunningServer() {
    if let proc = serverProcess {
      if proc.isRunning {
        proc.terminate()
        proc.waitUntilExit()
      }
      serverProcess = nil
    }

    // Also terminate any server process listening on the configured port
    let pidOutput = captureShell("/usr/sbin/lsof", ["-ti", "tcp:\(port)"])
    for line in pidOutput.split(separator: "\n") {
      let pidStr = line.trimmingCharacters(in: .whitespacesAndNewlines)
      if !pidStr.isEmpty {
        _ = runShell("/bin/kill", ["-TERM", pidStr])
      }
    }
  }

  private func waitForHealth(targetRunning: Bool) {
    for _ in 0..<25 {
      let sem = DispatchSemaphore(value: 0)
      var current = !targetRunning
      checkHealth { ok in
        current = ok
        sem.signal()
      }
      _ = sem.wait(timeout: .now() + 1.5)
      if current == targetRunning {
        return
      }
      Thread.sleep(forTimeInterval: 0.2)
    }
  }

  private func runShell(_ launchPath: String, _ arguments: [String]) -> Int32 {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: launchPath)
    task.arguments = arguments
    task.standardOutput = Pipe()
    task.standardError = Pipe()
    do {
      try task.run()
      task.waitUntilExit()
      return task.terminationStatus
    } catch {
      return -1
    }
  }

  private func captureShell(_ launchPath: String, _ arguments: [String]) -> String {
    let task = Process()
    let pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: launchPath)
    task.arguments = arguments
    task.standardOutput = pipe
    task.standardError = Pipe()
    do {
      try task.run()
      task.waitUntilExit()
      let data = pipe.fileHandleForReading.readDataToEndOfFile()
      return String(data: data, encoding: .utf8) ?? ""
    } catch {
      return ""
    }
  }
}

let app = NSApplication.shared
let controller = TaskGraphMenuController()
app.delegate = controller
app.run()
