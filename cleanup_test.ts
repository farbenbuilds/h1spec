import { runTestCase } from "./http_test.ts";
import { strictEqual } from "node:assert";

type Scenario = "write" | "success" | "timeout" | "read" | "close" | "unref";

async function checkCleanup(scenario: Scenario, expected: boolean) {
    let closes = 0;
    let unrefs = 0;
    const conn = {
        unref() {
            unrefs++;
            if (scenario === "unref") throw Error("unref failed");
        },
        close() {
            closes++;
            if (scenario === "close") throw Error("close failed");
        },
        async write(bytes: Uint8Array) {
            await Promise.resolve();
            if (scenario === "write") throw Error("queued write failed");
            return bytes.length;
        },
        read(buffer: Uint8Array) {
            if (scenario === "timeout") return new Promise<number>(() => {});
            if (scenario === "read") return Promise.reject(Error("read failed"));
            const response = new TextEncoder().encode("HTTP/1.1 200 OK\r\n\r\n");
            buffer.set(response);
            return Promise.resolve(response.length);
        },
    };
    const result = await runTestCase({
        description: scenario,
        request: "GET / HTTP/1.0\r\n\r\n",
        expectedStatus: [[200, 200]],
        expectedTimeout: scenario === "timeout" || scenario === "read",
    }, "localhost", 8000, () => Promise.resolve(conn));
    strictEqual(unrefs, 1, "unref count");
    strictEqual(closes, 1, "close count");
    strictEqual(result, expected);
}

Deno.test("h1spec_write_failure_closes_once", () => checkCleanup("write", false));
Deno.test("success closes once", () => checkCleanup("success", true));
Deno.test("timeout closes once", () => checkCleanup("timeout", true));
Deno.test("read failure closes once", () => checkCleanup("read", false));
Deno.test("close failure settles without retry", () => checkCleanup("close", false));
Deno.test("unref failure closes once", () => checkCleanup("unref", false));
