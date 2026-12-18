import UIKit
import ObjectiveC

// https://github.com/react/react-native/pull/60319
enum FocusedTextInputTraits {
  private static let keyboardTraits = ["autocorrectionType", "spellCheckingType", "autocapitalizationType"]

  static func install() {
    for className in ["RCTUITextView", "RCTUITextField"] {
      guard let inputClass = NSClassFromString(className) else {
        continue
      }
      for trait in keyboardTraits {
        reloadKeyboardOnChange(of: inputClass, trait: trait)
      }
    }
  }

  private static func reloadKeyboardOnChange(of inputClass: AnyClass, trait: String) {
    let selector = NSSelectorFromString("set\(trait.prefix(1).uppercased())\(trait.dropFirst()):")
    guard let inheritedMethod = class_getInstanceMethod(inputClass, selector) else {
      return
    }
    typealias TraitSetter = @convention(c) (UIResponder, Selector, Int) -> Void
    let inheritedSetter = unsafeBitCast(method_getImplementation(inheritedMethod), to: TraitSetter.self)
    let setter: @convention(block) (UIResponder, Int) -> Void = { input, newValue in
      let oldValue = input.value(forKey: trait) as? Int
      inheritedSetter(input, selector, newValue)
      if input.isFirstResponder && oldValue != newValue {
        input.reloadInputViews()
      }
    }
    class_replaceMethod(
      inputClass,
      selector,
      imp_implementationWithBlock(setter),
      method_getTypeEncoding(inheritedMethod)
    )
  }
}
