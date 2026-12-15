#import "Clip.h"
#include <assert.h>
#include <unistd.h>

static const CGRect window = {{8, 12}, {1728, 1117}};

static CVPixelBufferRef pixels(BOOL poison) {
    CVPixelBufferRef image = NULL;
    assert(!CVPixelBufferCreate(NULL, 3456, 2234, kCVPixelFormatType_32BGRA, NULL, &image));
    assert(!CVPixelBufferLockBaseAddress(image, 0));
    for (size_t y = 0; y < 2234; ++y) {
        uint32_t *row = (uint32_t *)((uint8_t *)CVPixelBufferGetBaseAddress(image) + y * CVPixelBufferGetBytesPerRow(image));
        for (size_t x = 0; x < 3456; ++x)
            row[x] = poison || x < 960 || x >= 2496 ? 0xffff0000 : 0xff00c000;
    }
    assert(!CVPixelBufferUnlockBaseAddress(image, 0));
    return image;
}

static NSMutableDictionary *info(int i) {
    return [@{SCStreamFrameInfoStatus:@(SCFrameStatusComplete), SCStreamFrameInfoScaleFactor:@2,
        SCStreamFrameInfoContentScale:@1, SCStreamFrameInfoScreenRect:[NSValue valueWithRect:window],
        SCStreamFrameInfoContentRect:[NSValue valueWithRect:CGRectMake(0, 0, 1728, 1117)],
        SCStreamFrameInfoPresenterOverlayContentRect:[NSValue valueWithRect:CGRectNull],
        SCStreamFrameInfoDisplayTime:@(CMClockConvertHostTimeToSystemUnits(CMTimeMake(i + 3000, 30)))} mutableCopy];
}

static StopCode sendFrame(Clip *clip, CVPixelBufferRef image, NSDictionary *values) {
    CMSampleBufferRef sample = NULL;
    CMVideoFormatDescriptionRef format = NULL;
    CMSampleTimingInfo timing = {CMTimeMake(1, 30), kCMTimeZero, kCMTimeInvalid};
    assert(!CMVideoFormatDescriptionCreateForImageBuffer(NULL, image, &format));
    assert(!CMSampleBufferCreateReadyWithImageBuffer(NULL, image, format, &timing, &sample));
    if (values) {
        NSArray *items = (__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(sample, YES);
        [items.firstObject addEntriesFromDictionary:values];
    }
    StopCode code = [clip consume:sample];
    CFRelease(sample);
    CFRelease(format);
    return code;
}

static void inspect(NSURL *url, int expected) {
    AVAsset *asset = [AVAsset assetWithURL:url];
    assert(asset.tracks.count == 1);
    AVAssetTrack *video = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
    assert(video && fabs(CMTimeGetSeconds(asset.duration) - expected / 30.0) < 0.002);
    AVAssetReader *reader = [AVAssetReader assetReaderWithAsset:asset error:NULL];
    AVAssetReaderTrackOutput *picture = [AVAssetReaderTrackOutput assetReaderTrackOutputWithTrack:video
        outputSettings:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA)}];
    [reader addOutput:picture];
    assert([reader startReading]);
    int frames = 0;
    CMSampleBufferRef sample;
    while ((sample = [picture copyNextSampleBuffer])) {
        CVPixelBufferRef image = CMSampleBufferGetImageBuffer(sample);
        assert(image && CVPixelBufferGetWidth(image) == 1536 && CVPixelBufferGetHeight(image) == 2234);
        assert(!CVPixelBufferLockBaseAddress(image, kCVPixelBufferLock_ReadOnly));
        for (size_t y = 0; y < 2234; ++y) {
            uint8_t *row = (uint8_t *)CVPixelBufferGetBaseAddress(image) + y * CVPixelBufferGetBytesPerRow(image);
            for (size_t x = 0; x < 1536; ++x)
                assert(row[4*x+2] <= 20 && row[4*x+1] >= 174);
        }
        assert(!CVPixelBufferUnlockBaseAddress(image, kCVPixelBufferLock_ReadOnly));
        ++frames;
        CFRelease(sample);
    }
    assert(reader.status == AVAssetReaderStatusCompleted && frames == expected);
}

