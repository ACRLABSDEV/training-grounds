#import "Policy.h"
#import <CoreAudio/CATapDescription.h>
#import <CoreAudio/AudioHardwareTapping.h>

static OSStatus copyAudio(AudioObjectID device, const AudioTimeStamp *now, const AudioBufferList *in,
                          const AudioTimeStamp *time, AudioBufferList *out, const AudioTimeStamp *outputTime,
                          void *context) CA_REALTIME_API {
    (void)device;
    (void)now;
    (void)out;
    (void)outputTime;
    receive(context, in, time);
    return noErr;
}

static BOOL property(AudioObjectID target, AudioObjectPropertySelector key, void *value, UInt32 length) {
    AudioObjectPropertyAddress address = {key, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    UInt32 size = length;
    return target && !AudioObjectGetPropertyData(target, &address, 0, NULL, &size, value) && size == length;
}

static id object(AudioObjectID target, AudioObjectPropertySelector key) {
    CFTypeRef value = NULL;
    return property(target, key, &value, sizeof(value)) ? CFBridgingRelease(value) : nil;
}

static AudioObjectID outputProcess(pid_t pid) {
    AudioObjectPropertyAddress find = {kAudioHardwarePropertyTranslatePIDToProcessObject,
        kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    AudioObjectID process = kAudioObjectUnknown;
    UInt32 size = sizeof(process), output = 0, input = 0;
    pid_t confirmed = 0;
    if (pid <= 0 || AudioObjectGetPropertyData(kAudioObjectSystemObject, &find, sizeof(pid), &pid, &size, &process) ||
        size != sizeof(process) || !property(process, kAudioProcessPropertyPID, &confirmed, sizeof(confirmed)) ||
        confirmed != pid || !property(process, kAudioProcessPropertyIsRunningOutput, &output, sizeof(output)) ||
        !output || !property(process, kAudioProcessPropertyIsRunningInput, &input, sizeof(input)) || input)
        return kAudioObjectUnknown;
    return process;
}

@interface GameSound : NSObject
@property (readonly) AudioQueue *queue;
@property (readonly) AudioStreamBasicDescription format;
- (BOOL)prepare:(pid_t)pid;
- (BOOL)restricted;
- (BOOL)start;
- (void)stop;
@end

@implementation GameSound {
    pid_t _pid;
    AudioObjectID _target, _tap, _device;
    AudioDeviceIOProcID _callback;
    NSString *_uid;
}

- (BOOL)restricted {
    CATapDescription *desc = object(_tap, kAudioTapPropertyDescription);
    NSArray *devices = object(_device, kAudioAggregateDevicePropertyFullSubDeviceList);
    NSArray *taps = object(_device, kAudioAggregateDevicePropertyTapList);
    return _target && _target == outputProcess(_pid) && [desc isKindOfClass:CATapDescription.class] &&
        desc.isPrivate && !desc.isExclusive && !desc.isProcessRestoreEnabled && !desc.bundleIDs.count &&
        [desc.processes isEqual:@[@(_target)]] && [devices isEqual:@[]] && [taps isEqual:@[_uid]];
}

- (BOOL)prepare:(pid_t)pid {
    _pid = pid;
    _target = outputProcess(pid);
    if (!_target) return NO;
    CATapDescription *desc = [[CATapDescription alloc] initStereoMixdownOfProcesses:@[@(_target)]];
    desc.name = @"Practice sound";
    desc.exclusive = NO;
    [desc setPrivate:YES];
    desc.processRestoreEnabled = NO;
    desc.muteBehavior = CATapUnmuted;
    if (!desc.isPrivate || desc.isExclusive || desc.bundleIDs.count || desc.isProcessRestoreEnabled ||
        ![desc.processes isEqual:@[@(_target)]] || AudioHardwareCreateProcessTap(desc, &_tap) || !_tap) return NO;
    _uid = object(_tap, kAudioTapPropertyUID);
    if (!_uid.length || !property(_tap, kAudioTapPropertyFormat, &_format, sizeof(_format))) return NO;
    NSDictionary *configuration = @{
        @kAudioAggregateDeviceNameKey:@"Practice audio",
        @kAudioAggregateDeviceUIDKey:NSUUID.UUID.UUIDString,
        @kAudioAggregateDeviceIsPrivateKey:@YES,
        @kAudioAggregateDeviceSubDeviceListKey:@[],
        @kAudioAggregateDeviceTapListKey:@[@{@kAudioSubTapUIDKey:_uid}]};
    if (AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)configuration, &_device) ||
        !_device || !self.restricted) return NO;
    _queue = calloc(1, sizeof(AudioQueue));
    return _queue && !AudioDeviceCreateIOProcID(_device, copyAudio, _queue, &_callback);
}

- (BOOL)start {
    return _callback && self.restricted && !AudioDeviceStart(_device, _callback);
}

- (void)stop {
    if (_callback) {
        AudioDeviceStop(_device, _callback);
        AudioDeviceDestroyIOProcID(_device, _callback);
        _callback = NULL;
    }
    if (_device) AudioHardwareDestroyAggregateDevice(_device);
    if (_tap) AudioHardwareDestroyProcessTap(_tap);
    _tap = _device = 0;
}

- (void)dealloc {
    [self stop];
    free(_queue);
}
@end
