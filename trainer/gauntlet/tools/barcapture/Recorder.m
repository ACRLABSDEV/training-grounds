#import "GameSound.h"
#import "Movie.h"
#include <sys/stat.h>
#include <unistd.h>

static BOOL signedGame(SCRunningApplication *app) {
    if (!game(app.applicationName, app.bundleIdentifier, app.processID)) return NO;
    SecRequirementRef rule = requirement(app.bundleIdentifier);
    if (!rule) return NO;
    SecCodeRef code = NULL;
    NSDictionary *guest = @{(id)kSecGuestAttributePid:@(app.processID)};
    BOOL verified = !SecCodeCopyGuestWithAttributes(NULL, (__bridge CFDictionaryRef)guest, kSecCSDefaultFlags, &code)
        && code && !SecCodeCheckValidity(code, kSecCSNoNetworkAccess, rule);
    if (code) CFRelease(code);
    CFRelease(rule);
    return verified;
}

@interface Recorder : NSObject <SCContentSharingPickerObserver, SCStreamOutput, SCStreamDelegate>
- (void)choose;
@end

@implementation Recorder {
    GameSound *_sound;
    SCStream *_stream;
    CGRect _window;
    Movie *_movie;
    NSURL *_url;
    BOOL _chosen, _started, _ending;
    dispatch_source_t _interrupt, _terminate;
}

- (void)reject:(const char *)reason {
    _ending = YES;
    [_sound stop];
    [_stream stopCaptureWithCompletionHandler:nil];
    if (_movie.writer.status == AVAssetWriterStatusWriting) [_movie.writer cancelWriting];
    if (_url) {
        unlink(_url.fileSystemRepresentation);
        rmdir(_url.URLByDeletingLastPathComponent.fileSystemRepresentation);
    }
    fprintf(stderr, "Stopped. %s\n", reason);
    exit(1);
}

- (dispatch_source_t)cancelOn:(int)number {
    signal(number, SIG_IGN);
    dispatch_source_t source = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, number, 0, dispatch_get_main_queue());
    dispatch_source_set_event_handler(source, ^{ [self reject:"Cancelled."]; });
    dispatch_resume(source);
    return source;
}

- (void)choose {
    _interrupt = [self cancelOn:SIGINT];
    _terminate = [self cancelOn:SIGTERM];
    SCContentSharingPicker *picker = SCContentSharingPicker.sharedPicker;
    SCContentSharingPickerConfiguration *settings = [SCContentSharingPickerConfiguration new];
    settings.allowedPickerModes = SCContentSharingPickerModeSingleWindow;
    settings.allowsChangingSelectedContent = NO;
    picker.defaultConfiguration = settings;
    picker.maximumStreamCount = @1;
    [picker addObserver:self];
    picker.active = YES;
    [picker presentPickerUsingContentStyle:SCShareableContentStyleWindow];
}

- (void)open:(SCContentFilter *)filter {
    if (_chosen) [self reject:"Selection changed."];
    _chosen = YES;
    SCWindow *window = filter.includedWindows.firstObject;
    SCRunningApplication *owner = window.owningApplication;
    if (!singleWindow(filter.style, filter.includedWindows.count, filter.includedDisplays.count,
                      filter.includedApplications.count, filter.includedApplications.firstObject.processID == owner.processID,
                      window.windowID, window.isOnScreen && window.isActive, window.windowLayer,
                      window.frame.size, filter.contentRect.size, filter.pointPixelScale))
        [self reject:"Choose one active 1728 by 1117 point game window at 2x."];
    if (!signedGame(owner)) [self reject:"Game identity unverified."];
    _window = window.frame;
    SCStreamConfiguration *settings = [SCStreamConfiguration new];
    settings.capturesAudio = NO;
    settings.captureMicrophone = NO;
    settings.includeChildWindows = NO;
    settings.showsCursor = NO;
    settings.showMouseClicks = NO;
    settings.ignoreShadowsSingleWindow = YES;
    settings.captureResolution = SCCaptureResolutionBest;
    settings.scalesToFit = NO;
    settings.preservesAspectRatio = YES;
    settings.width = Width;
    settings.height = Height;
    settings.pixelFormat = kCVPixelFormatType_32BGRA;
    settings.queueDepth = 3;
    settings.minimumFrameInterval = CMTimeMake(1, 30);
    _stream = [[SCStream alloc] initWithFilter:filter configuration:settings delegate:self];
    if (![_stream addStreamOutput:self type:SCStreamOutputTypeScreen sampleHandlerQueue:dispatch_get_main_queue() error:NULL])
        [self reject:"Window stream unavailable."];
    _sound = [GameSound new];
    if (![_sound prepare:owner.processID] || !signedGame(owner))
        [self reject:"Cannot verify isolated game audio."];
    char folder[] = "/private/tmp/Practice-XXXXXXXX";
    if (!mkdtemp(folder)) [self reject:"No private local folder."];
    _url = [[NSURL fileURLWithPath:@(folder) isDirectory:YES] URLByAppendingPathComponent:@"practice.mov"];
    _movie = [[Movie alloc] initWithURL:_url format:_sound.format];
    if (!_movie) [self reject:"Writer or stereo format unavailable."];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (Seconds + 5) * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!self->_ending) [self reject:"Timed out waiting for valid frames."];
    });
    [_stream startCaptureWithCompletionHandler:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (error) [self reject:"Window recording unavailable."];
        });
    }];
}

