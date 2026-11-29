import ExpoModulesCore
import UIKit

final class PasteInputView: ExpoView, PasteReceiver {
  let onPasteFiles = EventDispatcher()
  private weak var textView: UITextView?

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    attachToTextView()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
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
    PastedMedia.pasteboardHasMedia()
  }

  func receivePaste() -> Bool {
    let items = PastedMedia.readPasteboard()
    if items.isEmpty {
      return false
    }
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let files = PastedMedia.write(items)
      DispatchQueue.main.async {
        guard let self, !files.isEmpty else {
          return
        }
        self.onPasteFiles(["files": files])
      }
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
