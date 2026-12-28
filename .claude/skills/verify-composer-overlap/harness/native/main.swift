import Foundation
import UIKit

let viewport: CGFloat = 700
let rowsHeight: CGFloat = 4936
let restingCover: CGFloat = 64
let olderMessages: CGFloat = 4000
let newMessage: CGFloat = 600

func number(_ value: CGFloat) -> String { String(Int(value.rounded())) }

final class NativeRoom {
  let anchor = RoomListAnchorView(frame: .zero)
  let list = UIScrollView()
  let content = UIView()
  private var rows = rowsHeight
  private var cover = restingCover
  private(set) var steps: [String] = []

  var end: CGFloat { list.contentSize.height - list.bounds.height }
  var distanceFromEnd: CGFloat { end - list.contentOffset.y }

  init(distanceFromEnd: CGFloat) {
    list.contentInsetAdjustmentBehavior = .never
    anchor.enabled = true
    anchor.coveredHeight = restingCover
    anchor.addSubview(list)
    list.addSubview(content)
    anchor.frame = CGRect(x: 0, y: 0, width: 390, height: viewport)
    list.frame = anchor.bounds
    resizeContent()
    layOut()
    layOut()
    list.contentOffset.y = end - distanceFromEnd
    layOut()
    steps = [
      "{\"state\": {\"offset\": \(number(list.contentOffset.y)), \"rows\": \(number(rows)), \"cover\": \(number(cover))}}"
    ]
  }

  private func resizeContent() {
    content.frame = CGRect(x: 0, y: 0, width: list.bounds.width, height: rows + cover)
    list.contentSize = content.bounds.size
  }

  private func record(_ action: String, _ params: [CGFloat] = []) {
    let listed = params.isEmpty ? "" : "\"params\": [\(params.map(number).joined(separator: ", "))], "
    steps.append(
      "{\"action\": \"\(action)\", \(listed)\"state\": {\"offset\": \(number(list.contentOffset.y)), \"rows\": \(number(rows)), \"cover\": \(number(cover))}}"
    )
  }

  func mount(coverGrowth: CGFloat = 0, older: CGFloat = 0, newer: CGFloat = 0) {
    cover += coverGrowth
    anchor.coveredHeight = cover
    rows += older + newer
    resizeContent()
    if older > 0 {
      list.contentOffset = CGPoint(x: 0, y: list.contentOffset.y + older)
    }
    record("Mount", [coverGrowth, older, newer])
  }

  func scrollToEnd() {
    list.setContentOffset(CGPoint(x: 0, y: end), animated: false)
    record("ScrollToEnd")
  }

  func layOut() {
    anchor.setNeedsLayout()
    anchor.layoutIfNeeded()
    record("Layout")
  }
}

struct Outcome {
  let name: String
  let actual: CGFloat
  let expected: CGFloat
  let tolerance: CGFloat
  var holds: Bool { abs(actual - expected) <= tolerance }
}

let positions: [(name: String, distance: CGFloat)] = [
  ("at the end", 0), ("5 pt above the end", 5), ("2300 pt above the end", 2300)
]
var outcomes: [Outcome] = []
let traceFolder = URL(fileURLWithPath: CommandLine.arguments[1])

func check(
  _ name: String, from distance: CGFloat, tolerance: CGFloat = 0, steps: (NativeRoom) -> Void,
  expect: (NativeRoom) -> (actual: CGFloat, expected: CGFloat)
) {
  let room = NativeRoom(distanceFromEnd: distance)
  steps(room)
  let (actual, expected) = expect(room)
  outcomes.append(Outcome(name: name, actual: actual, expected: expected, tolerance: tolerance))
  let trace = room.steps.joined(separator: "\n") + "\n"
  try! trace.write(to: traceFolder.appendingPathComponent("order-\(outcomes.count).jsonl"), atomically: true, encoding: .utf8)
}

for growth in [CGFloat(-13), 13] {
  let change = growth < 0 ? "shrinks" : "grows"
  for position in positions {
    let start = "\(position.name), the cover \(change)"
    let keepsPlace = { (room: NativeRoom) in (actual: room.distanceFromEnd, expected: position.distance) }

    check("\(start), layout", from: position.distance, steps: { room in
      room.mount(coverGrowth: growth)
      room.layOut()
    }, expect: keepsPlace)

    check("\(start), then goes back, layout", from: position.distance, steps: { room in
      room.mount(coverGrowth: growth)
      room.mount(coverGrowth: -growth)
      room.layOut()
    }, expect: keepsPlace)

    check("\(start) in the transaction that adds older messages, layout", from: position.distance, steps: { room in
      room.mount(coverGrowth: growth, older: olderMessages)
      room.layOut()
    }, expect: keepsPlace)

    check("\(start), the next transaction adds older messages, layout", from: position.distance, steps: { room in
      room.mount(coverGrowth: growth)
      room.mount(older: olderMessages)
      room.layOut()
    }, expect: keepsPlace)

    check("\(start), layout, then older messages", from: position.distance, steps: { room in
      room.mount(coverGrowth: growth)
      room.layOut()
      room.mount(older: olderMessages)
      room.layOut()
    }, expect: keepsPlace)
  }

  let end = "at the end, a new message"
  let staysAtEnd = { (room: NativeRoom) in (actual: room.distanceFromEnd, expected: CGFloat(0)) }
  check("\(end), the cover \(change), scroll to the end, layout", from: 0, tolerance: abs(growth), steps: { room in
    room.mount(newer: newMessage)
    room.mount(coverGrowth: growth)
    room.scrollToEnd()
    room.layOut()
  }, expect: staysAtEnd)

  check("\(end), scroll to the end, the cover \(change), layout", from: 0, steps: { room in
    room.mount(newer: newMessage)
    room.scrollToEnd()
    room.mount(coverGrowth: growth)
    room.layOut()
  }, expect: staysAtEnd)

  check("\(end), the cover \(change), layout, scroll to the end", from: 0, steps: { room in
    room.mount(newer: newMessage)
    room.mount(coverGrowth: growth)
    room.layOut()
    room.scrollToEnd()
  }, expect: staysAtEnd)
}

for outcome in outcomes {
  let verdict = outcome.holds ? "PASS" : "FAIL"
  print("\(verdict)\t\(outcome.name)\t\(number(outcome.actual)) pt above the end, expected \(number(outcome.expected))\(outcome.tolerance > 0 ? " within \(number(outcome.tolerance))" : "")")
}
exit(outcomes.allSatisfy(\.holds) ? 0 : 1)
