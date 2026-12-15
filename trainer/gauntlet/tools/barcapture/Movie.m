#import "Movie.h"

@implementation Movie {
    AVAssetWriterInput *_sound;
    AVAssetWriterInputPixelBufferAdaptor *_picture;
    CMAudioFormatDescriptionRef _format;
    CMTime _first, _last, _audioEnd;
    double _rate;
}

- (instancetype)initWithURL:(NSURL *)url format:(AudioStreamBasicDescription)format {
    if (!(self = [super init]) || format.mFormatID != kAudioFormatLinearPCM ||
        !(format.mFormatFlags & kAudioFormatFlagIsFloat) ||
        (format.mFormatFlags & (kAudioFormatFlagIsNonInterleaved | kAudioFormatFlagIsBigEndian)) ||
        format.mChannelsPerFrame != 2 || format.mBitsPerChannel != 32 ||
        format.mBytesPerFrame != 8 || format.mFramesPerPacket != 1 || format.mBytesPerPacket != 8 ||
        (format.mSampleRate != 48000 && format.mSampleRate != 44100) ||
        CMAudioFormatDescriptionCreate(NULL, &format, 0, NULL, 0, NULL, NULL, &_format)) return nil;
    _rate = format.mSampleRate;
    _writer = [AVAssetWriter assetWriterWithURL:url fileType:AVFileTypeQuickTimeMovie error:NULL];
    _writer.directoryForTemporaryFiles = url.URLByDeletingLastPathComponent;
    _sound = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio outputSettings:nil
                                             sourceFormatHint:_format];
    NSDictionary *settings = @{AVVideoCodecKey:AVVideoCodecTypeH264,
        AVVideoWidthKey:@(SafeWidth), AVVideoHeightKey:@(Height),
        AVVideoCompressionPropertiesKey:@{AVVideoAverageBitRateKey:@18000000,
            AVVideoExpectedSourceFrameRateKey:@30, AVVideoAllowFrameReorderingKey:@NO}};
    AVAssetWriterInput *video = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                                  outputSettings:settings];
    video.expectsMediaDataInRealTime = YES;
    _sound.expectsMediaDataInRealTime = YES;
    if (![_writer canAddInput:video]) return nil;
    [_writer addInput:video];
    if (![_writer canAddInput:_sound]) return nil;
    [_writer addInput:_sound];
    _picture = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:video
        sourcePixelBufferAttributes:@{(id)kCVPixelBufferPixelFormatTypeKey:@(kCVPixelFormatType_32BGRA),
            (id)kCVPixelBufferWidthKey:@(SafeWidth), (id)kCVPixelBufferHeightKey:@(Height)}];
    if (![_writer startWriting]) return nil;
    return self;
}

- (void)dealloc {
    if (_format) CFRelease(_format);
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

- (BOOL)drain:(AudioQueue *)q {
    if (q->failed) return NO;
    while (q->take != q->put) {
        Block *block = &q->data[q->take % Slots];
        CMTime stamp = CMClockMakeHostTimeFromSystemUnits(block->time);
        if (_frames && CMTimeCompare(stamp, _first) >= 0) {
            if (!_sound.readyForMoreMediaData) break;
            if (fabs(CMTimeGetSeconds(CMTimeSubtract(stamp, _samples ? _audioEnd : _first))) > 0.1) return NO;
            size_t bytes = 8 * block->frames;
            CMBlockBufferRef data = NULL;
            CMSampleBufferRef sample = NULL;
            if (CMBlockBufferCreateWithMemoryBlock(NULL, NULL, bytes, NULL, NULL, 0, bytes, 0, &data)) return NO;
            BOOL ok = !CMBlockBufferReplaceDataBytes(block->samples, data, 0, bytes) &&
                !CMAudioSampleBufferCreateReadyWithPacketDescriptions(NULL, data, _format, block->frames,
                                                                      stamp, NULL, &sample) &&
                [_sound appendSampleBuffer:sample];
            if (sample) CFRelease(sample);
            CFRelease(data);
            if (!ok) return NO;
            for (size_t i = 0; i < block->frames * 2; ++i)
                _peak = fmaxf(_peak, fabsf(block->samples[i]));
            _samples += block->frames;
            _audioEnd = CMTimeAdd(stamp, CMTimeMake(block->frames, (int32_t)_rate));
        }
        ++q->take;
    }
    return !q->failed;
}

- (double)elapsed {
    return _frames ? CMTimeGetSeconds(CMTimeSubtract(_last, _first)) : 0;
}

- (BOOL)complete {
    return self.elapsed >= Seconds - 1 && _frames >= Seconds * 20 && _peak > 0.0001f &&
        fabs(self.elapsed - _samples / _rate) < 0.2 &&
        fabs(CMTimeGetSeconds(CMTimeSubtract(_last, _audioEnd))) < 0.2;
}
@end
