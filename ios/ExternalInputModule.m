#import "ExternalInputModule.h"
#import <GameController/GameController.h>
#import <stdarg.h>

static NSString *const KeyboardChangedEvent = @"externalKeyboardChanged";

@implementation ExternalInputModule
{
  BOOL _hasExternalKeyboard;
  BOOL _hasInitializedKeyboardState;
  BOOL _hasListeners;
}

RCT_EXPORT_MODULE(ExternalInput);

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (instancetype)init
{
  self = [super init];
  if (self) {
    GCKeyboard *coalescedKeyboard = [GCKeyboard coalescedKeyboard];
    _hasExternalKeyboard = coalescedKeyboard != nil;
    _hasInitializedKeyboardState = YES;

    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(handleKeyboardDidConnect:)
                                                 name:GCKeyboardDidConnectNotification
                                               object:nil];
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(handleKeyboardDidDisconnect:)
                                                 name:GCKeyboardDidDisconnectNotification
                                               object:nil];
  }
  return self;
}

- (void)dealloc
{
  [[NSNotificationCenter defaultCenter] removeObserver:self];
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[ KeyboardChangedEvent ];
}

- (void)startObserving
{
  _hasListeners = YES;
  [self sendEventWithName:KeyboardChangedEvent body:nil];
}

- (void)stopObserving
{
  _hasListeners = NO;
}

- (void)setExternalKeyboardConnected:(BOOL)connected
{
  _hasExternalKeyboard = connected;
  _hasInitializedKeyboardState = YES;
  if (_hasListeners) {
    [self sendEventWithName:KeyboardChangedEvent body:nil];
  }
}

- (void)handleKeyboardDidConnect:(NSNotification *)notification
{
  [self setExternalKeyboardConnected:YES];
}

- (void)handleKeyboardDidDisconnect:(NSNotification *)notification
{
  [self setExternalKeyboardConnected:NO];
}

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(isExternalKeyboardConnected)
{
  BOOL fallbackFromCoalesced = [GCKeyboard coalescedKeyboard] != nil;
  BOOL hasExternalKeyboard = _hasInitializedKeyboardState ? _hasExternalKeyboard : fallbackFromCoalesced;
  return @(hasExternalKeyboard);
}

@end
