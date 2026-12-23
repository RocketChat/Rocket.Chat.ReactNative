import ExpoModulesCore

public class RoomListAnchorModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RoomListAnchor")

    View(RoomListAnchorView.self) {
      Prop("enabled") { (view: RoomListAnchorView, enabled: Bool) in
        view.enabled = enabled
      }

      Prop("coveredHeight") { (view: RoomListAnchorView, coveredHeight: Double) in
        view.coveredHeight = coveredHeight
      }
    }
  }
}
