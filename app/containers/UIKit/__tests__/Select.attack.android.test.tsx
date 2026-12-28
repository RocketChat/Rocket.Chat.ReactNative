import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import { type IText, type Option } from "../interfaces";

jest.mock("@react-native-picker/picker", () => {
  const { View } = require("react-native");
  const Picker = (props: object) => <View {...props} />;
  Picker.Item = () => null;
  return { Picker };
});

Platform.OS = "android";
const { Select } = require("../Select");

const options: Option[] = [
  { text: { type: "plain_text", text: "Alpha" }, value: "a" },
  { text: { type: "plain_text", text: "Beta" }, value: "b" },
];

const placeholder: IText = { type: "plain_text", text: "Pick one" };

const change = (value: string | null, index: number) =>
  act(() =>
    fireEvent(
      screen.getByTestId("android_picker_headless"),
      "onValueChange",
      value,
      index,
    ),
  );

describe("UIKit Select attack on android", () => {
  test("renders the headless picker and sends one action per pick", async () => {
    const onChange = jest.fn().mockResolvedValue(true);
    render(
      <Select
        options={options}
        placeholder={placeholder}
        onChange={onChange}
        loading={false}
        value={[]}
      />,
    );

    expect(screen.queryByTestId("android_picker")).toBeNull();

    await change("a", 1);
    await change("b", 2);
    await change(null, 0);

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenNthCalledWith(1, { value: "a" });
    expect(onChange).toHaveBeenNthCalledWith(2, { value: "b" });
    expect(onChange).toHaveBeenNthCalledWith(3, { value: null });
    expect(screen.getByTestId("text_input")).toHaveProp("value", "Pick one");
  });

  test("sends no action on mount and none when the prefilled value is picked", async () => {
    const onChange = jest.fn().mockResolvedValue(true);
    render(
      <Select
        options={options}
        placeholder={placeholder}
        onChange={onChange}
        loading={false}
        value="a"
      />,
    );

    expect(onChange).toHaveBeenCalledTimes(0);

    await change("a", 1);

    expect(onChange).toHaveBeenCalledTimes(0);
  });
});
