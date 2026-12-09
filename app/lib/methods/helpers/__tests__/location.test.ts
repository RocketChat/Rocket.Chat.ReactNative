import { Linking, Platform } from "react-native";

import {
  buildStaticMapUrl,
  getLocationCoordinates,
  getMapsUrl,
  getMapsWebUrl,
  openLocationInMaps,
} from "../location";

const point = (coordinates: unknown) => ({ type: "Point", coordinates }) as any;

describe("getLocationCoordinates", () => {
  it("P1: reads GeoJSON [longitude, latitude] into { latitude, longitude }", () => {
    expect(getLocationCoordinates(point([10.5, 20.25]))).toEqual({
      latitude: 20.25,
      longitude: 10.5,
    });
  });

  it("P1: keeps the axes apart (lng 100 is valid, but the same value as latitude is not)", () => {
    expect(getLocationCoordinates(point([100, 10]))).toEqual({
      latitude: 10,
      longitude: 100,
    });
    expect(getLocationCoordinates(point([10, 100]))).toBeNull();
  });

  it("P1: returns null for a missing or null location", () => {
    expect(getLocationCoordinates(undefined)).toBeNull();
    expect(getLocationCoordinates(null)).toBeNull();
  });

  it("P1: accepts [0, 0] (web hides it, mobile does not)", () => {
    expect(getLocationCoordinates(point([0, 0]))).toEqual({
      latitude: 0,
      longitude: 0,
    });
  });

  it.each([
    ["longitude 0", [0, 45], { latitude: 45, longitude: 0 }],
    ["latitude 0", [45, 0], { latitude: 0, longitude: 45 }],
  ])("P1: accepts a single 0 value: %s", (_name, coordinates, expected) => {
    expect(getLocationCoordinates(point(coordinates))).toEqual(expected);
  });

  it.each([
    ["latitude 90", [0, 90]],
    ["latitude -90", [0, -90]],
    ["longitude 180", [180, 0]],
    ["longitude -180", [-180, 0]],
  ])("P1: accepts the range boundary: %s", (_name, coordinates) => {
    expect(getLocationCoordinates(point(coordinates))).not.toBeNull();
  });

  it.each([
    ["latitude just above 90", [0, 90.0001]],
    ["latitude just below -90", [0, -90.0001]],
    ["longitude just above 180", [180.0001, 0]],
    ["longitude just below -180", [-180.0001, 0]],
    ["both far out of range", [1000, 1000]],
  ])("P1: rejects out-of-range coordinates: %s", (_name, coordinates) => {
    expect(getLocationCoordinates(point(coordinates))).toBeNull();
  });

  it.each([
    ["NaN latitude", [10, NaN]],
    ["NaN longitude", [NaN, 10]],
    ["Infinity latitude", [10, Infinity]],
    ["-Infinity longitude", [-Infinity, 10]],
    ["both NaN", [NaN, NaN]],
  ])("P1: rejects %s", (_name, coordinates) => {
    expect(getLocationCoordinates(point(coordinates))).toBeNull();
  });

  it.each([
    ["numeric strings", ["10", "20"]],
    ["a string in latitude", [10, "20"]],
    ["null entries", [null, null]],
    ["undefined entries", [undefined, undefined]],
    ["booleans", [true, false]],
    ["nested arrays", [[10], [20]]],
  ])("P1: rejects non-number entries: %s", (_name, coordinates) => {
    expect(getLocationCoordinates(point(coordinates))).toBeNull();
  });

  it.each([
    ["empty array", []],
    ["one entry", [10]],
    ["three entries", [10, 20, 30]],
    ["sparse array", new Array(2)],
  ])(
    "P1: rejects a coordinates array of the wrong shape: %s",
    (_name, coordinates) => {
      expect(getLocationCoordinates(point(coordinates))).toBeNull();
    },
  );

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "10,20"],
    ["a number", 42],
    ["an object", { 0: 10, 1: 20, length: 2 }],
    ["a boolean", true],
  ])(
    "P1: returns null without throwing when coordinates is %s",
    (_name, coordinates) => {
      expect(() => getLocationCoordinates(point(coordinates))).not.toThrow();
      expect(getLocationCoordinates(point(coordinates))).toBeNull();
    },
  );

  it.each([
    ["a string", "Point"],
    ["a number", 7],
    ["an array", []],
    ["an empty object", {}],
    ["a boolean", false],
  ])(
    "P1: returns null without throwing when the location itself is %s",
    (_name, location) => {
      expect(() => getLocationCoordinates(location as any)).not.toThrow();
      expect(getLocationCoordinates(location as any)).toBeNull();
    },
  );
});

