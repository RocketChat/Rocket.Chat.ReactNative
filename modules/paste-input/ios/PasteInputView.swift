import ExpoModulesCore
import UIKit

final class PasteInputView: ExpoView, PasteReceiver {
  let onPasteFiles = EventDispatcher()
  var isPasteEnabled = true
  private weak var textView: UITextView?

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    attachToTextView()
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    if newWindow == nil {
      detachFromTextView()
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attachToTextView()
  }

  func canReceivePaste() -> Bool {
    isPasteEnabled && PastedMedia.pasteboardHasMedia()
  }

  func receivePaste() -> Bool {
    guard isPasteEnabled else {
      return false
    }
    let content = PastedMedia.readPasteboard()
    if content.media.isEmpty {
      return false
    }
    if let text = content.text {
      textView?.insertText(text)
    }
    PastedMedia.copyToFiles(content.media) { [weak self] files in
      guard let self, !files.isEmpty else {
        return
      }
      self.onPasteFiles(["files": files])
    }
    return true
  }

  private func attachToTextView() {
    guard window != nil, let found = findTextView(in: self), found !== textView else {
      return
    }
    detachFromTextView()
    PasteInterception.attach(self, to: found)
    textView = found
  }

  private func detachFromTextView() {
    if let textView {
      PasteInterception.detach(from: textView)
    }
    textView = nil
  }

  private func findTextView(in view: UIView) -> UITextView? {
    for subview in view.subviews {
      if let found = subview as? UITextView ?? findTextView(in: subview) {
        return found
      }
    }
    return nil
  }
}
