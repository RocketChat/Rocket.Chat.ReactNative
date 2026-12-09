import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Provider } from "react-redux";
import { Image as ExpoImage } from "expo-image";
import * as ExpoLocation from "expo-location";
import { settings as RocketChatSettings } from "@rocket.chat/sdk";

import { ShareLocationSheet } from "../ShareLocationSheet";
import { createMockedStore } from "~/reducers/mockedStore";
import { updateSettings } from "~/actions/settings";
import { selectServerSuccess } from "~/actions/server";
import { sendMessage } from "~/lib/methods/sendMessage";

jest.mock(
  "expo-location",
  () => ({
    hasServicesEnabledAsync: jest.fn(),
    getForegroundPermissionsAsync: jest.fn(),
    requestForegroundPermissionsAsync: jest.fn(),
    getCurrentPositionAsync: jest.fn(),
    Accuracy: { Balanced: 3, High: 4 },
  }),
  { virtual: true },
);
jest.mock("~/lib/methods/sendMessage", () => ({
  sendMessage: jest.fn(() => Promise.resolve()),
}));
jest.mock("~/lib/methods/helpers/log", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const location = ExpoLocation as jest.Mocked<typeof ExpoLocation>;
const mockSendMessage = sendMessage as jest.Mock;

const SERVER = "https://open.rocket.chat";
const user = { id: "abc", username: "rocket.cat", name: "Rocket Cat" };
const position = (latitude: number, longitude: number) =>
  ({ coords: { latitude, longitude } }) as any;

const deferredPosition = () => {
  let resolve: (value: any) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<any>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderSheet = ({
  key = "KEY" as string,
  onClose = jest.fn(),
  tmid = undefined as string | undefined,
} = {}) => {
  const store = createMockedStore();
  store.dispatch(
    selectServerSuccess({ server: SERVER, version: "", name: "" }),
  );
  store.dispatch(updateSettings("MapView_Enabled", true));
  store.dispatch(updateSettings("MapView_GMapsAPIKey", key));
  const utils = render(
    <Provider store={store}>
      <ShareLocationSheet rid="rid" tmid={tmid} user={user} onClose={onClose} />
    </Provider>,
  );
  return { ...utils, onClose, store };
};

const flushPromises = () => act(async () => {});

describe("ShareLocationSheet", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSendMessage.mockImplementation(() => Promise.resolve());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("position", () => {
    it("P7: asks for the current position exactly once on mount", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      renderSheet();
      await flushPromises();

      expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);
    });

    it("P7: shows a loading state first and no map and no Share button yet", () => {
      location.getCurrentPositionAsync.mockReturnValue(
        deferredPosition().promise,
      );
      renderSheet();

      expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
      expect(screen.queryByText("Share")).toBeNull();
      expect(
        screen.queryByText("Couldn't get your location. Try again."),
      ).toBeNull();
    });

    it("AC1: shows the preview map of the current position with Share and Cancel", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      renderSheet();
      await flushPromises();

      const { uri } = screen.UNSAFE_getByType(ExpoImage).props.source;
      const url = new URL(uri);
      expect(url.host).toBe("maps.googleapis.com");
      expect(url.searchParams.get("center")).toBe("20.25,10.5");
      expect(url.searchParams.get("markers")).toBe("color:red|20.25,10.5");
      expect(url.searchParams.get("key")).toBe("KEY");
      expect(screen.getByText("Share")).toBeOnTheScreen();
      expect(screen.getByText("Cancel")).toBeOnTheScreen();
    });

    it("P3: the preview image sends only the Referer header, never customHeaders", async () => {
      const previous = RocketChatSettings.customHeaders;
      RocketChatSettings.customHeaders = {
        Authorization: "Basic c2VjcmV0",
        "X-Custom": "custom",
      };
      try {
        location.getCurrentPositionAsync.mockResolvedValue(
          position(20.25, 10.5),
        );
        renderSheet();
        await flushPromises();

        expect(screen.UNSAFE_getByType(ExpoImage).props.source.headers).toEqual(
          { Referer: `${SERVER}/` },
        );
      } finally {
        RocketChatSettings.customHeaders = previous;
      }
    });

    it("P8: falls back to the pin link when the preview image fails, and Share still works", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      renderSheet();
      await flushPromises();

      act(() => {
        screen.UNSAFE_getByType(ExpoImage).props.onError({ error: "HTTP 403" });
      });

      expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
      expect(screen.getByText("Share")).toBeOnTheScreen();
    });
  });

  describe("sharing", () => {
    it("P5/AC1: Share sends once with [longitude, latitude] and closes", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      const { onClose } = renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Share"));
      await flushPromises();

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage).toHaveBeenCalledWith("rid", "", undefined, user, {
        location: { type: "Point", coordinates: [10.5, 20.25] },
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("P5/AC1: in a thread, Share sends with the tmid", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(
        position(-33.9, 151.2),
      );
      renderSheet({ tmid: "thread-id" });
      await flushPromises();

      fireEvent.press(screen.getByText("Share"));
      await flushPromises();

      expect(mockSendMessage).toHaveBeenCalledWith(
        "rid",
        "",
        "thread-id",
        user,
        {
          location: { type: "Point", coordinates: [151.2, -33.9] },
        },
      );
    });

    it("P7: sends a [0, 0] position too", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(0, 0));
      renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Share"));
      await flushPromises();

      expect(mockSendMessage).toHaveBeenCalledWith("rid", "", undefined, user, {
        location: { type: "Point", coordinates: [0, 0] },
      });
    });

    it("P7: pressing Share twice quickly sends one message (double tap)", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      const { onClose } = renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Share"));
      fireEvent.press(screen.getByText("Share"));
      await flushPromises();

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("P7: a second press while the first send is still pending sends nothing more", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      mockSendMessage.mockImplementation(() => new Promise(() => undefined));
      renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Share"));
      await flushPromises();
      fireEvent.press(screen.getByText("Share"));
      await flushPromises();

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    });

    it("P7: nothing is sent until Share is pressed", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      renderSheet();
      await flushPromises();

      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("P7: Cancel closes the sheet and sends nothing", async () => {
      location.getCurrentPositionAsync.mockResolvedValue(position(20.25, 10.5));
      const { onClose } = renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Cancel"));
      await flushPromises();

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockSendMessage).not.toHaveBeenCalled();
    });
  });

  describe("failure (P7)", () => {
    const ERROR = "Couldn't get your location. Try again.";

    it("P7: a rejected position shows the error, with no Share button, and never sends", async () => {
      location.getCurrentPositionAsync.mockRejectedValue(
        new Error("Location request failed"),
      );
      renderSheet();
      await flushPromises();

      expect(screen.getByText(ERROR)).toBeOnTheScreen();
      expect(screen.queryByText("Share")).toBeNull();
      expect(screen.UNSAFE_queryByType(ExpoImage)).toBeNull();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("P7: the error state can be closed", async () => {
      location.getCurrentPositionAsync.mockRejectedValue(new Error("nope"));
      const { onClose } = renderSheet();
      await flushPromises();

      fireEvent.press(screen.getByText("Cancel"));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("P7: still loading at 14.9 s, error at 15 s when the position never resolves, and nothing is sent", async () => {
      jest.useFakeTimers();
      location.getCurrentPositionAsync.mockReturnValue(
        new Promise(() => undefined),
      );
      renderSheet();

      await act(async () => {
        jest.advanceTimersByTime(14_900);
      });
      expect(screen.queryByText(ERROR)).toBeNull();

      await act(async () => {
        jest.advanceTimersByTime(100);
      });
      expect(screen.getByText(ERROR)).toBeOnTheScreen();
      expect(screen.queryByText("Share")).toBeNull();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("P7: a position that arrives before 15 s is used and the timeout does not replace the map with an error", async () => {
      jest.useFakeTimers();
      const pending = deferredPosition();
      location.getCurrentPositionAsync.mockReturnValue(pending.promise);
      renderSheet();

      await act(async () => {
        jest.advanceTimersByTime(10_000);
      });
      await act(async () => {
        pending.resolve(position(20.25, 10.5));
      });
      await act(async () => {
        jest.advanceTimersByTime(20_000);
      });

      expect(screen.queryByText(ERROR)).toBeNull();
      expect(screen.getByText("Share")).toBeOnTheScreen();
    });

    it("P7: a result that arrives after unmount sends nothing and closes nothing", async () => {
      const pending = deferredPosition();
      location.getCurrentPositionAsync.mockReturnValue(pending.promise);
      const { unmount, onClose } = renderSheet();
      expect(location.getCurrentPositionAsync).toHaveBeenCalledTimes(1);

      unmount();
      await act(async () => {
        pending.resolve(position(20.25, 10.5));
      });
      await flushPromises();

      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("P7: a rejection that arrives after unmount is swallowed (no unhandled error, nothing sent)", async () => {
      const pending = deferredPosition();
      location.getCurrentPositionAsync.mockReturnValue(pending.promise);
      const { unmount } = renderSheet();

      unmount();
      await act(async () => {
        pending.reject(new Error("late failure"));
      });
      await flushPromises();

      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it("P7: the timeout timer is cleared on unmount (no state update or send 15 s later)", async () => {
      jest.useFakeTimers();
      location.getCurrentPositionAsync.mockReturnValue(
        new Promise(() => undefined),
      );
      const consoleError = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const { unmount } = renderSheet();

      unmount();
      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      expect(consoleError).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });
});
