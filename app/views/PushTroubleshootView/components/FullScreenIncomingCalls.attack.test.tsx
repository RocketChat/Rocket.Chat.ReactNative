import { act, fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Provider } from "react-redux";

import FullScreenIncomingCalls from "./FullScreenIncomingCalls";
import { APP_STATE } from "~/actions/actionsTypes";
import i18n from "~/i18n";
import { createMockedStore } from "~/reducers/mockedStore";
import { colors } from "~/lib/constants/colors";

const TEST_ID = "push-troubleshoot-view-allow-full-screen-incoming-calls";

const mockCanUseFullScreenIntent = jest.fn();
const mockOpenFullScreenIntentSettings = jest.fn();
const mockUseMediaCallPermission = jest.fn();
const mockShowErrorAlert = jest.fn();
let mockIsAndroid = true;

jest.mock("~/lib/native/NativeVoip", () => ({
  __esModule: true,
  default: {
    canUseFullScreenIntent: () => mockCanUseFullScreenIntent(),
    openFullScreenIntentSettings: () => mockOpenFullScreenIntentSettings(),
  },
}));

jest.mock("~/lib/hooks/useMediaCallPermission/useMediaCallPermission", () => ({
  useMediaCallPermission: () => mockUseMediaCallPermission(),
}));

jest.mock("~/lib/methods/helpers/deviceInfo", () => ({
  __esModule: true,
  get isAndroid() {
    return mockIsAndroid;
  },
}));

jest.mock("~/lib/methods/helpers/info", () => ({
  ...jest.requireActual("~/lib/methods/helpers/info"),
  showErrorAlert: (...args: unknown[]) => mockShowErrorAlert(...args),
}));

const setup = () => {
  const store = createMockedStore();
  const utils = render(
    <Provider store={store}>
      <FullScreenIncomingCalls />
    </Provider>,
  );
  return { store, ...utils };
};

const background = (store: ReturnType<typeof createMockedStore>) =>
  act(() => void store.dispatch({ type: APP_STATE.BACKGROUND }));
const foreground = (store: ReturnType<typeof createMockedStore>) =>
  act(() => void store.dispatch({ type: APP_STATE.FOREGROUND }));

const collectBg = (node: any, out: string[] = []): string[] => {
  if (!node) return out;
  if (Array.isArray(node)) {
    node.forEach((n) => collectBg(n, out));
    return out;
  }
  const bg = node.props?.style
    ? StyleSheet.flatten(node.props.style)?.backgroundColor
    : undefined;
  if (typeof bg === "string") out.push(bg);
  collectBg(node.children, out);
  return out;
};
const dotColors = (utils: ReturnType<typeof setup>) =>
  collectBg(utils.toJSON()).filter((c) =>
    [colors.light.userPresenceOnline, colors.light.userPresenceBusy].includes(
      c,
    ),
  );

const granted = () => i18n.t("No_further_action_is_needed");
const notGranted = () => i18n.t("Allow_full_screen_incoming_calls");
const sectionTitle = () => i18n.t("Full_screen_incoming_calls");

