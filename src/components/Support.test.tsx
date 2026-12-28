// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setUpPage } from "../testing/page";
import { AdSlot, SupportLinks } from "./Support";

setUpPage();

const adScripts = () => document.head.querySelectorAll("script[src*=google]");

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.adsbygoogle;
  adScripts().forEach((script) => script.remove());
});

describe("ads", () => {
  it("load nothing from Google while they are off", () => {
    render(<AdSlot placement="report" />);
    expect(screen.queryByLabelText("Advertisement")).toBeNull();
    expect(adScripts()).toHaveLength(0);
  });
  it("load the script once, and ask for one ad a slot", () => {
    vi.stubEnv("VITE_ADSENSE_CLIENT", "ca-pub-1234567890123456");
    vi.stubEnv("VITE_ADSENSE_SLOT_REPORT", "1111111111");
    vi.stubEnv("VITE_ADSENSE_SLOT_ARCHIVE", "2222222222");
    const slots = (
      <>
        <AdSlot placement="report" />
        <AdSlot placement="archive" />
      </>
    );
    render(slots).rerender(slots);
    expect(adScripts()).toHaveLength(1);
    expect(window.adsbygoogle).toHaveLength(2);
    expect(
      [...document.querySelectorAll("ins")].map((ad) => ad.dataset.adSlot),
    ).toEqual(["1111111111", "2222222222"]);
  });
});

describe("the foot of a screen", () => {
  it("always links the privacy policy, and a tip page only once there is one", () => {
    const { unmount } = render(<SupportLinks />);
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual(["/privacy.html"]);
    unmount();
    vi.stubEnv("VITE_TIP_URL", "https://ko-fi.com/liftoff");
    render(<SupportLinks />);
    expect(
      screen.getByRole("link", { name: /Tip the crew/ }).getAttribute("href"),
    ).toBe("https://ko-fi.com/liftoff");
  });
});
