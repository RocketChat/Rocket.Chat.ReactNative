import UIKit
import ObjectiveC

// https://github.com/react/react-native/pull/60319
enum FocusedTextInputTraits {
  static func install() {
    let updateProps = NSSelectorFromString("updateProps:oldProps:")
    guard
      let componentClass = NSClassFromString("RCTTextInputComponentView"),
      let textInputVariable = class_getInstanceVariable(componentClass, "_backedTextInputView"),
      let originalMethod = class_getInstanceMethod(componentClass, updateProps)
    else {
      assertionFailure("RCTTextInputComponentView changed: focused text inputs no longer reload the keyboard")
      return
    }
    typealias UpdateProps = @convention(c) (UIView, Selector, UnsafeRawPointer, UnsafeRawPointer) -> Void
    let originalUpdateProps = unsafeBitCast(method_getImplementation(originalMethod), to: UpdateProps.self)
    let reloadingUpdateProps: @convention(block) (UIView, UnsafeRawPointer, UnsafeRawPointer) -> Void = { component, props, oldProps in
      let previousTraits = KeyboardTraits(of: object_getIvar(component, textInputVariable))
      originalUpdateProps(component, updateProps, props, oldProps)
      guard
        let textInput = object_getIvar(component, textInputVariable) as? UIView & UITextInput,
        textInput.isFirstResponder,
        textInput.markedTextRange == nil,
        KeyboardTraits(of: textInput) != previousTraits
      else {
        return
      }
      textInput.reloadInputViews()
    }
    class_replaceMethod(
      componentClass,
      updateProps,
      imp_implementationWithBlock(reloadingUpdateProps),
      method_getTypeEncoding(originalMethod)
    )
  }
}

private struct KeyboardTraits: Equatable {
  let autocorrection: UITextAutocorrectionType?
  let spellChecking: UITextSpellCheckingType?
  let autocapitalization: UITextAutocapitalizationType?

  init(of textInput: Any?) {
    let traits = textInput as? UITextInputTraits
    autocorrection = traits?.autocorrectionType
    spellChecking = traits?.spellCheckingType
    autocapitalization = traits?.autocapitalizationType
  }
}
