#import "Policy.h"
#include <sys/stat.h>
#include <unistd.h>

static NSString *const directory = @"gauntlet/rounds/r5/barcapture/owner-only-02";

static void refuse(const char *reason) __attribute__((noreturn));
static void refuse(const char *reason) {
    fprintf(stderr, "Stopped. %s\n", reason);
    exit(1);
}

static BOOL signedGame(NSString *name, NSString *bundle, pid_t pid) {
    if (pid <= 0 || ![name isEqual:@"Wow"] || ![bundle isEqual:@"com.blizzard.worldofwarcraft"]) return NO;
    SecRequirementRef rule = requirement(bundle);
    if (!rule) return NO;
    SecCodeRef code = NULL;
    NSDictionary *guest = @{(id)kSecGuestAttributePid:@(pid)};
    BOOL verified = !SecCodeCopyGuestWithAttributes(NULL, (__bridge CFDictionaryRef)guest, kSecCSDefaultFlags, &code)
        && code && !SecCodeCheckValidity(code, kSecCSNoNetworkAccess, rule);
    if (code) CFRelease(code);
    CFRelease(rule);
    return verified;
}


@interface Video : NSObject
@property (readonly) AVAssetWriter *writer;
@property (readonly) NSUInteger frames;
@property (readonly) double elapsed;
- (instancetype)initWithURL:(NSURL *)url;
- (BOOL)save:(CVPixelBufferRef)image at:(uint64_t)tick;
@end

@implementation Video {
    AVAssetWriterInputPixelBufferAdaptor *_picture;
    CMTime _first, _last;
}

- (instancetype)initWithURL:(NSURL *)url {
    if (!(self = [super init])) return nil;
    _writer = [AVAssetWriter assetWriterWithURL:url fileType:AVFileTypeQuickTimeMovie error:NULL];
    _writer.directoryForTemporaryFiles = url.URLByDeletingLastPathComponent;
    NSDictionary *settings = @{AVVideoCodecKey:AVVideoCodecTypeH264,
        AVVideoWidthKey:@(SafeWidth), AVVideoHeightKey:@(Height),
        AVVideoCompressionPropertiesKey:@{AVVideoAverageBitRateKey:@18000000,
            AVVideoExpectedSourceFrameRateKey:@30, AVVideoAllowFrameReorderingKey:@NO}};
    AVAssetWriterInput *video = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                                  outputSettings:settings];
    video.expectsMediaDataInRealTime = YES;
    if (![_writer canAddInput:video]) return nil;
    [_writer addInput:video];
    _picture = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:video
        sourcePixelBufferAttributes:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferWidthKey:@(SafeWidth), (id)kCVPixelBufferHeightKey:@(Height)}];
    if (![_writer startWriting]) return nil;
    return self;
}

- (BOOL)save:(CVPixelBufferRef)image at:(uint64_t)tick {
    if (!tick || _writer.status != AVAssetWriterStatusWriting) return NO;
    CMTime stamp = CMClockMakeHostTimeFromSystemUnits(tick);
    if (!_frames) {
        _first = stamp;
        [_writer startSessionAtSourceTime:stamp];
    } else if (CMTimeCompare(stamp, _last) <= 0 || CMTimeGetSeconds(CMTimeSubtract(stamp, _last)) > 0.5) {
        return NO;
    }
    if (!_picture.assetWriterInput.readyForMoreMediaData) return _frames > 0;
    CVPixelBufferRef cropped = NULL;
    CVPixelBufferPoolRef pool = _picture.pixelBufferPool;
    if (!pool || CVPixelBufferPoolCreatePixelBuffer(NULL, pool, &cropped)) return NO;
    BOOL written = centerOnly(image, cropped) && [_picture appendPixelBuffer:cropped withPresentationTime:stamp];
    CFRelease(cropped);
    if (!written) return NO;
    _last = stamp;
    ++_frames;
    return YES;
}

- (double)elapsed {
    return _frames ? CMTimeGetSeconds(CMTimeSubtract(_last, _first)) : 0;
}

@end

@interface Once : NSObject <SCStreamOutput, SCStreamDelegate>
- (void)open:(SCContentFilter *)filter window:(SCWindow *)window;
@end

@implementation Once {
    SCStream *_stream;
    CGRect _window;
    Video *_movie;
    NSURL *_url;
    BOOL _ending;
    dispatch_source_t _interrupt, _terminate;
}

