import { act, fireEvent, render } from "@testing-library/react-native";
import { Provider } from "react-redux";
import { type ReactNode } from "react";

import ModalBlockView from "../ModalBlockView";
import { ModalActions } from "~/containers/UIKit/interfaces";
import EventEmitter from "~/lib/methods/helpers/events";
import { mockedStore } from "~/reducers/mockedStore";
import { triggerBlockAction, triggerSubmitView } from "~/lib/apps/actions";

jest.mock(
  "~/containers/KeyboardView",
  () =>
    ({ children }: { children: ReactNode }) =>
      children,
);
jest.mock("~/containers/Header/components/HeaderButton", () => {
  const ReactActual = jest.requireActual("react");
  return {
    Container: ({ children }: { children: ReactNode }) => children,
    Item: ({
      onPress,
      testID,
      title,
    }: {
      onPress: () => void;
      testID: string;
      title?: string;
    }) => ReactActual.createElement("Item", { onPress, testID, title }),
  };
});
jest.mock("~/lib/apps/actions", () => ({
  triggerBlockAction: jest.fn(),
  triggerCancel: jest.fn(),
  triggerSubmitView: jest.fn(),
}));

const label = { type: "plain_text", text: "Label" };
const inputBlock = (blockId: string, element: object) => ({
  type: "input",
  blockId,
  label,
  element,
});
const single = (blockId: string, actionId: string, extra: object = {}) =>
  inputBlock(blockId, { type: "plain_text_input", actionId, ...extra });
const onEnter = { dispatchActionConfig: ["on_enter_pressed"] };

const modalData = (blocks: object[]) => ({
  appId: "app-id",
  viewId: "view-id",
  triggerId: "trigger-1",
  view: {
    id: "view-id",
    title: { type: "plain_text", text: "Title" },
    close: { type: "button", text: { type: "plain_text", text: "Cancel" } },
    submit: { type: "button", text: { type: "plain_text", text: "Submit" } },
    blocks,
  },
});

const navigation = () => ({
  replace: jest.fn(),
  setOptions: jest.fn(),
  goBack: jest.fn(),
});

const tree = (
  data: ReturnType<typeof modalData>,
  nav: ReturnType<typeof navigation>,
) => (
  <Provider store={mockedStore}>
    <ModalBlockView
      theme="light"
      navigation={nav as any}
      route={{ key: "modal", name: "ModalBlockView", params: { data } } as any}
    />
  </Provider>
);

let modal: ReturnType<typeof render>;

const mount = (
  data: ReturnType<typeof modalData>,
  nav: ReturnType<typeof navigation>,
) => {
  modal = render(tree(data, nav));
  return modal;
};

// Rendering a second tree detaches the first one's queries, so the header button
// is pressed through the onPress its action carries instead of a second render.
const headerSubmit = (nav: ReturnType<typeof navigation>) => async () => {
  const { actions } = nav.setOptions.mock.calls[0][0].headerRight().props;
  await act(async () => actions[0].onPress());
};

const pressEnter = async (testID: string) => {
  await act(async () => {
    fireEvent(modal.getByTestId(testID), "submitEditing");
  });
};

const type = (testID: string, text: string) =>
  fireEvent.changeText(modal.getByTestId(testID), text);

const submittedState = (call = 0) =>
  jest.mocked(triggerSubmitView).mock.calls[call][0].payload.view.state;

const emitUpdate = (blocks: object[], extra: object = {}) =>
  act(() => {
    EventEmitter.emit("view-id", {
      type: ModalActions.UPDATE,
      appId: "app-id",
      viewId: "view-id",
      triggerId: "trigger-1",
      view: modalData(blocks).view,
      ...extra,
    } as any);
  });

