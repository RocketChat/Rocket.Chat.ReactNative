package chat.rocket.roomlistanchor

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RoomListAnchorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RoomListAnchor")

    View(RoomListAnchorView::class) {
      Prop("enabled") { view: RoomListAnchorView, enabled: Boolean ->
        view.anchorEnabled = enabled
      }
    }
  }
}
