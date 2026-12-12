import type { Config } from "../config.js";
import type { Services } from "../container.js";

export interface RouteDeps {
  services: Services;
  config: Config;
  now: () => Date;
}
