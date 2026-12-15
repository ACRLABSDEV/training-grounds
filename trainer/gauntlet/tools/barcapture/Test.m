#import "Movie.h"
#include <assert.h>
#include <unistd.h>

static void policies(void) {
    assert(!ready(NULL) && !ready("") && !ready("yes\n") && !ready("READY CHAT HIDDEN VOICE OFF X\n"));
    assert(ready("READY CHAT HIDDEN VOICE OFF\n"));
    NSString *name = @"World of Warcraft", *bundle = @"com.blizzard.worldofwarcraft";
    assert(game(name, bundle, 123));
    assert(!game(@"World of Warcraft Browser", bundle, 123));
    assert(!game(name, @"com.blizzard.worldofwarcraft.test", 123));
    assert(!game(name, bundle, 0));
    SecRequirementRef rule = requirement(bundle);
    assert(rule && !requirement(@"com.example.invalid"));
    CFRelease(rule);
    CGRect window = CGRectMake(120, 10, 1728, 1117);
    CGSize size = window.size;
    assert(singleWindow(SCShareableContentStyleWindow, 1, 0, 0, NO, 1, YES, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleDisplay, 1, 0, 0, NO, 1, YES, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleWindow, 2, 0, 0, NO, 1, YES, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleWindow, 1, 1, 0, NO, 1, YES, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleWindow, 1, 0, 1, NO, 1, YES, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleWindow, 1, 0, 0, NO, 1, NO, 0, size, size, 2));
    assert(!singleWindow(SCShareableContentStyleWindow, 1, 0, 0, NO, 1, YES, 0, size, size, 1));
    assert(!singleWindow(SCShareableContentStyleWindow, 1, 0, 0, NO, 1, YES, 0, size, CGSizeMake(1728, 1116), 2));
    NSDictionary *info = @{SCStreamFrameInfoStatus:@(SCFrameStatusComplete), SCStreamFrameInfoScaleFactor:@2,
        SCStreamFrameInfoContentScale:@1, SCStreamFrameInfoScreenRect:[NSValue valueWithRect:window],
        SCStreamFrameInfoContentRect:CFBridgingRelease(CGRectCreateDictionaryRepresentation(CGRectMake(0, 0, 1728, 1117)))};
    assert(geometry(info, window));
    assert(!geometry(info, CGRectOffset(window, 1, 0)));
    for (NSString *key in info) {
        NSMutableDictionary *copy = info.mutableCopy;
        [copy removeObjectForKey:key];
        assert(!geometry(copy, window));
        copy[key] = @0.8;
        assert(!geometry(copy, window));
    }
    NSMutableDictionary *overlay = info.mutableCopy;
    overlay[SCStreamFrameInfoPresenterOverlayContentRect] = CFBridgingRelease(CGRectCreateDictionaryRepresentation(CGRectNull));
    assert(overlay[SCStreamFrameInfoPresenterOverlayContentRect] && geometry(overlay, window));
    overlay[SCStreamFrameInfoPresenterOverlayContentRect] = [NSValue valueWithRect:CGRectMake(INFINITY, INFINITY, 1, 0)];
    assert(!geometry(overlay, window));
    overlay[SCStreamFrameInfoPresenterOverlayContentRect] = [NSValue valueWithRect:CGRectMake(0, INFINITY, 0, 0)];
    assert(!geometry(overlay, window));
    overlay[SCStreamFrameInfoPresenterOverlayContentRect] = [NSValue valueWithRect:CGRectMake(0, 0, 1, 1)];
    assert(!geometry(overlay, window));
    puts("PASS exact CGRectNull marker accepted, malformed infinity and one-pixel overlays rejected");
    overlay[SCStreamFrameInfoPresenterOverlayContentRect] = [NSValue valueWithRect:window];
    assert(!geometry(overlay, window));
    puts("PASS consent, identity predicate, signature rule syntax, ambiguous selection, geometry and overlay vetoes");
}

static CVPixelBufferRef pixels(int width, int height, OSType type) {
    CVPixelBufferRef image = NULL;
    assert(!CVPixelBufferCreate(NULL, width, height, type, NULL, &image));
    return image;
}

static void checkImage(CVPixelBufferRef image, BOOL decoded) {
    assert(CVPixelBufferGetWidth(image) == 1536 && CVPixelBufferGetHeight(image) == 2234);
    assert(!CVPixelBufferLockBaseAddress(image, kCVPixelBufferLock_ReadOnly));
    for (size_t y = 0; y < 2234; ++y) {
        uint8_t *row = (uint8_t *)CVPixelBufferGetBaseAddress(image) + y * CVPixelBufferGetBytesPerRow(image);
        for (size_t x = 0; x < 1536; ++x) {
            assert(row[4*x+2] <= (decoded ? 20 : 0));
            assert(row[4*x+1] >= (decoded ? 174 : 192));
            assert(row[4*x+3] == 255);
        }
    }
    assert(!CVPixelBufferUnlockBaseAddress(image, kCVPixelBufferLock_ReadOnly));
}

