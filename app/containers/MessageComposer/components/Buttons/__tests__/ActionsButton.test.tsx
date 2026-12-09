import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Provider } from "react-redux";

import { ActionsButton } from "../ActionsButton";
import { createMockedStore } from "~/reducers/mockedStore";
import { updateSettings } from "~/actions/settings";
import { getSubscriptionByRoomId } from "~/lib/database/services/Subscription";

jest.mock(
  "~/containers/MessageComposer/hooks/useComposerAppActionOptions",
  () => ({
    useComposerAppActionOptions: () => [
      { title: "Summarize", icon: "stars", onPress: jest.fn() },
      { title: "Translate", icon: "apps", onPress: jest.fn() },
    ],
  }),
);

const mockShowActionSheet = jest.fn();
jest.mock("~/containers/ActionSheet/Provider", () => ({
  useActionSheet: () => ({
    showActionSheet: mockShowActionSheet,
    hideActionSheet: jest.fn(),
  }),
}));

jest.mock("~/containers/MessageComposer/ComposerStore", () => ({
  useComposerRid: () => "rid-1",
  useComposerTmid: () => "tmid-1",
  useComposerType: () => "c",
}));

jest.mock("~/containers/MessageComposer/context", () => {
  const ReactActual = jest.requireActual("react");
  return {
    MessageInnerContext: ReactActual.createContext({
      closeEmojiKeyboardAndAction: (action: Function, params: unknown) =>
        action(params),
    }),
  };
});

jest.mock("~/containers/MessageComposer/hooks/useCanUploadFile", () => ({
  useCanUploadFile: () => false,
}));
jest.mock("~/containers/MessageComposer/hooks/useChooseMedia", () => ({
  useChooseMedia: () => ({
    takePhoto: jest.fn(),
    takeVideo: jest.fn(),
    chooseFromLibrary: jest.fn(),
    chooseFile: jest.fn(),
  }),
}));
jest.mock("~/lib/hooks/usePermissions", () => ({
  usePermissions: () => [false],
}));
jest.mock("~/lib/hooks/useMasterDetail", () => ({
  useMasterDetail: () => false,
}));
jest.mock("~/lib/database/services/Subscription", () => ({
  getSubscriptionByRoomId: jest.fn(),
}));

jest.mock("../BaseButton", () => {
  const ReactActual = jest.requireActual("react");
  return {
    BaseButton: ({
      onPress,
      testID,
    }: {
      onPress: () => void;
      testID: string;
    }) => ReactActual.createElement("BaseButton", { onPress, testID }),
  };
});

const renderButton = (settings: { enabled?: unknown; key?: unknown } = {}) => {
  const store = createMockedStore();
  if ("enabled" in settings)
    store.dispatch(
      updateSettings("MapView_Enabled", settings.enabled as boolean),
    );
  if ("key" in settings)
    store.dispatch(
      updateSettings("MapView_GMapsAPIKey", settings.key as string),
    );
  return render(
    <Provider store={store}>
      <ActionsButton />
    </Provider>,
  );
};

const openSheet = () => {
  renderButton();
  fireEvent.press(screen.getByTestId("message-composer-actions"));
  return mockShowActionSheet.mock.calls[0][0].options as { title: string }[];
};

const openSheetWith = async (
  settings: { enabled?: unknown; key?: unknown },
  subscription: unknown = { encrypted: false, federated: false },
) => {
  (getSubscriptionByRoomId as jest.Mock).mockResolvedValue(subscription);
  renderButton(settings);
  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve));
  });
  fireEvent.press(screen.getByTestId("message-composer-actions"));
  return mockShowActionSheet.mock.calls[0][0].options as {
    title: string;
    icon?: string;
    onPress: () => void;
  }[];
};

describe("ActionsButton", () => {
  beforeEach(() => {
    mockShowActionSheet.mockClear();
    (getSubscriptionByRoomId as jest.Mock).mockReset();
  });

  it("lists app actions after the built-in ones", () => {
    const options = openSheet();

    expect(options.map((option) => option.title)).toEqual([
      "Create discussion",
      "Summarize",
      "Translate",
    ]);
  });

  describe("Location option (P6/AC4)", () => {
    it('AC1/P6: offers "Location" with the pin-map icon when maps are enabled, a key is set and the room is plain', async () => {
      const options = await openSheetWith({ enabled: true, key: "KEY" });

      const option = options.find((o) => o.title === "Location");
      expect(option).toBeDefined();
      expect(option?.icon).toBe("pin-map");
    });

    it("AC1: the Location option sits with the built-in options, before app actions", async () => {
      const options = await openSheetWith({ enabled: true, key: "KEY" });
      const titles = options.map((o) => o.title);

      expect(titles.indexOf("Location")).toBeGreaterThanOrEqual(0);
      expect(titles.indexOf("Location")).toBeLessThan(
        titles.indexOf("Summarize"),
      );
    });

    it("AC4/P6: no Location option with an empty key", async () => {
      const options = await openSheetWith({ enabled: true, key: "" });

      expect(options.map((o) => o.title)).not.toContain("Location");
    });

    it("AC4/P6: no Location option with a whitespace-only key", async () => {
      const options = await openSheetWith({ enabled: true, key: "   " });

      expect(options.map((o) => o.title)).not.toContain("Location");
    });

    it("AC4/P6: no Location option when MapView_Enabled is off", async () => {
      const options = await openSheetWith({ enabled: false, key: "KEY" });

      expect(options.map((o) => o.title)).not.toContain("Location");
    });

    it("P6: no Location option in an encrypted room", async () => {
      const options = await openSheetWith(
        { enabled: true, key: "KEY" },
        { encrypted: true, federated: false },
      );

      expect(options.map((o) => o.title)).not.toContain("Location");
    });

    it("P6: no Location option in a federated room", async () => {
      const options = await openSheetWith(
        { enabled: true, key: "KEY" },
        { encrypted: false, federated: true },
      );

      expect(options.map((o) => o.title)).not.toContain("Location");
    });

    it("P6: the other options are unchanged when Location is offered", async () => {
      const options = await openSheetWith({ enabled: true, key: "KEY" });

      expect(
        options.map((o) => o.title).filter((title) => title !== "Location"),
      ).toEqual(["Create discussion", "Summarize", "Translate"]);
    });
  });
});
