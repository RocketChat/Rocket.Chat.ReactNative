import ExpoModulesCore
import UIKit

final class RoomListAnchorView: ExpoView {
  var enabled = false
  var coveredHeight: CGFloat = 0 {
    didSet {
      guard coveredHeight != oldValue else { return }
      offsetBeforeCover = offsetBeforeCover ?? list?.contentOffset.y
      setNeedsLayout()
    }
  }
  private weak var list: UIScrollView?
  private var viewportSize = CGSize.zero
  private var contentEnd: CGFloat = 0
  private var anchoredCover: CGFloat = 0
  private var offsetBeforeCover: CGFloat?

  override func layoutSubviews() {
    super.layoutSubviews()
    let coverGrowth = coveredHeight - anchoredCover
    let offsetBeforeGrowth = offsetBeforeCover
    anchoredCover = coveredHeight
    offsetBeforeCover = nil
    if list?.isDescendant(of: self) != true {
      list = findList(in: self)
      viewportSize = list?.bounds.size ?? .zero
      contentEnd = 0
      return
    }
    guard let list else {
      return
    }
    let previous = viewportSize
    let viewport = list.bounds
    let previousEnd = contentEnd
    let insets = list.adjustedContentInset
    viewportSize = viewport.size
    contentEnd = list.contentSize.height + insets.bottom
    guard enabled, previous.height > 0, viewport.height > 0,
          previous.height != viewport.height || coverGrowth != 0, previous.width == viewport.width,
          !list.isTracking, !list.isDragging, !list.isDecelerating else {
      return
    }
    let minimum = -insets.top
    guard previous.height != viewport.height else {
      let maximum = max(minimum, contentEnd - viewport.height)
      let target = (offsetBeforeGrowth ?? viewport.minY) + coverGrowth
      list.contentOffset.y = min(max(target, minimum), maximum)
      return
    }
    guard contentEnd - previous.height > minimum else {
      return
    }
    let previousBottom = list.layer.presentation()?.bounds.maxY ?? (viewport.minY + previous.height)
    let wasAtEnd = previousEnd > 0 && abs(previousBottom - previousEnd) < 1
    let bottom = wasAtEnd ? contentEnd : min(previousBottom + coverGrowth, contentEnd)
    let target = max(minimum, bottom - viewport.height)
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
