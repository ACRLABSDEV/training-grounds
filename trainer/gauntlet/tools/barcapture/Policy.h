#import <AVFoundation/AVFoundation.h>
#import <CoreAudio/CoreAudio.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <Security/Security.h>
#include <stdatomic.h>

enum { Width = 3456, Height = 2234, Inset = 960, SafeWidth = Width - 2 * Inset,
       Slots = 128, MaxFrames = 4096, Seconds = 30 };

static inline BOOL ready(const char *answer) {
    return answer && strcmp(answer, "READY CHAT HIDDEN VOICE OFF\n") == 0;
}

static inline BOOL game(NSString *name, NSString *bundle, pid_t pid) {
    return pid > 0 && [name isEqual:@"World of Warcraft"] &&
        [bundle.lowercaseString isEqual:@"com.blizzard.worldofwarcraft"];
}

static inline SecRequirementRef requirement(NSString *bundle) {
    if (![bundle.lowercaseString isEqual:@"com.blizzard.worldofwarcraft"]) return NULL;
    NSString *rule = [NSString stringWithFormat:
        @"anchor apple generic and identifier \"%@\" and certificate leaf[subject.O] = \"Blizzard Entertainment, Inc.\" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists", bundle];
    SecRequirementRef result = NULL;
    if (SecRequirementCreateWithString((__bridge CFStringRef)rule, kSecCSDefaultFlags, &result)) return NULL;
    return result;
}

static inline BOOL singleWindow(SCShareableContentStyle style, NSUInteger windows, NSUInteger displays,
                                NSUInteger apps, BOOL sameOwner, NSUInteger windowID, BOOL onScreen,
                                NSInteger layer, CGSize size, CGSize content, double scale) {
    CGSize reference = CGSizeMake(Width / 2, Height / 2);
    return style == SCShareableContentStyleWindow && windows == 1 && !displays &&
        (apps == 0 || (apps == 1 && sameOwner)) && windowID && onScreen && !layer &&
        CGSizeEqualToSize(size, reference) && CGSizeEqualToSize(content, reference) && scale == 2;
}

static inline BOOL rect(id raw, CGRect *rect) {
    if ([raw isKindOfClass:NSDictionary.class])
        return CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)raw, rect);
    if ([raw isKindOfClass:NSValue.class] && strcmp([raw objCType], @encode(CGRect)) == 0) {
        *rect = [raw rectValue];
        return YES;
    }
    return NO;
}

static inline BOOL geometry(NSDictionary *frame, CGRect window) {
    CGRect content, screen, overlay;
    id presenter = frame[SCStreamFrameInfoPresenterOverlayContentRect];
    if (presenter) {
        if (!rect(presenter, &overlay)) return NO;
        BOOL null = overlay.origin.x == CGRectNull.origin.x && overlay.origin.y == CGRectNull.origin.y &&
            overlay.size.width == 0 && overlay.size.height == 0;
        if (!null && !CGRectEqualToRect(overlay, CGRectZero)) return NO;
    }
    if (@available(macOS 27.0, *)) {
        id orientation = frame[SCStreamFrameInfoVideoOrientation];
        if (orientation && ![orientation isEqual:@1]) return NO;
    }
    return [frame[SCStreamFrameInfoStatus] isEqual:@(SCFrameStatusComplete)] &&
        [frame[SCStreamFrameInfoScaleFactor] isEqual:@2] &&
        [frame[SCStreamFrameInfoContentScale] isEqual:@1] &&
        rect(frame[SCStreamFrameInfoScreenRect], &screen) && CGRectEqualToRect(screen, window) &&
        rect(frame[SCStreamFrameInfoContentRect], &content) &&
        CGRectEqualToRect(content, CGRectMake(0, 0, Width / 2, Height / 2));
}

static inline BOOL centerOnly(CVPixelBufferRef source, CVPixelBufferRef output) {
    if (!source || !output || CVPixelBufferGetWidth(source) != Width ||
        CVPixelBufferGetHeight(source) != Height || CVPixelBufferGetWidth(output) != SafeWidth ||
        CVPixelBufferGetHeight(output) != Height || CVPixelBufferIsPlanar(source) ||
        CVPixelBufferIsPlanar(output) || CVPixelBufferGetPixelFormatType(source) != kCVPixelFormatType_32BGRA ||
        CVPixelBufferGetPixelFormatType(output) != kCVPixelFormatType_32BGRA ||
        CVPixelBufferLockBaseAddress(source, kCVPixelBufferLock_ReadOnly)) return NO;
    BOOL locked = CVPixelBufferLockBaseAddress(output, 0) == kCVReturnSuccess;
    size_t stride = CVPixelBufferGetBytesPerRow(source), pitch = CVPixelBufferGetBytesPerRow(output);
    uint8_t *in = CVPixelBufferGetBaseAddress(source);
    uint8_t *out = locked ? CVPixelBufferGetBaseAddress(output) : NULL;
    BOOL valid = in && out && stride >= 4 * Width && pitch >= 4 * SafeWidth;
    if (valid) {
        for (size_t y = 0; y < Height; ++y) {
            memcpy(out + y*pitch, in + y*stride + 4*Inset, 4*SafeWidth);
            memset(out + y*pitch + 4*SafeWidth, 0, pitch - 4*SafeWidth);
        }
    }
    if (locked && CVPixelBufferUnlockBaseAddress(output, 0)) valid = NO;
    return !CVPixelBufferUnlockBaseAddress(source, kCVPixelBufferLock_ReadOnly) && valid;
}

typedef struct {
    uint64_t time;
    unsigned frames;
    float samples[MaxFrames * 2];
} Block;

typedef struct {
    atomic_uint put, take;
    atomic_bool failed;
    Block data[Slots];
} AudioQueue;

static inline void receive(AudioQueue *q, const AudioBufferList *input, const AudioTimeStamp *time) CA_REALTIME_API {
    unsigned at = q->put;
    if (!input || input->mNumberBuffers != 1 || !time || !time->mHostTime ||
        !(time->mFlags & kAudioTimeStampHostTimeValid) || at - q->take >= Slots) {
        q->failed = true;
        return;
    }
    const AudioBuffer *buffer = input->mBuffers;
    Block *block = &q->data[at % Slots];
    if (buffer->mNumberChannels != 2 || !buffer->mData || !buffer->mDataByteSize ||
        buffer->mDataByteSize > sizeof(block->samples) || buffer->mDataByteSize % 8) {
        q->failed = true;
        return;
    }
    block->time = time->mHostTime;
    block->frames = buffer->mDataByteSize / 8;
    memcpy(block->samples, buffer->mData, buffer->mDataByteSize);
    q->put = at + 1;
}
