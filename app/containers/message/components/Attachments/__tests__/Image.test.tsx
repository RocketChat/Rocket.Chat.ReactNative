import { render } from "@testing-library/react-native";

import ImageContainer from "../Image/Container";

const REMOTE_URL =
  "https://open.rocket.chat/file-upload/img.png?rc_token=token&rc_uid=user";
const LOCAL_FILE = "file:///documents/open.rocket.chat/msg/img.png";

const mockDownload = jest.fn();
const mockMessageImage = jest.fn((_props: { uri: string }) => null);

jest.mock("~/containers/message/hooks/useMediaAutoDownload", () => ({
  useMediaAutoDownload: () => mockDownload(),
}));
jest.mock("~/containers/message/components/Attachments/Image/Image", () => ({
  MessageImage: (props: { uri: string }) => mockMessageImage(props),
}));
jest.mock("~/containers/message/components/Attachments/Image/Button", () => ({
  Button: ({ children }: { children: any }) => children,
}));
jest.mock("~/containers/markdown", () => () => null);
jest.mock("~/containers/AltTextLabel", () => () => null);
jest.mock("~/containers/message/components/WidthAwareView", () => ({
  WidthAwareView: ({ children }: { children: any }) => children,
}));
jest.mock("~/containers/message/stores/MessageRoomStore", () => ({
  useMessageUser: () => ({ username: "user" }),
  useRid: () => "rid",
}));
jest.mock("~/containers/message/stores/MessageStore", () => ({
  useMessageId: () => "msg",
}));
jest.mock("~/lib/hooks/useAltTextSupported", () => ({
  useAltTextSupported: () => false,
}));

const shownUri = () => mockMessageImage.mock.lastCall?.[0].uri;

const renderContainer = () =>
  render(
    <ImageContainer
      file={{ image_url: "/img.png" } as any}
      showAttachment={jest.fn()}
    />,
  );

describe("ImageContainer", () => {
  beforeEach(() => mockMessageImage.mockClear());

  it("AC1: shows the file saved on the device once it is downloaded", () => {
    mockDownload.mockReturnValue({
      status: "downloaded",
      onPress: jest.fn(),
      url: REMOTE_URL,
      isEncrypted: false,
      currentFile: { title_link: LOCAL_FILE },
    });
    renderContainer();

    expect(shownUri()).toBe(LOCAL_FILE);
  });

  it.each(["to-download", "loading"])(
    "AC2: keeps the workspace url while status is %s (regression guard)",
    (status) => {
      mockDownload.mockReturnValue({
        status,
        onPress: jest.fn(),
        url: REMOTE_URL,
        isEncrypted: false,
        currentFile: { title_link: "/file-upload/img.png" },
      });
      renderContainer();

      expect(shownUri()).toBe(REMOTE_URL);
    },
  );

  it("AC3: downloaded without a title_link (base64 cache hit) falls back to url (regression guard)", () => {
    mockDownload.mockReturnValue({
      status: "downloaded",
      onPress: jest.fn(),
      url: REMOTE_URL,
      isEncrypted: false,
      currentFile: { title_link: undefined },
    });
    renderContainer();

    expect(shownUri()).toBe(REMOTE_URL);
  });
});
