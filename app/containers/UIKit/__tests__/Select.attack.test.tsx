import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { Select } from "../Select";
import { type IText, type Option } from "../interfaces";

const options: Option[] = [
  { text: { type: "plain_text", text: "Alpha" }, value: "a" },
  { text: { type: "plain_text", text: "Beta" }, value: "b" },
  { text: { type: "plain_text", text: "Gamma" }, value: "c" },
];

const placeholder: IText = { type: "plain_text", text: "Pick one" };

const pickerId = "ios_picker";

const open = async (id = pickerId) => {
  if (
    !screen.queryByTestId(id) &&
    screen.queryByTestId("ios_touchable_wrapper")
  ) {
    await act(() =>
      fireEvent.press(screen.getByTestId("ios_touchable_wrapper")),
    );
  }
};

const pick = async (value: string | null, index: number, id = pickerId) => {
  await open(id);
  await act(() =>
    fireEvent(screen.getByTestId(id), "onValueChange", value, index),
  );
};

const renderSelect = (
  props: Partial<React.ComponentProps<typeof Select>> = {},
  onChange = jest.fn().mockResolvedValue(true),
) => {
  const utils = render(
    <Select
      options={options}
      placeholder={placeholder}
      onChange={onChange}
      loading={false}
      value={[]}
      {...props}
    />,
  );
  return { onChange, ...utils };
};

describe("UIKit Select attack", () => {
  test("sends each of three picks A, B, A with its own value", async () => {
    const { onChange } = renderSelect();

    await pick("a", 1);
    await pick("b", 2);
    await pick("a", 1);

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: "a" });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Alpha");
  });

  test("sends no action when the prefilled value is picked again", async () => {
    const { onChange } = renderSelect({ value: "a" });

    await pick("a", 1);

    expect(onChange).toHaveBeenCalledTimes(0);
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Alpha");
  });

  test("sends a null action when the placeholder is picked over a prefilled value", async () => {
    const { onChange } = renderSelect({ value: "a" });

    await pick(null, 0);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: null });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Pick one");
  });

  test("sends the prefilled value again after the placeholder was picked", async () => {
    const { onChange } = renderSelect({ value: "a" });

    await pick(null, 0);
    await pick("a", 1);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: null });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "a" });
  });

  test("sends one action per pick without a placeholder prop", async () => {
    const { onChange } = renderSelect({ placeholder: undefined });

    await pick("b", 1);
    await pick("c", 2);
    await pick("a", 0);

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "c" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: "a" });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Alpha");
  });

  test("sends exactly one action without a placeholder prop after a prefilled value", async () => {
    const { onChange } = renderSelect({ placeholder: undefined, value: "a" });

    await pick("b", 1);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "b" });
  });

  test("sends picks and shows labels when the placeholder text equals an option label", async () => {
    const { onChange } = renderSelect({
      placeholder: { type: "plain_text", text: "Beta" },
    });

    await pick("a", 0);
    await pick("b", 1);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "b" });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Beta");
  });

  test("sends an action for an empty string option value and for the option after it", async () => {
    const withEmpty: Option[] = [
      { text: { type: "plain_text", text: "None" }, value: "" },
      ...options,
    ];
    const { onChange } = renderSelect({ options: withEmpty });

    await pick("", 1);
    await pick("a", 2);
    await pick("", 1);

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: "" });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "None");
  });

  test("sends the placeholder null action after an empty string option", async () => {
    const withEmpty: Option[] = [
      { text: { type: "plain_text", text: "None" }, value: "" },
      ...options,
    ];
    const { onChange } = renderSelect({ options: withEmpty });

    await pick("", 1);
    await pick(null, 0);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
  });

  test("sends a pick of a prefilled value that is not among the options", async () => {
    const { onChange } = renderSelect({ value: "zzz" });

    await pick("a", 1);
    await pick(null, 0);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
  });

  test("keeps one action per pick across rerenders that toggle loading and disabled", async () => {
    const { onChange, rerender } = renderSelect();
    const again = (props: Partial<React.ComponentProps<typeof Select>>) =>
      rerender(
        <Select
          options={options}
          placeholder={placeholder}
          onChange={onChange}
          loading={false}
          value={[]}
          {...props}
        />,
      );

    await pick("a", 1);
    again({ loading: true, disabled: true });
    again({ loading: false, disabled: false });
    await pick("b", 2);
    again({ loading: true });
    await pick(null, 0);

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: null });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Pick one");
  });

  test("does not send an action on a rerender with the same options after a pick", async () => {
    const { onChange, rerender } = renderSelect();

    await pick("a", 1);
    rerender(
      <Select
        options={[...options]}
        placeholder={{ ...placeholder }}
        onChange={onChange}
        loading={false}
        value={[]}
      />,
    );
    rerender(
      <Select
        options={[...options]}
        placeholder={{ ...placeholder }}
        onChange={onChange}
        loading={false}
        value={[]}
      />,
    );

    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test("keeps sending actions when onChange resolves false", async () => {
    const { onChange } = renderSelect({}, jest.fn().mockResolvedValue(false));

    await pick("a", 1);
    await pick("b", 2);

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Beta");
  });

  test("sends every change when three picks happen inside one act", async () => {
    const { onChange } = renderSelect();

    await open();
    await act(async () => {
      fireEvent(screen.getByTestId(pickerId), "onValueChange", "a", 1);
      fireEvent(screen.getByTestId(pickerId), "onValueChange", "b", 2);
      fireEvent(screen.getByTestId(pickerId), "onValueChange", "a", 1);
    });

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: "a" });
  });

  test("sends a change away from and back to the prefilled value inside one act", async () => {
    const { onChange } = renderSelect({ value: "a" });

    await open();
    await act(async () => {
      fireEvent(screen.getByTestId(pickerId), "onValueChange", "b", 2);
      fireEvent(screen.getByTestId(pickerId), "onValueChange", "a", 1);
    });

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "a" });
  });
});
