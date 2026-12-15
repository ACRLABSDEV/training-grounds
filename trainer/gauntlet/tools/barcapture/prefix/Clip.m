#import "Clip.h"
#include <sys/stat.h>
#include <unistd.h>

static StopCode verify(NSDictionary *frame, CGRect window, BOOL notification) {
    if (!notification && ![frame[SCStreamFrameInfoStatus] isEqual:@(SCFrameStatusComplete)]) return PFStatus;
    id scale = frame[SCStreamFrameInfoScaleFactor], ratio = frame[SCStreamFrameInfoContentScale];
    if ((!notification || scale) && ![scale isEqual:@2]) return PFPixelScale;
    if ((!notification || ratio) && ![ratio isEqual:@1]) return PFContentScale;
    if (@available(macOS 27.0, *)) {
        id orientation = frame[SCStreamFrameInfoVideoOrientation];
        if (orientation && ![orientation isEqual:@1]) return PFOrientation;
    }
    CGRect screen, content, overlay;
    if (!notification || frame[SCStreamFrameInfoScreenRect]) {
        if (!rect(frame[SCStreamFrameInfoScreenRect], &screen)) return PFScreenRect;
        if (!CGPointEqualToPoint(screen.origin, window.origin)) return PFWindowOrigin;
        if (!CGSizeEqualToSize(screen.size, window.size)) return PFWindowSize;
    }
    if (!notification || frame[SCStreamFrameInfoContentRect]) {
        if (!rect(frame[SCStreamFrameInfoContentRect], &content)) return PFContentRect;
        if (!CGPointEqualToPoint(content.origin, CGPointZero)) return PFContentOrigin;
        if (!CGSizeEqualToSize(content.size, CGSizeMake(Width / 2, Height / 2))) return PFContentSize;
    }
    if (frame[SCStreamFrameInfoPresenterOverlayContentRect]) {
        if (!rect(frame[SCStreamFrameInfoPresenterOverlayContentRect], &overlay) ||
            !CGSizeEqualToSize(overlay.size, CGSizeZero) ||
            (!CGPointEqualToPoint(overlay.origin, CGPointZero) &&
             !(overlay.origin.x == CGRectNull.origin.x && overlay.origin.y == CGRectNull.origin.y))) return PFPresenter;
    }
    if (!notification && !geometry(frame, window)) return PFOtherGeometry;
    return PFAccept;
}

@implementation Clip {
    NSURL *_directory, *_output;
    CGRect _window;
    AVAssetWriter *_writer;
    AVAssetWriterInputPixelBufferAdaptor *_picture;
    CMTime _first, _last;
    BOOL _started, _closing, _created;
}

- (instancetype)initWithDirectory:(NSURL *)directory window:(CGRect)window {
    if (!(self = [super init]) || !directory.isFileURL ||
        !CGSizeEqualToSize(window.size, CGSizeMake(Width / 2, Height / 2))) return nil;
    _directory = directory;
    _window = window;
    _status = -1;
    return self;
}

- (BOOL)prepare {
    _output = [_directory URLByAppendingPathComponent:@"practice.mov"];
    _writer = [AVAssetWriter assetWriterWithURL:_output fileType:AVFileTypeQuickTimeMovie error:NULL];
    _writer.directoryForTemporaryFiles = _directory;
    _writer.movieFragmentInterval = CMTimeMake(1, 1);
    NSDictionary *settings = @{AVVideoCodecKey:AVVideoCodecTypeH264,
        AVVideoWidthKey:@(SafeWidth), AVVideoHeightKey:@(Height),
        AVVideoCompressionPropertiesKey:@{AVVideoAverageBitRateKey:@18000000, AVVideoMaxKeyFrameIntervalKey:@30,
            AVVideoExpectedSourceFrameRateKey:@30, AVVideoAllowFrameReorderingKey:@NO}};
    AVAssetWriterInput *video = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                                  outputSettings:settings];
    video.expectsMediaDataInRealTime = YES;
    if (![_writer canAddInput:video]) return NO;
    [_writer addInput:video];
    _picture = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:video
        sourcePixelBufferAttributes:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferWidthKey:@(SafeWidth), (id)kCVPixelBufferHeightKey:@(Height)}];
    _created = [_writer startWriting];
    return _created;
}

- (BOOL)readyForFrame {
    return !_writer || _picture.assetWriterInput.readyForMoreMediaData;
}

- (NSInteger)writerStatus {
    return _writer ? (NSInteger)_writer.status : -1;
}

- (double)seconds {
    return _frames ? CMTimeGetSeconds(CMTimeSubtract(_last, _first)) : 0;
}

