#import <SocketRocket/SRWebSocket.h>
#import <React/RCTWebSocketModule.h>
#import "Challenge.h"

// SocketRocket negotiates TLS 1.2 at most, so its sockets cannot reach servers that only accept TLS 1.3.
// This subclass keeps the SRWebSocket interface React Native expects and runs the connection on NSURLSession.
@interface URLSessionWebSocket : SRWebSocket <NSURLSessionWebSocketDelegate>
@end

static const NSTimeInterval kClosePongTimeout = 5;
static const NSInteger kBadResponseErrorCode = 2132;

@implementation URLSessionWebSocket {
  NSURLRequest *_request;
  NSURLSession *_session;
  NSURLSessionWebSocketTask *_task;
  SRReadyState _state;
  NSString *_negotiatedProtocol;
  NSInteger _closeCode;
  NSString *_closeReason;
  BOOL _closeSent;
  BOOL _deliveryUnconfirmed;
}

+ (void)load
{
  RCTSetCustomSRWebSocketProvider(^SRWebSocket *(NSURLRequest *request) {
    return [[URLSessionWebSocket alloc] initWithURLRequest:request];
  });
}

- (instancetype)initWithURLRequest:(NSURLRequest *)request protocols:(NSArray<NSString *> *)protocols securityPolicy:(SRSecurityPolicy *)securityPolicy
{
  self = [super initWithURLRequest:request protocols:protocols securityPolicy:securityPolicy];
  if (self) {
    NSMutableURLRequest *mutableRequest = [request mutableCopy];
    // SocketRocket always sends Origin, and some servers and proxies check it
    if (![mutableRequest valueForHTTPHeaderField:@"Origin"]) {
      [mutableRequest setValue:[URLSessionWebSocket originForURL:request.URL] forHTTPHeaderField:@"Origin"];
    }
    _request = mutableRequest;
    _state = SR_CONNECTING;
  }
  return self;
}

+ (NSString *)originForURL:(NSURL *)url
{
  NSString *scheme = url.scheme.lowercaseString;
  BOOL secure = [scheme isEqualToString:@"wss"] || [scheme isEqualToString:@"https"];
  NSMutableString *origin = [NSMutableString stringWithFormat:@"%@://%@", secure ? @"https" : @"http", url.host];
  NSInteger defaultPort = secure ? 443 : 80;
  if (url.port && url.port.integerValue != defaultPort) {
    [origin appendFormat:@":%@", url.port];
  }
  return origin;
}

- (void)setDelegateDispatchQueue:(dispatch_queue_t)queue
{
  NSAssert(queue == dispatch_get_main_queue(), @"URLSessionWebSocket runs its session and delegate callbacks on the main queue");
  [super setDelegateDispatchQueue:queue];
}

- (SRReadyState)readyState
{
  return _state;
}

- (NSString *)protocol
{
  return _negotiatedProtocol;
}

- (void)open
{
  NSAssert(!_task, @"Cannot call -open on a socket more than once");
  _session = [NSURLSession sessionWithConfiguration:[NSURLSessionConfiguration ephemeralSessionConfiguration] delegate:self delegateQueue:[NSOperationQueue mainQueue]];
  _task = [_session webSocketTaskWithRequest:_request];
  // SocketRocket has no message size limit; the task defaults to 1 MiB
  _task.maximumMessageSize = NSIntegerMax;
  [_task resume];
  [self receiveNextMessage];
}

- (void)receiveNextMessage
{
  __weak __typeof(self) weakSelf = self;
  [_task receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage *message, NSError *error) {
    __strong __typeof(weakSelf) strongSelf = weakSelf;
    if (!strongSelf || error) {
      // Failures are reported through URLSession:task:didCompleteWithError:
      return;
    }
    id payload = message.type == NSURLSessionWebSocketMessageTypeString ? message.string : message.data;
    id<SRWebSocketDelegate> delegate = strongSelf.delegate;
    if ([delegate respondsToSelector:@selector(webSocket:didReceiveMessage:)]) {
      [delegate webSocket:strongSelf didReceiveMessage:payload];
    }
    [strongSelf receiveNextMessage];
  }];
}

- (BOOL)sendMessage:(NSURLSessionWebSocketMessage *)message error:(NSError **)error
{
  if (_state != SR_OPEN) {
    return NO;
  }
  [_task sendMessage:message completionHandler:^(NSError *sendError) {}];
  return YES;
}

- (BOOL)sendString:(NSString *)string error:(NSError **)error
{
  return [self sendMessage:[[NSURLSessionWebSocketMessage alloc] initWithString:string] error:error];
}

- (BOOL)sendData:(NSData *)data error:(NSError **)error
{
  return [self sendMessage:[[NSURLSessionWebSocketMessage alloc] initWithData:data ?: [NSData data]] error:error];
}

- (BOOL)sendDataNoCopy:(NSData *)data error:(NSError **)error
{
  return [self sendData:data error:error];
}

- (BOOL)sendPing:(NSData *)data error:(NSError **)error
{
  if (_state != SR_OPEN) {
    return NO;
  }
  [_task sendPingWithPongReceiveHandler:^(NSError *pingError) {}];
  return YES;
}

- (void)close
{
  [self closeWithCode:SRStatusCodeNormal reason:nil];
}