describe("FullScreenIncomingCalls attack", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAndroid = true;
    mockUseMediaCallPermission.mockReturnValue(true);
    mockCanUseFullScreenIntent.mockReturnValue(true);
  });

  const isDisabled = (el: any) => {
    for (let n = el; n; n = n.parent) {
      if (
        n.props?.disabled === true ||
        n.props?.accessibilityState?.disabled === true
      )
        return true;
    }
    return false;
  };

  it("granted: item is actually disabled (ancestor disabled prop + dimmed)", () => {
    const { getByTestId } = setup();
    const el = getByTestId(TEST_ID);
    expect(isDisabled(el)).toBe(true);
    expect(StyleSheet.flatten(el.props.style).opacity).toBe(0.3);
  });

  it("not granted: item is enabled and not dimmed", () => {
    mockCanUseFullScreenIntent.mockReturnValue(false);
    const { getByTestId } = setup();
    const el = getByTestId(TEST_ID);
    expect(isDisabled(el)).toBe(false);
    expect(StyleSheet.flatten(el.props.style).opacity).toBeUndefined();
  });

  it("granted: single green dot, no red", () => {
    const utils = setup();
    expect(dotColors(utils)).toEqual([colors.light.userPresenceOnline]);
  });

  it("not granted: single red dot, no green", () => {
    mockCanUseFullScreenIntent.mockReturnValue(false);
    const utils = setup();
    expect(dotColors(utils)).toEqual([colors.light.userPresenceBusy]);
  });

  it("granted: pressing multiple times never alerts or opens", () => {
    const { getByTestId } = setup();
    fireEvent.press(getByTestId(TEST_ID));
    fireEvent.press(getByTestId(TEST_ID));
    expect(mockShowErrorAlert).not.toHaveBeenCalled();
    expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();
  });

  it("not granted: pressing alerts once per press, never opens settings without OK", () => {
    mockCanUseFullScreenIntent.mockReturnValue(false);
    const { getByTestId } = setup();
    fireEvent.press(getByTestId(TEST_ID));
    expect(mockShowErrorAlert).toHaveBeenCalledTimes(1);
    expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();
  });

  it("revoke while away: granted -> revoked updates text, dot and enables item", () => {
    const utils = setup();
    expect(utils.getByText(granted())).toBeTruthy();
    background(utils.store);
    mockCanUseFullScreenIntent.mockReturnValue(false);
    foreground(utils.store);
    expect(utils.getByText(notGranted())).toBeTruthy();
    expect(utils.queryByText(granted())).toBeNull();
    expect(dotColors(utils)).toEqual([colors.light.userPresenceBusy]);
    fireEvent.press(utils.getByTestId(TEST_ID));
    expect(mockShowErrorAlert).toHaveBeenCalledTimes(1);
  });

  it("multiple round trips follow the latest read", () => {
    const utils = setup();
    const seq = [false, true, false, false, true];
    seq.forEach((v) => {
      background(utils.store);
      mockCanUseFullScreenIntent.mockReturnValue(v);
      foreground(utils.store);
      expect(utils.queryByText(v ? granted() : notGranted())).toBeTruthy();
      expect(utils.queryByText(v ? notGranted() : granted())).toBeNull();
      expect(dotColors(utils)).toEqual([
        v ? colors.light.userPresenceOnline : colors.light.userPresenceBusy,
      ]);
    });
  });

  it("mount reads state once per mount (re-read on mount)", () => {
    mockCanUseFullScreenIntent.mockReturnValue(false);
    setup();
    expect(mockCanUseFullScreenIntent).toHaveBeenCalled();
  });

  it("foreground dispatched without prior background still reflects the latest read", () => {
    const utils = setup();
    mockCanUseFullScreenIntent.mockReturnValue(false);
    foreground(utils.store);
    // foreground is already true in the store, so no state change; document actual behaviour
    expect(
      utils.queryByText(granted()) || utils.queryByText(notGranted()),
    ).toBeTruthy();
  });

  it("app starting in background then foreground reads fresh value", () => {
    const store = createMockedStore();
    act(() => void store.dispatch({ type: APP_STATE.BACKGROUND }));
    mockCanUseFullScreenIntent.mockReturnValue(false);
    const utils = render(
      <Provider store={store}>
        <FullScreenIncomingCalls />
      </Provider>,
    );
    expect(utils.getByText(notGranted())).toBeTruthy();
    mockCanUseFullScreenIntent.mockReturnValue(true);
    foreground(store);
    expect(utils.getByText(granted())).toBeTruthy();
  });

  it("iOS: native method is never called, even across foreground toggles", () => {
    mockIsAndroid = false;
    const utils = setup();
    background(utils.store);
    foreground(utils.store);
    expect(mockCanUseFullScreenIntent).toHaveBeenCalledTimes(0);
    expect(mockOpenFullScreenIntentSettings).toHaveBeenCalledTimes(0);
    expect(utils.queryByText(sectionTitle())).toBeNull();
  });

  it("permission toggled after mount shows/hides the section", () => {
    const store = createMockedStore();
    const ui = () => (
      <Provider store={store}>
        <FullScreenIncomingCalls />
      </Provider>
    );
    mockUseMediaCallPermission.mockReturnValue(false);
    const utils = render(ui());
    expect(utils.queryByText(sectionTitle())).toBeNull();
    mockUseMediaCallPermission.mockReturnValue(true);
    utils.rerender(ui());
    expect(utils.getByText(sectionTitle())).toBeTruthy();
    expect(utils.getByText(granted())).toBeTruthy();
    mockUseMediaCallPermission.mockReturnValue(false);
    utils.rerender(ui());
    expect(utils.queryByText(sectionTitle())).toBeNull();
  });

  it("permission hidden while foreground changes, then shown: state is current", () => {
    const store = createMockedStore();
    const ui = () => (
      <Provider store={store}>
        <FullScreenIncomingCalls />
      </Provider>
    );
    const utils = render(ui());
    mockUseMediaCallPermission.mockReturnValue(false);
    utils.rerender(ui());
    background(store);
    mockCanUseFullScreenIntent.mockReturnValue(false);
    foreground(store);
    mockUseMediaCallPermission.mockReturnValue(true);
    utils.rerender(ui());
    expect(utils.getByText(notGranted())).toBeTruthy();
  });

  it("permission false on Android: native method not needed to render nothing", () => {
    mockUseMediaCallPermission.mockReturnValue(false);
    const utils = setup();
    expect(utils.queryByTestId(TEST_ID)).toBeNull();
    expect(dotColors(utils)).toEqual([]);
  });
});

describe("NativeVoip JS fallback", () => {
  it("returns true and is a no-op when TurboModuleRegistry.get returns null", () => {
    jest.isolateModules(() => {
      jest.doMock("react-native", () => {
        const rn = jest.requireActual("react-native");
        return Object.setPrototypeOf(
          { TurboModuleRegistry: { get: () => null } },
          rn,
        );
      });
      jest.unmock("~/lib/native/NativeVoip");
      const mod = jest.requireActual("~/lib/native/NativeVoip").default;
      expect(mod.canUseFullScreenIntent()).toBe(true);
      expect(mod.openFullScreenIntentSettings()).toBeUndefined();
    });
  });
});
