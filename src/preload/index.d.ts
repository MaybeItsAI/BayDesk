import type { BayDeskApi } from "./index";

declare global {
  interface Window {
    baydesk: BayDeskApi;
  }
}

export {};
