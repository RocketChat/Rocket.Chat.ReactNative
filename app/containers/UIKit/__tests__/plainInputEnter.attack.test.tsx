import { Provider } from "react-redux";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { ModalBlockWithContext } from "../MessageBlock";
import { countImplicitSubmissionFields } from "../utils";
import { mockedStore } from "~/reducers/mockedStore";

const label = { type: "plain_text", text: "Label" };

const inputBlock = (blockId: string, element: object) => ({
  type: "input",
  blockId,
  label,
  element,
});
const single = (extra: object = {}, blockId = "block-1", actionId = "field") =>
  inputBlock(blockId, { type: "plain_text_input", actionId, ...extra });

const makeProps = (context: object = {}) => ({
  action: jest.fn().mockResolvedValue(undefined),
  state: jest.fn(),
  submitOnEnter: jest.fn(),
  viewId: "view-1",
  appId: "app-1",
  ...context,
});

const tree = (blocks: object[], props: object) => (
  <Provider store={mockedStore}>
    <ModalBlockWithContext blocks={blocks} {...props} />
  </Provider>
);

const renderModal = (blocks: object[], context: object = {}) => {
  const props = makeProps(context);
  const utils = render(tree(blocks, props));
  return { props, ...utils };
};

const pressEnter = async (testID = "uikit-input-field") => {
  await act(async () => {
    fireEvent(screen.getByTestId(testID), "submitEditing");
  });
};

const onEnter = { dispatchActionConfig: ["on_enter_pressed"] };

