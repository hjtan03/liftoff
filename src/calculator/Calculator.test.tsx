// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setUpPage } from "../testing/page";
import { Calculator } from "./Calculator";

setUpPage();

const onClose = vi.fn();
const onUseResult = vi.fn();
const show = (canUseResult = true) =>
  render(
    <>
      <input aria-label="Elsewhere" />
      <Calculator
        isOpen
        onClose={onClose}
        canUseResult={canUseResult}
        onUseResult={onUseResult}
      />
    </>,
  );
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const click = (keys: string) =>
  [...keys].forEach((key) => fireEvent.click(button(key)));
/** Presses keys where focus is, as a keyboard would. */
const type = (...keys: string[]) =>
  keys.map((key) => fireEvent.keyDown(document.activeElement!, { key }));
const display = () => document.querySelector(".calc-main")?.textContent;

beforeEach(() => {
  onClose.mockClear();
  onUseResult.mockClear();
});

describe("Calculator", () => {
  it("works by its buttons", () => {
    show();
    click("12×(3+4)");
    expect(document.querySelector(".calc-hist")?.textContent).toBe("= 84");
    click("=");
    expect(display()).toBe("84");
    fireEvent.click(button("Backspace"));
    expect(display()).toBe("0");
  });

  it("works by the keyboard from the moment it opens", () => {
    show();
    type("4", "2", "*", "1", "2", "-", "4", "Enter");
    expect(display()).toBe("500");
    type("c");
    expect(display()).toBe("0");
    type("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves keys alone while focus is elsewhere, and shortcuts always", () => {
    show();
    fireEvent.keyDown(document.activeElement!, { key: "5", metaKey: true });
    expect(display()).toBe("0");
    screen.getByLabelText("Elsewhere").focus();
    // fireEvent gives false when the key was taken.
    expect(type("5", "Enter", "Escape")).toEqual([true, true, true]);
    expect(display()).toBe("0");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("hands over its value as plain digits, worked out or not", () => {
    show();
    click("1234567×1000");
    fireEvent.click(button("Use as answer"));
    expect(onUseResult).toHaveBeenLastCalledWith("1234567000");
    click("=");
    fireEvent.click(button("Use as answer"));
    expect(onUseResult).toHaveBeenLastCalledWith("1234567000");
  });

  it("has nothing to hand over when it can't be an answer, or none is asked for", () => {
    show();
    expect(button("Use as answer").disabled).toBe(true);
    click("2−5");
    expect(button("Use as answer").disabled).toBe(true);
    click("C5÷0=");
    expect(document.querySelector(".calc-hist")?.textContent).toBe(
      "Check the expression",
    );
    expect(button("Use as answer").disabled).toBe(true);
  });

  it("offers no answer button outside a question", () => {
    show(false);
    expect(screen.queryByRole("button", { name: "Use as answer" })).toBeNull();
  });
});
