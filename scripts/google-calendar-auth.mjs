#!/usr/bin/env node
// One-time helper: runs the Google OAuth consent flow for the group's common
// account and prints a refresh token for GOOGLE_CALENDAR_REFRESH_TOKEN.
//
//   GOOGLE_OAUTH_CLIENT_ID=... GOOGLE_OAUTH_CLIENT_SECRET=... \
//     npm run google:calendar-auth
//
// Use an OAuth client of type "Desktop app" (loopback redirects on any port
// are allowed). Sign in with the common account (the Gmail in GMAIL_USER).
// The token is printed to your terminal only; it is never written to disk.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();

if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET first.");
  process.exit(1);
}

const state = randomBytes(16).toString("hex");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname !== "/") {
    res.writeHead(404).end();
    return;
  }
  const respond = (status, text) => {
    res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);
  };
  const error = url.searchParams.get("error");
  if (error || url.searchParams.get("state") !== state) {
    respond(400, "Authorization failed. You can close this tab.");
    finish(new Error(error ?? "Invalid state."));
    return;
  }
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: url.searchParams.get("code") ?? "",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri(),
        grant_type: "authorization_code",
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.refresh_token) {
      respond(500, "Google did not return a refresh token. See the terminal.");
      finish(new Error(data.error_description ?? data.error ?? "No refresh token returned."));
      return;
    }
    respond(200, "Done. You can close this tab and go back to the terminal.");
    console.log("\nGOOGLE_CALENDAR_REFRESH_TOKEN=" + data.refresh_token + "\n");
    console.log("Store it as a server-only secret (.env.local and Vercel). Do not commit it.");
    finish();
  } catch (e) {
    respond(500, "Token exchange failed. See the terminal.");
    finish(e);
  }
});

function redirectUri() {
  return `http://127.0.0.1:${server.address().port}`;
}

function finish(error) {
  server.close();
  if (error) {
    console.error("Error:", error.message);
    process.exitCode = 1;
  }
}

server.listen(0, "127.0.0.1", () => {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  console.log("Open this URL in a browser and sign in with the group's common account:\n");
  console.log(`https://accounts.google.com/o/oauth2/v2/auth?${params}\n`);
  console.log("Waiting for the redirect…");
});
