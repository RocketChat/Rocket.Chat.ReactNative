import ExpoModulesCore
import UIKit

final class RoomListAnchorView: ExpoView {
  var enabled = false
  private weak var list: UIScrollView?
  private var viewportSize = CGSize.zero

  override func layoutSubviews() {
    super.layoutSubviews()
    if list?.isDescendant(of: self) != true {
      list = findList(in: self)
      viewportSize = list?.bounds.size ?? .zero
      return
    }
    guard let list else {
      return
    }
    let previous = viewportSize
    let viewport = list.bounds
    viewportSize = viewport.size
    guard enabled, previous.height > 0, viewport.height > 0,
          previous.height != viewport.height, previous.width == viewport.width,
          !list.isTracking, !list.isDragging, !list.isDecelerating else {
      return
    }
    let insets = list.adjustedContentInset
    let minimum = -insets.top
    let contentEnd = list.contentSize.height + insets.bottom
    guard contentEnd - previous.height > minimum else {
      return
    }
    let previousBottom = list.layer.presentation()?.bounds.maxY ?? (viewport.minY + previous.height)
    let target = max(minimum, min(previousBottom, contentEnd) - viewport.height)
    guard target != viewport.minY else { return }
    list.contentOffset = CGPoint(x: viewport.minX, y: target)
    guard let content = list.subviews.first(where: { $0.bounds.size == list.contentSize }),
          let animation = layer.animation(forKey: "bounds.size")?.copy() as? CABasicAnimation else {
      return
    }
    animation.delegate = nil
    animation.keyPath = "transform.translation.y"
    animation.isAdditive = true
    animation.fromValue = target - viewport.minY
    animation.toValue = 0
    content.layer.add(animation, forKey: "roomListResize")
  }

  private func findList(in view: UIView) -> UIScrollView? {
    for child in view.subviews {
      if let list = child as? UIScrollView ?? findList(in: child) {
        return list
      }
    }
    return nil
  }
}
