import { ApiError, type UserProfile } from "@/lib/api";

type LoginFn = (email: string, password: string) => Promise<UserProfile>;
type GetMeFn = () => Promise<UserProfile>;

/**
 * Complete sign-in only after the browser can authenticate with the session
 * cookie via /auth/me. Prevents treating a bare login JSON body as success when
 * cross-site cookies were rejected.
 */
export async function loginAndVerifySession(input: {
  email: string;
  password: string;
  loginRequest: LoginFn;
  getMeRequest: GetMeFn;
}): Promise<UserProfile> {
  await input.loginRequest(input.email, input.password);
  try {
    return await input.getMeRequest();
  } catch (error) {
    if (error instanceof ApiError) {
      throw new ApiError(
        error.status || 401,
        error.status === 401 || error.status === 0
          ? "Sign-in did not establish a session cookie. Check that the API allows this site origin with credentials, and that cookies are not blocked."
          : error.detail
      );
    }
    throw error;
  }
}