describe("buildStaticMapUrl", () => {
  const base = {
    latitude: 20.25,
    longitude: 10.5,
    apiKey: "KEY",
    width: 300,
    height: 200,
  };
  const params = (
    overrides: Partial<Parameters<typeof buildStaticMapUrl>[0]> = {},
  ) => new URL(buildStaticMapUrl({ ...base, ...overrides })).searchParams;

  it("P2: targets the Google Static Maps endpoint", () => {
    const url = new URL(buildStaticMapUrl(base));

    expect(`${url.origin}${url.pathname}`).toBe(
      "https://maps.googleapis.com/maps/api/staticmap",
    );
  });

  it("P2: puts lat,lng (not lng,lat) in center and the marker", () => {
    const search = params();

    expect(search.get("center")).toBe("20.25,10.5");
    expect(search.get("markers")).toBe("color:red|20.25,10.5");
  });

  it("P2: encodes the marker pipe as %7C", () => {
    expect(buildStaticMapUrl(base)).toContain("%7C");
    expect(buildStaticMapUrl(base)).not.toContain("|");
  });

  it("P2: keeps negative coordinates in lat,lng order", () => {
    const search = params({ latitude: -33.9, longitude: -151.2 });

    expect(search.get("center")).toBe("-33.9,-151.2");
    expect(search.get("markers")).toBe("color:red|-33.9,-151.2");
  });

  it("P2: sets zoom 15, scale 2 and the requested size", () => {
    const search = params();

    expect(search.get("zoom")).toBe("15");
    expect(search.get("scale")).toBe("2");
    expect(search.get("size")).toBe("300x200");
  });

  it("P2: rounds the size to whole pixels", () => {
    expect(params({ width: 300.6, height: 199.4 }).get("size")).toBe("301x199");
  });

  it.each([
    ["width above 640", { width: 1000, height: 200 }, "640x200"],
    ["height above 640", { width: 300, height: 5000 }, "300x640"],
    ["both above 640", { width: 700, height: 700 }, "640x640"],
    ["width 0", { width: 0, height: 200 }, "1x200"],
    ["height 0", { width: 300, height: 0 }, "300x1"],
    ["negative width", { width: -50, height: 200 }, "1x200"],
    ["exactly 640", { width: 640, height: 640 }, "640x640"],
    ["exactly 1", { width: 1, height: 1 }, "1x1"],
    ["0.4 rounds to 0 then clamps to 1", { width: 0.4, height: 200 }, "1x200"],
  ])("P2: clamps the size to [1, 640]: %s", (_name, size, expected) => {
    expect(params(size).get("size")).toBe(expected);
  });

  it("P2: trims the key", () => {
    expect(params({ apiKey: "  KEY123 \n" }).get("key")).toBe("KEY123");
    expect(buildStaticMapUrl({ ...base, apiKey: "  KEY123 " })).toContain(
      "key=KEY123",
    );
  });

  it("P2: URI-encodes a key with special characters, so it cannot inject parameters", () => {
    const apiKey = "a&b=c#d e/é";
    const url = buildStaticMapUrl({ ...base, apiKey });

    expect(url).toContain(`key=${encodeURIComponent(apiKey)}`);
    expect(new URL(url).searchParams.get("key")).toBe(apiKey);
    expect(new URL(url).searchParams.get("b")).toBeNull();
  });
});

describe("getMapsUrl", () => {
  const coords = { latitude: 20.25, longitude: -10.5 };

  it("P2: iOS opens Apple Maps with ll=lat,lng and an encoded label", () => {
    expect(getMapsUrl("ios", coords, "Shared location")).toBe(
      "https://maps.apple.com/?ll=20.25,-10.5&q=Shared%20location",
    );
  });

  it("P2: Android uses a geo: URI with lat,lng and an encoded label", () => {
    expect(getMapsUrl("android", coords, "Shared location")).toBe(
      "geo:20.25,-10.5?q=20.25,-10.5(Shared%20location)",
    );
  });

  it("P2: encodes characters that would break the URL in the label", () => {
    const label = "A&B (c)#?";

    expect(getMapsUrl("ios", coords, label)).toBe(
      `https://maps.apple.com/?ll=20.25,-10.5&q=${encodeURIComponent(label)}`,
    );
    expect(getMapsUrl("android", coords, label)).toBe(
      `geo:20.25,-10.5?q=20.25,-10.5(${encodeURIComponent(label)})`,
    );
  });

  it("P2: keeps zero coordinates", () => {
    expect(getMapsUrl("android", { latitude: 0, longitude: 0 }, "x")).toBe(
      "geo:0,0?q=0,0(x)",
    );
  });
});

describe("getMapsWebUrl", () => {
  it("P2: builds the Google Maps search URL with lat,lng", () => {
    expect(getMapsWebUrl({ latitude: 20.25, longitude: -10.5 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=20.25,-10.5",
    );
  });
});

describe("openLocationInMaps", () => {
  const coords = { latitude: 20.25, longitude: -10.5 };
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("P2: opens Apple Maps on iOS and nothing else", async () => {
    jest.replaceProperty(Platform, "OS", "ios");

    await openLocationInMaps(coords, "Shared location");

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(
      getMapsUrl("ios", coords, "Shared location"),
    );
  });

  it("P2: opens the geo: URI on Android", async () => {
    jest.replaceProperty(Platform, "OS", "android");

    await openLocationInMaps(coords, "Shared location");

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(
      getMapsUrl("android", coords, "Shared location"),
    );
  });

  it("P2/AC5: falls back to the Google Maps web page when no app handles geo:", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    openURL.mockRejectedValueOnce(
      new Error("No Activity found to handle Intent"),
    );

    await openLocationInMaps(coords, "Shared location");

    expect(openURL).toHaveBeenCalledTimes(2);
    expect(openURL).toHaveBeenNthCalledWith(
      1,
      getMapsUrl("android", coords, "Shared location"),
    );
    expect(openURL).toHaveBeenNthCalledWith(2, getMapsWebUrl(coords));
  });

  it("P2: falls back to the web page when the iOS URL is rejected too", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    openURL.mockRejectedValueOnce(new Error("cannot open"));

    await openLocationInMaps(coords, "Shared location");

    expect(openURL).toHaveBeenNthCalledWith(2, getMapsWebUrl(coords));
  });

  it("P2: never throws, even when the web fallback is rejected as well", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    openURL.mockRejectedValue(new Error("nothing can open this"));

    await expect(
      openLocationInMaps(coords, "Shared location"),
    ).resolves.toBeUndefined();
    expect(openURL).toHaveBeenCalledTimes(2);
  });
});