describe("plain input Enter: attack", () => {
  describe("typed value", () => {
    it("sends the last of several typed values", async () => {
      const { props } = renderModal([single(onEnter)]);
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "a");
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "ab");
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "abc");

      await pressEnter();

      expect(props.action).toHaveBeenCalledTimes(1);
      expect(props.action.mock.calls[0][0].value).toBe("abc");
    });

    it("sends an empty string when the user cleared the field", async () => {
      const { props } = renderModal([single(onEnter)]);
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "abc");
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "");

      await pressEnter();

      expect(props.action.mock.calls[0][0].value).toBe("");
    });

    it("sends the context value when it changed after the user typed", async () => {
      const { props, rerender } = renderModal([single(onEnter)]);
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "typed");

      rerender(
        tree([single(onEnter)], {
          ...props,
          values: { field: { value: "from-update", blockId: "block-1" } },
        }),
      );
      await pressEnter();

      expect(props.action.mock.calls[0][0].value).toBe("from-update");
    });

    it("sends the typed value when typing happens after a context change", async () => {
      const { props, rerender } = renderModal([single(onEnter)]);
      rerender(
        tree([single(onEnter)], {
          ...props,
          values: { field: { value: "from-update", blockId: "block-1" } },
        }),
      );
      fireEvent.changeText(
        screen.getByTestId("uikit-input-field"),
        "typed-after",
      );

      await pressEnter();

      expect(props.action.mock.calls[0][0].value).toBe("typed-after");
    });

    it("sends the initialValue when nothing was typed", async () => {
      const { props } = renderModal([
        single({ ...onEnter, initialValue: "init" }),
      ]);

      await pressEnter();

      expect(props.action.mock.calls[0][0].value).toBe("init");
    });

    it("sends the typed value of its own field, not of another field", async () => {
      const { props } = renderModal([
        single(onEnter, "block-1", "field"),
        single({}, "block-2", "other"),
        single({ multiline: true }, "block-3", "multi"),
      ]);
      fireEvent.changeText(
        screen.getByTestId("uikit-input-other"),
        "other-text",
      );
      fireEvent.changeText(
        screen.getByTestId("uikit-input-multi"),
        "multi-text",
      );
      fireEvent.changeText(screen.getByTestId("uikit-input-field"), "mine");

      await pressEnter("uikit-input-field");

      const enterCalls = props.action.mock.calls.filter(
        ([a]: any[]) => a.actionId === "field",
      );
      expect(enterCalls.map(([a]: any[]) => a.value)).toEqual(["mine"]);
    });
  });

  describe("appId", () => {
    it("prefers the block appId over the context appId", async () => {
      const { props } = renderModal([
        { ...single(onEnter), appId: "element-app" },
      ]);

      await pressEnter();

      expect(props.action.mock.calls[0][0].appId).toBe("element-app");
    });

    it("falls back to the context appId for an empty element appId", async () => {
      const { props } = renderModal([{ ...single(onEnter), appId: "" }]);

      await pressEnter();

      expect(props.action.mock.calls[0][0].appId).toBe("app-1");
    });
  });

  describe("blockId and actionId", () => {
    it("uses the block and action of the field that received Enter when an actionId repeats in two blocks", async () => {
      const { props } = renderModal([
        single(onEnter, "block-1", "same"),
        single(onEnter, "block-2", "same"),
      ]);

      await act(async () => {
        fireEvent(
          screen.getAllByTestId("uikit-input-same")[1],
          "submitEditing",
        );
      });

      expect(props.action).toHaveBeenCalledTimes(1);
      expect(props.action.mock.calls[0][0]).toMatchObject({
        blockId: "block-2",
        actionId: "same",
      });
    });
  });

  describe("failures", () => {
    it("swallows a rejected blockAction, never submits, and a later Enter still dispatches", async () => {
      const { props } = renderModal([single(onEnter)]);
      props.action.mockRejectedValueOnce(new Error("boom"));

      await pressEnter();
      await pressEnter();

      expect(props.action).toHaveBeenCalledTimes(2);
      expect(props.submitOnEnter).not.toHaveBeenCalled();
    });

    it("clears the loading indicator after a rejected blockAction", async () => {
      const { props } = renderModal([single(onEnter)]);
      props.action.mockRejectedValueOnce(new Error("boom"));

      await pressEnter();

      expect(screen.queryByTestId("uikit-input-field-loading")).toBeNull();
    });

    it("shows the loading indicator while the blockAction is pending", async () => {
      let resolve: () => void = () => {};
      const { props } = renderModal([single(onEnter)]);
      props.action.mockReturnValueOnce(new Promise<void>((r) => (resolve = r)));

      await pressEnter();
      expect(screen.queryByTestId("uikit-input-field-loading")).not.toBeNull();

      await act(async () => resolve());
      expect(screen.queryByTestId("uikit-input-field-loading")).toBeNull();
    });

    it("does not throw when action throws synchronously", async () => {
      const { props } = renderModal([single(onEnter)]);
      props.action.mockImplementationOnce(() => {
        throw new Error("sync");
      });

      await expect(pressEnter()).resolves.toBeUndefined();
      expect(props.submitOnEnter).not.toHaveBeenCalled();
    });
  });

  describe("odd dispatchActionConfig", () => {
    it.each([
      ["null", null],
      ["an empty array", []],
      ["an empty string", ""],
      ["a number", 5],
      ["a string without the trigger", "on_item_selected"],
    ])(
      "falls back to submitOnEnter when it is %s",
      async (_, dispatchActionConfig) => {
        const { props } = renderModal([single({ dispatchActionConfig })]);

        await pressEnter();

        expect(props.action).not.toHaveBeenCalled();
        expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
      },
    );

    it('does not treat the bare string "on_enter_pressed" (not an array) as a config', async () => {
      const { props } = renderModal([
        single({ dispatchActionConfig: "on_enter_pressed" }),
      ]);

      await pressEnter();

      expect(props.action).not.toHaveBeenCalled();
      expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
    });

    it("does not treat a substring of a string config as on_enter_pressed", async () => {
      const { props } = renderModal([
        single({ dispatchActionConfig: "not_on_enter_pressed_really" }),
      ]);

      await pressEnter();

      expect(props.action).not.toHaveBeenCalled();
    });

    it("does not throw when it is a plain object", () => {
      expect(() =>
        renderModal([
          single({ dispatchActionConfig: { on_enter_pressed: true } }),
        ]),
      ).not.toThrow();
    });
  });

  describe("multiline values", () => {
    it.each([
      ["true", true],
      ["a non-empty string", "false"],
      ["1", 1],
    ])(
      "multiline %s never fires anything, even with on_enter_pressed",
      async (_, multiline) => {
        const { props } = renderModal([single({ multiline, ...onEnter })]);
        props.state.mockClear();

        await pressEnter();

        expect(props.action).not.toHaveBeenCalled();
        expect(props.state).not.toHaveBeenCalled();
        expect(props.submitOnEnter).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["false", false],
      ["0", 0],
      ["null", null],
      ["undefined", undefined],
    ])("multiline %s behaves as single line", async (_, multiline) => {
      const { props } = renderModal([single({ multiline })]);

      await pressEnter();

      expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
    });
  });

  describe("context changes between renders", () => {
    it("uses the latest submitOnEnter after a rerender", async () => {
      const { props, rerender } = renderModal([single()]);
      const next = jest.fn();

      rerender(tree([single()], { ...props, submitOnEnter: next }));
      await pressEnter();

      expect(next).toHaveBeenCalledTimes(1);
      expect(props.submitOnEnter).not.toHaveBeenCalled();
    });

    it("does nothing after submitOnEnter is removed by a rerender", async () => {
      const { props, rerender } = renderModal([single()]);

      rerender(tree([single()], { ...props, submitOnEnter: undefined }));
      await pressEnter();

      expect(props.submitOnEnter).not.toHaveBeenCalled();
      expect(props.action).not.toHaveBeenCalled();
    });

    it("switches from submit to action when dispatchActionConfig is added by a rerender", async () => {
      const { props, rerender } = renderModal([single()]);

      rerender(tree([single(onEnter)], props));
      await pressEnter();

      expect(props.action).toHaveBeenCalledTimes(1);
      expect(props.submitOnEnter).not.toHaveBeenCalled();
    });
  });

  describe("Enter does not touch state", () => {
    it("never calls state on Enter with or without on_enter_pressed", async () => {
      const { props } = renderModal([single(onEnter)]);
      props.state.mockClear();

      await pressEnter();

      expect(props.state).not.toHaveBeenCalled();
    });
  });
});

