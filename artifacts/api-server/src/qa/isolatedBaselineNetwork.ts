import net from "node:net";

// Test-process guard only. Never imported by the application.
const url = new URL(process.env.DATABASE_URL ?? "");
const socket = url.searchParams.get("host") ?? "";
if (url.hostname !== "localhost" || url.username !== "synthetic" ||
    !/^\/tmp\/legacy-baseline-isolated-[A-Za-z0-9]+$/.test(socket)) {
  throw new Error("Fresh disposable baseline database required");
}
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (this: net.Socket, ...args: any[]) {
  const first = args[0];
  const options = Array.isArray(first) ? first[0] : first;
  const port = typeof options === "object" ? options?.port : options;
  const host = typeof options === "object" ? options?.host : args[1];
  const path = typeof options === "string" && options.startsWith("/") ? options :
    typeof options === "object" ? options?.path : undefined;
  if (path ? path !== `${socket}/.s.PGSQL.5432` :
    Number(port) === 1106 || !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("Network outside disposable SQL/loopback fixtures forbidden");
  }
  return connect.apply(this, args as any);
} as typeof connect;
