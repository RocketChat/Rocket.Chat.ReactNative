import ObjectiveC
import UIKit

protocol PasteReceiver: AnyObject {
  func canReceivePaste() -> Bool
  func receivePaste() -> Bool
}

private final class WeakPasteReceiver {
  weak var receiver: PasteReceiver?

  init(_ receiver: PasteReceiver) {
    self.receiver = receiver
  }
}

enum PasteInterception {
  private static var receiverKey: UInt8 = 0
  private static var interceptedClasses = Set<ObjectIdentifier>()

  static func attach(_ receiver: PasteReceiver, to textView: UITextView) {
    interceptPaste(on: type(of: textView))
    objc_setAssociatedObject(textView, &receiverKey, WeakPasteReceiver(receiver), .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
  }

  static func detach(from textView: UITextView) {
    objc_setAssociatedObject(textView, &receiverKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
  }

  private static func receiver(of object: AnyObject) -> PasteReceiver? {
    guard let textView = object as? UITextView, textView.isEditable else {
      return nil
    }
    return (objc_getAssociatedObject(textView, &receiverKey) as? WeakPasteReceiver)?.receiver
  }

  private static func interceptPaste(on textViewClass: AnyClass) {
    let classId = ObjectIdentifier(textViewClass)
    guard !interceptedClasses.contains(classId) else {
      return
    }
    interceptedClasses.insert(classId)
    interceptCanPerformAction(on: textViewClass)
    interceptPasteAction(on: textViewClass)
  }

  private static func interceptCanPerformAction(on textViewClass: AnyClass) {
    let selector = #selector(UIResponder.canPerformAction(_:withSender:))
    typealias CanPerformAction = @convention(c) (AnyObject, Selector, Selector, Any?) -> Bool
    replaceMethod(selector, on: textViewClass) { inheritedImplementation in
      let inherited = unsafeBitCast(inheritedImplementation, to: CanPerformAction.self)
      let block: @convention(block) (AnyObject, Selector, Any?) -> Bool = { object, action, sender in
        if action == #selector(UIResponder.paste(_:)), let receiver = receiver(of: object), receiver.canReceivePaste() {
          return true
        }
        return inherited(object, selector, action, sender)
      }
      return imp_implementationWithBlock(block)
    }
  }

  private static func interceptPasteAction(on textViewClass: AnyClass) {
    let selector = #selector(UIResponder.paste(_:))
    typealias Paste = @convention(c) (AnyObject, Selector, Any?) -> Void
    replaceMethod(selector, on: textViewClass) { inheritedImplementation in
      let inherited = unsafeBitCast(inheritedImplementation, to: Paste.self)
      let block: @convention(block) (AnyObject, Any?) -> Void = { object, sender in
        if let receiver = receiver(of: object), receiver.receivePaste() {
          return
        }
        inherited(object, selector, sender)
      }
      return imp_implementationWithBlock(block)
    }
  }

  private static func replaceMethod(_ selector: Selector, on textViewClass: AnyClass, with makeImplementation: (IMP) -> IMP) {
    guard let method = class_getInstanceMethod(textViewClass, selector) else {
      return
    }
    let implementation = makeImplementation(method_getImplementation(method))
    if !class_addMethod(textViewClass, selector, implementation, method_getTypeEncoding(method)) {
      method_setImplementation(method, implementation)
    }
  }
}