- (void)closeWithCode:(NSInteger)code reason:(NSString *)reason
{
  if (_state == SR_CLOSING || _state == SR_CLOSED) {
    return;
  }
  BOOL wasOpen = _state == SR_OPEN;
  _state = SR_CLOSING;
  _closeCode = code;
  _closeReason = reason;
  if (!wasOpen) {
    [self sendClose];
    return;
  }
  // Cancelling the task can drop messages that are still being written, and a send's completion handler
  // fires before they are. Frames are read in order, so a pong means the server has everything sent before it.
  _deliveryUnconfirmed = YES;
  __weak __typeof(self) weakSelf = self;
  [_task sendPingWithPongReceiveHandler:^(NSError *pingError) {
    [weakSelf didReceivePongWithError:pingError];
  }];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kClosePongTimeout * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [weakSelf sendClose];
  });
}

- (void)didReceivePongWithError:(NSError *)error
{
  if (!error && !_closeSent) {
    _deliveryUnconfirmed = NO;
  }
  [self sendClose];
}

- (void)sendClose
{
  if (_state != SR_CLOSING || _closeSent) {
    return;
  }
  _closeSent = YES;
  [_task cancelWithCloseCode:(NSURLSessionWebSocketCloseCode)_closeCode reason:[_closeReason dataUsingEncoding:NSUTF8StringEncoding]];
}

- (BOOL)finish
{
  if (_state == SR_CLOSED) {
    return NO;
  }
  _state = SR_CLOSED;
  [_session finishTasksAndInvalidate];
  return YES;
}

- (void)didCloseWithCode:(NSInteger)code reason:(NSString *)reason wasClean:(BOOL)wasClean
{
  if (![self finish]) {
    return;
  }
  id<SRWebSocketDelegate> delegate = self.delegate;
  if ([delegate respondsToSelector:@selector(webSocket:didCloseWithCode:reason:wasClean:)]) {
    [delegate webSocket:self didCloseWithCode:code reason:reason wasClean:wasClean];
  }
}

- (void)didFailWithError:(NSError *)error
{
  if (![self finish]) {
    return;
  }
  id<SRWebSocketDelegate> delegate = self.delegate;
  if ([delegate respondsToSelector:@selector(webSocket:didFailWithError:)]) {
    [delegate webSocket:self didFailWithError:error];
  }
}

#pragma mark - NSURLSessionWebSocketDelegate

- (void)URLSession:(NSURLSession *)session webSocketTask:(NSURLSessionWebSocketTask *)webSocketTask didOpenWithProtocol:(NSString *)protocol
{
  // A close requested during the handshake must not be undone by a late open callback
  if (_state != SR_CONNECTING) {
    return;
  }
  _negotiatedProtocol = protocol;
  _state = SR_OPEN;
  id<SRWebSocketDelegate> delegate = self.delegate;
  if ([delegate respondsToSelector:@selector(webSocketDidOpen:)]) {
    [delegate webSocketDidOpen:self];
  }
}

- (void)URLSession:(NSURLSession *)session webSocketTask:(NSURLSessionWebSocketTask *)webSocketTask didCloseWithCode:(NSURLSessionWebSocketCloseCode)closeCode reason:(NSData *)reason
{
  NSString *reasonString = reason ? [[NSString alloc] initWithData:reason encoding:NSUTF8StringEncoding] : nil;
  [self didCloseWithCode:closeCode reason:reasonString wasClean:!_deliveryUnconfirmed];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error
{
  if (_state == SR_CLOSING) {
    [self didCloseWithCode:_closeCode reason:_closeReason wasClean:error == nil && !_deliveryUnconfirmed];
    return;
  }
  if (!error) {
    [self didCloseWithCode:SRStatusCodeAbnormal reason:nil wasClean:NO];
    return;
  }
  if (_state == SR_CONNECTING) {
    error = [URLSessionWebSocket upgradeFailureForTask:task underlyingError:error];
  }
  [self didFailWithError:error];
}

+ (NSError *)upgradeFailureForTask:(NSURLSessionTask *)task underlyingError:(NSError *)error
{
  if (![task.response isKindOfClass:[NSHTTPURLResponse class]]) {
    return error;
  }
  NSInteger statusCode = ((NSHTTPURLResponse *)task.response).statusCode;
  NSString *description = [NSString stringWithFormat:@"Received bad response code from server: %ld.", (long)statusCode];
  return [NSError errorWithDomain:SRWebSocketErrorDomain code:kBadResponseErrorCode userInfo:@{
    NSLocalizedDescriptionKey: description,
    SRHTTPResponseErrorKey: @(statusCode),
    NSUnderlyingErrorKey: error
  }];
}

- (void)URLSession:(NSURLSession *)session
                   task:(NSURLSessionTask *)task
    didReceiveChallenge:(NSURLAuthenticationChallenge *)challenge
      completionHandler:(void (^)(NSURLSessionAuthChallengeDisposition disposition, NSURLCredential *credential))completionHandler
{
  NSURLCredential *credential = [Challenge clientCertificateCredential:challenge];
  completionHandler(credential ? NSURLSessionAuthChallengeUseCredential : NSURLSessionAuthChallengePerformDefaultHandling, credential);
}

@end