describe("ModalBlockView Enter: attack", () => {
  beforeEach(() => {
    jest.mocked(triggerSubmitView).mockReset().mockResolvedValue(false);
    jest.mocked(triggerBlockAction).mockReset().mockResolvedValue(false);
  });

  it("submits the value typed right before Enter", async () => {
    mount(modalData([single("b", "field")]), navigation());

    type("uikit-input-field", "abc");
    await pressEnter("uikit-input-field");

    expect(triggerSubmitView).toHaveBeenCalledTimes(1);
    expect(submittedState()).toEqual({ b: { field: "abc" } });
  });

  it("submits the latest of several values typed without waiting between them", async () => {
    mount(modalData([single("b", "field")]), navigation());

    type("uikit-input-field", "a");
    type("uikit-input-field", "ab");
    type("uikit-input-field", "abc");
    await pressEnter("uikit-input-field");

    expect(submittedState()).toEqual({ b: { field: "abc" } });
  });

  it("includes a value typed in a multiline field before Enter in the single field", async () => {
    mount(
      modalData([
        single("b", "field"),
        single("m", "multi", { multiline: true }),
      ]),
      navigation(),
    );

    type("uikit-input-multi", "long text");
    type("uikit-input-field", "short");
    await pressEnter("uikit-input-field");

    expect(submittedState()).toEqual({
      b: { field: "short" },
      m: { multi: "long text" },
    });
  });

  it("submits the same payload via Enter and via the header button", async () => {
    const nav = navigation();
    mount(modalData([single("b", "field")]), nav);
    const pressHeader = headerSubmit(nav);

    type("uikit-input-field", "abc");
    await pressHeader();
    await pressEnter("uikit-input-field");

    expect(triggerSubmitView).toHaveBeenCalledTimes(2);
    expect(submittedState(1)).toEqual(submittedState(0));
    expect(jest.mocked(triggerSubmitView).mock.calls[1][0]).toMatchObject({
      viewId: "view-id",
      appId: "app-id",
    });
  });

  it("submits once for two Enters while the first submit is pending", async () => {
    let resolve: (v: boolean) => void = () => {};
    jest
      .mocked(triggerSubmitView)
      .mockReturnValueOnce(new Promise((r) => (resolve = r)));
    mount(modalData([single("b", "field")]), navigation());

    type("uikit-input-field", "abc");
    await pressEnter("uikit-input-field");
    await pressEnter("uikit-input-field");
    await act(async () => resolve(false));

    expect(triggerSubmitView).toHaveBeenCalledTimes(1);
  });

  it("submits once for an Enter and a header press while the first submit is pending", async () => {
    let resolve: (v: boolean) => void = () => {};
    jest
      .mocked(triggerSubmitView)
      .mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const nav = navigation();
    mount(modalData([single("b", "field")]), nav);
    const pressHeader = headerSubmit(nav);

    await pressEnter("uikit-input-field");
    await pressHeader();
    await act(async () => resolve(false));

    expect(triggerSubmitView).toHaveBeenCalledTimes(1);
  });

  it("can submit again with Enter after the first submit rejected", async () => {
    jest.mocked(triggerSubmitView).mockRejectedValueOnce(new Error("boom"));
    mount(modalData([single("b", "field")]), navigation());

    await pressEnter("uikit-input-field");
    await pressEnter("uikit-input-field");

    expect(triggerSubmitView).toHaveBeenCalledTimes(2);
  });

  it("can submit again with Enter after the first submit resolved without closing", async () => {
    mount(modalData([single("b", "field")]), navigation());

    await pressEnter("uikit-input-field");
    await pressEnter("uikit-input-field");

    expect(triggerSubmitView).toHaveBeenCalledTimes(2);
  });

  it("goes back once when the Enter submit closes the modal", async () => {
    jest.mocked(triggerSubmitView).mockResolvedValueOnce(true);
    const nav = navigation();
    mount(modalData([single("b", "field")]), nav);

    await pressEnter("uikit-input-field");

    expect(nav.goBack).toHaveBeenCalledTimes(1);
  });

  describe("field count after modal.update", () => {
    it("stops submitting on Enter once an update adds a second single-line field", async () => {
      mount(modalData([single("b", "field")]), navigation());
      emitUpdate([single("b", "field"), single("c", "second")]);

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).not.toHaveBeenCalled();
    });

    it("submits on Enter once an update removes the second field", async () => {
      mount(
        modalData([single("b", "field"), single("c", "second")]),
        navigation(),
      );
      emitUpdate([single("b", "field")]);

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).toHaveBeenCalledTimes(1);
    });

    it("stops submitting once an update adds a datepicker accessory", async () => {
      mount(modalData([single("b", "field")]), navigation());
      emitUpdate([
        single("b", "field"),
        {
          type: "section",
          blockId: "s",
          text: label,
          accessory: { type: "datepicker", actionId: "d" },
        },
      ]);

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).not.toHaveBeenCalled();
    });

    it("submits again once an update turns the second field into a multiline one", async () => {
      mount(
        modalData([single("b", "field"), single("c", "second")]),
        navigation(),
      );
      emitUpdate([
        single("b", "field"),
        single("c", "second", { multiline: true }),
      ]);

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).toHaveBeenCalledTimes(1);
    });

    it("keeps the value typed before an update that does not change the field", async () => {
      mount(modalData([single("b", "field")]), navigation());
      type("uikit-input-field", "abc");
      emitUpdate([single("b", "field")]);

      await pressEnter("uikit-input-field");

      expect(submittedState()).toEqual({ b: { field: "abc" } });
    });

    it("lets a pending submit finish after an update that disables Enter, then resets", async () => {
      let resolve: (v: boolean) => void = () => {};
      jest
        .mocked(triggerSubmitView)
        .mockReturnValueOnce(new Promise((r) => (resolve = r)));
      mount(modalData([single("b", "field")]), navigation());

      await pressEnter("uikit-input-field");
      emitUpdate([single("b", "field"), single("c", "second")]);
      await act(async () => resolve(false));
      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).toHaveBeenCalledTimes(1);
    });
  });

  describe("with on_enter_pressed", () => {
    it("sends one blockAction with the typed value and never submits", async () => {
      mount(modalData([single("b", "field", onEnter)]), navigation());

      type("uikit-input-field", "abc");
      await pressEnter("uikit-input-field");

      expect(triggerBlockAction).toHaveBeenCalledTimes(1);
      expect(jest.mocked(triggerBlockAction).mock.calls[0][0]).toMatchObject({
        actionId: "field",
        blockId: "b",
        appId: "app-id",
        value: "abc",
        container: { id: "view-id" },
      });
      expect(triggerSubmitView).not.toHaveBeenCalled();
    });

    it("does not close or submit and survives a rejected blockAction, and a later Enter still works", async () => {
      jest.mocked(triggerBlockAction).mockRejectedValueOnce(new Error("boom"));
      const nav = navigation();
      mount(modalData([single("b", "field", onEnter)]), nav);

      await pressEnter("uikit-input-field");
      await pressEnter("uikit-input-field");

      expect(triggerBlockAction).toHaveBeenCalledTimes(2);
      expect(triggerSubmitView).not.toHaveBeenCalled();
      expect(nav.goBack).not.toHaveBeenCalled();
    });

    it("clears the loading indicator after a rejected blockAction", async () => {
      jest.mocked(triggerBlockAction).mockRejectedValueOnce(new Error("boom"));
      mount(modalData([single("b", "field", onEnter)]), navigation());

      await pressEnter("uikit-input-field");

      expect(modal.queryByTestId("uikit-input-field-loading")).toBeNull();
    });

    it("goes back once when the blockAction answers with modal.close", async () => {
      jest.mocked(triggerBlockAction).mockResolvedValueOnce(true);
      const nav = navigation();
      mount(modalData([single("b", "field", onEnter)]), nav);

      await pressEnter("uikit-input-field");

      expect(nav.goBack).toHaveBeenCalledTimes(1);
      expect(triggerSubmitView).not.toHaveBeenCalled();
    });

    it("stores the value after a successful blockAction so a later submit includes it", async () => {
      const nav = navigation();
      mount(modalData([single("b", "field", onEnter)]), nav);
      const pressHeader = headerSubmit(nav);

      type("uikit-input-field", "abc");
      await pressEnter("uikit-input-field");
      await pressHeader();

      expect(submittedState()).toEqual({ b: { field: "abc" } });
    });

    it("other single-line fields without on_enter_pressed do not submit when the count is 2", async () => {
      mount(
        modalData([single("b", "field", onEnter), single("c", "second")]),
        navigation(),
      );

      await pressEnter("uikit-input-second");

      expect(triggerSubmitView).not.toHaveBeenCalled();
      expect(triggerBlockAction).not.toHaveBeenCalled();
    });
  });

  describe("multiline", () => {
    it("never submits or dispatches on Enter in a multiline field, even as the only field", async () => {
      mount(
        modalData([single("b", "field", { multiline: true, ...onEnter })]),
        navigation(),
      );

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).not.toHaveBeenCalled();
      expect(triggerBlockAction).not.toHaveBeenCalled();
    });
  });

  describe("after the modal closed", () => {
    it("does not submit when Enter is pressed after the modal was closed by the app", async () => {
      mount(modalData([single("b", "field")]), navigation());
      act(() =>
        EventEmitter.emit("view-id", {
          type: ModalActions.CLOSE,
          triggerId: "t2",
          appId: "app-id",
        } as any),
      );

      await pressEnter("uikit-input-field");

      expect(triggerSubmitView).not.toHaveBeenCalled();
    });

    it("does not throw when a pending submit settles after unmount", async () => {
      let resolve: (v: boolean) => void = () => {};
      jest
        .mocked(triggerSubmitView)
        .mockReturnValueOnce(new Promise((r) => (resolve = r)));
      const nav = navigation();
      const { unmount } = mount(modalData([single("b", "field")]), nav);

      await pressEnter("uikit-input-field");
      unmount();

      await expect(act(async () => resolve(true))).resolves.toBeUndefined();
      expect(nav.goBack).not.toHaveBeenCalled();
    });
  });
});
