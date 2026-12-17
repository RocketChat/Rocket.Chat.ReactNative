//
//  InvertedScrollEdgeEffects.mm
//  RocketChatRN
//
//  React Native 0.88.2 hides UIKit's iOS 26 scroll edge effects on inverted (scaleY(-1)) ScrollViews
//  (facebook/react-native#58684), but the prebuilt React.xcframework is built with the iOS 18.5 SDK,
//  which compiles that code out. This applies the same fix from the app.
//

#import <objc/runtime.h>
#import <React/RCTScrollViewComponentView.h>

using facebook::react::Props;

typedef void (*UpdatePropsIMP)(id, SEL, const Props::Shared &, const Props::Shared &);

static const void *const kEdgeEffectsHiddenForInversionKey = &kEdgeEffectsHiddenForInversionKey;

static void hideEdgeEffectsWhileInverted(RCTScrollViewComponentView *view)
{
  if (@available(iOS 26.0, *)) {
    BOOL inverted = view.layer.transform.m22 == -1;
    UIScrollView *scrollView = view.scrollView;
    if ([objc_getAssociatedObject(scrollView, kEdgeEffectsHiddenForInversionKey) boolValue] == inverted) {
      return;
    }
    objc_setAssociatedObject(scrollView, kEdgeEffectsHiddenForInversionKey, @(inverted), OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    scrollView.topEdgeEffect.hidden = inverted;
    scrollView.bottomEdgeEffect.hidden = inverted;
  }
}

@interface InvertedScrollEdgeEffects : NSObject
@end

@implementation InvertedScrollEdgeEffects

+ (void)load
{
  Class cls = [RCTScrollViewComponentView class];
  SEL selector = @selector(updateProps:oldProps:);
  Method method = class_getInstanceMethod(cls, selector);
  BOOL ownsMethod = method && method != class_getInstanceMethod(class_getSuperclass(cls), selector);
  NSCAssert(ownsMethod, @"%@ no longer implements updateProps:oldProps:; inverted lists keep iOS 26 edge effects", cls);
  if (!ownsMethod) {
    return;
  }
  UpdatePropsIMP original = (UpdatePropsIMP)method_getImplementation(method);
  IMP imp = imp_implementationWithBlock(^(RCTScrollViewComponentView *_self, const Props::Shared &props, const Props::Shared &oldProps) {
    original(_self, selector, props, oldProps);
    hideEdgeEffectsWhileInverted(_self);
  });
  method_setImplementation(method, imp);
}

@end
