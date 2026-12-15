#import "Policy.h"
#include <sys/stat.h>
#include <unistd.h>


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


static double number(id value) {
    return [value isKindOfClass:NSNumber.class] ? [value doubleValue] : -1;
}

static void printRect(const char *field, id raw) {
    CGRect box = CGRectZero;
    BOOL valid = rect(raw, &box);
    printf(" %s=%d,%d,%.6f,%.6f,%.6f,%.6f", field, raw != nil, valid, box.origin.x, box.origin.y,
           box.size.width, box.size.height);
}

@interface Once : NSObject <SCStreamOutput, SCStreamDelegate>
- (void)open:(SCContentFilter *)filter window:(SCWindow *)window;
@end

@implementation Once {
    SCStream *_stream;
    CGRect _window;
    BOOL _ending;
    dispatch_source_t _interrupt, _terminate;
}

- (void)reject:(const char *)reason {
    _ending = YES;
    [_stream stopCaptureWithCompletionHandler:nil];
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
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!self->_ending) [self reject:"No metadata."];
    });
    [_stream startCaptureWithCompletionHandler:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (error) [self reject:"Window recording unavailable."];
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
    if ([status isEqual:@(SCFrameStatusIdle)] || [status isEqual:@(SCFrameStatusStarted)]) return;
    _ending = YES;
    CMFormatDescriptionRef format = CMSampleBufferGetFormatDescription(sample);
    CMVideoDimensions dimensions = {0, 0};
    if (format && CMFormatDescriptionGetMediaType(format) == kCMMediaType_Video)
        dimensions = CMVideoFormatDescriptionGetDimensions(format);
    double orientation = -1;
    if (@available(macOS 27.0, *)) orientation = number(frame[SCStreamFrameInfoVideoOrientation]);
    printf("geometry=%d status=%.0f count=%zu w=%d h=%d scale=%.6f contentScale=%.6f orientation=%.0f clock=%d",
           geometry(frame, _window), number(status), attachments.count, dimensions.width, dimensions.height,
           number(frame[SCStreamFrameInfoScaleFactor]), number(frame[SCStreamFrameInfoContentScale]), orientation,
           frame[SCStreamFrameInfoDisplayTime] != nil);
    printRect("expected", [NSValue valueWithRect:_window]);
    printRect("screen", frame[SCStreamFrameInfoScreenRect]);
    printRect("content", frame[SCStreamFrameInfoContentRect]);
    printRect("bounds", frame[SCStreamFrameInfoBoundingRect]);
    printRect("presenter", frame[SCStreamFrameInfoPresenterOverlayContentRect]);
    printf("\n");
    fflush(stdout);
    [_stream stopCaptureWithCompletionHandler:^(NSError *error) { exit(error ? 1 : 0); }];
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
    if (!check && strcmp(argv[1], "--metadata-only")) return 2;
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
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 8 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            refuse("Timeout.");
        });
        dispatch_async(dispatch_get_main_queue(), ^{ selectWindow(app, check); });
        CFRunLoopRun();
    }
    return 1;
}
