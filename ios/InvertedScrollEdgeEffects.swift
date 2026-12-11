import UIKit
import ObjectiveC

// https://github.com/facebook/react-native/issues/54181
enum InvertedScrollEdgeEffects {
  static func install() {
    guard #available(iOS 26.0, *), let scrollViewClass = NSClassFromString("RCTEnhancedScrollView") else {
      return
    }
    let selector = #selector(UIView.didMoveToWindow)
    guard let inheritedMethod = class_getInstanceMethod(scrollViewClass, selector) else {
      return
    }
    typealias DidMoveToWindow = @convention(c) (UIScrollView, Selector) -> Void
    let inheritedDidMoveToWindow = unsafeBitCast(method_getImplementation(inheritedMethod), to: DidMoveToWindow.self)
    let didMoveToWindow: @convention(block) (UIScrollView) -> Void = { scrollView in
      inheritedDidMoveToWindow(scrollView, selector)
      scrollView.relocateEdgeEffectsWhenMirrored()
    }
    class_replaceMethod(
      scrollViewClass,
      selector,
      imp_implementationWithBlock(didMoveToWindow),
      method_getTypeEncoding(inheritedMethod)
    )
  }
}

@available(iOS 26.0, *)
private final class MirroredListEdgeEffectHost: UIScrollView {
  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    accessibilityElementsHidden = true
    scrollsToTop = false
    backgroundColor = .clear
    contentInsetAdjustmentBehavior = .never
    showsVerticalScrollIndicator = false
    showsHorizontalScrollIndicator = false
    bottomEdgeEffect.isHidden = true
    transform = CGAffineTransform(scaleX: 1, y: -1)
    translatesAutoresizingMaskIntoConstraints = false
  }

  required init?(coder: NSCoder) {
    nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let scrolledUnderTopEdge = CGPoint(x: 0, y: bounds.height)
    contentSize = CGSize(width: bounds.width, height: bounds.height * 2)
    if contentOffset != scrolledUnderTopEdge {
      contentOffset = scrolledUnderTopEdge
    }
  }

  func pin(to container: UIView) {
    container.addSubview(self)
    NSLayoutConstraint.activate([
      leadingAnchor.constraint(equalTo: container.leadingAnchor),
      trailingAnchor.constraint(equalTo: container.trailingAnchor),
      topAnchor.constraint(equalTo: container.topAnchor),
      bottomAnchor.constraint(equalTo: container.bottomAnchor)
    ])
  }
}

@available(iOS 26.0, *)
private extension UIScrollView {
  func relocateEdgeEffectsWhenMirrored() {
    guard window != nil, let container = superview else {
      return
    }
    let existingHost = container.subviews.lazy.compactMap { $0 as? MirroredListEdgeEffectHost }.first
    guard isVerticallyMirrored else {
      if let existingHost {
        existingHost.removeFromSuperview()
        topEdgeEffect.isHidden = false
        bottomEdgeEffect.isHidden = false
      }
      return
    }
    topEdgeEffect.isHidden = true
    bottomEdgeEffect.isHidden = true
    let host = existingHost ?? MirroredListEdgeEffectHost(frame: container.bounds)
    if existingHost == nil {
      host.pin(to: container)
    }
    owningViewController?.setContentScrollView(host, for: .top)
  }

  var owningViewController: UIViewController? {
    var responder: UIResponder? = self
    while let current = responder {
      if let viewController = current as? UIViewController {
        return viewController
      }
      responder = current.next
    }
    return nil
  }

  var isVerticallyMirrored: Bool {
    let origin = convert(CGPoint.zero, to: nil)
    let below = convert(CGPoint(x: 0, y: 1), to: nil)
    return below.y < origin.y
  }
}
