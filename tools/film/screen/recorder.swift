// Records one application's window off the screen, from outside the page, at the screen's own rate. H.265 by the chip's video encoder.
//   state                         tells whether the screen is awake and unlocked and leave is given; asks for nothing
//   record PID OUT SECONDS [MBIT] records what that program shows on the main screen
//   encode OUT W H TIMES [MBIT]   the same writer fed with 420v pictures from stdin at the given times (a test; no screen)
//   cost W H RATE SECONDS RAW OUT [MBIT]  the same writer fed from a few pictures in memory at the true rate (a test; no screen)
import AVFoundation
import CoreGraphics
import Foundation
import IOKit.pwr_mgt
import ScreenCaptureKit
import VideoToolbox

func say(_ x: [String: Any]) { print(String(data: try! JSONSerialization.data(withJSONObject: x, options: [.sortedKeys]), encoding: .utf8)!); fflush(stdout) }
func fail(_ text: String, _ code: Int32 = 1) -> Never { say(["failed": text]); exit(code) }
let hostClock = CMClockGetHostTimeClock()
func seconds(mach: UInt64) -> Double { CMClockMakeHostTimeFromSystemUnits(mach).seconds }

func state() -> [String: Any] {
  let session = CGSessionCopyCurrentDictionary() as? [String: Any] ?? [:], d = CGMainDisplayID(), mode = CGDisplayCopyDisplayMode(d)
  return ["leave": CGPreflightScreenCaptureAccess(), "asleep": CGDisplayIsAsleep(d) != 0, "locked": session["CGSSessionScreenIsLocked"] as? Bool ?? false,
          "onConsole": session["kCGSSessionOnConsoleKey"] as? Bool ?? false, "width": mode?.pixelWidth ?? 0, "height": mode?.pixelHeight ?? 0, "rate": mode?.refreshRate ?? 0]
}

final class Film {
  let writer: AVAssetWriter, input: AVAssetWriterInput, adaptor: AVAssetWriterInputPixelBufferAdaptor, log: FileHandle
  var first: CMTime?, written = 0, leftOut = 0, rows = ""
  init(_ out: String, _ width: Int, _ height: Int, _ megabit: Double, _ rate: Int, live: Bool = true) throws {
    let url = URL(fileURLWithPath: out + ".mov")
    guard !FileManager.default.fileExists(atPath: url.path) else { fail("there is a film of this name already") }
    writer = try AVAssetWriter(outputURL: url, fileType: .mov)
    input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.hevc, AVVideoWidthKey: width, AVVideoHeightKey: height,
      AVVideoEncoderSpecificationKey: [kVTVideoEncoderSpecification_RequireHardwareAcceleratedVideoEncoder as String: true],
      AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
      AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: Int(megabit * 1e6), AVVideoExpectedSourceFrameRateKey: rate, AVVideoAllowFrameReorderingKey: false, AVVideoMaxKeyFrameIntervalKey: rate * 2],
    ])
    input.expectsMediaDataInRealTime = live; input.mediaTimeScale = 1_000_000
    adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height, kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any]])
    writer.add(input)
    guard writer.startWriting() else { fail("the writer did not start: \(String(describing: writer.error))") }
    writer.startSession(atSourceTime: .zero)
    FileManager.default.createFile(atPath: out + ".film.jsonl", contents: nil); log = FileHandle(forWritingAtPath: out + ".film.jsonl")!
  }
  /// `shown` is when the window server put the picture on the screen. A picture the writer has no room for is left out and written down, never moved.
  func add(_ picture: CVPixelBuffer, shown: Double) {
    if first == nil { first = CMTime(seconds: shown, preferredTimescale: 1_000_000) }
    let at = CMTime(seconds: shown, preferredTimescale: 1_000_000) - first!
    let took = input.isReadyForMoreMediaData && adaptor.append(picture, withPresentationTime: at)
    if took { written += 1 } else { leftOut += 1 }
    rows += "{\"film\":\(at.seconds),\"shown\":\(shown),\"taken\":\(took)}\n"
    if rows.utf8.count > 60_000 { flush() }
  }
  func flush() { log.write(rows.data(using: .utf8)!); rows = "" }
  func end() -> [String: Any] {
    flush(); input.markAsFinished(); let done = DispatchSemaphore(value: 0); writer.finishWriting { done.signal() }; done.wait()
    return ["written": written, "leftOut": leftOut, "status": writer.status == .completed ? "completed" : "\(writer.status.rawValue) \(String(describing: writer.error))"]
  }
}

