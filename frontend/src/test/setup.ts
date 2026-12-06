import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import { server } from "./server";

// Allow asynchronous API renders on small CI runners without relaxing assertions.
configure({asyncUtilTimeout:5000});

// Components run without a Next server in unit tests. Supply the App Router hooks.
vi.mock("next/navigation", () => ({
 useRouter: () => ({push: vi.fn(),replace: vi.fn(),refresh: vi.fn(),back: vi.fn(),forward: vi.fn(),prefetch: vi.fn()}),
 useSearchParams: () => new URLSearchParams(window.location.search),
 usePathname: () => window.location.pathname,
}));

beforeAll(() => server.listen({ onUnhandledFrame: "error" })); // any request a test did not expect fails it
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
