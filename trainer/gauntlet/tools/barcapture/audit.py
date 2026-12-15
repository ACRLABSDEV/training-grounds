from pathlib import Path
import plistlib
import subprocess


source = Path(__file__).resolve().parent
proof = source.parents[1] / "rounds/r5/barcapture"
recorder = (source / "Recorder.m").read_text()
writer = (source / "Movie.m").read_text()
sound = (source / "GameSound.h").read_text()
all_code = recorder + writer + sound + (source / "Policy.h").read_text()
info = plistlib.loads((source / "Info.plist").read_bytes())
assert info["NSAudioCaptureUsageDescription"] and "NSMicrophoneUsageDescription" not in info

for forbidden in (
    "SCShareableContent.", "SCShareableContent ", "SCRecordingOutput", "SCClipBufferingOutput",
    "SCStreamOutputTypeAudio", "SCStreamOutputTypeMicrophone", "SCContentSharingPickerModeSingleDisplay",
    "initWithDisplay", "updateContentFilter", "CGWindowList", "NSWorkspace", "NSRunningApplication",
    "SCScreenshot", "AVCapture", "GlobalTap", "ExcludeProcesses", "PropertyProcessObjectList",
    "DefaultInputDevice", "DefaultOutputDevice", "NSURLSession", "NSTask", "NSLog(", "NSWindow"
):
    assert forbidden not in all_code, forbidden
entry = recorder.split("int main(")[1]
assert entry.index("isatty") < entry.index("ready(fgets") < entry.index("[recorder choose]")
assert recorder.count("SCContentSharingPickerModeSingleWindow") == recorder.count("addStreamOutput:") == 1
assert "type:SCStreamOutputTypeScreen" in recorder and "settings.allowsChangingSelectedContent = NO" in recorder
assert "settings.capturesAudio = NO" in recorder and "settings.captureMicrophone = NO" in recorder
assert recorder.index("singleWindow(") < recorder.index("signedGame(owner)") < recorder.index("prepare:owner.processID")
assert recorder.index("prepare:owner.processID") < recorder.index("startCaptureWith")
assert recorder.index("geometry(frame, _window)") < recorder.index("[_sound start]") < recorder.index("[_movie save:")
assert "kSecCSNoNetworkAccess" in recorder and "umask(077)" in entry and "mkdtemp(folder)" in recorder
assert writer.count("appendPixelBuffer:") == 1 and "appendPixelBuffer:cropped" in writer
assert "centerOnly(image, cropped) &&" in writer
assert sound.count("initStereoMixdownOfProcesses:@[@(_target)]") == 1
assert "kAudioHardwarePropertyTranslatePIDToProcessObject" in sound and "kAudioProcessPropertyIsRunningInput" in sound
assert "[devices isEqual:@[]]" in sound and "[desc.processes isEqual:@[@(_target)]]" in sound
assert "desc.exclusive = NO" in sound and "desc.processRestoreEnabled = NO" in sound
assert "[desc setPrivate:YES]" in sound and "@kAudioAggregateDeviceIsPrivateKey:@YES" in sound
assert "self.restricted && !AudioDeviceStart" in sound
print("PASS source guards for explicit consent, one window, verified process, private process-only audio, center-only encoding")
for name in ("test", "barcapture"):
    binary = proof / name
    symbols = subprocess.check_output(["/Library/Developer/CommandLineTools/usr/bin/nm", "-u", binary], text=True)
    for token in ("SCShareableContent", "CGWindowList", "AVCapture", "NSWorkspace", "NSRunningApplication"):
        assert token not in symbols
    for token in ("AudioHardwareCreateProcessTap", "AudioDeviceStart", "SCContentSharingPicker", "SecCodeCopyGuestWithAttributes"):
        assert (token in symbols) == (name == "barcapture"), token
    if name == "barcapture":
        assert (source / "Info.plist").read_bytes() in binary.read_bytes()
print("PASS synthetic binary has no picker, guest lookup, process tap or audio device start imports")
print("PASS recorder contains local usage description and no direct app/window list or AVCapture imports")
single = (source / "WindowOnly.m").read_text()
entry = single.split("int main(")[1]
assert entry.index("--owner-authorized-once") < entry.index("CGPreflightScreenCaptureAccess") < entry.index("runningApplicationsWithBundleIdentifier")
assert entry.index("signedGame(app.localizedName") < entry.index("selectWindow(app, check)")
assert single.index("if (check)") < single.index("[[Once new] open:")
assert "if (window) refuse" in single and "item.owningApplication.processID != pid" in single
assert "initWithDesktopIndependentWindow:window" in single and "kSecCSNoNetworkAccess" in single
assert 'isEqual:@"Wow"' in single and 'isEqual:@"com.blizzard.worldofwarcraft"' in single
assert "mkdir(directory.fileSystemRepresentation, 0700)" in single and "umask(077)" in entry
assert single.count("addStreamOutput:") == 1 and "type:SCStreamOutputTypeScreen" in single
assert "settings.captureMicrophone = NO" in single and "settings.capturesAudio = NO" in single
assert single.count("appendPixelBuffer:") == 1 and "centerOnly(image, cropped) && [_picture appendPixelBuffer:cropped" in single
assert single.index("geometry(frame, _window)") < single.index("[_movie save:")
symbols = subprocess.check_output(["/Library/Developer/CommandLineTools/usr/bin/nm", "-u", proof / "window-only"], text=True)
for forbidden in ("CGRequestScreenCaptureAccess", "SCContentSharingPicker", "AudioDeviceStart", "AudioHardware",
                  "AVMediaTypeAudio", "SCRecordingOutput", "CGWindowList", "AVCapture", "NSWorkspace", "NSWindow",
                  "NSLog", "initWithDisplay", "updateContentFilter", "activateIgnoringOtherApps", "CGEvent", ".title"):
    assert forbidden not in single and forbidden not in symbols, forbidden
assert "CGPreflightScreenCaptureAccess" in symbols and "SecCodeCheckValidity" in symbols
print("PASS window-only checks existing grant and signed PID, requires a unique window and only encodes the center")
print("PASS window-only has no request, picker, manual input, display fallback, AVCapture or process audio imports")
metadata = (source / "Metadata.m").read_text()
symbols = subprocess.check_output(["/Library/Developer/CommandLineTools/usr/bin/nm", "-u", proof / "metadata"], text=True)
for forbidden in ("GetImageBuffer", "PixelBuffer", "AssetWriter", "AudioDeviceStart", "AudioHardware", "CGRequest",
                  "SCRecordingOutput", "initWithDisplay", "SCContentSharingPicker", ".title", "NSLog", "NSWindow"):
    assert forbidden not in symbols and forbidden not in metadata, forbidden
for code in (metadata, single):
    assert "CGPreflightScreenCaptureAccess" in code and "SecCodeCheckValidity" in code
    assert "initWithDesktopIndependentWindow:window" in code and "settings.captureMicrophone = NO" in code
    assert "settings.capturesAudio = NO" in code and "item.owningApplication.processID != pid" in code
assert single.index("geometry(frame, _window)") < single.index("mkdir(directory.fileSystemRepresentation")
print("PASS diagnostic uses metadata only with no image buffer, pixel, writer, audio device or permission request imports")
