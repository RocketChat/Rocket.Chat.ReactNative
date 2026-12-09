import { type ReactNode } from "react";
import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Provider } from "react-redux";
import * as ExpoLocation from "expo-location";

import { useShareLocation } from "../useShareLocation";
import { ShareLocationSheet } from "../../components/ShareLocationSheet";
import { ComposerProvider } from "../../ComposerStore";
import { createMockedStore } from "~/reducers/mockedStore";
import { updateSettings } from "~/actions/settings";
import { setUser } from "~/actions/login";
import { getSubscriptionByRoomId } from "~/lib/database/services/Subscription";
import { openAppSettings } from "~/lib/methods/helpers/openAppSettings";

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

jest.mock("~/lib/database/services/Subscription", () => ({
  getSubscriptionByRoomId: jest.fn(),
}));
jest.mock("~/lib/methods/helpers/openAppSettings", () => ({
  openAppSettings: jest.fn(),
}));
jest.mock("~/lib/methods/helpers/log", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockShowActionSheet = jest.fn();
const mockHideActionSheet = jest.fn();
jest.mock("~/containers/ActionSheet/Provider", () => ({
  useActionSheet: () => ({
    showActionSheet: mockShowActionSheet,
    hideActionSheet: mockHideActionSheet,
  }),
}));

const location = ExpoLocation as jest.Mocked<typeof ExpoLocation>;
const mockGetSubscription = getSubscriptionByRoomId as jest.Mock;

type TSettings = { enabled?: unknown; key?: unknown };

const permission = (granted: boolean, canAskAgain: boolean) =>
  ({
    status: granted ? "granted" : "denied",
    granted,
    canAskAgain,
    expires: "never",
  }) as any;

const setup = (
  settings: TSettings = { enabled: true, key: "KEY" },
  subscription: any = { encrypted: false, federated: false },
) => {
  const store = createMockedStore();
  store.dispatch(
    setUser({ id: "abc", username: "rocket.cat", name: "Rocket Cat" } as any),
  );
  if ("enabled" in settings)
    store.dispatch(
      updateSettings("MapView_Enabled", settings.enabled as boolean),
    );
  if ("key" in settings)
    store.dispatch(
      updateSettings("MapView_GMapsAPIKey", settings.key as string),
    );
  mockGetSubscription.mockResolvedValue(subscription);

  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>
      <ComposerProvider roomTitle="Room" rid="rid" tmid="tmid" t="c">
        {children}
      </ComposerProvider>
    </Provider>
  );
  return renderHook(() => useShareLocation(), { wrapper });
};