static CVPixelBufferRef testCrop(void) {
    CVPixelBufferRef source = pixels(3456, 2234, kCVPixelFormatType_32BGRA);
    assert(!CVPixelBufferLockBaseAddress(source, 0));
    for (size_t y = 0; y < 2234; ++y) {
        uint32_t *row = (uint32_t *)((uint8_t *)CVPixelBufferGetBaseAddress(source) + y * CVPixelBufferGetBytesPerRow(source));
        for (size_t x = 0; x < 3456; ++x)
            row[x] = x < 960 || x >= 2496 ? 0xffff0000 : 0xff00c000;
    }
    assert(!CVPixelBufferUnlockBaseAddress(source, 0));
    CVPixelBufferRef output = pixels(1536, 2234, kCVPixelFormatType_32BGRA);
    CVPixelBufferRef shortFrame = pixels(3456, 2233, kCVPixelFormatType_32BGRA);
    CVPixelBufferRef wrong = pixels(3456, 2234, kCVPixelFormatType_32ARGB);
    assert(!centerOnly(shortFrame, output) && !centerOnly(wrong, output));
    assert(!centerOnly(source, source) && !centerOnly(NULL, output));
    assert(centerOnly(source, output));
    checkImage(output, NO);
    CFRelease(shortFrame);
    CFRelease(wrong);
    CFRelease(output);
    puts("PASS every raw center pixel, wrong format, short frame, invalid output and missing frame");
    return source;
}

static void inspect(NSURL *url) {
    AVAsset *asset = [AVAsset assetWithURL:url];
    assert(asset.tracks.count == 2);
    AVAssetTrack *video = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
    AVAssetTrack *sound = [asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
    assert(video && sound && fabs(CMTimeGetSeconds(asset.duration) - 1) < 0.04);
    assert(fabs(CMTimeGetSeconds(video.timeRange.start) - CMTimeGetSeconds(sound.timeRange.start)) < 0.001);
    AVAssetReader *reader = [AVAssetReader assetReaderWithAsset:asset error:NULL];
    AVAssetReaderTrackOutput *picture = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:video
        outputSettings:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA)}];
    AVAssetReaderTrackOutput *audio = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:sound outputSettings:nil];
    [reader addOutput:picture];
    [reader addOutput:audio];
    assert([reader startReading]);
    int frames = 0, samples = 0, markers = 0;
    CMSampleBufferRef sample;
    while ((sample = [picture copyNextSampleBuffer])) {
        checkImage(CMSampleBufferGetImageBuffer(sample), YES);
        ++frames;
        CFRelease(sample);
    }
    while ((sample = [audio copyNextSampleBuffer])) {
        CMItemCount count = CMSampleBufferGetNumSamples(sample);
        CMBlockBufferRef data = CMSampleBufferGetDataBuffer(sample);
        if (count == 0) {
            assert(!data || !CMBlockBufferGetDataLength(data));
            ++markers;
            CFRelease(sample);
            continue;
        }
        assert(count > 0 && data);
        size_t bytes = CMBlockBufferGetDataLength(data);
        assert(bytes == (size_t)count * 8);
        float *pcm = malloc(bytes);
        assert(pcm && !CMBlockBufferCopyDataBytes(data, 0, bytes, pcm));
        for (size_t i = 0; i < bytes / 8; ++i) {
            float expected = samples % 2 ? 0.125f : -0.125f;
            assert(pcm[i*2] == expected && pcm[i*2+1] == -expected);
            ++samples;
        }
        free(pcm);
        CFRelease(sample);
    }
    assert(reader.status == AVAssetReaderStatusCompleted && frames == 30 && samples == 48000);
    printf("Reader returned %d empty audio markers\n", markers);
    puts("PASS decoded 30 frames at 1536x2234, zero red marker pixels, 48000 matching stereo pairs, starts within 1 ms");
}

int main(void) {
    @autoreleasepool {
        policies();
        CVPixelBufferRef image = testCrop();
        AudioQueue *q = calloc(1, sizeof(AudioQueue));
        assert(q);
        float stereo[3200];
        for (int i = 0; i < 1600; ++i) {
            stereo[2*i] = i % 2 ? 0.125f : -0.125f;
            stereo[2*i+1] = -stereo[2*i];
        }
        AudioBufferList input = {1, {{2, sizeof(stereo), stereo}}};
        AudioTimeStamp time = {.mHostTime = 42, .mFlags = kAudioTimeStampHostTimeValid};
        input.mNumberBuffers = 2;
        receive(q, &input, &time);
        assert(q->failed && !q->put);
        q->failed = false;
        input.mNumberBuffers = 1;
        receive(q, &input, NULL);
        assert(q->failed && !q->put);
        q->failed = false;
        q->put = Slots;
        receive(q, &input, &time);
        assert(q->failed && q->put == Slots);
        q->failed = false;
        q->put = 0;
        puts("PASS extra audio buffers, absent timestamp and queue overflow rejected");
        AudioStreamBasicDescription format = {48000, kAudioFormatLinearPCM, kAudioFormatFlagsNativeFloatPacked,
                                                8, 1, 8, 2, 32, 0};
        NSString *prefix = @"gauntlet/rounds/r5/barcapture/";
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithFormat:@"%@fixture-%@.mov", prefix, NSUUID.UUID.UUIDString]];
        Movie *movie = [[Movie alloc] initWithURL:url format:format];
        assert(movie);
        for (int i = 0; i < 30; ++i) {
            time.mHostTime = CMClockConvertHostTimeToSystemUnits(CMTimeMake(3000 + i, 30));
            receive(q, &input, &time);
            assert([movie save:image at:time.mHostTime]);
            assert([movie drain:q]);
            usleep(33000);
        }
        assert(movie.frames == 30 && movie.samples == 48000 && !movie.complete && movie.peak == 0.125f);
        assert(![movie save:image at:time.mHostTime]);
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [movie.writer finishWritingWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
        assert(!dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)));
        assert(movie.writer.status == AVAssetWriterStatusCompleted);
        inspect(url);
        assert(!unlink(url.fileSystemRepresentation));
        CFRelease(image);
        free(q);
    }
}
