import { render, screen } from "@testing-library/react-native";
import { Provider } from "react-redux";

import { createMockedStore } from "~/reducers/mockedStore";
import { updateSettings } from "~/actions/settings";
import { selectServerSuccess } from "~/actions/server";
import { type TAnyMessageModel } from "~/definitions/IMessage";
import { MessageRoomProvider } from "~/containers/message/stores/MessageRoomStore";
import { MessageProvider } from "~/containers/message/stores/MessageStore";
import { ContentLayout } from "../ContentLayout";

jest.mock("../../Content", () => ({
  __esModule: true,
  default: () =>
    require("react").createElement(
      require("react-native").Text,
      { testID: "stub-content" },
      "content-stub",
    ),
}));
jest.mock("../../Attachments", () => ({
  __esModule: true,
  default: ({ variant }: { variant?: string }) =>
    require("react").createElement(
      require("react-native").Text,
      { testID: `stub-attachments-${variant ?? "default"}` },
      "att",
    ),
}));
jest.mock("../../Urls", () => ({
  __esModule: true,
  default: () =>
    require("react").createElement(
      require("react-native").Text,
      { testID: "stub-urls" },
      "urls-stub",
    ),
}));

const store = createMockedStore();
store.dispatch(
  selectServerSuccess({
    server: "https://open.rocket.chat",
    version: "",
    name: "",
  }),
);
store.dispatch(updateSettings("MapView_GMapsAPIKey", ""));

const renderLayout = (extra: Record<string, unknown>) => {
  const item = {
    id: "msg-id",
    msg: "hello",
    u: { _id: "author-id", username: "rocket.cat" },
    ...extra,
  } as unknown as TAnyMessageModel;
  return render(
    <Provider store={store}>
      <MessageRoomProvider>
        <MessageProvider item={item}>
          <ContentLayout />
        </MessageProvider>
      </MessageRoomProvider>
    </Provider>,
  );
};

const textsInOrder = (): string[] => {
  const out: string[] = [];
  const walk = (node: any) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node.type === "Text") {
      out.push(node.children.flat().join(""));
      return;
    }
    walk(node.children);
  };
  walk(screen.toJSON());
  return out;
};

describe("ContentLayout with a location", () => {
  it("P8: renders the location card after the text, attachments and url previews", () => {
    renderLayout({ location: { type: "Point", coordinates: [10.5, 20.25] } });

    const order = textsInOrder();
    expect(order).toEqual([
      "att",
      "content-stub",
      "att",
      "urls-stub",
      "View location",
    ]);
  });

  it("P8: a message with attachments and a location renders both", () => {
    renderLayout({
      attachments: [{ title: "file" }],
      location: { type: "Point", coordinates: [10.5, 20.25] },
    });

    expect(screen.getByTestId("stub-attachments-default")).toBeOnTheScreen();
    expect(screen.getByText("View location")).toBeOnTheScreen();
  });

  it("P8: a message without a location renders exactly as before (no card)", () => {
    renderLayout({});

    expect(textsInOrder()).toEqual(["att", "content-stub", "att", "urls-stub"]);
  });

  it("P8: a message with an invalid location renders exactly as before (no card)", () => {
    renderLayout({ location: { type: "Point", coordinates: [NaN, 1] } });

    expect(textsInOrder()).toEqual(["att", "content-stub", "att", "urls-stub"]);
  });
});
