import ExpoModulesCore

public class PasteInputModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PasteInput")

    View(PasteInputView.self) {
      Events("onPasteFiles")
    }
  }
}
