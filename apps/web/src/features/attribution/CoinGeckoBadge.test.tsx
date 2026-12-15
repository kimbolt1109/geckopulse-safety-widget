import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CoinGeckoBadge } from "@/features/attribution/CoinGeckoBadge";

describe("CoinGeckoBadge", () => {
  it("shows the required attribution and links to CoinGecko", () => {
    render(<CoinGeckoBadge />);

    const link = screen.getByRole("link", { name: /data by coingecko/i });
    expect(link).toBeVisible();
    expect(link).toHaveTextContent("Data by CoinGecko");
    expect(link).toHaveAttribute("href", "https://www.coingecko.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });
});