static void scenario(CVPixelBufferRef green, CVPixelBufferRef red, int count, StopCode end, NSDictionary *bad) {
    @autoreleasepool {
        NSString *path = [@"gauntlet/rounds/r5/barcapture/prefix/fixture-" stringByAppendingString:NSUUID.UUID.UUIDString];
        NSURL *dir = [NSURL fileURLWithPath:path isDirectory:YES];
        NSURL *movie = [dir URLByAppendingPathComponent:@"practice.mov"];
        Clip *clip = [[Clip alloc] initWithDirectory:dir window:window];
        assert(clip);
        assert(sendFrame(clip, red, @{SCStreamFrameInfoStatus:@(SCFrameStatusStarted)}) == PFAccept);
        assert(sendFrame(clip, red, @{SCStreamFrameInfoStatus:@(SCFrameStatusIdle)}) == PFAccept);
        assert(clip.idle == 1 && clip.frames == 0 && access(dir.fileSystemRepresentation, F_OK));
        for (int i = 0; i < count; ++i) {
            @autoreleasepool {
                for (int tries = 0; !clip.readyForFrame && tries < 2000; ++tries) usleep(1000);
                assert(sendFrame(clip, green, info(i)) == PFAccept);
                NSMutableDictionary *idle = info(i);
                idle[SCStreamFrameInfoStatus] = @(SCFrameStatusIdle);
                assert(sendFrame(clip, red, idle) == PFAccept);
            }
        }
        assert(clip.idle == (NSUInteger)count + 1 && clip.frames == (NSUInteger)count);
        if (bad) {
            assert(sendFrame(clip, red, bad) == end);
            assert(sendFrame(clip, red, info(count + 1)) == end);
        }
        assert(clip.frames == (NSUInteger)count);
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block BOOL saved = NO;
        [clip finish:end then:^(BOOL ok) {
            saved = ok;
            dispatch_semaphore_signal(done);
        }];
        assert(!dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 12 * NSEC_PER_SEC)));
        assert(clip.reason == end);
        assert(sendFrame(clip, red, info(count + 2)) == end);
        assert(saved == (count > 0 && end != PFCancelled));
        if (saved) {
            inspect(movie, count);
            assert(!unlink(movie.fileSystemRepresentation));
        } else assert(access(movie.fileSystemRepresentation, F_OK));
        if (count > 0) assert(!rmdir(dir.fileSystemRepresentation));
        else assert(access(dir.fileSystemRepresentation, F_OK));
        printf("PASS reason=%d frames=%d idle=%zu saved=%d\n", end, count, clip.idle, saved);
        fflush(stdout);
    }
}

int main(void) {
    @autoreleasepool {
        CVPixelBufferRef green = pixels(NO), red = pixels(YES);
        assert(explicitStop([NSError errorWithDomain:SCStreamErrorDomain code:SCStreamErrorUserStopped userInfo:nil]));
        assert(explicitStop([NSError errorWithDomain:SCStreamErrorDomain code:SCStreamErrorUserDeclined userInfo:nil]));
        assert(!explicitStop([NSError errorWithDomain:SCStreamErrorDomain code:SCStreamErrorSystemStoppedStream userInfo:nil]));
        scenario(green, red, 0, PFStatus, @{SCStreamFrameInfoStatus:@(SCFrameStatusBlank)});
        scenario(green, red, 1, PFStatus, @{SCStreamFrameInfoStatus:@(SCFrameStatusStopped)});
        scenario(green, red, 2, PFCancelled, nil);
        scenario(green, red, 3, PFInactive, nil);
        scenario(green, red, 4, PFTimeOrder, info(3));
        scenario(green, red, 4, PFTimeGap, info(40));
        scenario(green, red, 4, PFConnection, nil);
        scenario(green, red, 5, PFDuration, nil);
        NSMutableDictionary *bad = info(5);
        bad[SCStreamFrameInfoPresenterOverlayContentRect] = [NSValue valueWithRect:CGRectMake(0, 0, 1, 1)];
        scenario(green, red, 5, PFPresenter, bad);
        bad = info(6);
        bad[SCStreamFrameInfoScreenRect] = [NSValue valueWithRect:CGRectOffset(window, 1, 0)];
        scenario(green, red, 6, PFWindowOrigin, bad);
        bad[SCStreamFrameInfoStatus] = @(SCFrameStatusIdle);
        scenario(green, red, 6, PFWindowOrigin, bad);
        bad = info(7);
        [bad removeObjectForKey:SCStreamFrameInfoContentRect];
        scenario(green, red, 7, PFContentRect, bad);
        bad = info(8);
        bad[SCStreamFrameInfoScaleFactor] = @1;
        scenario(green, red, 8, PFPixelScale, bad);
        scenario(green, red, 630, PFStatus, @{SCStreamFrameInfoStatus:@(SCFrameStatusSuspended)});
        CFRelease(red);
        CFRelease(green);
        puts("PASS all saved samples decoded, exact durations, no audio, no edge, idle, rejected or subsequent red pixels");
    }
}
