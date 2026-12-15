#import "Clip.h"
#include <sys/stat.h>
#include <unistd.h>

static NSString *const directory = @"gauntlet/rounds/r5/barcapture/prefix/owner-prefix-01";
static BOOL selected;

static void refuse(StopCode code) __attribute__((noreturn));
static void refuse(StopCode code) {
    printf("{\"reason\":%d,\"saved\":0}\n", code);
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


@interface Once : NSObject <SCStreamOutput, SCStreamDelegate>
- (void)open:(SCContentFilter *)filter window:(SCWindow *)window;
@end

@implementation Once {
    SCStream *_stream;
    Clip *_clip;
    BOOL _ending, _streamDone, _writerDone, _saved;
    NSInteger _system;
    dispatch_source_t _interrupt, _terminate, _hangup;
}

- (void)report {
    printf("{\"reason\":%d,\"status\":%ld,\"system\":%ld,\"frames\":%zu,\"idle\":%zu,\"ms\":%lld,\"writer\":%ld,\"saved\":%d}\n",
           _clip.reason, (long)_clip.status, (long)_system, _clip.frames, _clip.idle,
           llround(_clip.seconds * 1000), (long)_clip.writerStatus, _saved);
    if (_clip.reason == PFCancelled) exit(2);
    if (!_saved) exit(1);
    exit(_clip.reason == PFDuration && _clip.seconds >= Seconds - 1 ? 0 : 3);
}

- (void)stop:(StopCode)code {
    if (code == PFCancelled) {
        if (!_ending) [_stream stopCaptureWithCompletionHandler:nil];
        _ending = YES;
        [_clip discard];
        _saved = NO;
        [self report];
        return;
    }
    if (_ending) return;
    _ending = YES;
    [_stream stopCaptureWithCompletionHandler:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (explicitStop(error)) [self stop:PFCancelled];
            self->_streamDone = YES;
            if (self->_writerDone) [self report];
        });
    }];
    [_clip finish:code then:^(BOOL saved) {
        dispatch_async(dispatch_get_main_queue(), ^{
            self->_saved = saved;
            self->_writerDone = YES;
            if (self->_streamDone) [self report];
        });
    }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        self->_streamDone = YES;
        if (self->_writerDone) [self report];
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 12 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [self report]; });
}

- (dispatch_source_t)cancelOn:(int)number {
    signal(number, SIG_IGN);
    dispatch_source_t source = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, number, 0, dispatch_get_main_queue());
    dispatch_source_set_event_handler(source, ^{ [self stop:PFCancelled]; });
    dispatch_resume(source);
    return source;
}

- (void)open:(SCContentFilter *)filter window:(SCWindow *)window {
    selected = YES;
    if (!CGPreflightScreenCaptureAccess()) refuse(PFGrant);
    if (access(directory.fileSystemRepresentation, F_OK) == 0 || errno != ENOENT) refuse(PFReserved);
    _clip = [[Clip alloc] initWithDirectory:[NSURL fileURLWithPath:directory isDirectory:YES] window:window.frame];
    if (!_clip) refuse(PFFilter);
    _interrupt = [self cancelOn:SIGINT];
    _terminate = [self cancelOn:SIGTERM];
    _hangup = [self cancelOn:SIGHUP];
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
        refuse(PFConnection);
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, Seconds * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [self stop:PFDuration];
    });
    [_stream startCaptureWithCompletionHandler:^(NSError *error) {
        if (error) dispatch_async(dispatch_get_main_queue(), ^{ [self stop:explicitStop(error) ? PFCancelled : PFConnection]; });
    }];
}

- (void)stream:(SCStream *)stream didOutputSampleBuffer:(CMSampleBufferRef)sample ofType:(SCStreamOutputType)type {
    if (_ending) return;
    if (stream != _stream || type != SCStreamOutputTypeScreen) {
        [self stop:PFWrongSource];
        return;
    }
    NSUInteger before = _clip.frames;
    StopCode result = [_clip consume:sample];
    if (result == PFAccept && before == 0 && _clip.frames == 1) {
        puts("{\"first\":1,\"frames\":1,\"width\":1536,\"height\":2234,\"audio\":0}");
        fflush(stdout);
    }
    if (result != PFAccept) [self stop:result];
}

- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        if ([error.domain isEqual:SCStreamErrorDomain]) self->_system = error.code;
        [self stop:explicitStop(error) ? PFCancelled : PFConnection];
    });
}

- (void)streamDidBecomeInactive:(SCStream *)stream {
    dispatch_async(dispatch_get_main_queue(), ^{ [self stop:PFInactive]; });
}

- (void)outputVideoEffectDidStartForStream:(SCStream *)stream {
    dispatch_async(dispatch_get_main_queue(), ^{ [self stop:PFEffect]; });
}
@end

static void selectWindow(NSRunningApplication *app, BOOL check) {
    pid_t pid = app.processIdentifier;
    [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:YES
        completionHandler:^(SCShareableContent *content, NSError *error) {
        if (error || !content) refuse(PFWindow);
        SCWindow *window = nil;
        for (SCWindow *item in content.windows) {
            if (item.owningApplication.processID != pid || !item.isOnScreen || item.windowLayer != 0) continue;
            if (window) refuse(PFWindow);
            window = item;
        }
        if (!window || app.isTerminated) refuse(PFWindow);
        SCRunningApplication *owner = window.owningApplication;
        if (owner.processID != pid || !signedGame(owner.applicationName, owner.bundleIdentifier, pid))
            refuse(PFIdentity);
        SCContentFilter *filter = [[SCContentFilter alloc] initWithDesktopIndependentWindow:window];
        if (!singleWindow(filter.style, filter.includedWindows.count, filter.includedDisplays.count,
                          filter.includedApplications.count, filter.includedApplications.firstObject.processID == pid,
                          window.windowID, window.isOnScreen && window.isActive, window.windowLayer,
                          window.frame.size, filter.contentRect.size, filter.pointPixelScale) ||
            filter.includedWindows.firstObject.windowID != window.windowID)
            refuse(PFFilter);
        if (check) {
            puts("{\"reason\":0,\"saved\":0}");
            exit(0);
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if (app.isTerminated) refuse(PFIdentity);
            [[Once new] open:filter window:window];
        });
    }];
}

int main(int argc, const char **argv) {
    if (argc != 2) refuse(PFArguments);
    BOOL check = !strcmp(argv[1], "--check");
    if (!check && strcmp(argv[1], "--new-owner-authorization")) refuse(PFArguments);
    umask(077);
    @autoreleasepool {
        [NSApplication sharedApplication];
        if (NSApp.activationPolicy == NSApplicationActivationPolicyRegular &&
            ![NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory]) refuse(PFBackground);
        if (!CGPreflightScreenCaptureAccess()) refuse(PFGrant);
        NSArray<NSRunningApplication *> *apps = [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.blizzard.worldofwarcraft"];
        if (apps.count != 1) refuse(PFIdentity);
        NSRunningApplication *app = apps.firstObject;
        if (app.isTerminated || !signedGame(app.localizedName, app.bundleIdentifier, app.processIdentifier))
            refuse(PFIdentity);
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            if (!selected) refuse(PFTimeout);
        });
        dispatch_async(dispatch_get_main_queue(), ^{ selectWindow(app, check); });
        CFRunLoopRun();
    }
    return 1;
}
