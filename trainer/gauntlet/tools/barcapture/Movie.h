#import "Policy.h"

@interface Movie : NSObject
@property (readonly) AVAssetWriter *writer;
@property (readonly) NSUInteger frames;
@property (readonly) NSUInteger samples;
@property (readonly) float peak;
@property (readonly) double elapsed;
- (instancetype)initWithURL:(NSURL *)url format:(AudioStreamBasicDescription)format;
- (BOOL)save:(CVPixelBufferRef)image at:(uint64_t)tick;
- (BOOL)drain:(AudioQueue *)queue;
- (BOOL)complete;
@end