const settle = async () => {
  await waitFor(() => expect(mockGetSubscription).toHaveBeenCalledWith("rid"));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("useShareLocation", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    location.hasServicesEnabledAsync.mockResolvedValue(true);
    location.getForegroundPermissionsAsync.mockResolvedValue(
      permission(true, true),
    );
    location.requestForegroundPermissionsAsync.mockResolvedValue(
      permission(true, true),
    );
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  describe("canShareLocation (P6)", () => {
    const combos: [boolean, boolean, boolean, boolean][] = [];
    [true, false].forEach((enabled) =>
      [true, false].forEach((hasKey) =>
        [true, false].forEach((encrypted) =>
          [true, false].forEach((federated) =>
            combos.push([enabled, hasKey, encrypted, federated]),
          ),
        ),
      ),
    );

    it.each(combos)(
      "P6: enabled=%s key=%s encrypted=%s federated=%s",
      async (enabled, hasKey, encrypted, federated) => {
        const { result } = setup(
          { enabled, key: hasKey ? "KEY" : "" },
          { encrypted, federated },
        );
        await settle();

        expect(result.current.canShareLocation).toBe(
          enabled && hasKey && !encrypted && !federated,
        );
      },
    );

    it("P6: only the all-good combination offers the action (exactly 1 of 16)", async () => {
      const results: boolean[] = [];
      for (const [enabled, hasKey, encrypted, federated] of combos) {
        mockGetSubscription.mockClear();
        const { result, unmount } = setup(
          { enabled, key: hasKey ? "KEY" : "" },
          { encrypted, federated },
        );
        await settle();
        results.push(result.current.canShareLocation);
        unmount();
      }

      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it("P6: a whitespace-only key counts as no key", async () => {
      const { result } = setup({ enabled: true, key: "   \n\t " });
      await settle();

      expect(result.current.canShareLocation).toBe(false);
    });

    it("P6: a key with surrounding whitespace still counts as a key", async () => {
      const { result } = setup({ enabled: true, key: "  KEY  " });
      await settle();

      expect(result.current.canShareLocation).toBe(true);
    });

    it("P6: settings never received (undefined) means off", async () => {
      const { result } = setup({});
      await settle();

      expect(result.current.canShareLocation).toBe(false);
    });

    it('P6: MapView_Enabled must be strictly true (a string "true" is not enough)', async () => {
      const { result } = setup({ enabled: "true", key: "KEY" });
      await settle();

      expect(result.current.canShareLocation).toBe(false);
    });

    it("P6: not offered before the subscription has loaded (never plaintext in a room that may be encrypted)", async () => {
      let resolveSubscription: (value: unknown) => void = () => undefined;
      mockGetSubscription.mockImplementation(
        () => new Promise((resolve) => (resolveSubscription = resolve)),
      );
      const store = createMockedStore();
      store.dispatch(updateSettings("MapView_Enabled", true));
      store.dispatch(updateSettings("MapView_GMapsAPIKey", "KEY"));
      const { result } = renderHook(() => useShareLocation(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Provider store={store}>
            <ComposerProvider roomTitle="Room" rid="rid" t="c">
              {children}
            </ComposerProvider>
          </Provider>
        ),
      });
      await waitFor(() =>
        expect(mockGetSubscription).toHaveBeenCalledWith("rid"),
      );

      expect(result.current.canShareLocation).toBe(false);

      await act(async () => {
        resolveSubscription({ encrypted: false, federated: false });
      });
      await waitFor(() => expect(result.current.canShareLocation).toBe(true));
    });

    it("P6: reflects a live setting change (key cleared)", async () => {
      const store = createMockedStore();
      store.dispatch(updateSettings("MapView_Enabled", true));
      store.dispatch(updateSettings("MapView_GMapsAPIKey", "KEY"));
      mockGetSubscription.mockResolvedValue({
        encrypted: false,
        federated: false,
      });
      const { result } = renderHook(() => useShareLocation(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <Provider store={store}>
            <ComposerProvider roomTitle="Room" rid="rid" t="c">
              {children}
            </ComposerProvider>
          </Provider>
        ),
      });
      await waitFor(() => expect(result.current.canShareLocation).toBe(true));

      act(() => {
        store.dispatch(updateSettings("MapView_GMapsAPIKey", ""));
      });

      expect(result.current.canShareLocation).toBe(false);
    });
  });

  describe("shareLocation (P7)", () => {
    const run = async (settings?: TSettings) => {
      const hook = setup(settings);
      await settle();
      await act(async () => {
        await hook.result.current.shareLocation();
      });
      return hook;
    };

    it("P7: opens the preview sheet when services are on and permission is granted", async () => {
      await run();

      expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
      const { children } = mockShowActionSheet.mock.calls[0][0];
      expect(children.type).toBe(ShareLocationSheet);
      expect(children.props.rid).toBe("rid");
      expect(children.props.tmid).toBe("tmid");
      expect(typeof children.props.onClose).toBe("function");
      expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it("P7: location services off alerts and stops (no permission prompt, no sheet)", async () => {
      location.hasServicesEnabledAsync.mockResolvedValue(false);

      await run();

      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, message] = alertSpy.mock.calls[0];
      expect(`${title} ${message}`).toContain(
        "Turn on location services to share your location.",
      );
      expect(location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
      expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
      expect(mockShowActionSheet).not.toHaveBeenCalled();
    });

    it("P7: checks location services before asking for permission", async () => {
      await run();

      expect(
        location.hasServicesEnabledAsync.mock.invocationCallOrder[0],
      ).toBeLessThan(
        location.getForegroundPermissionsAsync.mock.invocationCallOrder[0],
      );
    });

    it("P7: not granted but can ask again: requests, then shows the sheet when granted", async () => {
      location.getForegroundPermissionsAsync.mockResolvedValue(
        permission(false, true),
      );
      location.requestForegroundPermissionsAsync.mockResolvedValue(
        permission(true, true),
      );

      await run();

      expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(
        1,
      );
      expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
      expect(alertSpy).not.toHaveBeenCalled();
    });

    it("P7: denied once (can ask again) stops silently: no sheet and no alert; the next tap asks again", async () => {
      location.getForegroundPermissionsAsync.mockResolvedValue(
        permission(false, true),
      );
      location.requestForegroundPermissionsAsync.mockResolvedValue(
        permission(false, true),
      );
      const { result } = await run();

      expect(mockShowActionSheet).not.toHaveBeenCalled();
      expect(alertSpy).not.toHaveBeenCalled();

      await act(async () => {
        await result.current.shareLocation();
      });

      expect(location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(
        2,
      );
    });

    it("P7: denied permanently alerts with a Settings button that opens app settings, and never asks or shows the sheet", async () => {
      location.getForegroundPermissionsAsync.mockResolvedValue(
        permission(false, false),
      );

      await run();

      expect(location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
      expect(mockShowActionSheet).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, message, buttons] = alertSpy.mock.calls[0];
      expect(title).toBe("Location access needed");
      expect(message).toBe(
        "Go to your device settings and allow Rocket.Chat to access your location.",
      );
      const settingsButton = (buttons as any[]).find((button) =>
        /settings/i.test(button.text),
      );
      expect(settingsButton).toBeDefined();
      expect(openAppSettings).not.toHaveBeenCalled();
      settingsButton.onPress();
      expect(openAppSettings).toHaveBeenCalledTimes(1);
    });

    it("P7: the request itself ends permanently denied: alerts with Settings, no sheet", async () => {
      location.getForegroundPermissionsAsync.mockResolvedValue(
        permission(false, true),
      );
      location.requestForegroundPermissionsAsync.mockResolvedValue(
        permission(false, false),
      );

      await run();

      expect(mockShowActionSheet).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledTimes(1);
      const [title, , buttons] = alertSpy.mock.calls[0];
      expect(title).toBe("Location access needed");
      expect(
        (buttons as any[]).some((button) => /settings/i.test(button.text)),
      ).toBe(true);
    });
  });
});
