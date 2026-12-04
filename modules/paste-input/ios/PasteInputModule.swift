import ExpoModulesCore

public class PasteInputModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PasteInput")

    View(PasteInputView.self) {
      Events("onPasteFiles")

      Prop("enabled") { (view: PasteInputView, enabled: Bool) in
        view.isPasteEnabled = enabled
      }
    }
  }
}