- (StopCode)appendValidFrame:(CMSampleBufferRef)sample {
    _status = -1;
    if (!sample || !CMSampleBufferIsValid(sample)) return PFInvalidSample;
    NSArray *attachments = (__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(sample, NO);
    if (attachments.count != 1 || ![attachments.firstObject isKindOfClass:NSDictionary.class]) return PFAttachments;
    NSDictionary *frame = attachments.firstObject;
    id status = frame[SCStreamFrameInfoStatus];
    if ([status isKindOfClass:NSNumber.class] && [status integerValue] >= 0 && [status integerValue] <= 5)
        _status = [status integerValue];
    BOOL idle = [status isEqual:@(SCFrameStatusIdle)];
    if (idle || (!_started && !_frames && [status isEqual:@(SCFrameStatusStarted)])) {
        StopCode notification = verify(frame, _window, YES);
        if (notification != PFAccept) return notification;
        if (idle) ++_idle;
        else _started = YES;
        return PFAccept;
    }
    StopCode cause = verify(frame, _window, NO);
    if (cause != PFAccept) return cause;
    id tick = frame[SCStreamFrameInfoDisplayTime];
    if (![tick isKindOfClass:NSNumber.class] || !isfinite([tick doubleValue]) || [tick longLongValue] <= 0)
        return PFClock;
    CMTime stamp = CMClockMakeHostTimeFromSystemUnits([tick unsignedLongLongValue]);
    if (_frames) {
        if (CMTimeCompare(stamp, _last) <= 0) return PFTimeOrder;
        if (CMTimeGetSeconds(CMTimeSubtract(stamp, _last)) > 0.5) return PFTimeGap;
        if (CMTimeGetSeconds(CMTimeSubtract(stamp, _first)) >= Seconds) return PFDuration;
    }
    if (!CMSampleBufferDataIsReady(sample) || CMSampleBufferGetNumSamples(sample) != 1) return PFInvalidSample;
    CVPixelBufferRef image = CMSampleBufferGetImageBuffer(sample);
    if (!image || CVPixelBufferGetWidth(image) != Width || CVPixelBufferGetHeight(image) != Height) return PFBufferSize;
    if (CVPixelBufferIsPlanar(image) || CVPixelBufferGetPixelFormatType(image) != kCVPixelFormatType_32BGRA)
        return PFBufferFormat;
    if (!_frames) {
        if (mkdir(_directory.fileSystemRepresentation, 0700)) return PFReserved;
        if (![self prepare]) return PFWriter;
        _first = stamp;
        [_writer startSessionAtSourceTime:_first];
    }
    if (_writer.status != AVAssetWriterStatusWriting) return PFWriter;
    if (!self.readyForFrame) return PFBackpressure;
    CVPixelBufferRef cropped = NULL;
    CVPixelBufferPoolRef pool = _picture.pixelBufferPool;
    if (!pool || CVPixelBufferPoolCreatePixelBuffer(NULL, pool, &cropped)) return PFPool;
    BOOL clean = centerOnly(image, cropped);
    BOOL written = clean && [_picture appendPixelBuffer:cropped withPresentationTime:stamp];
    CFRelease(cropped);
    if (!clean) return PFCrop;
    if (!written) return PFAppend;
    _last = stamp;
    ++_frames;
    return PFAccept;
}

- (StopCode)consume:(CMSampleBufferRef)sample {
    if (_reason == PFAccept && !_closing) _reason = [self appendValidFrame:sample];
    return _reason;
}

- (void)discard {
    _closing = YES;
    _reason = PFCancelled;
    if (_writer.status == AVAssetWriterStatusWriting) [_writer cancelWriting];
    if (_created) unlink(_output.fileSystemRepresentation);
}

- (void)finish:(StopCode)reason then:(void (^)(BOOL))completion {
    if (reason == PFCancelled) [self discard];
    if (_closing) {
        completion(NO);
        return;
    }
    _closing = YES;
    if (_reason == PFAccept) _reason = reason;
    if (!_frames || _writer.status != AVAssetWriterStatusWriting) {
        if (!_frames && _writer.status == AVAssetWriterStatusWriting) [_writer cancelWriting];
        completion(NO);
        return;
    }
    CMTime end = CMTimeMinimum(CMTimeAdd(_last, CMTimeMake(1, 30)), CMTimeAdd(_first, CMTimeMake(Seconds, 1)));
    [_writer endSessionAtSourceTime:end];
    [_picture.assetWriterInput markAsFinished];
    [_writer finishWritingWithCompletionHandler:^{
        completion(self->_writer.status == AVAssetWriterStatusCompleted);
    }];
}
@end
