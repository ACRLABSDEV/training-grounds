#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>

static void measure(CGImageRef image) {
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
    CGContextRef bitmap = CGBitmapContextCreate(NULL, w, h, 8, 4 * w, rgb, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGContextDrawImage(bitmap, CGRectMake(0, 0, w, h), image);
    uint8_t *bytes = CGBitmapContextGetData(bitmap);
    printf("%zux%zu\n", w, h);
    for (size_t row = 0; row < h; row += 40) {
        size_t end = 0;
        uint8_t *start = bytes + row * 4 * w;
        for (size_t x = 20; x < w / 2; ++x) {
            BOOL flat = YES;
            for (int c = 0; c < 3; ++c)
                flat &= abs(start[4*x+c] - start[4*20]) < 5;
            if (!flat) break;
            end = x;
        }
        if (end > w / 8)
            printf("  y=%zu uniform gray until x=%zu\n", row, end);
    }
    CGContextRelease(bitmap);
    CGColorSpaceRelease(rgb);
}

int main(void) {
    @autoreleasepool {
        for (NSString *file in @[@"live_combat_a", @"live_combat_b", @"live_combat_c", @"live_out_of_combat"]) {
            NSURL *url = [NSURL fileURLWithPath:[NSString stringWithFormat:@"gauntlet/bar/screens/%@.jpg", file]];
            CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
            if (!source) return 1;
            CGImageRef image = CGImageSourceCreateImageAtIndex(source, 0, NULL);
            if (!image) return 1;
            printf("%s ", file.UTF8String);
            measure(image);
            CGImageRelease(image);
            CFRelease(source);
        }
        for (int i = 1; i <= 2; ++i) {
            NSURL *url = [NSURL fileURLWithPath:[NSString stringWithFormat:@"gauntlet/bar/motion/game_fight_%d.mp4", i]];
            AVAsset *asset = [AVAsset assetWithURL:url];
            AVAssetImageGenerator *gen = [AVAssetImageGenerator assetImageGeneratorWithAsset:asset];
            CGImageRef image = [gen copyCGImageAtTime:CMTimeMake(1, 1) actualTime:NULL error:NULL];
            if (!image) return 1;
            printf("game_fight_%d audio tracks=%tu ", i, [asset tracksWithMediaType:AVMediaTypeAudio].count);
            measure(image);
            CGImageRelease(image);
        }
    }
}
