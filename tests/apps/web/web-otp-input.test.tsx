// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { OtpInput } from "../../../apps/web/src/components/ui/input-otp.js";

afterEach(cleanup);

function Harness({
  initial = "",
  invalid = false,
  disabled = false
}: {
  initial?: string;
  invalid?: boolean;
  disabled?: boolean;
}): JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <div>
      <label htmlFor="otp-code">Six-digit code</label>
      <OtpInput
        id="otp-code"
        value={value}
        onChange={setValue}
        disabled={disabled}
        aria-invalid={invalid || undefined}
      />
      <output data-testid="otp-value">{value}</output>
    </div>
  );
}

describe("OtpInput", () => {
  it("renders six visual digit boxes and populates them as the user types or pastes", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);

    const slots = container.querySelectorAll('[data-slot="otp-slot"]');
    expect(slots).toHaveLength(6);

    const input = screen.getByLabelText("Six-digit code");
    expect(input).toHaveAttribute("autocomplete", "one-time-code");
    expect(input).toHaveAttribute("inputmode", "numeric");

    await user.type(input, "12a34567");
    expect(screen.getByTestId("otp-value")).toHaveTextContent("123456");
    expect(Array.from(slots).map((slot) => slot.textContent)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6"
    ]);

    await user.keyboard("{Backspace}{Backspace}");
    expect(screen.getByTestId("otp-value")).toHaveTextContent("1234");
    expect(Array.from(slots).map((slot) => slot.textContent)).toEqual(["1", "2", "3", "4", "", ""]);
  });

  it("normalizes pasted codes with spaces or separators and exposes invalid and disabled states", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness invalid />);

    const input = screen.getByLabelText("Six-digit code");
    expect(input).toHaveAttribute("aria-invalid", "true");

    await user.click(input);
    await user.paste("987-654");
    expect(screen.getByTestId("otp-value")).toHaveTextContent("987654");

    rerender(<Harness initial="654321" disabled />);
    expect(screen.getByLabelText("Six-digit code")).toBeDisabled();
  });
});
