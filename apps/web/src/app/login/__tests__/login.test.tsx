import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "../page";
import { AuthProvider } from "@/contexts/auth-context";
import { ApiRequestError } from "@/lib/api/errors";
import { orderApi } from "@/lib/api/order-api";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => "/login",
}));

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("LoginPage", () => {
  it("validates invalid input and fills admin demo credentials on click", async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));
    expect(await screen.findByText(/Enter a valid email address/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Fill Admin Demo/i }));
    expect(screen.getByLabelText(/Work Email/i)).toHaveValue("admin@stockflow.dev");
    expect(screen.getByLabelText(/Password/i)).toHaveValue("admin123456");
  });

  it("displays API error banner with request_id when login returns 401", async () => {
    const user = userEvent.setup();
    vi.spyOn(orderApi, "login").mockRejectedValueOnce(
      new ApiRequestError({
        status: 401,
        code: "UNAUTHORIZED",
        message: "Invalid email or password",
        requestId: "req-login-401",
      }),
    );

    renderLogin();
    await user.click(screen.getByRole("button", { name: /Fill Staff Demo/i }));
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("UNAUTHORIZED");
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password");
      expect(screen.getByRole("alert")).toHaveTextContent("req-login-401");
    });
  });
});
