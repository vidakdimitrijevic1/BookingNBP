import type { Session, User } from "../model";
import { apiRequest } from "./client";

export async function login(login: string, password: string): Promise<Session> {
  const session = await apiRequest<Session>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ login, password }),
  });

  if (!session.accessToken) {
    throw new Error("Token nije dobijen.");
  }

  const user = await apiRequest<User>("/auth/me", {}, session.accessToken);

  return { ...session, user };
}