- (void)reject:(const char *)reason {
    _ending = YES;
    [_stream stopCaptureWithCompletionHandler:nil];
    if (_movie.writer.status == AVAssetWriterStatusWriting) [_movie.writer cancelWriting];
    if (_url) unlink(_url.fileSystemRepresentation);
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

- (void)open:(SCContentFilter *)filter window:(SCWindow *)window {
    _interrupt = [self cancelOn:SIGINT];
    _terminate = [self cancelOn:SIGTERM];
    if (!CGPreflightScreenCaptureAccess()) refuse("Missing existing screen grant.");
    if (access(directory.fileSystemRepresentation, F_OK) == 0 || errno != ENOENT)
        refuse("Output reserved or unavailable.");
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
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, Seconds * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!self->_ending) [self finish];
    });
    [_stream startCaptureWithCompletionHandler:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (error) [self reject:"Window recording unavailable."];
        });
    }];
}

- (void)finish {
    _ending = YES;

    if (_movie.elapsed < 1 || _movie.frames < 20) [self reject:"Insufficient valid frames."];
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
                    printf("Saved %zu cropped frames, %.2f seconds, video only.\n", self->_movie.frames, self->_movie.elapsed);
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
    if (!_movie) {
        if (mkdir(directory.fileSystemRepresentation, 0700)) [self reject:"Output reserved or unavailable."];
        _url = [NSURL fileURLWithPath:[directory stringByAppendingPathComponent:@"practice.mov"]];
        _movie = [[Video alloc] initWithURL:_url];
        if (!_movie) [self reject:"Writer unavailable."];
    }
    uint64_t tick = [frame[SCStreamFrameInfoDisplayTime] unsignedLongLongValue];
    if (![_movie save:CMSampleBufferGetImageBuffer(sample) at:tick])
        [self reject:"Invalid frame or timing."];
    if (_movie.frames == 1) {
        puts("Recording verified game window, cropped video only.");
        fflush(stdout);
    }
    if (_movie.elapsed >= Seconds) [self finish];
}

- (void)cancel {
    dispatch_async(dispatch_get_main_queue(), ^{ [self reject:"Selection or stream interrupted."]; });
}
- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error { [self cancel]; }
- (void)streamDidBecomeInactive:(SCStream *)stream { [self cancel]; }
- (void)outputVideoEffectDidStartForStream:(SCStream *)stream { [self cancel]; }
@end

static void selectWindow(NSRunningApplication *app, BOOL check) {
    pid_t pid = app.processIdentifier;
    [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:YES
        completionHandler:^(SCShareableContent *content, NSError *error) {
        if (error || !content) refuse("No accessible game window.");
        SCWindow *window = nil;
        for (SCWindow *item in content.windows) {
            if (item.owningApplication.processID != pid || !item.isOnScreen || item.windowLayer != 0) continue;
            if (window) refuse("Ambiguous game window.");
            window = item;
        }
        if (!window || app.isTerminated) refuse("No unique visible game window.");
        SCRunningApplication *owner = window.owningApplication;
        if (owner.processID != pid || !signedGame(owner.applicationName, owner.bundleIdentifier, pid))
            refuse("Game identity no longer matches.");
        SCContentFilter *filter = [[SCContentFilter alloc] initWithDesktopIndependentWindow:window];
        if (!singleWindow(filter.style, filter.includedWindows.count, filter.includedDisplays.count,
                          filter.includedApplications.count, filter.includedApplications.firstObject.processID == pid,
                          window.windowID, window.isOnScreen && window.isActive, window.windowLayer,
                          window.frame.size, filter.contentRect.size, filter.pointPixelScale) ||
            filter.includedWindows.firstObject.windowID != window.windowID)
            refuse("Window does not match the original geometry or single-window filter.");
        if (check) {
            puts("PASS existing screen grant, signed game and one visible game window at 1728x1117 points, scale 2. No capture.");
            exit(0);
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if (app.isTerminated) refuse("Game exited.");
            [[Once new] open:filter window:window];
        });
    }];
}

int main(int argc, const char **argv) {
    if (argc != 2) return 2;
    BOOL check = !strcmp(argv[1], "--check");
    if (!check && strcmp(argv[1], "--owner-authorized-once")) return 2;
    umask(077);
    @autoreleasepool {
        [NSApplication sharedApplication];
        if (NSApp.activationPolicy == NSApplicationActivationPolicyRegular &&
            ![NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory]) refuse("Cannot run in background.");
        if (!CGPreflightScreenCaptureAccess()) refuse("Missing existing screen grant.");
        NSArray<NSRunningApplication *> *apps = [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.blizzard.worldofwarcraft"];
        if (apps.count != 1) refuse("No unique matching bundle.");
        NSRunningApplication *app = apps.firstObject;
        if (app.isTerminated || !signedGame(app.localizedName, app.bundleIdentifier, app.processIdentifier))
            refuse("Game signature or identity refused.");
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (Seconds + 15) * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            refuse("Timeout.");
        });
        dispatch_async(dispatch_get_main_queue(), ^{ selectWindow(app, check); });
        CFRunLoopRun();
    }
    return 1;
}
