import { render, waitFor } from "@testing-library/react-native";

import MessagesView from "../index";
import { Encryption } from "~/lib/encryption";
import {
  getFiles,
  getMessages,
  getPinnedMessages,
} from "~/lib/services/restApi";

jest.mock("react-redux", () => ({
  ...jest.requireActual("react-redux"),
  connect: () => (Component: any) => (props: any) => {
    const { createElement } = require("react");
    return createElement(Component, {
      user: { id: "uid", username: "me", token: "tok" },
      ...props,
    });
  },
}));

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  withSafeAreaInsets: (Component: any) => (props: any) => {
    const { createElement } = require("react");
    return createElement(Component, {
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
      ...props,
    });
  },
}));

jest.mock("~/containers/message/stores/MessageRoomStore", () => ({
  MessageRoomProvider: ({ children }: { children: any }) => children,
}));
jest.mock("~/containers/message/stores/A11yGate", () => ({
  A11yGateProvider: ({ children }: { children: any }) => children,
}));

jest.mock(
  "~/containers/SafeAreaView",
  () =>
    ({ children }: { children: any }) =>
      children,
);

jest.mock("~/lib/services/restApi", () => ({
  getFiles: jest.fn(),
  getMessages: jest.fn(),
  getPinnedMessages: jest.fn(),
  togglePinMessage: jest.fn(),
  toggleStarMessage: jest.fn(),
}));

jest.mock("~/lib/encryption", () => ({
  Encryption: {
    decryptMessages: jest.fn(),
    decryptFiles: jest.fn(),
  },
}));

jest.mock("~/containers/message", () => {
  const { Text: RNText } = require("react-native");
  const { createElement } = require("react");
  return (props: any) => {
    const { item } = props;
    const encrypted = item.t === "e2e" && item.e2e !== "done";
    return createElement(
      RNText,
      { testID: encrypted ? "message-encrypted" : `message-${item._id}` },
      encrypted ? "Encrypted_message" : item.msg,
    );
  };
});

const mockedDecryptMessages = Encryption.decryptMessages as jest.Mock;
const mockedDecryptFiles = Encryption.decryptFiles as jest.Mock;

const encrypted = {
  _id: "m1",
  rid: "rid",
  t: "e2e",
  e2e: "pending",
  msg: "CIPHERTEXT",
  ts: "2024-01-01",
};
const plain = { _id: "m2", rid: "rid", msg: "plain text", ts: "2024-01-01" };

const renderView = (name: string) =>
  render(
    <MessagesView
      {...({
        navigation: { setOptions: jest.fn(), navigate: jest.fn() },
        route: { params: { rid: "rid", t: "c", name } },
      } as any)}
    />,
  );

describe("MessagesView encrypted messages", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedDecryptMessages.mockImplementation(async (msgs: any[]) =>
      msgs.map((m) =>
        m.t === "e2e" ? { ...m, msg: "hello decrypted", e2e: "done" } : m,
      ),
    );
    mockedDecryptFiles.mockImplementation(async (files: any[]) => files);
    (getPinnedMessages as jest.Mock).mockResolvedValue({
      success: true,
      messages: [encrypted],
      total: 1,
    });
    (getMessages as jest.Mock).mockResolvedValue({
      success: true,
      messages: [encrypted],
      total: 1,
    });
    (getFiles as jest.Mock).mockResolvedValue({
      success: true,
      files: [{ _id: "f1", name: "a.png" }],
      total: 1,
    });
  });

  it.each(["Pinned", "Starred", "Mentions"])(
    "AC1: %s decrypts REST messages before rendering them",
    async (name) => {
      const { findByText, queryByTestId } = renderView(name);

      expect(await findByText("hello decrypted")).toBeTruthy();
      expect(queryByTestId("message-encrypted")).toBeNull();
      expect(mockedDecryptMessages).toHaveBeenCalledTimes(1);
      expect(mockedDecryptMessages.mock.calls[0][0]).toEqual([
        expect.objectContaining({ _id: "m1", msg: "CIPHERTEXT" }),
      ]);
    },
  );

  it("AC2: Pinned keeps total from the decrypted result so pagination stops at the total", async () => {
    (getPinnedMessages as jest.Mock).mockResolvedValue({
      success: true,
      messages: [plain],
      total: 1,
    });
    const { findByText } = renderView("Pinned");
    await findByText("plain text");
    await waitFor(() => expect(mockedDecryptMessages).toHaveBeenCalledTimes(1));

    // total (1) === messages.length (1): rendering must not trigger another page fetch
    expect(getPinnedMessages).toHaveBeenCalledTimes(1);
  });

  it("AC3: non-encrypted messages still render, unchanged", async () => {
    (getPinnedMessages as jest.Mock).mockResolvedValue({
      success: true,
      messages: [plain],
      total: 1,
    });
    mockedDecryptMessages.mockImplementation(async (msgs: any[]) => msgs);
    const { findByText } = renderView("Pinned");

    expect(await findByText("plain text")).toBeTruthy();
  });

  it("AC4 (regression guard for the no-key edge): decryptMessages returning the message unchanged keeps the placeholder", async () => {
    mockedDecryptMessages.mockImplementation(async (msgs: any[]) => msgs);
    const { findByTestId } = renderView("Pinned");

    expect(await findByTestId("message-encrypted")).toBeTruthy();
  });

  it("AC5 (regression guard): Files does not call decryptMessages, only decryptFiles", async () => {
    renderView("Files");

    await waitFor(() => expect(mockedDecryptFiles).toHaveBeenCalledTimes(1));
    expect(mockedDecryptMessages).not.toHaveBeenCalled();
  });
});