describe("countImplicitSubmissionFields: attack", () => {
  const plain = { type: "plain_text_input", actionId: "a" };
  const date = { type: "datepicker", actionId: "d" };

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "plain_text_input"],
    ["a number", 3],
    ["an object", { element: plain }],
    ["an array-like object", { length: 1, 0: { element: plain } }],
  ])("returns 0 and does not throw for blocks that are %s", (_, blocks) => {
    expect(countImplicitSubmissionFields(blocks)).toBe(0);
  });

  it.each([
    ["null block", [null]],
    ["undefined block", [undefined]],
    ["string block", ["x"]],
    ["number block", [7]],
    ["array block", [[plain]]],
    ["empty block", [{}]],
    ["null element", [{ element: null }]],
    ["string element", [{ element: "plain_text_input" }]],
    ["number element", [{ element: 1 }]],
    ["array element", [{ element: [plain] }]],
    ["actions with null elements", [{ type: "actions", elements: null }]],
    [
      "actions with string elements",
      [{ type: "actions", elements: "datepicker" }],
    ],
    [
      "actions with object elements",
      [{ type: "actions", elements: { 0: date, length: 1 } }],
    ],
    [
      "actions with null entries",
      [{ type: "actions", elements: [null, undefined, 3, "x"] }],
    ],
    ["accessory null", [{ type: "section", accessory: null }]],
    ["accessory string", [{ type: "section", accessory: "datepicker" }]],
    ["element without type", [{ element: { actionId: "a" } }]],
    ["wrong-case type", [{ element: { type: "Plain_Text_Input" } }]],
    ["padded type", [{ element: { type: " datepicker " } }]],
  ])("counts nothing and does not throw for %s", (_, blocks) => {
    expect(countImplicitSubmissionFields(blocks)).toBe(0);
  });

  it("does not count elements of non-actions blocks", () => {
    expect(
      countImplicitSubmissionFields([
        { type: "context", elements: [plain, date] },
        { type: "section", elements: [plain] },
        { type: "input", elements: [plain] },
        { elements: [date] },
      ]),
    ).toBe(0);
  });

  it("counts element, actions elements and accessory of the same block independently", () => {
    expect(
      countImplicitSubmissionFields([
        {
          type: "actions",
          element: plain,
          elements: [date, date],
          accessory: date,
        },
      ]),
    ).toBe(4);
  });

  it("counts an accessory on an actions block", () => {
    expect(
      countImplicitSubmissionFields([
        { type: "actions", elements: [], accessory: plain },
      ]),
    ).toBe(1);
  });

  it("counts an element on a section block", () => {
    expect(
      countImplicitSubmissionFields([{ type: "section", element: date }]),
    ).toBe(1);
  });

  it("counts the same object referenced twice as two fields", () => {
    expect(
      countImplicitSubmissionFields([{ element: plain, accessory: plain }]),
    ).toBe(2);
  });

  it("counts blocks that share an actionId separately", () => {
    expect(
      countImplicitSubmissionFields([{ element: plain }, { element: plain }]),
    ).toBe(2);
  });

  it.each([
    ["true", true, 0],
    ["false", false, 1],
    ["0", 0, 1],
    ["empty string", "", 1],
    ["null", null, 1],
    ['non-empty string "false"', "false", 0],
    ["1", 1, 0],
  ])(
    "plain_text_input with multiline %s counts %i",
    (_, multiline, expected) => {
      expect(
        countImplicitSubmissionFields([{ element: { ...plain, multiline } }]),
      ).toBe(expected);
    },
  );

  it("does not read multiline on a datepicker or time_picker", () => {
    expect(
      countImplicitSubmissionFields([
        { element: { ...date, multiline: true } },
        { element: { type: "time_picker", multiline: true } },
      ]),
    ).toBe(2);
  });

  it("does not throw on a sparse array of blocks", () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(countImplicitSubmissionFields([, { element: plain }, ,])).toBe(1);
  });

  it("does not mutate its input", () => {
    const blocks = [
      { type: "actions", elements: [plain, date] },
      { element: plain },
    ];
    const copy = JSON.parse(JSON.stringify(blocks));

    countImplicitSubmissionFields(blocks);

    expect(blocks).toEqual(copy);
  });
});
