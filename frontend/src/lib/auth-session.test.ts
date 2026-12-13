import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, type UserProfile } from "./api";
import { loginAndVerifySession } from "./auth-session";

const profile: UserProfile = { id: 1, email: "demo@route53.local" };

describe("loginAndVerifySession", () => {
  it("returns the verified /auth/me profile after login", async () => {
    let loginCalls = 0;
    let meCalls = 0;
    const result = await loginAndVerifySession({
      email: "demo@route53.local",
      password: "demo123",
      loginRequest: async () => {
        loginCalls += 1;
        return profile;
      },
      getMeRequest: async () => {
        meCalls += 1;
        return profile;
      },
    });
    assert.equal(loginCalls, 1);
    assert.equal(meCalls, 1);
    assert.deepEqual(result, profile);
  });

  it("fails closed when /auth/me is unauthorized after login", async () => {
    await assert.rejects(
      () =>
        loginAndVerifySession({
          email: "demo@route53.local",
          password: "demo123",
          loginRequest: async () => profile,
          getMeRequest: async () => {
            throw new ApiError(401, "Not authenticated");
          },
        }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 401);
        assert.match(error.detail, /session cookie/i);
        return true;
      }
    );
  });
});
