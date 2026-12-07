import { expect, test } from "vite-plus/test";
import { isAddressInfo } from "./is-address-info.ts";

test("a socket address with a numeric port is an address", () => {
  expect(isAddressInfo({ address: "127.0.0.1", family: "IPv4", port: 8080 })).toStrictEqual(true);
});

test("a pipe name is not an address", () => {
  expect(isAddressInfo("/tmp/host.sock")).toStrictEqual(false);
});

test("undefined is not an address", () => {
  expect(isAddressInfo(undefined)).toStrictEqual(false);
});

test("an object without a port is not an address", () => {
  expect(isAddressInfo({ address: "127.0.0.1" })).toStrictEqual(false);
});

test("an object whose port is not a number is not an address", () => {
  expect(isAddressInfo({ port: "8080" })).toStrictEqual(false);
});
