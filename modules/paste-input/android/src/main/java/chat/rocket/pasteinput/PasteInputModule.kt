package chat.rocket.pasteinput

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PasteInputModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PasteInput")

    View(PasteInputView::class) {
      Events("onPasteFiles")

      Prop("enabled") { view: PasteInputView, enabled: Boolean ->
        view.isPasteEnabled = enabled
      }
    }
  }
}
