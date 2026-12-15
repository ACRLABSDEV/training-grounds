import json
from pathlib import Path
from subprocess import check_output


folder = Path(__file__).resolve().parent
proof = folder.parents[2] / "rounds/r5/barcapture/prefix"
source = (folder / "Source.m").read_text()
clip = (folder / "Clip.m").read_text()
header = (folder / "Clip.h").read_text()
entry = source.split("int main(")[1]
assert entry.index("--new-owner-authorization") < entry.index("CGPreflightScreenCaptureAccess")
assert entry.index("CGPreflightScreenCaptureAccess") < entry.index("runningApplicationsWithBundleIdentifier")
assert entry.index("signedGame(app.localizedName") < entry.index("selectWindow(app, check)")
assert "if (window) refuse(PFWindow)" in source and "item.owningApplication.processID != pid" in source
assert "initWithDesktopIndependentWindow:window" in source and "kSecCSNoNetworkAccess" in source
assert "settings.capturesAudio = NO" in source and "settings.captureMicrophone = NO" in source
assert source.count("addStreamOutput:") == 1 and "type:SCStreamOutputTypeScreen" in source
assert "if (_ending) return;" in source and "if (code == PFCancelled)" in source
assert "SCStreamErrorUserStopped" in header and "SCStreamErrorUserDeclined" in header
assert "if (result == PFAccept && before == 0 && _clip.frames == 1)" in source
assert source.count("fflush(stdout)") == 1 and source.index("[_clip consume:sample]") < source.index("fflush(stdout)")
assert "if (!notification && !geometry(frame, window))" in clip
assert clip.index("if (idle) ++_idle") < clip.index("verify(frame, _window, NO)") < clip.index("CMSampleBufferGetImageBuffer")
assert clip.index("if (cause != PFAccept) return cause") < clip.index("mkdir(")
assert clip.count("appendPixelBuffer:") == 1 and "clean && [_picture appendPixelBuffer:cropped" in clip
assert clip.index("centerOnly(image, cropped)") < clip.index("appendPixelBuffer:cropped") < clip.index("++_frames")
assert "if (_reason == PFAccept && !_closing)" in clip and "finishWritingWithCompletionHandler" in clip
print("PASS verified owner, existing grant, one window, strict geometry and idle gates, append-only first-frame flush")
for name in ("test", "record"):
    binary = proof / name
    symbols = check_output(["/Library/Developer/CommandLineTools/usr/bin/nm", "-u", binary], text=True)
    for forbidden in ("CGRequestScreenCaptureAccess", "SCContentSharingPicker", "AudioDeviceStart", "AudioHardware",
                      "AVMediaTypeAudio", "SCRecordingOutput", "CGWindowList", "AVCapture", "NSWorkspace", "NSWindow",
                      "NSLog", "initWithDisplay", "updateContentFilter", "activateIgnoringOtherApps", "CGEvent", ".title"):
        assert forbidden not in source + clip + header + symbols, forbidden
    for token in ("_CGPreflightScreenCaptureAccess", "_SecCodeCheckValidity", "_OBJC_CLASS_$_SCStream",
                  "_OBJC_CLASS_$_NSRunningApplication", "_OBJC_CLASS_$_SCShareableContent"):
        assert (token in symbols) == (name == "record"), token
    if name == "record":
        first = {"first": 1, "frames": 1, "width": 1536, "height": 2234, "audio": 0}
        assert binary.read_bytes().count(json.dumps(first, separators=(",", ":")).encode()) == 1
        assert "_fflush" in symbols
print("PASS recorder contains one numeric first-frame message and fflush, no picker, request, audio or app activation")
print("PASS test binary has no SCStream, running application, signed guest, grant or shareable content imports")