- (void)finish {
    _ending = YES;
    if (!_sound.restricted) [self reject:"Game audio source changed."];
    [_sound stop];
    if (![_movie drain:_sound.queue] || !_movie.complete)
        [self reject:"Missing, silent or incomplete media."];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [self reject:"Timed out saving the clip."];
    });
    [_stream stopCaptureWithCompletionHandler:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (error) [self reject:"Window stream interrupted."];
            [self->_movie.writer finishWritingWithCompletionHandler:^{
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (self->_movie.writer.status != AVAssetWriterStatusCompleted)
                        [self reject:"Could not finish the file."];
                    printf("Saved %zu frames and %zu stereo samples at %s\n", self->_movie.frames,
                           self->_movie.samples, self->_url.fileSystemRepresentation);
                    exit(0);
                });
            }];
        });
    }];
}

- (void)stream:(SCStream *)stream didOutputSampleBuffer:(CMSampleBufferRef)sample ofType:(SCStreamOutputType)type {
    if (_ending) return;
    if (stream != _stream || type != SCStreamOutputTypeScreen || !CMSampleBufferIsValid(sample))
        [self reject:"Unexpected source."];
    NSArray *attachments = (__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(sample, NO);
    NSDictionary *frame = attachments.count == 1 ? attachments.firstObject : nil;
    id status = frame[SCStreamFrameInfoStatus];
    if ([status isEqual:@(SCFrameStatusIdle)] || (!_movie.frames && [status isEqual:@(SCFrameStatusStarted)])) return;
    if (!geometry(frame, _window)) [self reject:"Unsafe or changed frame geometry."];
    if (!_started) {
        if (![_sound start]) [self reject:"Isolated game sound unavailable."];
        _started = YES;
        puts("Recording 30 seconds. Control-C in this terminal discards the clip.");
        return;
    }
    if (_movie.frames % 30 == 0 && !_sound.restricted) [self reject:"Game audio source changed."];
    if (![_movie save:CMSampleBufferGetImageBuffer(sample) at:[frame[SCStreamFrameInfoDisplayTime] unsignedLongLongValue]] ||
        ![_movie drain:_sound.queue]) [self reject:"Invalid frame, sound or timing."];
    if (_movie.elapsed >= Seconds) [self finish];
}

- (void)cancel {
    dispatch_async(dispatch_get_main_queue(), ^{ [self reject:"Selection or stream interrupted."]; });
}
- (void)contentSharingPicker:(SCContentSharingPicker *)picker didUpdateWithFilter:(SCContentFilter *)filter
                   forStream:(SCStream *)stream {
    if (stream) [self cancel];
    else dispatch_async(dispatch_get_main_queue(), ^{ [self open:filter]; });
}
- (void)contentSharingPicker:(SCContentSharingPicker *)picker didCancelForStream:(SCStream *)stream { [self cancel]; }
- (void)contentSharingPickerStartDidFailWithError:(NSError *)error { [self cancel]; }
- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error { [self cancel]; }
- (void)streamDidBecomeInactive:(SCStream *)stream { [self cancel]; }
- (void)outputVideoEffectDidStartForStream:(SCStream *)stream { [self cancel]; }
@end

int main(int argc, const char **argv) {
    if (argc != 2 || strcmp(argv[1], "--record") || !isatty(STDIN_FILENO) || !isatty(STDOUT_FILENO)) {
        fputs("Run interactively with --record only when ready for a 30-second game recording.\n", stderr);
        return 2;
    }
    puts("Hide chat, bubbles and private overlays. Disable game voice chat. Keep this layout fixed.");
    puts("Choose only World of Warcraft. The center and ALL sound from that game process will be saved locally.");
    puts("macOS may ask for audio access. Type READY CHAT HIDDEN VOICE OFF to proceed. Anything else cancels.");
    char answer[64];
    if (!ready(fgets(answer, sizeof(answer), stdin))) return 2;
    umask(077);
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        Recorder *recorder = [Recorder new];
        dispatch_async(dispatch_get_main_queue(), ^{ [recorder choose]; });
        [NSApp run];
    }
    return 1;
}
