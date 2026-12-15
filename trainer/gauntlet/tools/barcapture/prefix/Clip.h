#import "../Policy.h"

typedef NS_ENUM(int, StopCode) {
    PFAccept = 0, PFDuration = 1, PFCancelled = 2,
    PFArguments = 10, PFBackground = 11, PFGrant = 12, PFIdentity = 13, PFWindow = 14, PFFilter = 15, PFReserved = 16,
    PFConnection = 17, PFInactive = 18, PFEffect = 19, PFWrongSource = 20, PFInvalidSample = 21, PFAttachments = 22,
    PFStatus = 23, PFPixelScale = 24, PFContentScale = 25, PFOrientation = 26, PFPresenter = 27, PFScreenRect = 28,
    PFWindowOrigin = 29, PFWindowSize = 30, PFContentRect = 31, PFContentOrigin = 32, PFContentSize = 33,
    PFOtherGeometry = 34, PFClock = 35, PFTimeOrder = 36, PFTimeGap = 37, PFBufferSize = 38, PFBufferFormat = 39,
    PFWriter = 40, PFBackpressure = 41, PFPool = 42, PFCrop = 43, PFAppend = 44, PFTimeout = 45
};

static inline BOOL explicitStop(NSError *error) {
    return [error.domain isEqual:SCStreamErrorDomain] &&
        (error.code == SCStreamErrorUserStopped || error.code == SCStreamErrorUserDeclined);
}

@interface Clip : NSObject
@property (readonly) NSUInteger frames;
@property (readonly) NSUInteger idle;
@property (readonly) double seconds;
@property (readonly) StopCode reason;
@property (readonly) NSInteger status;
@property (readonly) BOOL readyForFrame;
@property (readonly) NSInteger writerStatus;
- (instancetype)initWithDirectory:(NSURL *)directory window:(CGRect)window;
- (StopCode)consume:(CMSampleBufferRef)sample;
- (void)finish:(StopCode)reason then:(void (^)(BOOL))completion;
- (void)discard;
@end
