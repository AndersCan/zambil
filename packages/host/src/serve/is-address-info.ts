import type { AddressInfo } from "node:net";

/** True when a server's address is a socket address with a port, not a pipe name or nothing. */
export function isAddressInfo(value: unknown): value is AddressInfo {
  return value instanceof Object && "port" in value && typeof value.port === "number";
}
