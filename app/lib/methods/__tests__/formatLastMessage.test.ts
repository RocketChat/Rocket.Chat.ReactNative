import { formatLastMessage } from "../formatLastMessage";

const location = { type: "Point", coordinates: [10.5, 20.25] };
const base = {
  showLastMessage: true,
  username: "me",
  useRealName: false,
  type: "c",
} as const;
const msg = (extra: Record<string, unknown>) =>
  ({
    msg: "",
    u: { _id: "u1", username: "rocket.cat", name: "Rocket Cat" },
    ...extra,
  }) as any;

describe("formatLastMessage - location", () => {
  it('P10/AC6: a location-only last message reads "<user> shared a location"', () => {
    expect(formatLastMessage({ ...base, lastMessage: msg({ location }) })).toBe(
      "rocket.cat shared a location",
    );
  });

  it('P10: says "You" when the location was sent by me', () => {
    expect(
      formatLastMessage({
        ...base,
        username: "rocket.cat",
        lastMessage: msg({ location }),
      }),
    ).toBe("You shared a location");
  });

  it("P10: uses the real name when useRealName is on", () => {
    expect(
      formatLastMessage({
        ...base,
        useRealName: true,
        lastMessage: msg({ location }),
      }),
    ).toBe("Rocket Cat shared a location");
  });

  it("P10: falls back to the username when useRealName is on but the user has no name", () => {
    const lastMessage = msg({ location });
    lastMessage.u = { _id: "u1", username: "rocket.cat" };

    expect(formatLastMessage({ ...base, useRealName: true, lastMessage })).toBe(
      "rocket.cat shared a location",
    );
  });

  it('P10: "You" wins over the real name for my own location', () => {
    expect(
      formatLastMessage({
        ...base,
        username: "rocket.cat",
        useRealName: true,
        lastMessage: msg({ location }),
      }),
    ).toBe("You shared a location");
  });

  it('P10: the same sentence is used in a direct message (no "name: " prefix)', () => {
    expect(
      formatLastMessage({ ...base, type: "d", lastMessage: msg({ location }) }),
    ).toBe("rocket.cat shared a location");
  });

  it("P10: [0, 0] is a valid location", () => {
    const lastMessage = msg({
      location: { type: "Point", coordinates: [0, 0] },
    });

    expect(formatLastMessage({ ...base, lastMessage })).toBe(
      "rocket.cat shared a location",
    );
  });

  it("P10: a message with text and a location shows the text as before", () => {
    expect(
      formatLastMessage({
        ...base,
        lastMessage: msg({ msg: "look here", location }),
      }),
    ).toBe("rocket.cat: look here");
  });

  it("P10: an invalid location does not produce the location sentence", () => {
    const lastMessage = msg({
      location: { type: "Point", coordinates: [NaN, 1] },
    });

    expect(formatLastMessage({ ...base, lastMessage })).not.toContain(
      "shared a location",
    );
  });

  it("P10: a null location does not produce the location sentence", () => {
    expect(
      formatLastMessage({ ...base, lastMessage: msg({ location: null }) }),
    ).not.toContain("shared a location");
  });

  it('P10: attachments still read "sent an attachment"', () => {
    expect(
      formatLastMessage({
        ...base,
        lastMessage: msg({ attachments: [{ title: "a" }] }),
      }),
    ).toBe("rocket.cat sent an attachment");
  });

  it("P10: a plain text message is unchanged", () => {
    expect(
      formatLastMessage({ ...base, lastMessage: msg({ msg: "hello" }) }),
    ).toBe("rocket.cat: hello");
  });
});