final class Taker: NSObject, SCStreamOutput, SCStreamDelegate {
  let film: Film; var other: [Int: Int] = [:], stopped: String?
  init(_ film: Film) { self.film = film }
  func stream(_ stream: SCStream, didOutputSampleBuffer buffer: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let info = (CMSampleBufferGetSampleAttachmentsArray(buffer, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first, let raw = info[.status] as? Int else { return }
    guard raw == SCFrameStatus.complete.rawValue, let picture = buffer.imageBuffer, let mach = info[.displayTime] as? UInt64 else { other[raw, default: 0] += 1; return }
    film.add(picture, shown: seconds(mach: mach))
  }
  func stream(_ stream: SCStream, didStopWithError error: Error) { stopped = "\(error)" }
}

func times() -> (Double, Double) { var u = rusage(); getrusage(RUSAGE_SELF, &u); return (Double(u.ru_utime.tv_sec) + Double(u.ru_utime.tv_usec) / 1e6, Double(u.ru_stime.tv_sec) + Double(u.ru_stime.tv_usec) / 1e6) }

func record(_ pid: pid_t, _ out: String, _ length: Double, _ megabit: Double) async throws {
  let s = state()
  guard s["leave"] as! Bool else { fail("no leave to record the screen; nothing was asked for", 3) }
  guard !(s["asleep"] as! Bool), !(s["locked"] as! Bool) else { fail("the screen is asleep or locked; it was not woken", 4) }
  let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
  guard let app = content.applications.first(where: { $0.processID == pid }) else { fail("that program shows no window") }
  guard let display = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) else { fail("no main screen") }
  guard let window = content.windows.filter({ $0.owningApplication?.processID == pid && $0.windowLayer == 0 }).max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else { fail("that program shows no window") }
  let filter = SCContentFilter(display: display, including: [app], exceptingWindows: []), c = SCStreamConfiguration(), scale = Double(filter.pointPixelScale)
  let area = window.frame.intersection(display.frame).offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
  c.sourceRect = area; c.width = Int(area.width * scale) & ~1; c.height = Int(area.height * scale) & ~1
  c.minimumFrameInterval = .zero; c.queueDepth = 8; c.pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange; c.colorMatrix = CGDisplayStream.yCbCrMatrix_ITU_R_709_2; c.colorSpaceName = CGColorSpace.sRGB
  c.showsCursor = true; c.capturesAudio = false; c.captureResolution = .best
  var awake: IOPMAssertionID = 0; IOPMAssertionCreateWithName(kIOPMAssertPreventUserIdleDisplaySleep as CFString, IOPMAssertionLevel(kIOPMAssertionLevelOn), "Recording the screen" as CFString, &awake); defer { IOPMAssertionRelease(awake) }
  let film = try Film(out, c.width, c.height, megabit, 120), taker = Taker(film), stream = SCStream(filter: filter, configuration: c, delegate: taker), queue = DispatchQueue(label: "pictures", qos: .userInteractive)
  try stream.addStreamOutput(taker, type: .screen, sampleHandlerQueue: queue)
  let before = times(); try await stream.startCapture(); say(["recording": true, "width": c.width, "height": c.height, "scale": scale, "screen": s])
  let end = Date().addingTimeInterval(length); while Date() < end, taker.stopped == nil, !FileManager.default.fileExists(atPath: out + ".stop") { try await Task.sleep(nanoseconds: 100_000_000) }
  if taker.stopped == nil { try await stream.stopCapture() }
  queue.sync {}; let after = times(); var told = film.end(); told["cores"] = (after.0 + after.1 - before.0 - before.1) / length; told["stopped"] = taker.stopped ?? ""; told["otherStatuses"] = Dictionary(uniqueKeysWithValues: taker.other.map { ("\($0)", $1) }); say(told)
}

func picture(_ pool: CVPixelBufferPool, _ width: Int, _ height: Int, _ bytes: Data) -> CVPixelBuffer {
  var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, pool, &b); let p = b!; CVPixelBufferLockBaseAddress(p, [])
  bytes.withUnsafeBytes { raw in for plane in 0..<2 { let to = CVPixelBufferGetBaseAddressOfPlane(p, plane)!, row = CVPixelBufferGetBytesPerRowOfPlane(p, plane); for y in 0..<(plane == 0 ? height : height / 2) { memcpy(to + y * row, raw.baseAddress! + (plane == 0 ? 0 : width * height) + y * width, width) } } }
  CVPixelBufferUnlockBaseAddress(p, []); return p
}

let a = CommandLine.arguments
switch a.count > 1 ? a[1] : "" {
case "state": say(state())
case "record": try await record(pid_t(a[2])!, a[3], Double(a[4])!, a.count > 5 ? Double(a[5])! : 80)
case "encode":
  let w = Int(a[3])!, h = Int(a[4])!, at = try String(contentsOfFile: a[5], encoding: .utf8).split(separator: "\n").map { Double($0)! }, film = try Film(a[2], w, h, a.count > 6 ? Double(a[6])! : 80, 120, live: false)
  for t in at { guard let d = try FileHandle.standardInput.read(upToCount: w * h * 3 / 2) else { fail("too few pictures") }; var all = d; while all.count < w * h * 3 / 2, let more = try FileHandle.standardInput.read(upToCount: w * h * 3 / 2 - all.count) { all.append(more) }
    while !film.input.isReadyForMoreMediaData { usleep(500) }; film.add(picture(film.adaptor.pixelBufferPool!, w, h, all), shown: t) }
  say(film.end())
case "cost":
  let w = Int(a[2])!, h = Int(a[3])!, rate = Double(a[4])!, length = Double(a[5])!, raw = try Data(contentsOf: URL(fileURLWithPath: a[6]), options: .alwaysMapped), size = w * h * 3 / 2, film = try Film(a[7], w, h, a.count > 8 ? Double(a[8])! : 80, Int(rate))
  let pictures = (0..<raw.count / size).map { picture(film.adaptor.pixelBufferPool!, w, h, raw.subdata(in: $0 * size..<($0 + 1) * size)) }
  let before = times(), start = CMClockGetTime(hostClock).seconds; var n = 0
  while Double(n) < length * rate { let due = start + Double(n) / rate, now = CMClockGetTime(hostClock).seconds; if due > now { usleep(UInt32((due - now) * 1e6)) }; film.add(pictures[n % pictures.count], shown: due); n += 1 }
  let after = times(); var told = film.end(); told["cores"] = (after.0 + after.1 - before.0 - before.1) / length; told["asked"] = n; told["took"] = CMClockGetTime(hostClock).seconds - start; say(told)
default: fail("state | record PID OUT SECONDS [MBIT] | encode OUT W H TIMES [MBIT] | cost W H RATE SECONDS RAW OUT [MBIT]")
}
